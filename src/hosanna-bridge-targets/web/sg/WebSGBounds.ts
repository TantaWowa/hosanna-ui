import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNNode, ISGROSGNode } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';

export function transform(view: WebSGGroup) {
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
function edge(value: number) {
  return Math.abs(value - Math.round(value)) < 0.00001 ? Math.round(value) : value;
}

export function extent(rects: I2DRectangle[], matrix?: DOMMatrix): I2DRectangle {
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

// Rectangles are in design units. A parent can scale or rotate a list
// without changing the list's own parent-space bounds.
export function toAncestor(rect: I2DRectangle, start: ISGNNode | undefined, ancestor?: ISGROSGNode) {
  let current = start;
  let matrix: DOMMatrix | undefined;
  while (current instanceof WebSGGroup && current !== ancestor && current._subType !== 'Scene') {
    const step = transform(current);
    matrix = matrix ? step.multiply(matrix) : step;
    current = current.getParent();
  }
  if (!matrix || (ancestor && current !== ancestor)) return rect;
  return extent([rect], matrix);
}
