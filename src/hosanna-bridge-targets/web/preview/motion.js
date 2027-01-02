import { WebSGColorFieldInterpolator } from '../sg/WebSGColorFieldInterpolator';
import { fieldTrack, inOutExpo } from '../sg/sceneGraphMotion';

const linear = (a, b, t) => a + (b - a) * t;
const vector = (a, b, t) => a.map((n, i) => linear(n, b[i], t));

function interpolator(node, root) {
  const { key, keyvalue, fieldtointerp } = node;
  const [id, field] = fieldtointerp.split('.');
  const target = root.findnode(id);
  const name = field?.toLowerCase();
  if (!target || !name || !(name in target)) throw Error('Unknown animation target ' + fieldtointerp);
  const sample = node.issubtype('colorfieldinterpolator')
    ? WebSGColorFieldInterpolator.track(key, keyvalue)
    : fieldTrack(key, keyvalue, node.issubtype('floatfieldinterpolator') ? linear : vector);
  return fraction => {
    target[name] = sample(fraction);
  };
}

function timeline(node, root) {
  const children = Array.from({ length: node.getchildcount() }, (_, i) => node.getchild(i));
  if (node.issubtype('animation')) {
    const ease = node.easefunction.toLowerCase();
    if (ease !== 'linear' && ease !== 'inoutexpo') throw Error('Unsupported easeFunction ' + node.easefunction);
    const tracks = children.map(child => interpolator(child, root));
    const duration = node.duration * 1000;
    if (!(duration > 0)) throw Error('Expected positive animation duration');
    return {
      duration,
      draw(time) {
        // Ease once across the complete animation, before locating the surrounding keys.
        const progress = time / duration;
        const fraction = ease === 'linear' ? progress : inOutExpo(progress);
        for (const track of tracks) track(fraction);
      },
    };
  }
  // A late frame can cross multiple sequence boundaries. Apply each
  // missed endpoint once, in order, before drawing the active segment.
  const sequential = node.issubtype('sequentialanimation');
  let duration = 0;
  const tracks = children.map(child => {
    const track = timeline(child, root);
    const start = sequential ? duration : 0;
    duration = Math.max(duration, start + track.duration);
    return { ...track, start };
  });
  return {
    duration,
    draw(time, previous) {
      for (const track of tracks) {
        if (time < track.start || previous >= track.start + track.duration) continue;
        track.draw(Math.min(time - track.start, track.duration), previous - track.start);
      }
    },
  };
}

export function motionClock() {
  const running = new Map();
  const paused = new Map();
  let frame;
  function tick(now) {
    frame = undefined;
    for (const [node, task] of [...running]) {
      if (running.get(node) !== task) continue;
      const elapsed = Math.max(0, now - task.start);
      let time = elapsed;
      if (elapsed >= task.duration) {
        if (!node.repeat) {
          running.delete(node);
          node.state = 'stopped';
        }
        task.draw(task.duration, task.previous);
        if (running.get(node) !== task) continue;
        time %= task.duration;
        task.start = now - time;
        task.previous = -1;
      }
      if (!node.issubtype('timer')) task.draw(time, task.previous);
      task.previous = time;
    }
    schedule();
  }
  function schedule() {
    if (running.size && frame === undefined) frame = requestAnimationFrame(tick);
  }
  function bind(node, root, base) {
    if (base.endsWith('interpolator')) {
      Object.assign(node, { key: [], keyvalue: [], fieldtointerp: '' });
      // A script may drive the fraction directly (e.g. from focusPercent).
      // Resolve once per binding, rather than traversing the tree every tick.
      let fraction = 0,
        track;
      Object.defineProperty(node, 'fraction', {
        get: () => fraction,
        set(value) {
          const { key, keyvalue, fieldtointerp } = node;
          if (!track || track.key !== key || track.keyvalue !== keyvalue || track.fieldtointerp !== fieldtointerp)
            track = { key, keyvalue, fieldtointerp, draw: interpolator(node, root) };
          fraction = value;
          track.draw(value);
        },
      });
      return;
    }
    Object.assign(node, { duration: 0, repeat: false, easefunction: 'linear', state: 'stopped' });
    Object.defineProperty(node, 'control', {
      set(command) {
        if (command === 'pause' && node.issubtype('animation')) {
          const task = running.get(node);
          if (!task) return;
          running.delete(node);
          paused.set(node, task);
          node.state = 'paused';
          return;
        }
        if (command === 'stop') {
          paused.delete(node);
          running.delete(node);
          node.state = 'stopped';
          return;
        }
        const resume = command === 'resume' && node.issubtype('animation');
        if (command !== 'start' && !resume) throw Error('Unsupported control ' + command);
        const suspended = resume ? paused.get(node) : undefined;
        const track = node.issubtype('timer')
          ? {
              duration: node.duration * 1000,
              draw() {
                node.fire = true;
              },
            }
          : (suspended ?? timeline(node, root));
        if (!(track.duration > 0)) throw Error('Expected positive duration');
        paused.delete(node);
        // Resume at the last presented position. Time spent paused must not skip keys.
        const previous = suspended?.previous ?? -1;
        running.set(node, { ...track, start: performance.now() - Math.max(0, previous), previous });
        node.state = 'running';
        schedule();
      },
    });
  }
  return {
    bind,
    close() {
      running.clear();
      paused.clear();
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    },
  };
}
