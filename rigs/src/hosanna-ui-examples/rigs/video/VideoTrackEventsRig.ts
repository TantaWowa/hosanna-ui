// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VideoTrackEventsRigViewStruct, VideoTrackEventsRig } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoTrackEventsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VideoTrackEventsRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoTrackEventsRig-generated-struct';
export { VideoTrackEventsRigViewStruct, VideoTrackEventsRig };

import { ISGNContentNode, MediaType, VideoCaptionMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const SUBTITLED_HLS_STREAM = 'https://storage.googleapis.com/shaka-demo-assets/angel-one-hls/hls.m3u8';

@view('VideoTrackEventsRig')
export class VideoTrackEventsRigView extends BaseExampleScreenView<VideoTrackEventsRigState> {
  @observable(['state', 'availableSubtitleTracks', 'currentSubtitleTrack'])
  videoPlayerState = new SharedVideoPlayerState();

  @state captionMode = VideoCaptionMode.Off;
  @state contentNode: ISGNContentNode | undefined = undefined;

  protected override getViews(): ViewStruct<ViewState>[] {
    const subtitleTracks = this.videoPlayerState.availableSubtitleTracks;
    const firstSubtitle = subtitleTracks[0];
    const status = firstSubtitle
      ? `PASS: player published ${subtitleTracks.length} subtitle track(s); selected=${this.videoPlayerState.currentSubtitleTrack || 'Off'}`
      : 'WAITING: no subtitle tracks published';

    return [
      VideoPlayer({
        id: 'trackEventVideo',
        videoPlayerState: this.videoPlayerState,
        content: this.contentNode,
        globalCaptionMode: this.captionMode,
      }),
      Rectangle({
        id: 'trackEventPanel',
        width: 1920,
        height: 250,
        color: '#000000',
        opacity: 0.78,
      }),
      VGroup([
        Label({
          id: 'trackEventTitle',
          text: 'Video Track Event Proof',
          width: 1460,
        }),
        Label({
          id: 'trackEventStatus',
          text: status,
          width: 1460,
        }),
        HGroup([
          Button({
            id: 'trackEventSelectSubtitle',
            text: firstSubtitle ? `Select ${firstSubtitle.Description || firstSubtitle.Language || 'first subtitle'}` : 'Waiting for subtitle track',
            width: 430,
            onClick: () => this.selectFirstSubtitle(),
          }).isInitialFocus(),
          Button({
            id: 'trackEventDisableSubtitle',
            text: 'Captions Off',
            width: 280,
            onClick: () => this.disableSubtitles(),
          }),
        ]).itemSpacing(24),
      ]).itemSpacing(14).translation([320, 34]),
    ];
  }

  override onWillReuse(): void {
    this.videoPlayerState.reset();
    this.captionMode = VideoCaptionMode.Off;
    super.onWillReuse();
  }

  override onAppear(): void {
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = SUBTITLED_HLS_STREAM;
    content.streamFormat = MediaType.HLS;
    this.videoPlayerState.play();
    this.contentNode = content;
  }

  override onDisappear(): void {
    this.videoPlayerState.stop();
    this.contentNode = undefined;
  }

  private selectFirstSubtitle(): void {
    const firstSubtitle = this.videoPlayerState.availableSubtitleTracks[0];
    if (!firstSubtitle) {
      return;
    }
    this.videoPlayerState.subtitleTrack = firstSubtitle.TrackName;
    this.captionMode = VideoCaptionMode.On;
  }

  private disableSubtitles(): void {
    this.captionMode = VideoCaptionMode.Off;
    this.videoPlayerState.subtitleTrack = '';
  }
}
