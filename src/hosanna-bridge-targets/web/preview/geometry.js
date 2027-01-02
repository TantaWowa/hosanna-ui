import { WebSGCollection } from '../sg/WebSGCollection';
import { toAncestor } from '../sg/WebSGBounds';
import { bounds } from '../sg/WebSGNodeBounds';
import { setType } from './valueTypes.js';

export function rectMethods(state, nodes) {
  const { view } = state;
  const collection = view instanceof WebSGCollection;
  function relative(part, ancestor, scene = false) {
    const sub = part !== undefined;
    const target = nodes.get(scene ? state.top.getscene() : ancestor)?.view;
    let rect;
    if (scene && !sub && state.rowItem && state.parent) {
      const item = state.rowItem;
      const { local, ...frame } = state.parent.view.itemFrame(item.row, item.column);
      if (local) return frame;
      rect = frame;
    } else if (collection) {
      if (scene) return sub ? view.sceneSubBoundingRect(part, target) : view.sceneBoundingRect(target);
      return sub ? view.ancestorSubBoundingRect(part, target) : view.ancestorBoundingRect(target);
    } else rect = sub ? view.subBoundingRect(part) : bounds(view);
    if (!scene && (!target || target === view)) return rect;
    // Subparts start in the node's space, whole nodes in their parent's.
    return toAncestor(rect, sub ? view : state.parent?.view, target);
  }

  // The Ultra reports Float members for collection bounds even when
  // the coordinates happen to be whole numbers.
  function result(rect) {
    if (collection) for (const key of Object.keys(rect)) setType(rect, key, 'Float');
    return rect;
  }
  return {
    boundingrect: () => result(bounds(view)),
    localboundingrect: () => result(bounds(view, true)),
    sceneboundingrect: () => result(relative(undefined, undefined, true)),
    ancestorboundingrect: ancestor => result(relative(undefined, ancestor)),
    subboundingrect: part => result(view.subBoundingRect(part)),
    localsubboundingrect: part => result(view.localSubBoundingRect(part)),
    scenesubboundingrect: part => result(relative(part, undefined, true)),
    ancestorsubboundingrect: (part, ancestor) => result(relative(part, ancestor)),
  };
}
