import { aa } from './values.js';

// Each script handle and its view resolve to one record. A move is a
// synchronous removal, then an insertion into the remaining children.
export function nodeChildren(state, nodes, create, focus) {
  const { view } = state;
  const count = () => view.getChildCount();
  const child = index => nodes.get(view.getChild(index));
  const change = (operation, index1, index2 = index1) => {
    state.top.change = aa({ operation, index1, index2 });
  };
  function detach(record) {
    focus.release(record);
    view.removeChild(record.view);
    if (state.addPanel) view.removePanel(record.view);
    record.parent = undefined;
  }
  function remove(index, length = 1) {
    if (index < 0 || index >= count() || length < 1) return false;
    const n = Math.min(length, count() - index);
    for (let i = 0; i < n; i++) detach(child(index));
    if (state.addPanel) view.arrange();
    change('remove', index, index + n - 1);
    return true;
  }
  function removeChild(top) {
    const record = nodes.get(top);
    return record?.parent === state && remove(view.children.indexOf(record.view));
  }
  function canAttach(record) {
    if (!record) return false;
    for (let owner = state; owner; owner = owner.parent) {
      if (owner === record) return false;
    }
    return true;
  }
  function insert(record, index) {
    // A change observer can attach the child elsewhere during removal.
    // Roku keeps that listing, but the completed move owns the only handle
    // (and hence the single DOM element).
    const other = record.parent?.view;
    const prior = other?.children.indexOf(record.view);
    const shift = other === view && prior >= 0 && prior < index ? 1 : 0;
    view.insertChild(record.view, index - shift);
    if (prior >= 0) other.children.splice(prior + Number(other === view && prior >= index), 0, record.view);
    record.parent = state;
    focus.mounted(record);
    state.addPanel?.(record);
  }
  function place(list, start, replace = false) {
    if (replace && start < 0) return true;
    if (replace && start >= count()) return false;
    let first = -1;
    function flush() {
      if (first >= 0) change('add', first, count() - 1);
      first = -1;
    }
    for (let i = 0; i < list.length; i++) {
      const record = nodes.get(list[i]);
      if (!canAttach(record)) {
        flush();
        return false;
      }
      const index = start === undefined ? count() : start + i;
      if (replace && state.replacePanel) return state.replacePanel(record, index, detach, insert);
      if (record.parent || (index >= 0 && index < count())) flush();
      const inRange = index < count();
      record.parent?.removeChild(record.top);
      if (!canAttach(record)) return false;
      if (replace) {
        if (!inRange) break;
        const old = child(index);
        if (old) detach(old);
        insert(record, Math.min(count(), index));
        if (old === record) record.parent = undefined;
        change('set', index);
      } else if (index >= 0 && index < count()) {
        insert(record, index);
        change('insert', index);
      } else {
        if (first < 0) first = count();
        insert(record, count());
      }
    }
    flush();
    return true;
  }
  function createChildren(num, type) {
    const start = count();
    const added = Array.from({ length: num }, () => create(type, {}, state));
    if (count() > start) change('add', start, count() - 1);
    return added;
  }
  // Prefer children supplied by the caller, even below several groups.
  // Search nested components’ private XML only after this scope is exhausted.
  function findnode(id) {
    const queue = [state];
    const fallback = [];
    for (let i = 0; i < queue.length; i++) {
      const parent = queue[i];
      for (const item of parent.view.children) {
        const record = nodes.get(item);
        if (!record) continue;
        if (parent !== state && record.internal) fallback.push(record);
        else if (item.id === id) return record.top;
        else if (item.children.length) queue.push(record);
      }
    }
    for (const record of fallback) {
      if (record.view.id === id) return record.top;
      const match = record.top.findnode(id);
      if (match) return match;
    }
  }
  state.removeChild = removeChild;
  return {
    findnode,
    getchildcount: count,
    getchild: index => child(index)?.top,
    getchildren: (n, index = 0) => view.getChildren(n, index).map(item => nodes.get(item)?.top),
    getparent: () => state.parent?.top,
    reparent: parent => nodes.get(parent)?.top.appendchild(state.top) ?? false,
    getscene() {
      for (let owner = state; owner; owner = owner.parent) if (owner.isScene) return owner.top;
    },
    createchild: type => createChildren(1, type)[0],
    createchildren: createChildren,
    appendchild: item => place([item]),
    appendchildren: items => place(items),
    insertchild: (item, index) => place([item], index),
    insertchildren: (items, index) => place(items, index),
    replacechild: (item, index) => place([item], index, true),
    replacechildren: (items, index) => place(items, index, true),
    removechild: removeChild,
    removechildindex: index => remove(index),
    removechildren: items => items.every(removeChild),
    removechildrenindex: (num, index) => remove(index, num === -1 ? count() : num),
  };
}
