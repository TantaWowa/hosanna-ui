// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ImageViewStruct, Image } from '@hs-generated/hosanna-ui/views/primitives/Image-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ImageState } from '@hs-generated/hosanna-ui/views/primitives/Image-generated-struct';
export { ImageViewStruct, Image };

import { ViewEvent, ViewEventHandler } from '../lib/view-api';
import { BaseView } from '../lib/BaseView';
import { state, view } from '../../lib/decorators';
import { IROSGNodeEvent, ISGNPoster, SGImageLoadDisplayMode, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { applyEffectStyle } from '../../lib/EffectStyle';
import { AnimationFieldBinding } from '../../lib/animation';
import { addImageRetryObserver, removeImageRetryObserver } from '../../lib/image-retry-utils';

/**
 * Event object for image load status changes in {@link ImageView}.
 */
export interface ImageEvent extends ViewEvent<ImageView> {
  /** The current load status of the image. */
  status: SGImageLoadStatus;
}


/**
 * ImageView is a primitive view for displaying images with loading and error states.
 *
 * @remarks
 * - Uses a native renderer for efficient image display.
 * - Supports custom loading and error bitmaps.
 * - Emits load status change events.
 *
 * @example
 * ```typescript
 * Image({
 *   imageUri: this.iconUri,
 *   color: this.iconColor
 * })
 *   .visible(this.iconUri !== '')
 *   .imageUri(this.iconUri)
 *   .styleKey(this.iconStyleKey)
 * ```
 */

@view('Image')
export class ImageView<T extends ImageState = ImageState, R extends ISGNPoster = ISGNPoster> extends BaseView<T, R> {
  @state color = '#ffffff';
  /** URI of the image to display. */
  @state imageUri = '';
  @state effectStyleKey?: string;
  /** Opacity for the loading bitmap. */
  @state loadingBitmapOpacity = 0;
  /** URI for the loading bitmap. */
  @state loadingBitmapUri = '';
  /** Opacity for the failed bitmap. */
  @state failedBitmapOpacity = 0;
  /** URI for the failed bitmap. */
  @state failedBitmapUri = '';
  /** Callback for load status changes. */
  @state onLoadStatusChange?: ViewEventHandler<ImageEvent>;
  /** Display mode for image loading. */
  @state loadDisplayMode: SGImageLoadDisplayMode = SGImageLoadDisplayMode.LimitSize
  /** Whether to load the image synchronously. */
  @state loadSync = false
  /** Number of times to retry a failed or stuck image load. */
  @state retryCount = 0
  /** Delay before each retry in milliseconds. */
  @state retryDelayMs = 100
  /** Time after which a non-ready image load is treated as stuck. */
  @state retryTimeoutMs = 5000

  /** Current load status. */
  loadStatus: SGImageLoadStatus = SGImageLoadStatus.None;
  /** Whether the view can receive focus. */
  canReceiveFocus = false;
  /** Whether this is a composite view. */
  compositeView = false

  /**
     * Creates the native renderer for this view.
     * @returns The poster renderer instance.
     */
  protected override createRenderer(): R {
    const poster = this.reserveRenderer('Poster') as R;
    poster.observeFieldScoped('loadStatus', this.onLoadStatus.bind(this));
    return poster;
  }

  protected override onReleaseRenderer(renderer: R): void {
    applyEffectStyle(renderer, undefined, undefined);
    removeImageRetryObserver(renderer, true);
    renderer.unobserveFieldScoped('loadStatus');
    renderer.uri = '';
    renderer.loadingBitmapUri = '';
    renderer.failedBitmapUri = '';
  }

  /**
   * Renders the view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  render(changes: Partial<T>): void {
    super.render(changes);
    if (this.renderer) {
      if (!this.activeAnimation?.ownsField(this, 'blendColor')) this.renderer.blendColor = this.color;
      this.renderer.loadingBitmapOpacity = this.loadingBitmapOpacity;
      this.renderer.loadingBitmapUri = this.loadingBitmapUri;
      this.renderer.failedBitmapOpacity = this.failedBitmapOpacity;
      this.renderer.failedBitmapUri = this.failedBitmapUri;
      this.renderer.loadDisplayMode = this.loadDisplayMode;
      this.renderer.loadSync = this.loadSync;
      this.renderer.loadHeight = this.height;
      this.renderer.loadWidth = this.width;
      applyEffectStyle(this.renderer, this.effectStyleKey ? this.appConfig : undefined, this.effectStyleKey);
      this.nodePool.bindPosterUri(this.renderer, this.imageUri);
      addImageRetryObserver(this.renderer, this.retryCount, this.retryDelayMs, this.retryTimeoutMs);
    }
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    super.layoutAt(x, y, parentWidth, parentHeight);
    if (this.renderer && this.effectStyleKey) applyEffectStyle(this.renderer, this.appConfig, this.effectStyleKey);
  }

  /**
   * Handles load status changes from the renderer.
   * @param event The load status event.
   */
  private onLoadStatus(event: IROSGNodeEvent<SGImageLoadStatus>) {
    this.loadStatus = event.getData();
    if (this.onLoadStatusChange) {
      this.onLoadStatusChange({
        type: 'loadStatusChange',
        status: this.loadStatus,
        view: this
      });
    }
  }

  override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (prop === 'color') {
      return [{ renderer: this.renderer, field: 'blendColor' }];
    }
    return super.getAnimationPropsForStateProperty(prop);
  }
}
