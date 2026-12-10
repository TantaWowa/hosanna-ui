import { normalizeCornerRadius, scaleCornerRadii } from './ShapePatchResolver';
import { ShapeSpec } from './ShapeTypes';

/**
 * Resolves a mask shape's corner radii in design points against the mask
 * rect, with the same normalization/clamping as every other shape consumer
 * ('pill', per-corner arrays, oversized radii) for the browser clip path.
 *
 * Masks are entirely JSON-driven: the rect comes from the shape style's
 * reference width/height, and on Roku the bitmap itself is generated at
 * launch by the CompileShapes pass (see ShapeLoader) — there is no dynamic
 * mask generation.
 */
export function resolveShapeMaskRadii(
  spec: Partial<ShapeSpec>,
  width: number,
  height: number,
): [number, number, number, number] | undefined {
  if (!(width > 0) || !(height > 0)) {
    return undefined;
  }
  return scaleCornerRadii(normalizeCornerRadius(spec.cornerRadius, width, height), width, height);
}
