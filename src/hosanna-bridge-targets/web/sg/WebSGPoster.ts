/* eslint-disable @typescript-eslint/no-explicit-any */
import { sgField, sgFieldReadOnly } from '@hs-src/hosanna-bridge-lib/decorators';
import { I2DRectangle, IMargins } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNEffect, ISGNNode, ISGNPoster, SGImageLoadDisplayMode, SGImageLoadStatus } from '../../common/sg-api';
import { DebugErrorFieldOwner } from '../../common/debug/debug-utils-api';
import { modifyImageByBlendColor, parseNinePatch } from '../utils/imageManipulationUtils';
import { updateOpacity, WebSGGroup } from './WebSGGroup';
import { extent, transform } from './WebSGBounds';
import { WebSGEffect } from './WebSGEffect';
import { effectColor, effectGradient, effectRadii } from './posterEffectStyles';
import { isLocalUri, isNinePatch, resolveImageUri } from '@hs-src/hosanna-ui/lib/image-utils';

interface IImageStrategy {
  loadImageAsynchronously: () => Promise<void>;
  loadImageSynchronously: () => void;
  setDimensions: () => void;
  setRotationAndScale: () => void;
}

const bitmapStyleFields = [
  'backgroundImage', 'backgroundPosition', 'backgroundRepeat', 'backgroundSize',
  'borderImageSource', 'borderImageSlice', 'borderImageWidth',
] as const;

/**
 * The `WebSGPoster` class extends `WebSGGroup` and implements the `ISGNPoster` interface.
 * It is responsible for rendering a poster with various properties and methods to handle
 * image loading, scaling, and positioning, including support for nine-patch images.
 *
 * @class
 * @extends WebSGGroup
 * @implements ISGNPoster
 *
 * @property {string} audioGuideText - Text exposed to web accessibility APIs.
 * @property {number} bitmapHeight - Read-only property for the bitmap height.
 * @property {IMargins} bitmapMargins - Read-only property for the bitmap margins.
 * @property {number} bitmapWidth - Read-only property for the bitmap width.
 * @property {string} blendColor - Color used for blending.
 * @property {number} failedBitmapOpacity - Opacity for the failed bitmap.
 * @property {string} failedBitmapUri - URI for the failed bitmap.
 * @property {number} height - Height of the poster.
 * @property {SGImageLoadDisplayMode} loadDisplayMode - Display mode for image loading.
 * @property {number} loadHeight - Height to load the image.
 * @property {number} loadingBitmapOpacity - Opacity for the loading bitmap.
 * @property {string} loadingBitmapUri - URI for the loading bitmap.
 * @property {SGImageLoadStatus} loadStatus - Read-only property for the load status.
 * @property {boolean} loadSync - Flag to indicate synchronous loading.
 * @property {number} loadWidth - Width to load the image.
 * @property {string} uri - URI of the image to load.
 * @property {number} width - Width of the poster.
 *
 * @method render - Renders the poster.
 * @method setDimensions - Sets the dimensions of the poster.
 * @method isLocalUri - Checks if the URI is local.
 * @method loadImage - Loads the image synchronously.
 * @method loadImageAsynchronously - Loads the image asynchronously.
 * @method loadImageOnPromise - Loads the image and returns a promise.
 * @method onImageLoadSuccess - Handles successful image load.
 * @method onImageLoadError - Handles image load error.
 * @method getBackgroundSize - Gets the background size for the image.
 * @method setLoadStatus - Sets the load status.
 * @method style - Gets the style of the poster.
 * @method setNinePatchMargins - Sets the margins for nine-patch images.
 * @method applyBlendColor - Applies the blend color to the poster.
 * @method getImageStrategy - Determines the image strategy based on the image type.
 * @method isNinePatch - Checks if the image is a nine-patch image.
 * @method setBitmapMargins - Sets the bitmap margins.
 * @method setRotationAndScaleNonNP - Sets rotation and scale for non-nine-patch images.
 * @method setDimensionsNonNP - Sets dimensions for non-nine-patch images.
 * @method loadImageSynchronouslyNonNP - Loads non-nine-patch images synchronously.
 * @method loadImageAsynchronouslyNonNP - Loads non-nine-patch images asynchronously.
 * @method loadImageOnPromiseNonNP - Loads non-nine-patch images and returns a promise.
 * @method onImageLoadSuccessNonNP - Handles successful non-nine-patch image load.
 * @method onImageLoadErrorNonNP - Handles non-nine-patch image load error.
 * @method setRotationAndScaleNP - Sets rotation and scale for nine-patch images.
 * @method setDimensionsNP - Sets dimensions for nine-patch images.
 * @method loadImageSynchronouslyNP - Loads nine-patch images synchronously.
 * @method loadImageAsynchronouslyNP - Loads nine-patch images asynchronously.
 * @method loadImageOnPromiseNP - Loads nine-patch images and returns a promise.
 * @method parseNinePatch - Parses nine-patch images.
 * @method getCroppedImageUrl - Gets the cropped image URL for nine-patch images.
 */
