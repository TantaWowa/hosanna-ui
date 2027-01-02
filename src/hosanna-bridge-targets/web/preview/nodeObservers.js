import { WebRoMessagePort } from './draw.js';
import { aa, ro } from './values.js';
import { copyField } from './nodeValues.js';
import { eventType, fieldType, nodeHandle, typeName } from './valueTypes.js';

// Weak keys let a detached node and its observers be collected together.
// Closing a screen discards even subscriptions to nodes retained by Main.
export function observerLifetime() {
  return {
    groups: new WeakMap(),
    ports: new WeakMap(),
    get closed() {
      return !this.groups;
    },
    close() {
      this.groups = this.ports = undefined;
    },
  };
}

// Queued events hold only their payload and node, not the bridge event or
// the subscribers that were present at dispatch.
function nodeEvent(field, data, id, node, info) {
  return aa({
    [ro]: 'roSGNodeEvent',
    [eventType]: typeName(node[fieldType](field.toLowerCase(), data)),
    getdata: () => copyField(data),
    getfield: () => field,
    getnode: () => id,
    getrosgnode: () => nodeHandle(node),
    getinfo: () => (info ??= aa()),
  });
}

// Keep script registrations separate from the renderer’s own bindings.
// Each field has one bridge listener. Reentrant writes update the value
// without starting a second delivery of the same field.
export function nodeObservers(state, current, lifetime) {
  const fields = new Map();
  function release(key, group) {
    if (group.active || group.subscriptions.size) return;
    const listener = fields.get(key);
    state.observers.unobserveField(key, listener);
    fields.delete(key);
    lifetime.groups?.delete(listener);
  }
  function dispatch(key, event) {
    const group = lifetime.groups?.get(fields.get(key));
    if (!group || !group.subscriptions.size || group.active) return;
    group.active = true;
    try {
      // Freeze additions, check removals immediately before each call.
      // Bridge events copy arrays. Reapply the declaration to that snapshot,
      // never reread a field that could have changed before the port is drained.
      const data = state.fields.copyValue(key, event.getData());
      for (const entry of [...group.subscriptions]) {
        if (lifetime.closed || !group.subscriptions.has(entry)) continue;
        const details = entry.info && state.top.getfields(entry.info);
        const message = nodeEvent(entry.field, data, event.getNode(), state.top, details);
        if (entry.port) entry.callback.pushMessage(message);
        else entry.owner(entry.callback, message);
      }
    } finally {
      group.active = false;
      release(key, group);
    }
  }
  // Create the listener outside observe() so it cannot retain its first
  // registration or port through the closure after unobserve or close.
  const listen = key => event => dispatch(key, event);
  function observe(field, callback, info, scoped, internal = false, context = internal ? undefined : current()) {
    const owner = internal ? state.call : context?.call;
    const key = field.toLowerCase();
    const port = callback instanceof WebRoMessagePort;
    if (lifetime.closed || !state.top.hasfield(key) || (!port && (!owner || typeof callback !== 'string')))
      return false;
    // Snapshot the requested names now, including registrations queued by Main.
    if (info !== undefined && !Array.isArray(info)) return false;
    if (info) info = info.slice();
    if (state.beforeShow) {
      state.beforeShow.push(() => observe(field, callback, info, scoped, internal, context));
      return true;
    }
    let group = lifetime.groups.get(fields.get(key));
    if (!group) {
      group = { subscriptions: new Set(), active: false };
      const listener = listen(key);
      fields.set(key, listener);
      lifetime.groups.set(listener, group);
      state.observers.observeField(key, listener);
    }
    // Ports registered by init() may later move to a Task. Subscriptions
    // made inside a running Task always end with that run.
    let cleanup = context?.job?.cleanup;
    if (port && !cleanup) {
      cleanup = lifetime.ports.get(callback);
      if (!cleanup) lifetime.ports.set(callback, (cleanup = new Set()));
    }
    function remove() {
      group.subscriptions.delete(entry);
      cleanup?.delete(remove);
      release(key, group);
    }
    const entry = { field, owner, callback, info, port, scoped, internal, remove };
    group.subscriptions.add(entry);
    cleanup?.add(remove);
    return true;
  }
  function remove(field, scoped, owner = current()?.call) {
    if (state.beforeShow) {
      state.beforeShow.push(() => remove(field, scoped, owner));
      return true;
    }
    if (lifetime.closed) return false;
    const entries = lifetime.groups.get(fields.get(field.toLowerCase()))?.subscriptions;
    // Roku accepts even a no-op removal. A scoped match needs both the
    // original field spelling and the registering component's script space.
    if (entries) {
      for (const entry of entries) {
        if (entry.internal || entry.scoped !== scoped) continue;
        if (!scoped || (entry.owner === owner && entry.field === field)) entry.remove();
      }
    }
    return true;
  }
  state.observeChange = (key, callback) => observe(key, callback, undefined, false, true);
  state.removeFieldObservers = key =>
    lifetime.groups?.get(fields.get(key))?.subscriptions.forEach(entry => entry.remove());
  const scoped = (key, callback, info) => observe(key, callback, info, true);
  return {
    observefield: (key, callback, info) => observe(key, callback, info, false),
    observefieldscoped: scoped,
    observefieldscopedex: scoped,
    unobservefield: key => remove(key, false),
    unobservefieldscoped: key => remove(key, true),
  };
}
