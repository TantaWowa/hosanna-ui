import { WebSGProgressBar, WebSGTrickPlayBar } from '../sg/WebSGTransportBars';
import { WebSGVideoSurface } from '../sg/WebSGVideoSurface';
import { convertField } from './nodeValues.js';

// Keep the native child instances and their script handles paired, including
// the posters that a hashMarkPositions update can append after the labels.
export function bindTransport(state, target, { node, nodes, bytes, cleanup }) {
  const { view } = state;
  function bind(type, ...names) {
    for (const key of names) {
      const name = key.toLowerCase();
      Object.defineProperty(target, name, {
        get: () => (type === 'color' ? convertField(type, view[key]) : view[key]),
        set: value => { view[key] = value; },
      });
      state.fields.declare({ name, type });
    }
  }
  function child(item, parent = state) {
    if (nodes.has(item)) return;
    const handle = node(item.subtype(), {}, parent, [], { nativeView: item });
    const record = nodes.get(handle);
    record.internal = true;
    if (!(item instanceof WebSGTrickPlayBar || item instanceof WebSGProgressBar))
      for (const descendant of item.children) child(descendant, record);
  }
  for (const item of view.getChildren(-1, 0)) child(item);

  if (view instanceof WebSGVideoSurface) {
    view.readContent = item => nodes.get(item)?.top;
    view.readPackage = uri => {
      const data = bytes(uri);
      return data && new Blob([data], { type: 'video/mp4' });
    };
    cleanup.set(view, () => view.unmount());
    bind('boolean', 'enableUI', 'enableTrickPlay', 'autoplayAfterSeek', 'playPauseWithSelect', 'loop', 'mute');
    bind('time', 'notificationInterval', 'seek');
    bind('string', 'control');
    Object.defineProperty(target, 'content', {
      get: () => nodes.get(view.content)?.top,
      set: item => { view.content = nodes.get(item)?.view; },
    });
    state.fields.declare({ name: 'content', type: 'node' });
    for (const key of ['trickPlayBar', 'bufferingBar', 'retrievingBar']) {
      const name = key.toLowerCase();
      Object.defineProperty(target, name, { get: () => nodes.get(view[key]).top });
      state.fields.declare({ name, type: 'node' });
    }
    for (const [key, type] of Object.entries({
      state: 'string', duration: 'time', position: 'time', errorCode: 'integer', errorMsg: 'string', errorStr: 'string',
    })) {
      const name = key.toLowerCase();
      Object.defineProperty(target, name, { get: () => view[key] });
      state.fields.declare({ name, type });
      view.observeField(key, event => state.observers.notifyChange(name, event.getData()));
    }
    return;
  }
  view.setImage = (poster, uri) => { nodes.get(poster).top.uri = uri; };
  bind('uri', 'trackImageUri', 'filledBarImageUri');
  bind('color', 'trackBlendColor', 'filledBarBlendColor');
  if (view instanceof WebSGProgressBar) {
    bind('color', 'emptyBarBlendColor');
    bind('uri', 'emptyBarImageUri');
    bind('integer', 'percentage');
  } else {
    bind('color', 'currentTimeMarkerBlendColor', 'textColor', 'thumbBlendColor', 'hashMarkBlendColor');
    bind('floatarray', 'hashMarkPositions');
    view.marksChanged = (added, removed) => {
      for (const item of removed) nodes.get(item).parent = undefined;
      for (const item of added) child(item);
    };
    view.observeField('visible', event => state.observers.notifyChange('visible', event.getData()));
  }
}
