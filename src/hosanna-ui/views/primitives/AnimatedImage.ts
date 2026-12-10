// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { AnimatedImageViewStruct, AnimatedImage } from '@hs-generated/hosanna-ui/views/primitives/AnimatedImage-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { AnimatedImageState as AnimatedImageViewState } from '@hs-generated/hosanna-ui/views/primitives/AnimatedImage-generated-struct';
export { AnimatedImageViewStruct, AnimatedImage };

import {
  AnimatedImageControl,
  AnimatedImageLoadDisplayMode,
  AnimatedImageState,
  IROSGNodeEvent,
  ISGNAnimatedImage,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewEvent, ViewEventHandler } from '../lib/view-api';

export { AnimatedImageControl, AnimatedImageState };

/** State transition emitted after AnimatedImage load/decode fields settle. */
export interface AnimatedImageEvent extends ViewEvent<AnimatedImageView> {
  type: 'stateChange';
  state: AnimatedImageState;
  error: string;
  mediaWidth: number;
  mediaHeight: number;
}

/**
 * Roku and emulated web primitive for Roku OS 15.3 AnimatedImage content.
 *
 * A blank mimeType selects animated WebP. Set mimeType to
 * `video/lottie+json` for Lottie/Bodymovin JSON.
 */
@view('AnimatedImage')
export class AnimatedImageView extends BaseView<AnimatedImageViewState, ISGNAnimatedImage>
{
  @state uri = '';
  @state mimeType = '';
  @state control: AnimatedImageControl = AnimatedImageControl.None;
  @state loadWidth = 0;
  @state loadHeight = 0;
  @state loadDisplayMode: AnimatedImageLoadDisplayMode = 'noscale';
  @state loadingBitmapUri = '';
  @state loadingBitmapOpacity = 1;
  @state failedBitmapUri = '';
  @state failedBitmapOpacity = 1;
  @state audioGuideText = '';
  @state onStateChange?: ViewEventHandler<AnimatedImageEvent>;

  /** Latest renderer load/decode state. */
  // Keep this literal for Roku: sg-api is excluded from BrightScript output,
  // so a runtime enum lookup would reference a module that does not exist.
  loadState = 'none' as AnimatedImageState;
  /** Latest renderer error, or an empty string after a successful load. */
  error = '';
  /** Natural decoded animation width. */
  mediaWidth = 0;
  /** Natural decoded animation height. */
  mediaHeight = 0;

  canReceiveFocus = false;
  compositeView = false;

  protected override createRenderer(): ISGNAnimatedImage {
    const renderer = this.reserveRenderer('AnimatedImage') as ISGNAnimatedImage;
    renderer.observeFieldScoped('state', this.onRendererStateChange.bind(this));
    return renderer;
  }

  protected override onReleaseRenderer(renderer: ISGNAnimatedImage): void {
    // Roku pools SceneGraph nodes by reparenting them beneath a hidden holder;
    // it does not invoke a platform unmount hook. Clear the source here so a
    // released loop cannot keep decoding or advancing in the pool.
    renderer.unobserveFieldScoped('state');
    renderer.update({ control: 'none', uri: '' });
  }

  override onWillReuse(): void {
    this.loadState = 'none' as AnimatedImageState;
    this.error = '';
    this.mediaWidth = 0;
    this.mediaHeight = 0;
    super.onWillReuse();
  }

  render(changes: Partial<AnimatedImageViewState>): void {
    const baseChanges: Partial<AnimatedImageViewState> = {};
    for (const key in changes) {
      if (
        key !== 'uri' &&
        key !== 'mimeType' &&
        key !== 'control' &&
        key !== 'loadWidth' &&
        key !== 'loadHeight' &&
        key !== 'loadDisplayMode' &&
        key !== 'loadingBitmapUri' &&
        key !== 'loadingBitmapOpacity' &&
        key !== 'failedBitmapUri' &&
        key !== 'failedBitmapOpacity' &&
        key !== 'audioGuideText' &&
        key !== 'onStateChange'
      ) {
        (baseChanges as Record<string, unknown>)[key] = (changes as Record<string, unknown>)[key];
      }
    }
    super.render(baseChanges);
    if (!this.renderer) return;

    // Roku starts a new load on each source-field assignment. Only forward
    // dirty fields. Stage MIME and presentation/control options before URI so
    // control-only changes do not restart playback and a new Lottie source is
    // never transiently decoded as WebP.
    if (this.dirtyFields.mimeType) {
      this.renderer.update({ mimeType: this.mimeType });
    }

    const fields: Partial<ISGNAnimatedImage> = {};
    let hasFields = false;
    if (this.dirtyFields.control) { fields.control = this.control; hasFields = true; }
    if (this.dirtyFields.loadWidth) { fields.loadWidth = this.loadWidth; hasFields = true; }
    if (this.dirtyFields.loadHeight) { fields.loadHeight = this.loadHeight; hasFields = true; }
    if (this.dirtyFields.loadDisplayMode) { fields.loadDisplayMode = this.loadDisplayMode; hasFields = true; }
    if (this.dirtyFields.loadingBitmapUri) { fields.loadingBitmapUri = this.loadingBitmapUri; hasFields = true; }
    if (this.dirtyFields.loadingBitmapOpacity) { fields.loadingBitmapOpacity = this.loadingBitmapOpacity; hasFields = true; }
    if (this.dirtyFields.failedBitmapUri) { fields.failedBitmapUri = this.failedBitmapUri; hasFields = true; }
    if (this.dirtyFields.failedBitmapOpacity) { fields.failedBitmapOpacity = this.failedBitmapOpacity; hasFields = true; }
    if (this.dirtyFields.audioGuideText) { fields.audioGuideText = this.audioGuideText; hasFields = true; }
    if (hasFields) this.renderer.update(fields);

    if (this.dirtyFields.uri) {
      this.renderer.update({ uri: this.uri });
    }
  }

  private onRendererStateChange(event: IROSGNodeEvent<AnimatedImageState>): void {
    this.loadState = event.getData();
    this.error = this.renderer?.error ?? '';
    this.mediaWidth = this.renderer?.mediaWidth ?? 0;
    this.mediaHeight = this.renderer?.mediaHeight ?? 0;
    this.onStateChange?.({
      type: 'stateChange',
      state: this.loadState,
      error: this.error,
      mediaWidth: this.mediaWidth,
      mediaHeight: this.mediaHeight,
      view: this,
    });
  }
}
