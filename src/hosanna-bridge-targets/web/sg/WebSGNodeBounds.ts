import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { extent, transform } from './WebSGBounds';
import { WebSGAnimatedImage } from './WebSGAnimatedImage';
import { WebSGCollection } from './WebSGCollection';
import { WebSGGroup } from './WebSGGroup';
import { WebSGLabel } from './WebSGLabel';

// Group children can overflow. Collection cells are an implementation
// detail, and the grid's own extent already includes the reported outset.
export function bounds(view: WebSGGroup, local = false): I2DRectangle {
  if (view instanceof WebSGCollection) return local ? view.localBoundingRect() : view.boundingRect();
  const own = view.localBoundingRect();
  // A component can measure its label in init or onChange before appendChild.
  // Detached elements have zero client dimensions. Measure the rendered
  // text and styles without moving the actual node or its children.
  if (view instanceof WebSGLabel && view.div && !view.div.isConnected) {
    const label = view.div.cloneNode(false) as HTMLDivElement;
    label.textContent = view.div.textContent;
    label.style.visibility = 'hidden';
    document.body.appendChild(label);
    own.width = label.clientWidth;
    own.height = label.clientHeight;
    label.remove();
  }
  const rects = own.width || own.height ? [own] : [];
  for (const child of view.children) {
    if (!(child instanceof WebSGGroup) || !child.div || !child.visible) continue;
    const childBounds = bounds(child);
    if (child instanceof WebSGCollection && !childBounds.width && !childBounds.height) continue;
    rects.push(childBounds);
  }
  // An empty image or label has no ink, but its zero-size box still has a
  // parent-space origin. A local query keeps the untransformed origin.
  if (!rects.length && (view instanceof WebSGLabel || view instanceof WebSGAnimatedImage) && !local) return extent([own], transform(view));
  if (!rects.length) return own;
  return extent(rects, local ? undefined : transform(view));
}