export class WebSGPoster extends WebSGGroup implements ISGNPoster {
  @sgField audioGuideText = '';
  @sgFieldReadOnly bitmapHeight = 0;
  @sgFieldReadOnly bitmapMargins: IMargins = {
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  };
  @sgFieldReadOnly bitmapWidth = 0;
  @sgField blendColor = '#ffffff';
  @sgField failedBitmapOpacity = 0;
  @sgField failedBitmapUri = '';
  @sgField height = 0;
  @sgField loadDisplayMode = SGImageLoadDisplayMode.NoScale;
  @sgField loadHeight = 0;
  @sgField loadingBitmapOpacity = 0;
  @sgField loadingBitmapUri = '';
  @sgFieldReadOnly loadStatus = SGImageLoadStatus.None;
  @sgField loadSync = false;
  @sgField loadWidth = 0;
  @sgField effect: ISGNEffect | undefined = undefined;
  @sgField shaderCompatible = false;
  @sgField uri = '';
  @sgField width = 0;

  private effectSourceUri = '';
  private bitmapShaderCompatible = false;
  private observedEffect: WebSGEffect | undefined;
  private removeEffectObserver: (() => void) | undefined;
  private effectContent: HTMLDivElement | undefined;
  private effectGradientLayer: HTMLDivElement | undefined;
  private effectBorder: HTMLDivElement | undefined;

  private _height = 0;
  private _width = 0;
  private imageStrategyNonNP: IImageStrategy = {
    loadImageAsynchronously: this.loadImageAsynchronouslyNonNP.bind(this),
    loadImageSynchronously: this.loadImageSynchronouslyNonNP.bind(this),
    setDimensions: this.setDimensionsNonNP.bind(this),
    setRotationAndScale: this.setRotationAndScaleNonNP.bind(this),
  };
  private imageStrategyNP: IImageStrategy = {
    loadImageAsynchronously: this.loadImageAsynchronouslyNP.bind(this),
    loadImageSynchronously: this.loadImageSynchronouslyNP.bind(this),
    setDimensions: this.setDimensionsNP.bind(this),
    setRotationAndScale: this.setRotationAndScaleNP.bind(this),
  };
  private imageStrategy = this.imageStrategyNonNP;
  private childrenDiv: HTMLDivElement | null = null;
  private _uri = '';
  private isNinePatch = false;
  private resolvedNinePatch?: string;
  private _loadingUri = ''; // Track URI used to start current load to detect changes
  private _loadingSourceUri = ''; // Track logical URI, since tmp:/ can resolve to a fresh blob: URL each time
  private _lastRenderedUri = ''; // Track last successfully rendered URI
  private _lastRenderedBlendColor = '#ffffff';
  private _lastRenderedNinePatch = false;
  private _lastRenderedLoadSync = false;
  private _lastRenderedBackgroundImage = '';
  private _lastAppliedStatusImageKey = '';
  private _contentDirty = true; // Force content render on first mount

  override get _subType(): string {
    return 'Poster';
  }

  protected override prepareRenderAfterFieldChange(fieldName?: string): void {
    super.prepareRenderAfterFieldChange(fieldName);
    // The decoder capability belongs to the requested bitmap. A later flag
    // change must not retroactively enable effects, even before mounting.
    if (fieldName === 'uri' && this.uri !== this.effectSourceUri) {
      this.effectSourceUri = this.uri;
      this.bitmapShaderCompatible = this.shaderCompatible;
    }
  }

  override unmount(): void {
    this.removeEffectObserver?.();
    this.removeEffectObserver = undefined;
    this.observedEffect = undefined;
    this.effectContent = undefined;
    this.effectGradientLayer = undefined;
    this.effectBorder = undefined;
    this.childrenDiv = null;
    this._contentDirty = true;
    super.unmount();
  }

  private get imageStyle(): CSSStyleDeclaration {
    return this.effectContent?.style ?? this._style;
  }

  private moveBitmapStyles(from: CSSStyleDeclaration, to: CSSStyleDeclaration): void {
    for (const field of bitmapStyleFields) {
      to[field] = from[field];
      from[field] = '';
    }
  }

