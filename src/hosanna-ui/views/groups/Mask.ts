// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { MaskViewStruct, Mask } from '@hs-generated/hosanna-ui/views/groups/Mask-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { MaskState } from '@hs-generated/hosanna-ui/views/groups/Mask-generated-struct';
export { MaskViewStruct, Mask };

import { aggregateView, state } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ISGNMaskGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { resolveCompiledShape } from '@hs-src/hosanna-ui/lib/shapes/ShapeLoader';
import { CompiledShapeRoku } from '@hs-src/hosanna-ui/lib/shapes/ShapeTypes';

/**
 * MaskView is a composite view that applies a mask to its child views.
 *
 * @remarks
 * - Supports configurable mask offset, size, and URI.
 * - Handles layout and measurement of children.
 *
 * @example
 * Mask([
 *   Image({
 *     id: 'poster1',
 *     visible: this.isPoster1Visible,
 *     failedBitmapUri: this.backgroundUri,
 *     onLoadStatusChange: (event) =>
 *       this.onPosterLoadStatusChange(event.status as SGImageLoadStatus, event.view.id),
 *   }),
 *   Image({
 *     id: 'poster2',
 *     failedBitmapUri: this.backgroundUri,
 *     visible: this.isPoster2Visible,
 *     onLoadStatusChange: (event) =>
 *       this.onPosterLoadStatusChange(event.status as SGImageLoadStatus, event.view.id),
 *   }),
 * ])
 *   .maskUri(this.maskUri)
 *   .maskSize([this.imageWidth, this.imageHeight])
 *   .scale(this.maskScale)
 *   .clippingRect(this.maskClippingRect)
 */
@aggregateView('Mask')
export class MaskView<T extends MaskState = MaskState, R extends ISGNMaskGroup = ISGNMaskGroup> extends BaseView<T, R> {
  @state maskOffset?: [number, number];
  /**
   * Shape style key (theme.shapes entry) used as the mask source. The style
   * must declare `mask: true` (and a reference width/height): on Roku its
   * launch-compiled flat mask image is assigned to `maskUri` and scaled to
   * the mask rect by `maskSize`; other platforms draw the style's geometry
   * natively at any size. Takes precedence over a declared maskUri, which
   * stays as the fallback when the key does not resolve.
   */
  @state shapeStyle?: string;
  /** The [width, height] size for the mask image. */
  @state maskSize?: [number, number];
  /** The URI for the mask image. */
  @state maskUri?: string;

  /** Indicates this is not a composite view. */
  compositeView = false;
  /** The Hosanna device instance, used for device-specific properties. */
  @inject({ eager: true }) hosannaDevice!: IHosannaDevice;
  /** The mask scale factor based on the device's resolution. */
  private maskScale = this.hosannaDevice.resolutionInfo.scale;
  /** The platform type, used for specific rendering logic. */
  private platform = AppUtils.getPlatform();
  private warnedUnresolvedShapeStyle = false;

  protected override createRenderer(): R {
    return this.reserveRenderer('MaskGroup') as R;
  }

  // This method was taken from the GroupView class
  override render(changes: Partial<T>): void {
    if (this.renderer) {
      if (this.visible) {
        this.renderer.visible = true;
        if (this.platform === 'roku' && changes.maskSize !== undefined) {
          changes.maskSize = [changes.maskSize[0] * this.maskScale, changes.maskSize[1] * this.maskScale];
        }
        if (this.platform === 'roku' && ('shapeStyle' in changes || (this.shapeStyle !== undefined && this.shapeStyle !== '' && 'maskUri' in changes))) {
          // The native SG MaskGroup has no shapeStyle field: swizzle it to
          // the style's launch-compiled flat mask image. shapeStyle wins
          // over a declared maskUri, which stays as the fallback.
          delete changes.shapeStyle;
          const resolvedUri = this.resolveShapeStyleUri();
          if (resolvedUri !== undefined) {
            changes.maskUri = resolvedUri as T['maskUri'];
          }
        }
        super.render(changes);
        if (this.platform === 'roku') {
          this.applyDefaultRokuMaskSize();
        }
      } else {
        this.renderer.visible = false;
      }
    }
  }

  /**
   * Roku: the compiled flat mask image uri for `shapeStyle`
   * (theme.compiledShapes[key].maskUri, pre-rendered at launch — see
   * ShapeLoader/CompileShapes), or the declared maskUri when the key is
   * cleared/unresolved or the style is not a mask source.
   */
  private resolveShapeStyleUri(): string | undefined {
    if (!this.shapeStyle) {
      return this.maskUri !== undefined ? this.maskUri : '';
    }
    const compiled = resolveCompiledShape(this.shapeStyle) as CompiledShapeRoku | undefined;
    if (!compiled || typeof compiled.uri !== 'string') {
      if (!this.warnedUnresolvedShapeStyle) {
        this.warnedUnresolvedShapeStyle = true;
        console.warn(`[MaskView] No compiled shape for '${this.shapeStyle}' - was loadShapes() run?`);
      }
      return undefined;
    }
    if (typeof compiled.maskUri !== 'string') {
      if (!this.warnedUnresolvedShapeStyle) {
        this.warnedUnresolvedShapeStyle = true;
        console.warn(`[MaskView] shape style '${this.shapeStyle}' has no compiled mask image - declare mask: true (and width/height) on theme.shapes.${this.shapeStyle}`);
      }
      return undefined;
    }
    return compiled.maskUri;
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    super.layoutAt(x, y, parentWidth, parentHeight);
    if (this.platform === 'roku') {
      this.applyDefaultRokuMaskSize();
    }
  }

  /**
   * Roku parity default: native platforms fall back to the view rect when
   * no maskSize is declared, but the SG MaskGroup falls back to the mask
   * bitmap's own size — for a shapeStyle mask that is the style's reference
   * size, not the view. Mirror the native fallback by sizing the mask to
   * the laid-out view rect (maskSize scaling is exactly what makes the
   * launch-compiled full-size mask image fit any rect). A declared maskSize
   * always wins.
   */
  private applyDefaultRokuMaskSize(): void {
    if (this.maskSize !== undefined || this.shapeStyle === undefined || this.shapeStyle === '' || !this.renderer) {
      return;
    }
    const width = this.calculatedWidth || this.width;
    const height = this.calculatedHeight || this.height;
    if (width > 0 && height > 0) {
      this.renderer.maskSize = [width * this.maskScale, height * this.maskScale];
    }
  }

  /**
   * Measures the mask group and its children, updating layout properties.
   */
  override measure() {
    if (this.height !== 0 && this.width !== 0) {
      this.calculatedWidth = this.width;
      this.calculatedHeight = this.height;
      return;
    }

    let w = this.width;
    let h = this.height;

    for (const child of this.children.filter((v) => v.includeInLayout)) {
      if (child.calculatedWidth + child.translation[0] > w) {
        w = child.calculatedWidth + child.translation[0];
      }
      if (child.calculatedHeight + child.translation[1] > h) {
        h = child.calculatedHeight + child.translation[1];
      }
    }
    if (this.width !== 0) {
      this.calculatedWidth = this.width;
    } else {
      this.calculatedWidth = w;
    }
    if (this.height !== 0) {
      this.calculatedHeight = this.height;
    } else {
      this.calculatedHeight = h;
    }
  }
}