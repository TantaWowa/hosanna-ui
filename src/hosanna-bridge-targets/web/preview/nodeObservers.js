import { WebRoMessagePort } from './draw.js';
import { aa, ro } from './values.js';
import { copyField } from './nodeValues.js';

// Keep script registrations separate from the renderer’s own bindings.
// Each field has one bridge listener. Reentrant writes update the value
// without starting a second delivery of the same field.
export function nodeObservers(state, currentCall) {
  const fields = new Map();
  function observe(field, callback, info, scoped, internal = false) {
    const owner = internal ? state.call : currentCall();
    const key = field.toLowerCase();
    const port = callback instanceof WebRoMessagePort;
    if (!state.top.hasfield(key) || (!port && (!owner || typeof callback !== 'string'))) return false;
    let group = fields.get(key);
    if (!group) {
      group = { subscriptions: new Set(), active: false };
      fields.set(key, group);
      state.observers.observeField(key, event => {
        if (group.active) return;
        group.active = true;
        try {
          // Freeze additions, check removals immediately before each call.
          const data = copyField(event.getData());
          for (const entry of [...group.subscriptions]) {
            if (!group.subscriptions.has(entry)) continue;
            const details = entry.info && state.top.getfields(entry.info);
            const message = aa({
              [ro]: 'roSGNodeEvent',
              getdata: () => copyField(data),
              getfield: () => entry.field,
              getnode: () => event.getNode(),
              getrosgnode: () => state.top,
              getinfo: () => copyField(details),
            });
            if (entry.port) entry.callback.pushMessage(message);
            else entry.owner(entry.callback, message);
          }
        } finally {
          group.active = false;
        }
      });
    }
    group.subscriptions.add({ field, owner, callback, info, port, scoped, internal });
    return true;
  }
  function remove(field, scoped) {
    const entries = fields.get(field.toLowerCase())?.subscriptions;
    if (!entries) return false;
    const before = entries.size;
    for (const entry of entries) {
      if (!entry.internal && entry.scoped === scoped && (!scoped || entry.owner === currentCall()))
        entries.delete(entry);
    }
    return entries.size !== before;
  }
  state.observeChange = (key, callback) => observe(key, callback, undefined, false, true);
  state.removeFieldObservers = key => fields.get(key)?.subscriptions.clear();
  return {
    observefield: (key, callback, info) => observe(key, callback, info, false),
    observefieldscoped: (key, callback, info) => observe(key, callback, info, true),
    unobservefield: key => remove(key, false),
    unobservefieldscoped: key => remove(key, true),
  };
}