  private ensureBitmapLayer(): HTMLDivElement {
    if (!this.effectContent) {
      this.effectContent = document.createElement('div');
      this.effectContent.setAttribute('aria-hidden', 'true');
      Object.assign(this.effectContent.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
      this.moveBitmapStyles(this._style, this.effectContent.style);
      this.div!.insertBefore(this.effectContent, this.div!.firstChild);
    }
    return this.effectContent;
  }

  private removeBitmapLayer(): void {
    if (!this.effectContent) return;
    this.moveBitmapStyles(this.effectContent.style, this._style);
    this.effectContent.remove();
    this.effectBorder?.remove();
    this.effectContent = undefined;
    this.effectGradientLayer = undefined;
    this.effectBorder = undefined;
    this.updateChildrenContainer();
  }

  override removeChild(child: ISGNNode): boolean {
    const removed = super.removeChild(child);
    // Reuse the layer through fades, but return an empty Poster to its
    // single-element path. Effects still need their own bitmap surface.
    if (removed && !this.children.length && this.effectContent && !this.effectBorder) {
      this.removeBitmapLayer();
      this[updateOpacity]();
    }
    return removed;
  }

  protected override paintOpacity(value: number, inherited: number): number {
    // A loading/failed bitmap replaces the Poster's own draw opacity only.
    const bitmap = this.getRenderedOpacity() * inherited;
    const separate = this.children.length > 0;
    if (separate && bitmap !== 1 && !this.effectContent && this.div) {
      this.ensureBitmapLayer();
      this.updateChildrenContainer();
    }
    this.setStyleValue('opacity', separate ? '1' : String(bitmap));
    if (this.effectContent) {
      const opacity = separate ? String(bitmap) : '1';
      this.effectContent.style.opacity = opacity;
      if (this.effectBorder) this.effectBorder.style.opacity = opacity;
    }
    return separate ? value : 1;
  }

  private updateEffectBinding(): void {
    const effect = this.bitmapShaderCompatible && this.uri && this.effect instanceof WebSGEffect && this.effect.supported
      ? this.effect : undefined;
    if (effect === this.observedEffect) return;
    this.removeEffectObserver?.();
    this.removeEffectObserver = undefined;
    this.observedEffect = effect;
    if (effect && this.div) {
      this.removeEffectObserver = effect.addOnChangeCallback(() => this.render());
      if (!this.effectBorder) {
        const content = this.ensureBitmapLayer();
        content.dataset.posterEffect = 'content';
        this.effectGradientLayer = document.createElement('div');
        Object.assign(this.effectGradientLayer.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
        content.appendChild(this.effectGradientLayer);
        this.effectBorder = document.createElement('div');
        this.effectBorder.dataset.posterEffect = 'border';
        this.effectBorder.setAttribute('aria-hidden', 'true');
        Object.assign(this.effectBorder.style, {
          position: 'absolute', pointerEvents: 'none', boxSizing: 'border-box',
          maskImage: 'linear-gradient(#fff 0 0), linear-gradient(#fff 0 0)',
          maskClip: 'content-box, border-box', maskComposite: 'exclude',
        });
        this.div.insertBefore(this.effectBorder, content.nextSibling);
      }
      this.updateChildrenContainer();
    } else {
      this.removeBitmapLayer();
    }
  }

  private renderEffect(): void {
    const effect = this.observedEffect;
    if (!effect || !this.effectContent || !this.effectBorder || !this.effectGradientLayer) return;
    const dpi = this.getDpiScale();
    // Nine-patches bake scale into their dimensions to preserve bitmap caps;
    // their separate Effect geometry still follows the node's scale.
    const scaleX = this.isNinePatch ? this.scale[0] : 1;
    const scaleY = this.isNinePatch ? this.scale[1] : 1;
    const dpiX = dpi * scaleX;
    const dpiY = dpi * scaleY;
    const radius = effectRadii(effect, dpiX, 0, dpiY);
    // Isolate bitmap clipping from Poster children. This also clips nine-patch
    // border images, which CSS border-radius alone does not clip.
    this.effectContent.style.clipPath = `inset(0 round ${radius})`;
    const gradient = effectGradient(effect, this._width, this._height, dpi, scaleX, scaleY);
    this.effectGradientLayer.style.backgroundImage = effect.gradientFillContent ? gradient : 'none';
    const width = Math.max(0, effect.borderWidth);
    const outset = effect.borderPadding + width;
    const border = this.effectBorder.style;
    border.display = width > 0 ? 'block' : 'none';
    border.inset = dpiX === dpiY ? `${-outset * dpiX}px` : `${-outset * dpiY}px ${-outset * dpiX}px`;
    border.padding = dpiX === dpiY ? `${width * dpiX}px` : `${width * dpiY}px ${width * dpiX}px`;
    border.borderRadius = effectRadii(effect, dpiX, outset, dpiY);
    border.backgroundColor = effect.gradientFillBorder && gradient !== 'none' ? 'transparent' : effectColor(effect.borderColor);
    border.backgroundImage = effect.gradientFillBorder ? gradient : 'none';
  }

  // Package blobs have no filename. Retain the image kind for this URL only.
  setResolvedUri(source: string, url: string): void {
    this.resolvedNinePatch = url && isNinePatch(source) ? url : undefined;
    this.uri = url;
  }

  override localBoundingRect() {
    if (!this.isNinePatch) return super.localBoundingRect();
    // The nine-patch element is already scaled to preserve its fixed caps.
    return { x: 0, y: 0, width: this.patchWidth, height: this.patchHeight };
  }

  override boundingRect(): I2DRectangle {
    // A parent's rotation and scale cannot be undone from a screen-space
    // bounding box. Transform the unscaled local box directly into its parent.
    return extent([this.localBoundingRect()], transform(this));
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }

    this.updateEffectBinding();

    // Detect if content-related fields changed since last render
    const resolvedUri = resolveImageUri(this.uri);
    const ninePatch = (this.resolvedNinePatch !== undefined && this.uri === this.resolvedNinePatch) ||
      isNinePatch(this.uri) || isNinePatch(resolvedUri);
    const contentChanged = this._contentDirty ||
      resolvedUri !== this._lastRenderedUri ||
      this.blendColor !== this._lastRenderedBlendColor ||
      ninePatch !== this._lastRenderedNinePatch ||
      this.loadSync !== this._lastRenderedLoadSync;

    // Always update layout (cheap: CSS transform, position, dimensions, opacity, visibility)
    this.renderLayout(ninePatch);
    this.restoreReadyImageStyle(resolvedUri, ninePatch);
    this.applyCurrentStatusImage();

    // Only reload image when content actually changed
    if (contentChanged) {
      this.renderContent(resolvedUri, ninePatch);
    }
    // Loading a nine-patch can create the child host on this very render.
    this.imageStrategy.setRotationAndScale();
    this.renderEffect();
  }

  /**
   * Force a full content re-render on the next render() call.
   * Used when external state changes require image reload (e.g., pool reuse).
   */
  markContentDirty(): void {
    this._contentDirty = true;
  }

  /**
   * Update transforms, dimensions, position, opacity, visibility.
   * Called on every @sgField change — must be fast.
   */
  private renderLayout(ninePatch: boolean): void {
    if (!this.div) return;

    this.imageStrategy = ninePatch ? this.imageStrategyNP : this.imageStrategyNonNP;
    this.setScaleRotateCenter();
    this.imageStrategy.setDimensions();
    this.setPosition();
    this.updateRenderedBackgroundSize(ninePatch);
    this.updateAudioGuideAttributes();

    this[updateOpacity]();
    this._style.visibility = this.visible ? 'visible' : 'hidden';
    this._style.display = this.visible ? 'block' : 'none';
  }

  private updateAudioGuideAttributes(): void {
    if (!this.div) return;

    const text = this.audioGuideText?.trim?.() ?? '';
    if (text) {
      this.div.setAttribute('aria-label', text);
      this.div.setAttribute('role', 'img');
    } else {
      this.div.removeAttribute?.('aria-label');
      this.div.removeAttribute?.('role');
    }
  }

  private getRenderedOpacity(): number {
    if (this.loadStatus === SGImageLoadStatus.Loading && this.loadingBitmapUri) {
      return this.loadingBitmapOpacity;
    }
    if (this.loadStatus === SGImageLoadStatus.Failed && this.failedBitmapUri) {
      return this.failedBitmapOpacity;
    }
    return this.opacity;
  }

  /**
   * Some field updates can re-render a ready poster after content load without
   * changing the URI. If the DOM background has been cleared, restore it from
   * the already loaded URI instead of waiting for another content change.
   */
  private restoreReadyImageStyle(resolvedUri: string, ninePatch: boolean): void {
    if (ninePatch || !resolvedUri || !this.div) return;
    if (this.loadStatus !== SGImageLoadStatus.Ready) return;
    if (this.imageStyle.backgroundImage) return;

    this.imageStyle.backgroundImage = this._lastRenderedBackgroundImage || `url(${resolvedUri})`;
    this.imageStyle.backgroundPosition = 'center';
    this.imageStyle.backgroundRepeat = 'no-repeat';
    this.imageStyle.backgroundSize = this.getBackgroundSize();
  }

  /**
   * Keep CSS background sizing in sync with layout-only changes such as width/height
   * updates after an image has already loaded. Without this, the browser can keep
   * using a stale tile size and repeat the old background across the resized poster.
   */
  private updateRenderedBackgroundSize(ninePatch: boolean): void {
    if (ninePatch || !this.imageStyle.backgroundImage) return;
    this.imageStyle.backgroundSize = this.getBackgroundSize();
  }

  /**
   * Resolve URI, manage nine-patch children, and load image.
   * Only called when content-related fields change (uri, blendColor, nine-patch mode).
   */
  private renderContent(resolvedUri: string, ninePatch: boolean): void {
    this._contentDirty = false;
    this._uri = resolvedUri;
    this.isNinePatch = ninePatch;
    this._lastRenderedUri = resolvedUri;
    this._lastRenderedBlendColor = this.blendColor;
    this._lastRenderedNinePatch = ninePatch;
    this._lastRenderedLoadSync = this.loadSync;

    this.clearImageStyles();

    this.updateChildrenContainer();

    if (!this.div) return;

    if (this._uri) {
      this._loadingUri = this._uri;
      this._loadingSourceUri = this.uri;
      this.setLoadStatus(SGImageLoadStatus.Loading);
      this.applyCurrentStatusImage();

      if (this.loadSync && isLocalUri(this._uri)) {
        this.imageStrategy.loadImageSynchronously();
      } else {
        this.imageStrategy.loadImageAsynchronously();
      }
    } else {
      this.clearImage();
      this.setLoadStatus(SGImageLoadStatus.None);
    }
  }

  /** Keep SceneGraph child indexes independent of internal bitmap/effect layers. */
  private updateChildrenContainer(): void {
    if ((this.isNinePatch || this.effectContent) && !this.childrenDiv) {
      this.childrenDiv = document.createElement('div');
      this.childrenDiv.id = `childrenDiv-${this._hid}`;
      this.div?.appendChild(this.childrenDiv);
    }

    if ((this.isNinePatch || this.effectContent) && this.childrenDiv) {
      if (this.div && this.div.children?.length > 0) {
        Array.from(this.div.children).forEach((child) => {
          if (child !== this.childrenDiv && child !== this.effectContent && child !== this.effectBorder) {
            this.childrenDiv?.appendChild(child);
          }
        });
      }
    } else if (!(this.isNinePatch || this.effectContent) && this.childrenDiv) {
      while (this.childrenDiv.firstChild) {
        this.div?.appendChild(this.childrenDiv.firstChild);
      }
      const cd = this.childrenDiv;
      if (cd.parentNode === this.div) {
        this.div.removeChild(cd);
      } else if (cd.parentNode) {
        cd.parentNode.removeChild(cd);
      }
      this.childrenDiv = null;
    }

  }

  private setBitmapMargins({ left, right, top, bottom }: IMargins): void {
    this.bitmapMargins = { left, right, top, bottom };
  }

  private getBackgroundSize(): string {
    const defaultSize = `${this._style.width} ${this._style.height}`;
    const { bitmapWidth, bitmapHeight, _width, _height, loadDisplayMode } = this;

    // Roku scaleToFit letterboxes/pillarboxes, preserving aspect ratio.
    if (loadDisplayMode === SGImageLoadDisplayMode.ScaleToFit) return 'contain';
    if (loadDisplayMode !== SGImageLoadDisplayMode.ScaleToZoom) return defaultSize;
    if (bitmapWidth === 0 || bitmapHeight === 0 || _width === 0 || _height === 0) return defaultSize;

    const aspectImageRatio = bitmapWidth / bitmapHeight;
    const aspectContainerRatio = _width / _height;
    return aspectImageRatio > aspectContainerRatio ? 'auto 100%' : '100% auto';
  }

  private setLoadStatus(status: SGImageLoadStatus): void {
    if (this.loadStatus !== status) {
      this.loadStatus = status;
      this[updateOpacity]();
      this.applyCurrentStatusImage(true);
      this.handleLoadError();
    }
  }

  private handleLoadError(): void {
    const hosannaView = this.boundView;
    if (!hosannaView) return;
    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'imageUri',
      [DebugErrorFieldOwner.SG]: 'uri',
    };
    if (this.loadStatus === SGImageLoadStatus.Failed) {
      hosannaView.registerControlWithKnownError(`Bad uri - ${this.uri}!`, errorField);
    } else {
      hosannaView.clearErrorByErrorField(errorField);
    }
  }

