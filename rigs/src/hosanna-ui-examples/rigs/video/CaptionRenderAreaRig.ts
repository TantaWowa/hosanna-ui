// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CaptionRenderAreaRigViewStruct, CaptionRenderAreaRig } from '@hs-generated/hosanna-ui-examples/rigs/video/CaptionRenderAreaRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CaptionRenderAreaRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/CaptionRenderAreaRig-generated-struct';
export { CaptionRenderAreaRigViewStruct, CaptionRenderAreaRig };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNContentNode, IVideoCaptionRenderArea, IVideoSubtitleTrackInfo, MediaType, VideoCaptionMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// Public AVC/AAC DASH with an English WebVTT track. Dialogue begins at 107.25s.
const SINTEL_URL = 'https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/dash.mpd';
const DIALOGUE_START = 105;

@view('CaptionRenderAreaRig')
export class CaptionRenderAreaRigView extends BaseExampleScreenView<CaptionRenderAreaRigState> {
  @state videoPlayerState = new SharedVideoPlayerState();
  @state contentNode: ISGNContentNode | undefined = undefined;
  @state positionIndex = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    const positions = ['lower', 'upper', 'default'];
    return [
      VideoPlayer({
        id: 'captionAreaVideo',
        videoPlayerState: this.videoPlayerState,
        content: this.contentNode,
        width: 1920,
        height: 1080,
        mute: true,
        globalCaptionMode: VideoCaptionMode.On,
        captionRenderArea: this.captionArea(),
        onAvailableSubtitleTracksChange: (tracks) => this.selectEnglishCaptions(tracks),
      }).canReceiveFocus(false),
      Rectangle({ color: '#10141CEE', width: 1920, height: 200 }),
      Label({
        id: 'captionAreaStatus',
        text: `Caption position: ${positions[this.positionIndex]}`,
        width: 1600,
        height: 54,
      }).translation([96, 24]),
      Button({
        id: 'captionAreaCycle',
        text: 'OK: change caption position',
        width: 700,
        height: 68,
      })
        .translation([96, 104])
        .isInitialFocus()
        .onClick(() => { this.positionIndex = (this.positionIndex + 1) % 3; }),
      Label({
        text: 'Replay: dialogue. Back: exit.\nPositioning: Roku OS 15.3+ only.',
        width: 990,
        height: 100,
        wrap: true,
      }).translation([850, 88]),
    ];
  }

  override onAppear(): void {
    this.positionIndex = 0;
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = SINTEL_URL;
    content.streamFormat = MediaType.DASH;
    content.playStart = DIALOGUE_START;
    this.contentNode = content;
    this.videoPlayerState.play();
  }

  override onDisappear(): void {
    this.videoPlayerState.stop();
    this.contentNode = undefined;
  }

  override onWillReuse(): void {
    this.videoPlayerState.reset();
    this.contentNode = undefined;
    this.positionIndex = 0;
    super.onWillReuse();
  }

  override onInputEvent(event: HsInputEvent): void {
    if (event.isKeyPress && event.key === Key.Replay) {
      event.preventDefault = true;
      if (this.videoPlayerState.duration > DIALOGUE_START) {
        this.videoPlayerState.seekTo(DIALOGUE_START);
        this.videoPlayerState.endSeek(true);
      }
      return;
    }
    super.onInputEvent(event);
  }

  private captionArea(): IVideoCaptionRenderArea | undefined {
    // Passing undefined explicitly exercises VideoPlayer's native default reset.
    if (this.positionIndex === 2) return undefined;
    return {
      mode: 'override',
      x: 192,
      y: this.positionIndex === 0 ? 640 : 240,
      width: 1536,
      height: 220,
      overridePlacement: true,
      scaleFonts: 'off',
      keepSafeMargins: false,
    };
  }

  private selectEnglishCaptions(tracks: IVideoSubtitleTrackInfo[]): void {
    for (const track of tracks) {
      if (track.Language === 'eng' || track.Language === 'en') {
        this.videoPlayerState.subtitleTrack = track.TrackName;
        return;
      }
    }
  }
}
