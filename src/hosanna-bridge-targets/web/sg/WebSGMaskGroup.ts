import { WebSGGroup } from './WebSGGroup';
import { HOSANNA_DEFAULT_DESIGN_HEIGHT } from '@hs-src/hosanna-bridge-core/api';
import { sgField, sgFieldReadOnly } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNMaskGroup } from '../../common/sg-api';
import { resolveImageUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { resolveShapeStyleSpec } from '@hs-src/hosanna-ui/lib/shapes/ShapeLoader';
import { resolveShapeMaskRadii } from '@hs-src/hosanna-ui/lib/shapes/ShapeMaskResolver';
import { getWebDesignWidthFromGlobalAa, getWebDesignHeightFromGlobalAa } from '../lib/web-design-resolution';

export class WebSGMaskGroup extends WebSGGroup implements ISGNMaskGroup {
  @sgField maskUri: string = '';
  @sgField shapeStyle?: string;
  @sgField maskSize: [number, number] = [0, 0];
  @sgField maskOffset: [number, number] = [0, 0];
  @sgFieldReadOnly maskBitmapHeight: number = 0;
  @sgFieldReadOnly maskBitmapWidth: number = 0;

  protected _style: CSSStyleDeclaration = {} as CSSStyleDeclaration;

  private warnedUnresolvedMaskShape = false;

  constructor() {
    super();
  }

  override get _subType(): string {
    return 'MaskGroup';
  }

  private _maskDimsUri = '';
  private decodedMask = '';

  // Package images have already been decoded by the browser preview. Slice
  // once on source changes, leaving offset animation entirely to CSS. The
  // eight outside regions stretch the nearest row, column or corner pixel
  // as in Roku's MaskGroup and brs-engine's MaskGroup.applyMask.
  setDecodedMask(bitmap?: ImageBitmap): void {
    const layers: string[] = [];
    if (bitmap) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      const slices = (length: number) => [[0, 1], [0, length], [length - 1, 1]];
      for (const [y, h] of slices(bitmap.height)) {
        for (const [x, w] of slices(bitmap.width)) {
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
          layers.push('url(' + canvas.toDataURL() + ')');
        }
      }
    }
    this.maskBitmapWidth = bitmap?.width ?? 0;
    this.maskBitmapHeight = bitmap?.height ?? 0;
    this.decodedMask = layers.join(',');
    this._style.maskImage = this.decodedMask;
    this.render();
  }

  private positionDecodedMask(): void {
    const d = this.getDpiScale();
    // Chromium limits the composited layer to the element even for
    // mask-clip:no-clip. Translated children can extend past the bitmap.
    const designWidth = getWebDesignWidthFromGlobalAa();
    const designHeight = getWebDesignHeightFromGlobalAa();
    this._style.width = designWidth * d + 'px';
    this._style.height = designHeight * d + 'px';
    const [x, y] = this.maskOffset;
    // On the preview's FHD display, Roku scales both explicit and intrinsic
    // bitmap dimensions to the channel resolution. Offsets stay in scene units.
    const maskScale = designHeight / HOSANNA_DEFAULT_DESIGN_HEIGHT;
    const width = (this.maskSize[0] || this.maskBitmapWidth) * maskScale;
    const height = (this.maskSize[1] || this.maskBitmapHeight) * maskScale;
    const regions = (offset: number, size: number, extent: number) =>
      [[offset - extent, extent], [offset, size], [offset + size, extent]];
    const positions: string[] = [];
    const sizes: string[] = [];
    for (const [top, h] of regions(y, height, 2 * designHeight)) {
      for (const [left, w] of regions(x, width, 2 * designWidth)) {
        positions.push(left * d + 'px ' + top * d + 'px');
        sizes.push(w * d + 'px ' + h * d + 'px');
      }
    }
    this._style.maskPosition = positions.join(',');
    this._style.maskSize = sizes.join(',');
    this._style.maskClip = 'no-clip';
    this._style.maskRepeat = 'no-repeat';
  }

  override localBoundingRect() {
    if (this.decodedMask) return { x: 0, y: 0, width: this._width, height: this._height };
    return super.localBoundingRect();
  }

  override render(): void {
    super.render();
    this.setDimensions();
    if (!this.div) {
      return;
    }
    if (this.applyShapeMask()) {
      return;
    }
    this._style.clipPath = '';
    if (this.decodedMask) {
      this.positionDecodedMask();
    } else if (this.maskUri) {
      this.applyMaskViaCss();
    }
  }

  /**
   * Applies shapeStyle as a native clip-path (no rasterization). The clip rect
   * is maskSize (else the element size) at maskOffset; corner radii resolve
   * with the shared shape pipeline math, so 'pill' and oversized radii match
   * the other platforms. Only the shape's geometry is consumed — paint fields
   * never affect mask coverage. Returns false (and warns once) when the key
   * does not resolve, so the bitmap maskUri path can act as the fallback.
   */
  private applyShapeMask(): boolean {
    if (!this.shapeStyle) {
      this.warnedUnresolvedMaskShape = false;
      return false;
    }
    const spec = resolveShapeStyleSpec(this.shapeStyle);
    if (!spec) {
      if (!this.warnedUnresolvedMaskShape) {
        this.warnedUnresolvedMaskShape = true;
        console.warn(`[WebSGMaskGroup] shapeStyle '${this.shapeStyle}' does not resolve to a shape style; falling back to maskUri`);
      }
      return false;
    }
    const maskWidth = this.maskSize[0] > 0 ? this.maskSize[0] : this._width;
    const maskHeight = this.maskSize[1] > 0 ? this.maskSize[1] : this._height;
    const radii = resolveShapeMaskRadii(spec, maskWidth, maskHeight);
    if (!radii) {
      return false;
    }
    const d = this.getDpiScale();
    const [offsetX, offsetY] = this.maskOffset;
    const top = offsetY * d;
    const left = offsetX * d;
    const right = (this._width - (offsetX + maskWidth)) * d;
    const bottom = (this._height - (offsetY + maskHeight)) * d;
    const round = `${radii[0] * d}px ${radii[1] * d}px ${radii[2] * d}px ${radii[3] * d}px`;
    this._style.clipPath = `inset(${top}px ${right}px ${bottom}px ${left}px round ${round})`;
    this._style.maskImage = '';
    return true;
  }

  private applyMaskViaCss(): void {
    const resolvedUri = resolveImageUri(this.maskUri);
    this._style.maskImage = `url(${resolvedUri})`;
    const [maskWidth, maskHeight] = this.maskSize;
    const d = this.getDpiScale();
    // Roku MaskGroup semantics: a maskSize axis of 0 falls back to the mask
    // bitmap's natural size on that axis. 'auto' covers the window until the
    // bitmap dimensions are known.
    const effectiveWidth = maskWidth > 0 ? maskWidth : this.maskBitmapWidth;
    const effectiveHeight = maskHeight > 0 ? maskHeight : this.maskBitmapHeight;
    const cssWidth = effectiveWidth > 0 ? `${effectiveWidth * d}px` : 'auto';
    const cssHeight = effectiveHeight > 0 ? `${effectiveHeight * d}px` : 'auto';
    this._style.maskSize = `${cssWidth} ${cssHeight}`;
    this._style.maskPosition = `${this.maskOffset[0] * d}px ${this.maskOffset[1] * d}px`;
    this._style.maskRepeat = 'no-repeat';
    if (maskWidth <= 0 || maskHeight <= 0) {
      this.loadMaskBitmapDimensions(resolvedUri);
    }
  }

  private loadMaskBitmapDimensions(resolvedUri: string): void {
    if (this._maskDimsUri === resolvedUri) return;
    this._maskDimsUri = resolvedUri;
    const image = new Image();
    image.src = resolvedUri;
    image.onload = () => {
      if (this._maskDimsUri !== resolvedUri) return;
      this.maskBitmapWidth = image.naturalWidth;
      this.maskBitmapHeight = image.naturalHeight;
      this.render();
    };
  }

  private setDimensions(): void {
    // Shape masks have no bitmap; fall back to the node's layout size so the
    // element does not collapse to 0x0 when maskSize is unset.
    const fallbackWidth = this.maskBitmapWidth > 0 ? this.maskBitmapWidth : this.width;
    const fallbackHeight = this.maskBitmapHeight > 0 ? this.maskBitmapHeight : this.height;
    this._width = this.maskSize[0] > 0 ? this.maskSize[0] : fallbackWidth;
    this._height = this.maskSize[1] > 0 ? this.maskSize[1] : fallbackHeight;
    const d = this.getDpiScale();
    this._style.width = `${this._width * d}px`;
    this._style.height = `${this._height * d}px`;
  }

}