  private applyBlendColor(sourceUri: string, callback: (dataUrl: string) => void): void {
    if (this.blendColor.toUpperCase() === '#FFFFFF' || this.blendColor.toUpperCase() === '#FFFFFFFF') return;
    modifyImageByBlendColor(sourceUri, this.blendColor, callback);
  }

  private applyCurrentStatusImage(force = false): void {
    if (this.loadStatus === SGImageLoadStatus.Loading) {
      if (!this.loadingBitmapUri) {
        this.clearImageStyles();
        this._lastAppliedStatusImageKey = '';
        return;
      }
      this.applyStatusImage(this.loadingBitmapUri, this.loadingBitmapOpacity, SGImageLoadStatus.Loading, force);
      return;
    }

    if (this.loadStatus === SGImageLoadStatus.Failed) {
      if (!this.failedBitmapUri) {
        this.clearImageStyles();
        this._lastAppliedStatusImageKey = '';
        return;
      }
      this.applyStatusImage(this.failedBitmapUri, this.failedBitmapOpacity, SGImageLoadStatus.Failed, force);
      return;
    }

    this._lastAppliedStatusImageKey = '';
  }

  private applyStatusImage(uri: string, opacity: number, status: SGImageLoadStatus, force = false): void {
    if (!uri || this.loadStatus !== status) return;

    const resolvedUri = resolveImageUri(uri);
    const key = `${status}|${resolvedUri}|${opacity}|${this._style.width}|${this._style.height}|${this.loadDisplayMode}`;
    this.imageStyle.backgroundImage = `url(${resolvedUri})`;
    this.imageStyle.backgroundRepeat = 'no-repeat';
    this.imageStyle.backgroundSize = this.getBackgroundSize();

    if (!force && key === this._lastAppliedStatusImageKey) return;
    this._lastAppliedStatusImageKey = key;

    const image = new Image();
    image.src = resolvedUri;
    image.onload = () => {
      if (this.loadStatus !== status) return;
      this.bitmapWidth = image.naturalWidth;
      this.bitmapHeight = image.naturalHeight;
      this.imageStrategy.setDimensions();
      this.imageStyle.backgroundSize = this.getBackgroundSize();
    };
    image.onerror = () => {
      if (this.loadStatus === status && this.imageStyle.backgroundImage === `url(${resolvedUri})`) {
        this.imageStyle.backgroundImage = '';
      }
    };
  }

