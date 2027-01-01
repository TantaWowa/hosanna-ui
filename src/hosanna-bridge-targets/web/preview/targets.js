import { WebSGTargetSet } from '../sg/WebSGTargetSet';
import { WebSGTargetGroup, WebSGTargetList } from '../sg/WebSGTargetGroup';

export const targetTypes = {
  targetset: WebSGTargetSet,
  targetgroup: WebSGTargetGroup,
  targetlist: WebSGTargetList,
};

export function bindTarget(state, node, nodes, dispose, cleanup) {
  const { top, view, observers } = state;
  function bind(fields) {
    for (const field of fields) {
      Object.defineProperty(top, field.toLowerCase(), {
        get: () => view[field],
        set: value => {
          view[field] = value;
        },
      });
    }
  }
  if (view instanceof WebSGTargetSet) {
    bind(['targetRects', 'focusIndex']);
    state.fields.declare({ name: 'targetrects', type: 'rect2darray' });
    state.fields.declare({ name: 'focusindex', type: 'integer' });
    return;
  }

  cleanup.set(view, () => view.unmount());
  bind(['defaultTargetSetFocusIndex', 'duration', 'showTargetRects', 'easeFunction', 'advancing', 'reversing']);
  for (const field of ['currFocusItemIndex', 'currTargetSet', 'itemFocused', 'itemUnfocused', 'itemSelected']) {
    const key = field.toLowerCase();
    const get = () => (field === 'currTargetSet' ? nodes.get(view.currTargetSet)?.top : view[field]);
    Object.defineProperty(top, key, { get });
    view.observeField(field, () => observers.notifyChange(key, get()));
  }
  let content;
  function rebuild() {
    view.setItems(content?.getchildcount() ?? 0, (index, initial) => {
      const item = node(view.itemComponentName || 'Group', {}, state);
      const record = nodes.get(item);
      item.width = initial.width;
      item.height = initial.height;
      item.index = index;
      item.itemcontent = content.getchild(index);
      let previous;
      return {
        view: record.view,
        update(slot, rect, groupFocus, percent, focused) {
          item.currtarget = slot;
          if (previous !== rect) {
            item.currrect = { ...rect };
            previous = rect;
          }
          item.grouphasfocus = groupFocus;
          item.focuspercent = percent;
          item.itemhasfocus = focused;
        },
        dispose() {
          view.removeChild(record.view);
          dispose(record.view);
        },
      };
    });
  }
  view.observeField('itemComponentName', rebuild);
  const target = value => nodes.get(value)?.view;
  Object.defineProperties(top, {
    content: {
      get: () => content,
      set(value) {
        content = value;
        rebuild();
      },
    },
    targetset: {
      get: () => top.currtargetset,
      set: value => view.setTargetSet(target(value)),
    },
    animatetotargetset: { set: value => view.setTargetSet(target(value), true) },
    jumptoitem: { set: value => view.jump(value) },
    animatetoitem: { set: value => view.jump(value, true) },
  });
  for (const name of ['targetset', 'animatetotargetset']) {
    state.fields.declare({ name, type: 'node', subtype: 'TargetSet' });
  }
  if (view instanceof WebSGTargetList) {
    bind(['advanceKey', 'reverseKey']);
    Object.defineProperties(top, {
      focusedtargetset: {
        get: () => view.focusedTargetSet.map(set => nodes.get(set)?.top),
        set: value => {
          view.focusedTargetSet = value.map(target);
        },
      },
      unfocusedtargetset: {
        get: () => nodes.get(view.unfocusedTargetSet)?.top,
        set: value => {
          view.unfocusedTargetSet = target(value);
        },
      },
    });
    state.fields.declare({ name: 'focusedtargetset', type: 'nodearray', subtype: 'TargetSet' });
    state.fields.declare({ name: 'unfocusedtargetset', type: 'node', subtype: 'TargetSet' });
  }
}
