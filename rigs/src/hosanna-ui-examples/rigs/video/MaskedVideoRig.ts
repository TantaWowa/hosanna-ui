// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MaskedVideoRigViewStruct, MaskedVideoRig } from '@hs-generated/hosanna-ui-examples/rigs/video/MaskedVideoRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { MaskedVideoRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/MaskedVideoRig-generated-struct';
export { MaskedVideoRigViewStruct, MaskedVideoRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { ISGNContentNode, MediaType } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const MASK_VIEWPORT_WIDTH = 563;
const MASK_VIEWPORT_HEIGHT = 1000;
const SOURCE_ASPECT_RATIO = 16 / 9;
const MASK_VIEWPORT_X = Math.round((1920 - MASK_VIEWPORT_WIDTH) / 2);
const MASK_VIEWPORT_Y = 40;
const VIEWPORT_BORDER_WIDTH = 6;

export interface MaskedVideoRigGeometry {
  videoWidth: number;
  videoHeight: number;
  cropX: number;
  clippingRect: [number, number, number, number];
}

export function resolveMaskedVideoRigGeometry(
  viewportWidth = MASK_VIEWPORT_WIDTH,
  viewportHeight = MASK_VIEWPORT_HEIGHT,
  sourceAspectRatio = SOURCE_ASPECT_RATIO,
): MaskedVideoRigGeometry {
  const videoWidth = viewportHeight * sourceAspectRatio;
  const cropX = (videoWidth - viewportWidth) / 2;
  return {
    videoWidth,
    videoHeight: viewportHeight,
    cropX,
    clippingRect: [cropX, 0, viewportWidth, viewportHeight],
  };
}

@view('MaskedVideoRig')
export class MaskedVideoRigView extends BaseExampleScreenView<MaskedVideoRigState> {
  @state videoPlayerState = new SharedVideoPlayerState();

  private playbackTimer?: ReturnType<typeof setTimeout>;

  protected override getViews(): ViewStruct<ViewState>[] {
    const geometry = resolveMaskedVideoRigGeometry();
    return [
      Rectangle({
        id: 'maskedVideoRigBackground',
        color: '#10141C',
        width: 1920,
        height: 1080,
      }),
      Rectangle({
        id: 'maskedVideoRigViewportGuide',
        color: '#FFFFFF',
        width: MASK_VIEWPORT_WIDTH + VIEWPORT_BORDER_WIDTH * 2,
        height: MASK_VIEWPORT_HEIGHT + VIEWPORT_BORDER_WIDTH * 2,
      }).translation([MASK_VIEWPORT_X - VIEWPORT_BORDER_WIDTH, MASK_VIEWPORT_Y - VIEWPORT_BORDER_WIDTH]),
      VideoPlayer({
        id: 'maskedVideoPlayer',
        videoPlayerState: this.videoPlayerState,
        content: this.createVideoContentNode(),
        width: geometry.videoWidth,
        height: geometry.videoHeight,
        mute: true,
      })
        .translation([MASK_VIEWPORT_X - geometry.cropX, MASK_VIEWPORT_Y])
        .clippingRect(geometry.clippingRect)
        .canReceiveFocus(false),
    ];
  }

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.cancelPlaybackTimer();
    this.playbackTimer = setTimeout(() => {
      this.playbackTimer = undefined;
      this.videoPlayerState.play();
    }, 500);
  }

  override onUnmount(): void {
    this.cancelPlaybackTimer();
    this.videoPlayerState.stop();
    super.onUnmount();
  }

  override onWillReuse(): void {
    this.cancelPlaybackTimer();
    this.videoPlayerState.reset();
    super.onWillReuse();
  }

  private createVideoContentNode(): ISGNContentNode {
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
    content.streamFormat = MediaType.HLS;
    return content;
  }

  private cancelPlaybackTimer(): void {
    if (this.playbackTimer === undefined) return;
    clearTimeout(this.playbackTimer);
    this.playbackTimer = undefined;
  }
}
