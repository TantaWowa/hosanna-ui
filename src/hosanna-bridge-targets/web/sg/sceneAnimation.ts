import { inOutExpo, inOutQuad, listFocus } from './sceneGraphMotion';

type Phase = 'running' | 'paused' | 'stopped';
type State = { state: Phase; repeat: boolean; delay: number };

interface Timeline {
  duration: number;
  draw(time: number, previous: number): void;
  update(phase: Phase, time: number): void;
}

const easing = new Map<string, (t: number) => number>([
  ['linear', t => t],
  ['inoutexpo', inOutExpo],
  ['inoutquad', inOutQuad],
  ['outcubic', listFocus],
]);

export function animateFields(node: State, duration: number, name: string, tracks: ((t: number) => void)[]): Timeline {
  const ease = easing.get(name.toLowerCase());
  if (!ease) throw Error('Unsupported easeFunction ' + name);
  if (!(duration > 0)) throw Error('Expected positive animation duration');
  return {
    duration,
    draw(time) {
      const fraction = ease(time / duration);
      for (const track of tracks) track(fraction);
    },
    update(phase) {
      if (node.state !== phase) node.state = phase;
    },
  };
}

export function groupAnimations(node: State, children: Timeline[], sequential: boolean): Timeline {
  let duration = 0;
  const tracks = children.map(child => {
    const start = sequential ? duration : 0;
    duration = Math.max(duration, start + child.duration);
    return { ...child, start, end: start + child.duration };
  });
  return {
    duration,
    draw(time, previous) {
      // A late frame or finish can cross multiple sequence boundaries.
      // Apply each missed endpoint once before the active segment.
      for (const track of tracks) {
        if (time < track.start || previous >= track.end) continue;
        track.draw(Math.min(time - track.start, track.duration), previous - track.start);
      }
    },
    update(phase, time) {
      for (const track of tracks) {
        const active = time >= track.start && time < track.end;
        track.update(active ? phase : 'stopped', time - track.start);
      }
      if (node.state !== phase) node.state = phase;
    },
  };
}

interface Run {
  start: number;
  previous: number;
  track: Timeline;
}

// One frame request per screen, shared by all active animation trees.
export class SceneAnimationClock {
  private running = new Map<State, Run>();
  private paused = new Map<State, Run>();
  private frame?: number;

  control(node: State, command: string, build: () => Timeline) {
    const active = this.running.get(node);
    const suspended = this.paused.get(node);
    const task = active ?? suspended;
    switch (command.toLowerCase()) {
      case 'none':
        return;
      case 'pause':
        if (!active) return;
        this.running.delete(node);
        this.paused.set(node, active);
        active.track.update('paused', active.previous);
        break;
      case 'stop':
      case 'finish':
        this.running.delete(node);
        this.paused.delete(node);
        if (!task) break;
        if (command.toLowerCase() === 'finish') task.track.draw(task.track.duration, task.previous);
        task.track.update('stopped', task.previous);
        break;
      case 'resume':
        if (!suspended) return;
        this.paused.delete(node);
        suspended.start = performance.now() - suspended.previous;
        this.running.set(node, suspended);
        suspended.track.update('running', suspended.previous);
        break;
      case 'start': {
        const track = build();
        if (!(track.duration > 0)) throw Error('Expected positive duration');
        const delay = Math.max(0, node.delay * 1000);
        this.paused.delete(node);
        this.running.set(node, { track, start: performance.now() + delay, previous: -delay });
        if (!delay) track.draw(0, -1);
        track.update(delay ? 'stopped' : 'running', 0);
        break;
      }
      default:
        throw Error('Unsupported control ' + command);
    }
    this.schedule();
  }

  close() {
    this.running.clear();
    this.paused.clear();
    this.schedule();
  }

  private schedule() {
    if (this.running.size) {
      this.frame ??= requestAnimationFrame(this.tick);
    } else if (this.frame !== undefined) {
      cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }
  }

  private tick = (now: number) => {
    this.frame = undefined;
    for (const [node, task] of [...this.running]) {
      if (this.running.get(node) !== task) continue;
      const { track } = task;
      let time = now - task.start;
      if (time < 0) {
        task.previous = time;
        continue;
      }
      if (time >= track.duration) {
        track.draw(track.duration, task.previous);
        if (this.running.get(node) !== task) continue;
        if (!node.repeat) {
          this.running.delete(node);
          track.update('stopped', track.duration);
          continue;
        }
        time %= track.duration;
        task.start = now - time;
        task.previous = -1;
      }
      track.draw(time, task.previous);
      task.previous = time;
      if (this.running.get(node) === task) track.update('running', time);
    }
    this.schedule();
  };
}
