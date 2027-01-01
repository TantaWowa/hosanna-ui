import { WebSGCollection } from '../sg/WebSGCollection';
import { WebSGLabel } from '../sg/WebSGLabel';

function transform(view) {
  const [x, y] = view.translation;
  const [cx, cy] = view.scaleRotateCenter;
  return new DOMMatrix()
    .translate(x + cx, y + cy)
    .rotate((-view.rotation * 180) / Math.PI)
    .scale(...view.scale)
    .translate(-cx, -cy);
}

// A BrightScript rotation is a single-precision angle. Preserve the exact
// edges of a quarter turn without rounding fractional layout coordinates.
function edge(value) {
  return Math.abs(value - Math.round(value)) < 0.00001 ? Math.round(value) : value;
}

function extent(rects, matrix) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const rect of rects) {
    for (const x of [rect.x, rect.x + rect.width]) {
      for (const y of [rect.y, rect.y + rect.height]) {
        const point = matrix ? matrix.transformPoint({ x, y }) : { x, y };
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
        bottom = Math.max(bottom, point.y);
      }
    }
  }
  return { x: edge(left), y: edge(top), width: edge(right - left), height: edge(bottom - top) };
}

// Group children can overflow. Collection cells are an implementation
// detail, and the grid's own extent already includes the reported outset.
export function bounds(view, local = false) {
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
  if (!(view instanceof WebSGCollection)) {
    for (const child of view.children) {
      if (child.div && child.visible) rects.push(bounds(child));
    }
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
