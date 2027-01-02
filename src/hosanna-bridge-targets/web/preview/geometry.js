import { WebSGCollection } from '../sg/WebSGCollection';
import { WebSGLabel } from '../sg/WebSGLabel';
import { extent, transform } from '../sg/WebSGBounds';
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

// Subparts start in the grid's space, whole nodes in their parent's.
// Apply each intervening transform exactly once, stopping before ancestor.
export function rectMethods(state, nodes) {
  const { view } = state;
  if (view instanceof WebSGCollection) {
    const owner = handle => nodes.get(handle)?.view;
    const scene = () => owner(state.top.getscene());
    // The numeric values stay in the virtual node. BrightScript sees
    // Float members even when the coordinates happen to be whole numbers.
    const rect = value => {
      for (const key of Object.keys(value)) setType(value, key, 'Float');
      return value;
    };
    return {
      boundingrect: () => rect(view.boundingRect()),
      localboundingrect: () => rect(view.localBoundingRect()),
      sceneboundingrect: () => rect(view.sceneBoundingRect(scene())),
      ancestorboundingrect: ancestor => rect(view.ancestorBoundingRect(owner(ancestor))),
      subboundingrect: part => rect(view.subBoundingRect(part)),
      localsubboundingrect: part => rect(view.localSubBoundingRect(part)),
      scenesubboundingrect: part => rect(view.sceneSubBoundingRect(part, scene())),
      ancestorsubboundingrect: (part, ancestor) => rect(view.ancestorSubBoundingRect(part, owner(ancestor))),
    };
  }
  function relative(part, ancestor, scene = false) {
    const sub = part !== undefined;
    let rect;
    if (scene && !sub && state.rowItem && state.parent) {
      const item = state.rowItem;
      const { local, ...frame } = state.parent.view.itemFrame(item.row, item.column);
      if (local) return frame;
      rect = frame;
    } else rect = sub ? view.subBoundingRect(part) : bounds(view);
    let current = sub ? state : state.parent;
    const target = nodes.get(ancestor);
    if (!scene && (!target || target === state)) return rect;
    let matrix;
    while (current && (scene ? !current.isScene : current !== target)) {
      const step = transform(current.view);
      matrix = matrix ? step.multiply(matrix) : step;
      current = current.parent;
    }
    if (!matrix || (!scene && !current)) return rect;
    return extent([rect], matrix);
  }
  return {
    boundingrect: () => bounds(view),
    localboundingrect: () => bounds(view, true),
    sceneboundingrect: () => relative(undefined, undefined, true),
    ancestorboundingrect: ancestor => relative(undefined, ancestor),
    subboundingrect: part => view.subBoundingRect(part),
    localsubboundingrect: part => view.localSubBoundingRect(part),
    scenesubboundingrect: part => relative(part, undefined, true),
    ancestorsubboundingrect: (part, ancestor) => relative(part, ancestor),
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
