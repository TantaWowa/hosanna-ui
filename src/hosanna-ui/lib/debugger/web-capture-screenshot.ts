// hs:exclude-from-platform roku
/**
 * Web-only: rasterize a DOM subtree to a PNG data URL for CaptureScreenshot (remote debug / MCP).
 * Uses SVG foreignObject (no extra npm deps). May fail on tainted canvases if cross-origin images lack CORS.
 *
 * The Hosanna web scene root is typically 1920×1080 with overflow:hidden. Horizontal carousels and
 * vertical ScrollViews keep scroll overflow on descendants — offsetWidth/offsetHeight on the root
 * stay 1920×1080, so a naive capture clips "You may also like" tiles and similar content. We walk
 * the subtree for max scroll/offset sizes (capped) so the bitmap includes full scrollable content.
 */
const MAX_CAPTURE_DIMENSION = 8192;

function maxSubtreeContentSize(root: HTMLElement): { w: number; h: number } {
  let maxW = 0;
  let maxH = 0;
  const stack: Element[] = [root];
  while (stack.length > 0) {
    const el = stack.pop()!;
    if (el instanceof HTMLElement) {
      const sw = el.scrollWidth;
      const sh = el.scrollHeight;
      const ow = el.offsetWidth;
      const oh = el.offsetHeight;
      maxW = Math.max(maxW, sw, ow);
      maxH = Math.max(maxH, sh, oh);
    }
    for (let i = 0; i < el.children.length; i++) {
      const childEl = el.children.item(i);
      if (childEl) {
        stack.push(childEl);
      }
    }
  }
  return {
    w: Math.min(MAX_CAPTURE_DIMENSION, Math.max(1, Math.floor(maxW))),
    h: Math.min(MAX_CAPTURE_DIMENSION, Math.max(1, Math.floor(maxH))),
  };
}

export function captureDomElementToPngDataUrl(root: HTMLElement): Promise<string> {
  const fromRoot = {
    w: Math.max(1, Math.floor(Math.max(root.scrollWidth, root.offsetWidth, root.clientWidth))),
    h: Math.max(1, Math.floor(Math.max(root.scrollHeight, root.offsetHeight, root.clientHeight))),
  };
  const fromTree = maxSubtreeContentSize(root);
  const w = Math.max(fromRoot.w, fromTree.w);
  const h = Math.max(fromRoot.h, fromTree.h);

  const clone = root.cloneNode(true) as HTMLElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  clone.style.width = `${w}px`;
  clone.style.height = `${h}px`;
  clone.style.minWidth = `${w}px`;
  clone.style.minHeight = `${h}px`;
  clone.style.overflow = 'visible';
  clone.style.boxSizing = 'border-box';

  const serialized = new XMLSerializer().serializeToString(clone);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<foreignObject width="100%" height="100%">${serialized}</foreignObject>
</svg>`;

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = (): void => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    };
    img.onerror = (): void => {
      reject(new Error('Failed to rasterize scene (SVG foreignObject load error)'));
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
  });
}
