// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VideoSeekRigViewStruct, VideoSeekRig } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoSeekRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VideoSeekRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoSeekRig-generated-struct';
export { VideoSeekRigViewStruct, VideoSeekRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ISGNContentNode, MediaType } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const SEEK_PROOF_VIDEO = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

@view('VideoSeekRig')
export class VideoSeekRigView extends BaseExampleScreenView<VideoSeekRigState> {
  @observable(['position', 'duration', 'state'])
  videoPlayerState = new SharedVideoPlayerState();

  @state contentNode: ISGNContentNode | undefined = undefined;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const panelWidth = 680;
    const buttonWidth = 440;

    return [
      Rectangle({ color: '#101820', width, height }),
      VideoPlayer({
        id: 'videoSeekVideo',
        videoPlayerState: this.videoPlayerState,
        content: this.contentNode,
        width,
        height,
        mute: true,
      }).canReceiveFocus(false),
      Rectangle({
        color: '#000000',
        opacity: 0.85,
        width: panelWidth + 24,
        height: 360,
      }).translation([96 - 12, 96 - 12]),
      VGroup([
        Label({ text: 'Video seek proof', width: panelWidth, height: 48, fontKey: 'MediumBold,30' }),
        Label({
          id: 'videoSeekStatus',
          text: `duration=${Math.floor(this.videoPlayerState.duration || 0)} position=${Math.floor(this.videoPlayerState.position || 0)} state=${this.videoPlayerState.state}`,
          width: panelWidth,
          height: 48,
          fontKey: 'Medium,24',
        }),
        Button({
          id: 'videoSeekTo120',
          text: 'Seek to 120 seconds',
          width: buttonWidth,
          height: 56,
          titleFontKey: 'Medium,30',
        }).isInitialFocus().onClick(() => this.seekTo120()),
        Button({
          id: 'videoSeekForward',
          text: 'Skip forward 15 seconds',
          width: buttonWidth,
          height: 56,
          titleFontKey: 'Medium,30',
        }).onClick(() => this.videoPlayerState.movePlayhead(1, true)),
        Button({
          id: 'videoSeekBackward',
          text: 'Skip backward 15 seconds',
          width: buttonWidth,
          height: 56,
          titleFontKey: 'Medium,30',
        }).onClick(() => this.videoPlayerState.movePlayhead(-1, true)),
      ]).itemSpacing(10).translation([96, 96]),
    ];
  }

  override onAppear(): void {
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    const configuredUrl = app?.launchArgs?.seekVideoUrl;
    content.url = typeof configuredUrl === 'string' && configuredUrl.trim().length > 0
      ? configuredUrl.trim()
      : SEEK_PROOF_VIDEO;
    content.streamFormat = content.url.endsWith('.mp4') ? MediaType.MP4 : MediaType.HLS;
    this.videoPlayerState.play();
    this.contentNode = content;
  }

  override onDisappear(): void {
    this.videoPlayerState.stop();
    this.contentNode = undefined;
  }

  override onWillReuse(): void {
    this.videoPlayerState.reset();
    super.onWillReuse();
  }

  private seekTo120(): void {
    if (this.videoPlayerState.duration < 120) return;
    this.videoPlayerState.startSeek();
    this.videoPlayerState.seekTo(120);
    this.videoPlayerState.endSeek();
  }
}
