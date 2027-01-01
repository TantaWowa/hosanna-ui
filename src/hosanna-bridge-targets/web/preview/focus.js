// A component may synchronously redirect focus from a focusedChild observer.
// Publish the new chain before callbacks, and stop an obsolete delivery if
// the observer chooses another target.
export function focusChain() {
  let chain = new Map();
  let current;
  function move(next) {
    if (current === next) return true;
    const old = chain;
    const path = new Map();
    let child;
    for (let state = next; state; state = state.parent) {
      path.set(state, child);
      child = state;
    }
    const previous = current;
    current = next;
    chain = path;
    previous?.view.setFocus(false);
    next?.view.setFocus(true);
    for (const state of new Set([...old.keys(), ...path.keys()])) {
      if (chain !== path) break;
      if (old.has(state) === path.has(state) && old.get(state) === path.get(state)) continue;
      const child = path.get(state);
      state.observers.notifyChange('focusedchild', child?.top);
      if (chain === path && path.has(state)) state.focusChanged?.(child);
    }
    return true;
  }
  return {
    get current() {
      return current;
    },
    contains: state => chain.has(state),
    child: state => chain.get(state)?.top,
    set: (state, on) => (on ? move(state) : !chain.has(state) || move(undefined)),
  };
}
