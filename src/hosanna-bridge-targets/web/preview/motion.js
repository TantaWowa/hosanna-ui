import { WebSGColorFieldInterpolator } from '../sg/WebSGColorFieldInterpolator';
import { animateFields, groupAnimations, SceneAnimationClock } from '../sg/sceneAnimation';
import { fieldTrack } from '../sg/sceneGraphMotion';

const linear = (a, b, t) => a + (b - a) * t;
const vector = (a, b, t) => a.map((n, i) => linear(n, b[i], t));

function interpolator(node, root) {
  if (node.issubtype('floatarrayfieldinterpolator')) return fraction => { node.fraction = fraction; };
  const { key, keyvalue, fieldtointerp } = node;
  const [id, field] = fieldtointerp.split('.');
  const target = root()?.findnode(id);
  const name = field?.toLowerCase();
  // A custom Animation can run even if the named target is outside
  // its component scope. Do not search another instance or the stage.
  if (!target) {
    console.warn('Animation target is outside this scope: ' + fieldtointerp);
    return () => {};
  }
  if (!name || !(name in target)) throw Error('Unknown animation field ' + fieldtointerp);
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
    return animateFields(node, node.duration * 1000, node.easefunction, children.map(child => interpolator(child, root)));
  }
  return groupAnimations(node, children.map(child => timeline(child, root)), node.issubtype('sequentialanimation'));
}

export function motionClock() {
  const clock = new SceneAnimationClock();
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
    Object.assign(node, { duration: 0, delay: 0, repeat: false, easefunction: 'outcubic', state: 'stopped' });
    Object.defineProperty(node, 'control', {
      get: () => 'none',
      set: command => clock.control(node, command, () => timeline(node, root)),
    });
  }
  return { bind, close: () => clock.close() };
}