  /**
   * Clears all image-related CSS from the div so that a poster recycled
   * from the node pool doesn't leak nine-patch borders into a non-NP
   * image or vice-versa.
   */
  private clearImageStyles(): void {
    this.imageStyle.backgroundImage = '';
    this.imageStyle.backgroundPosition = '';
    this.imageStyle.backgroundRepeat = '';
    this.imageStyle.backgroundSize = '';
    this.imageStyle.borderImageSource = '';
    this.imageStyle.borderImageSlice = '';
    this.imageStyle.borderImageWidth = '';
  }

  /**
   * Clears all image-related styles and resets bitmap state when URI is empty/undefined.
   */
  private clearImage(): void {
    this.clearImageStyles();
    this.bitmapWidth = 0;
    this.bitmapHeight = 0;
    this._loadingUri = '';
    this._loadingSourceUri = '';
    this._lastAppliedStatusImageKey = '';
    this.setBitmapMargins({ left: 0, right: 0, top: 0, bottom: 0 });
  }

  // Non-nine-patch image methods
  private setRotationAndScaleNonNP() {
    this.setRotationAndScale();
    if (this.childrenDiv) {
      this.childrenDiv.style.transform = '';
      this.childrenDiv.style.transformOrigin = '';
    }
  }

  private setDimensionsNonNP(): void {
    this._width = this.width > 0 ? this.width : this.loadWidth > 0 ? this.loadWidth : this.bitmapWidth;
    this._height = this.height > 0 ? this.height : this.loadHeight > 0 ? this.loadHeight : this.bitmapHeight;

    if ((this.width === 0 || this.height === 0) && this.bitmapWidth > 0 && this.bitmapHeight > 0 && this.loadDisplayMode === SGImageLoadDisplayMode.LimitSize) {
      let loadMemoryWidth, loadMemoryHeight;
      const aspectImageRatio = this.bitmapWidth / this.bitmapHeight;

      if (this.loadWidth > this.bitmapWidth && this.loadHeight > this.bitmapHeight) {
        loadMemoryWidth = this.bitmapWidth;
        loadMemoryHeight = this.bitmapHeight;
      } else if (this.loadWidth !== 0 && this.loadHeight !== 0) {
        const aspectContainerRatio = this.loadWidth / this.loadHeight;
        if (aspectImageRatio > aspectContainerRatio) {
          loadMemoryWidth = this.loadWidth;
          loadMemoryHeight = this.loadWidth / aspectImageRatio;
        } else {
          loadMemoryWidth = this.loadHeight * aspectImageRatio;
          loadMemoryHeight = this.loadHeight;
        }
      } else if (this.loadWidth !== 0) {
        loadMemoryWidth = this.loadWidth;
        loadMemoryHeight = this.loadWidth / aspectImageRatio;
      } else if (this.loadHeight !== 0) {
        loadMemoryWidth = this.loadHeight * aspectImageRatio;
        loadMemoryHeight = this.loadHeight;
      } else {
        loadMemoryWidth = this.bitmapWidth;
        loadMemoryHeight = this.bitmapHeight;
      }

      if (this.width !== 0 && this.height === 0) {
        this._height = loadMemoryHeight;
      } else if (this.width === 0 && this.height !== 0) {
        this._width = loadMemoryWidth;
      } else if (this.width === 0 && this.height === 0) {
        this._width = loadMemoryWidth;
        this._height = loadMemoryHeight;
      }

      if (this.width === 0 && this.height !== 0 && (this.loadWidth === 0 || this.loadHeight === 0)) this._width = this.bitmapWidth;
      if (this.height === 0 && this.width !== 0 && (this.loadWidth === 0 || this.loadHeight === 0)) this._height = this.bitmapHeight;
      if (this.width === 0 && this.height === 0 && (this.loadWidth === 0 || this.loadHeight === 0)) {
        this._width = this.bitmapWidth;
        this._height = this.bitmapHeight;
      }
    }
    const d = this.getDpiScale();
    this._style.width = `${this._width * d}px`;
    this._style.height = `${this._height * d}px`;
    this.renderEffect();
  }

