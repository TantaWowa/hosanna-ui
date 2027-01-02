/*!
 * Focus transactions adapted from src/extensions/scenegraph/nodes/Node.ts in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158
 *
 * MIT License
 *
 * Copyright (c) 2019-2026, Marcelo Lv Cabral
 * Copyright (c) 2018-2021, Sean Barag for original BRS parser/interpreter code
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

function pathToRoot(state) {
  const path = [];
  for (; state; state = state.parent) path.push(state);
  return path;
}

// Links are observable independently of the remote target. In particular, a
// detached node or a redirect during a loss callback can keep a self-link.
export function focusChain() {
  let current, owner, extension, last, round, transfer;
  let requested = false;

  function route(next) {
    requested = true;
    if (next === current) return;
    const previous = current;
    current = next;
    const before = previous?.delegate ?? previous;
    const after = next?.delegate ?? next;
    if (before !== after) {
      before?.view.setFocus(false);
      if (!after?.focusAfterChild) after?.view.setFocus(true);
    }
  }

  // Commit all links before calling the first observer. A nested call returns
  // before its own notifications run. Deliver each node once, leaf first.
  function notify(states) {
    if (round) {
      round.stack.push(...states.reverse());
      return;
    }
    const seen = new Set();
    round = { stack: states.reverse() };
    try {
      while (round.stack.length) {
        const state = round.stack.pop();
        if (seen.has(state) || state.disposed) continue;
        seen.add(state);
        state.observers.notifyChange('focusedchild', state.link?.top);
        if (state.focusAfterChild && state === current) state.view.setFocus(true);
        if (state.link) state.focusChanged?.(state.link);
      }
    } finally {
      round = undefined;
    }
  }

  function dropClaim(leaf) {
    for (let node = leaf; node && node.claim === leaf; node = node.parent) node.claim = undefined;
  }

  function unlink(leaf, keep = []) {
    dropClaim(leaf);
    const removed = [];
    let child = leaf;
    for (let state = leaf; state && !keep.includes(state); state = state.parent) {
      if (state.link !== child) break;
      state.link = undefined;
      state.claim = undefined;
      removed.push(state);
      child = state;
    }
    return removed;
  }

  function release(state, next) {
    if (!state.link) return;
    let leaf = state;
    while (leaf.link && leaf.link !== leaf) leaf = leaf.link;
    // A detached dialog moving between siblings retains the common
    // focus chain. The group must not publish an intermediate blur.
    const removed = unlink(leaf, next ? pathToRoot(next) : []);
    if (current === leaf) {
      owner = extension = last = undefined;
      route(undefined);
    }
    notify(removed);
  }

  // A panel publishes its selected branch before the set and Scene,
  // then restates the path to its list. A forwarded control inside a
  // provisional panel can notify immediately, before the handoff ends.
  function publish(path, removed = [], announced = false) {
    const index = path.findIndex(node => node.isPanel);
    if (index < 0) return notify([...path, ...removed]);
    const panel = path[index];
    const outer = [...removed.reverse(), ...path.slice(index + 1).reverse()];
    const inner = path.slice(0, index).reverse();
    if (transfer?.panel === panel) {
      transfer.remaining = outer;
      notify(inner);
    } else {
      notify([...(announced ? [] : [panel]), ...outer, ...inner]);
    }
  }

  function gain(state, announced = false) {
    const path = pathToRoot(state);
    if (!path.at(-1).isScene) {
      // XML child init runs before the owner adopts the child. A later
      // explicit request in a detached subtree links its ancestors too.
      if (state.initializing) path.length = 1;
      for (const [i, node] of path.entries()) node.link = path[i - 1] ?? node;
      if (state.isList) {
        state.claim = state;
        mounted(state);
      }
      notify(path);
      return;
    }
    if (!round && owner && state !== owner && state !== current && path.includes(owner)) {
      const active = pathToRoot(current);
      if (active.includes(state)) {
        notify(active);
        return;
      }
    }
    const alreadyFocused = state.link === state;
    let end = path.length - 1;
    let takeover = !round;
    if (round) {
      const previous = pathToRoot(last);
      const index = path.findIndex(node => previous.includes(node));
      if (index >= 0) end = index;
      // A callback can change only the links below its last common
      // ancestor. Redirecting an owning branch takes the remote with it.
      const anchor = path[end];
      const branch = pathToRoot(owner);
      takeover = end > 0 && anchor.link !== path[end - 1] && (anchor.isScene || branch.indexOf(anchor) > 0);
    }
    const removed = takeover ? unlink(round ? owner : (extension ?? owner), path) : [];
    if (takeover) {
      owner = state;
      extension = undefined;
    }
    for (let i = 0; i <= end; i++) path[i].link = path[i - 1] ?? state;
    dropClaim(state);
    if (path.every((node, i) => node.link === (path[i - 1] ?? state))) {
      if (!alreadyFocused && owner !== state && path.includes(owner)) extension = state;
      route(state);
    }
    publish(path.slice(0, end + 1), removed, announced);
    last = state;
  }

  function attached(node) {
    while (node.parent) node = node.parent;
    return node.isScene;
  }

  function mounted(state) {
    const leaf = state.claim;
    if (!leaf || leaf.link !== leaf) return;
    for (let node = state.parent; node && !node.isScene; node = node.parent) node.claim = leaf;
    // getScene() also resolves for detached nodes on a live screen.
    if (!leaf.top.content?.getchildcount() || !attached(leaf)) return;
    // A list that focused itself while detached adopts the live chain
    // only once it is mounted with content, after this script turn.
    queueMicrotask(() => {
      if (leaf.claim === leaf && !leaf.disposed && attached(leaf) && leaf.top.content?.getchildcount()) gain(leaf);
    });
  }

  return {
    get current() {
      return current;
    },
    get requested() {
      return requested;
    },
    contains: state => !!state.link,
    child: state => state.link?.top,
    mounted,
    release,
    restateList(state) {
      if (state !== current) return;
      const path = pathToRoot(state);
      if (path.some(node => node.isPanel)) publish(path);
    },
    set(state, on) {
      if (on) gain(state);
      else release(state);
      return state.view.focusable;
    },
    enterPanel(state) {
      if (round || transfer || state.initialFocus || state.top.arraygrid) return state.top.setfocus(true);
      // Let a gain observer inspect and reject the provisional self-link
      // before changing the rest of the panel set's live chain.
      const previous = current;
      const move = { panel: state };
      state.link = state;
      transfer = move;
      try {
        state.observers.notifyChange('focusedchild', state.top);
      } finally {
        transfer = undefined;
      }
      if (move.remaining) notify(move.remaining);
      if (state.link === state && state.parent) {
        if (current === previous) gain(state, true);
        else state.link = undefined;
      }
    },
  };
}
