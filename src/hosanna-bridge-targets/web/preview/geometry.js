// Measure in the node's coordinate space, independent of the browser viewport.
// A Group often has no size of its own and its children can overflow a parent.
export function bounds(view, local = false) {
  const own = view.localBoundingRect();
  const rects = own.width || own.height ? [own] : [];
  for (const child of view.children) {
    if (child.div && child.visible) rects.push(bounds(child));
  }
  const [x, y] = view.translation;
  const [cx, cy] = view.scaleRotateCenter;
  const transform = local
    ? new DOMMatrix()
    : new DOMMatrix()
        .translate(x + cx, y + cy)
        .rotate((-view.rotation * 180) / Math.PI)
        .scale(...view.scale)
        .translate(-cx, -cy);
  if (!rects.length) return own;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const rect of rects) {
    for (const x of [rect.x, rect.x + rect.width]) {
      for (const y of [rect.y, rect.y + rect.height]) {
        const point = transform.transformPoint({ x, y });
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
        bottom = Math.max(bottom, point.y);
      }
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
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
    const offset = (size - box[cross]) * factor;
    child.translation = horizontal ? [position, offset] : [offset, position];
    position +=
      (horizontal ? box.width : box.height) + (group.itemSpacings[i] ?? group.itemSpacings.at(-1) ?? 0);
  }
}
