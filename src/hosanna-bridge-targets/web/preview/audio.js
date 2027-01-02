import { WebSGAudio } from '../sg/WebSGAudio';
import { WebSGSoundEffect } from '../sg/WebSGSoundEffect';

// Resolve only packaged or explicitly mapped bytes. A missing channel
// resource must never turn into an HTML media request to the original URL.
export function bindAudio(state, target, nodes, bytes) {
  const { view, fields, observers } = state;
  if (!(view instanceof WebSGAudio || view instanceof WebSGSoundEffect)) return;
  view.readPackage = uri => {
    const data = bytes(uri);
    return data && new Blob([data], { type: /\.mp3(?:[?#]|$)/i.test(uri) ? 'audio/mpeg' : 'audio/wav' });
  };
  state.inputFields = new Set();
  function bind(type, writable, ...properties) {
    for (const key of properties) {
      const name = key.toLowerCase();
      Object.defineProperty(target, name, {
        get: () => view[key],
        set: writable ? value => { view[key] = value; } : undefined,
      });
      fields.declare({ name, type });
      // Suppress the generic assignment notification for fields the node
      // publishes itself, notably the repeated control and state callbacks.
      state.inputFields.add(name);
      view.observeField(key, event => observers.notifyChange(name, event.getData()));
    }
  }
  bind('string', true, 'control');
  bind('string', false, 'state');
  if (view instanceof WebSGSoundEffect) {
    bind('string', false, 'loadStatus');
    bind('integer', true, 'volume');
    bind('uri', true, 'uri');
    return;
  }
  view.readContent = item => nodes.get(item)?.top;
  Object.defineProperty(target, 'content', {
    get: () => nodes.get(view.content)?.top,
    set: item => { view.content = nodes.get(item)?.view; },
  });
  fields.declare({ name: 'content', type: 'node', subtype: 'ContentNode' });
  bind('boolean', true, 'mute', 'loop', 'contentIsPlaylist', 'autoplayAfterSeek');
  bind('integer', true, 'nextContentIndex', 'contentIndex');
  bind('time', true, 'notificationInterval', 'seek');
  bind('stringarray', true, 'timedMetaDataSelectionKeys');
  bind('time', false, 'duration', 'position', 'timeToStartStreaming');
  bind('integer', false, 'errorCode');
  bind('string', false, 'errorMsg', 'audioFormat');
  bind('assocarray', false, 'bufferingStatus', 'streamInfo', 'streamingSegment', 'timedMetaData', 'manifestData');
}
