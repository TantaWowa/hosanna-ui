import { WebSGCollection } from '../sg/WebSGCollection';
import { WebSGLabel } from '../sg/WebSGLabel';
import { extent, toAncestor, transform } from '../sg/WebSGBounds';
import { setType } from './valueTypes.js';

// Group children can overflow. Collection cells are an implementation
// detail, and the grid's own extent already includes the reported outset.
export function bounds(view, local = false) {
  if (view instanceof WebSGCollection) return local ? view.localBoundingRect() : view.boundingRect();
  const own = view.localBoundingRect();
  // A component can measure its label in init or onChange before appendChild.
  // Detached elements have zero client dimensions. Measure the rendered
  // text and styles without moving the actual node or its children.
  if (view instanceof WebSGLabel && view.div && !view.div.isConnected) {
    const label = view.div.cloneNode(false);
    label.textContent = view.div.textContent;
    label.style.visibility = 'hidden';
    document.body.appendChild(label);
    own.width = label.clientWidth;
    own.height = label.clientHeight;
    label.remove();
  }
  const rects = own.width || own.height ? [own] : [];
  for (const child of view.children) {
    if (!child.div || !child.visible) continue;
    const childBounds = bounds(child);
    if (child instanceof WebSGCollection && !childBounds.width && !childBounds.height) continue;
    rects.push(childBounds);
  }
  // An empty label has no ink, but its zero-size box still has a
  // parent-space origin. A local query keeps the untransformed origin.
  if (!rects.length && view instanceof WebSGLabel && !local) return extent([own], transform(view));
  if (!rects.length) return own;
  return extent(rects, local ? undefined : transform(view));
}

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

export function layout(group) {
  const horizontal = group.layoutDirection.toLowerCase().startsWith('horiz');
  const items = group.children.filter(child => child.div && child.visible);
  const boxes = items.map(child => bounds(child, true));
  const cross = horizontal ? 'height' : 'width';
  const align = horizontal ? group.vertAlignment : group.horizAlignment;
  const size = Math.max(0, ...boxes.map(box => box[cross]));
  const factor = align === 'center' ? 0.5 : ['right', 'bottom'].includes(align) ? 1 : 0;
  let position = 0;
  for (const [i, child] of items.entries()) {
    const box = boxes[i];
    const origin = horizontal ? box.y : box.x;
    // Leading alignment cancels the child's own origin. Preserve a
    // signed zero when moving a node, and leave unchanged nodes alone.
    const offset = factor ? (size - box[cross]) * factor - origin : -origin;
    const x = horizontal ? position - box.x : offset;
    const y = horizontal ? offset : position - box.y;
    const [left, top] = child.translation;
    if (left !== x || top !== y) child.translation = [x, y];
    position += (horizontal ? box.width : box.height) + (group.itemSpacings[i] ?? group.itemSpacings.at(-1) ?? 0);
  }
}