  private loadImageSynchronouslyNonNP(): void {
    const image = new Image();
    const loadUri = this._uri;
    const loadSourceUri = this._loadingSourceUri;
    image.src = loadUri;
    image.onload = () => {
      this.onImageLoadSuccessNonNP(image, loadUri, loadSourceUri);
    };
    image.onerror = () => {
      console.error("Couldn't load image for uri: ", loadUri, ':end1');
      this.onImageLoadErrorNonNP(loadSourceUri);
    };
  }

  private async loadImageAsynchronouslyNonNP(): Promise<void> {
    try {
      await this.loadImageOnPromiseNonNP();
    } catch (error) {
      console.error('Error loading image asynchronously:', error);
    }
  }

  private loadImageOnPromiseNonNP(): Promise<void> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const loadUri = this._uri;
      const loadSourceUri = this._loadingSourceUri;
      image.src = loadUri;
      image.onload = () => {
        this.onImageLoadSuccessNonNP(image, loadUri, loadSourceUri);
        resolve();
      };
      image.onerror = (error) => {
        this.onImageLoadErrorNonNP(loadSourceUri);
        console.error("Couldn't load image for uri: ", loadUri);
        reject(error);
      };
    });
  }

  private onImageLoadSuccessNonNP(image: HTMLImageElement, uri: string, sourceUri = this._loadingSourceUri): void {
    // Check if the logical URI has changed since load started. Do not compare
    // resolved blob: URLs because tmp:/ and cachefs:/ resolution can produce a
    // fresh object URL for the same stored file.
    if (sourceUri !== this.uri) {
      // URI has changed - don't display this old image, let the new load handle it
      return; // Early return without setting any image
    }
    this.bitmapWidth = image.naturalWidth;
    this.bitmapHeight = image.naturalHeight;
    this.imageStyle.backgroundImage = `url(${uri})`;
    this._lastRenderedBackgroundImage = this.imageStyle.backgroundImage;
    this.imageStyle.backgroundPosition = 'center';
    this.imageStyle.backgroundRepeat = 'no-repeat';
    this.imageStrategy.setDimensions();
    this.imageStyle.backgroundSize = this.getBackgroundSize();
    this.setBitmapMargins({ left: 0, right: 0, top: 0, bottom: 0 });
    const loadingUriForCallback = this._loadingUri;
    const loadingSourceUriForCallback = this._loadingSourceUri;
    this.applyBlendColor(uri, (dataUrl: string) => {
      // Check if URI still matches before applying blend color result
      if (loadingSourceUriForCallback !== this.uri || loadingUriForCallback !== this._loadingUri) {
        return; // URI changed, don't apply blend color to old image
      }
      this.imageStyle.backgroundImage = `url(${dataUrl})`;
      this._lastRenderedBackgroundImage = this.imageStyle.backgroundImage;
    });
    this.setLoadStatus(SGImageLoadStatus.Ready);
  }

  private onImageLoadErrorNonNP(sourceUri = this._loadingSourceUri): void {
    if (sourceUri !== this.uri) return;
    this.bitmapWidth = 0;
    this.bitmapHeight = 0;
    this._lastRenderedBackgroundImage = '';
    this.imageStrategy.setDimensions();
    this.setBitmapMargins({ left: 0, right: 0, top: 0, bottom: 0 });
    this.setLoadStatus(SGImageLoadStatus.Failed);
  }

  // Nine-patch image methods
  private setRotationAndScaleNP() {
    // Scale is baked into width and height, so apply just its pivot offset
    // in local space before the Group rotation. Children scale from (0, 0).
    const [cx, cy] = this.scaleRotateCenter;
    const d = this.getDpiScale();
    const dx = cx * (1 - this.scale[0]) * d;
    const dy = cy * (1 - this.scale[1]) * d;
    this._style.transform = `rotate(${(-this.rotation * 180) / Math.PI}deg) translate(${dx}px, ${dy}px)`;
    const childrenStyle = this.childrenDiv?.style;
    if (childrenStyle) {
      childrenStyle.transform = `scale(${this.scale[0]}, ${this.scale[1]})`;
      childrenStyle.transformOrigin = '0 0';
    }
  }

  private get patchWidth(): number {
    return this.width > 0 ? this.width : this.bitmapWidth;
  }

  private get patchHeight(): number {
    return this.height > 0 ? this.height : this.bitmapHeight;
  }

  private setDimensionsNP(): void {
    this._width = this.patchWidth * this.scale[0];
    this._height = this.patchHeight * this.scale[1];
    const d = this.getDpiScale();
    this._style.width = `${this._width * d}px`;
    this._style.height = `${this._height * d}px`;
    this.renderEffect();
  }

  private loadImageSynchronouslyNP(): void {
    parseNinePatch(this._uri, this.onImageLoadSuccessNP.bind(this), this.onImageLoadErrorNP.bind(this));
  }

  private onImageLoadSuccessNP(result: any): void {
    const dataUrl = result.dataUrl;
    if (!dataUrl) {
      this.setLoadStatus(SGImageLoadStatus.Failed);
      this.setBitmapMargins({ left: 0, right: 0, top: 0, bottom: 0 });
      return;
    }
    // Check if URI has changed since load started - if so, skip displaying this stale image
    if (this._loadingSourceUri !== this.uri) {
      // URI has changed - don't display this old image, let the new load handle it
      return; // Early return without setting any image
    }
    this.bitmapWidth = result.croppedImageWidth;
    this.bitmapHeight = result.croppedImageHeight;
    this.imageStrategy.setDimensions();
    this.setBitmapMargins(result.contentPadding);
    const npD = this.getDpiScale();
    this.imageStyle.borderImageSource = `url(${result.dataUrl})`;
    this.imageStyle.borderImageSlice = `${result.regions.top} ${result.regions.right} ${result.regions.bottom} ${result.regions.left} fill`;
    this.imageStyle.borderImageWidth = `${result.regions.top * npD}px ${result.regions.right * npD}px ${result.regions.bottom * npD}px ${result.regions.left * npD}px`;
    const loadingUriForCallback = this._loadingUri;
    const loadingSourceUriForCallback = this._loadingSourceUri;
    this.applyBlendColor(result.dataUrl, (dataUrl: string) => {
      // Check if URI still matches before applying blend color result
      if (loadingSourceUriForCallback !== this.uri || loadingUriForCallback !== this._loadingUri) {
        return; // URI changed, don't apply blend color to old image
      }
      this.imageStyle.borderImageSource = `url(${dataUrl})`;
    });
    this.setLoadStatus(SGImageLoadStatus.Ready);
  }

  private onImageLoadErrorNP(): void {
    this.bitmapWidth = 0;
    this.bitmapHeight = 0;
    this.setBitmapMargins({ left: 0, right: 0, top: 0, bottom: 0 });
    this.imageStrategy.setDimensions();
    this.setLoadStatus(SGImageLoadStatus.Failed);
  }

  private async loadImageAsynchronouslyNP(): Promise<void> {
    try {
      await this.loadImageOnPromiseNP();
    } catch (error) {
      console.error('Error loading nine-patch image asynchronously:', error);
    }
  }

  private loadImageOnPromiseNP(): Promise<void> {
    return new Promise(() => {
      this.loadImageSynchronouslyNP();
    });
  }
}
