// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AudioAndSubtitleTracksRigViewStruct, AudioAndSubtitleTracksRig } from '@hs-generated/hosanna-ui-examples/rigs/video/AudioAndSubtitleTracksRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AudioAndSubtitleTracksRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/AudioAndSubtitleTracksRig-generated-struct';
export { AudioAndSubtitleTracksRigViewStruct, AudioAndSubtitleTracksRig };
import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ISGNContentNode, MediaType, VideoCaptionMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';

interface AudioTrackChoice {
  Track: string;
}

interface SubtitleTrackChoice {
  TrackName: string;
}

@view('AudioAndSubtitleTracksRig')
export class AudioAndSubtitleTracksRigView extends BaseExampleScreenView<AudioAndSubtitleTracksRigState> {
  @observable(['autoSeekSpeed', 'availableSubtitleTracks', 'currentSubtitleTrack', 'availableAudioTracks', 'currentAudioTrack']) videoPlayerState = new SharedVideoPlayerState();
  @state trackSummary = 'Load video to see audio/subtitle tracks';
  @state globalCaptionMode = VideoCaptionMode.System;
  @state useDashStream = false;
  @state contentNode: ISGNContentNode | undefined = undefined;

  /**
   * Pool reuse: @observable fields are not zeroed by BaseView.onWillReuse, so the
   * shared player state carries stale position / tracks / control from the previous
   * session. Call reset() to return it to construction defaults while preserving the
   * object identity (keeps existing field observers wired).
   */
  override onWillReuse(): void {
    this.videoPlayerState.reset();
    super.onWillReuse();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const trackSummary = this.updateTrackSummary();
    return [
      VideoPlayer({
        id: 'videoPlayer',
        videoPlayerState: this.videoPlayerState,
        content: this.contentNode,
        // mute: true,
        mute: false,
        globalCaptionMode: this.globalCaptionMode,
      }),

      Rectangle({
        id: 'backgroundRectangle',
        width: 1920,
        height: 200,
        color: '#000000',
        opacity: 0.4,
        translation: [0, 0]
      }),

      VGroup([
        Label({
          id: 'titleLabel',
          text: 'Audio & Subtitle Tracks',
        }),
        Label({
          id: 'trackSummaryLabel',
          text: trackSummary,
        }),
        HGroup([
          Button({
            id: 'playPauseButton',
            text: 'Play/Pause',
            onClick: () => {
              this.videoPlayerState.togglePlayPause();
            },
          })
            .isInitialFocus(),

          Button({
            id: 'nextAudioButton',
            text: 'Next Audio',
            onClick: () => {
              this.cycleAudioTrack();
            },
          }),

          Button({
            id: 'nextSubtitleButton',
            text: 'Next Subtitle',
            onClick: () => {
              this.cycleSubtitleTrack();
            },
          }),

          Button({
            id: 'subtitleToggleButton',
            text: this.globalCaptionMode === VideoCaptionMode.System ? 'System Captions: On' : 'System Captions: Off',
            onClick: () => {
              this.globalCaptionMode = this.globalCaptionMode === VideoCaptionMode.System ? VideoCaptionMode.Off : VideoCaptionMode.System;
            },
          }),

          Button({
            id: 'toggleHlsDashButton',
            text: this.useDashStream ? 'Switch to HLS' : 'Switch to DASH',
            onClick: () => {
              this.toggleHlsDashStream();
            },
          }),
        ]).itemSpacing(24),
      ])
        .itemSpacing(12)
        .translation([100, 90]),
    ];
  }

  private createVideoContentNode(): ISGNContentNode | undefined {
    const videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    if (this.useDashStream) {
      // videoContent.url = 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
      // videoContent.streamFormat = MediaType.MP4;

      // this stream works on web, but not on roku
      videoContent.url = 'https://cdn.bitmovin.com/content/assets/sintel/sintel.mpd';
      videoContent.streamFormat = MediaType.DASH;
    } else {
      // videoContent.url = 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4';
      // videoContent.streamFormat = MediaType.MP4;

      // Apple's public HLS sample includes alternate audio, subtitles, and
      // closed captions, so it can prove native System caption selection.
      videoContent.url = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';
      videoContent.streamFormat = MediaType.HLS;
    }
    return videoContent;
  }

  private toggleHlsDashStream(): void {
    this.videoPlayerState.stop();
    this.useDashStream = !this.useDashStream;
    this.contentNode = this.createVideoContentNode();
    this.trackSummary = 'Loading new stream…';

    setTimeout(() => {
      this.videoPlayerState.play();
    }, 500);
  }

  private cycleAudioTrack(): void {
    const tracks = this.videoPlayerState.availableAudioTracks as AudioTrackChoice[];
    if (!tracks || tracks.length === 0) return;
    const current = this.videoPlayerState.audioTrack || this.videoPlayerState.currentAudioTrack;
    const idx = tracks.findIndex((t, i) => t.Track === current || String(i + 1) === current);
    const nextIdx = idx < 0 ? 0 : (idx + 1) % tracks.length;
    this.videoPlayerState.audioTrack = tracks[nextIdx].Track;
  }

  private cycleSubtitleTrack(): void {
    const tracks = this.videoPlayerState.availableSubtitleTracks as SubtitleTrackChoice[];
    if (!tracks || tracks.length === 0) return;
    const current = this.videoPlayerState.subtitleTrack || this.videoPlayerState.currentSubtitleTrack;
    const idx = tracks.findIndex((t) => t.TrackName === current);
    const nextIdx = idx < 0 ? 0 : (idx + 1) % tracks.length;
    this.videoPlayerState.subtitleTrack = tracks[nextIdx].TrackName;
  }

  private updateTrackSummary(): string {
    const a = this.videoPlayerState.availableAudioTracks;
    const s = this.videoPlayerState.availableSubtitleTracks;
    const curA = this.videoPlayerState.currentAudioTrack || this.videoPlayerState.audioTrack || '—';
    const curS = this.videoPlayerState.currentSubtitleTrack || this.videoPlayerState.subtitleTrack || 'Off';
    const msg = `Mode: ${this.globalCaptionMode} | Audio: ${curA} (${a?.length ?? 0} tracks) | Subtitle: ${curS} (${s?.length ?? 0} tracks)`;
    return msg;
  }

  override onAppear(): void {
    this.contentNode = this.createVideoContentNode();
    setTimeout(() => {
      this.videoPlayerState.play();
    }, 500);
  }

  override onDisappear(): void {
    this.contentNode = undefined;
    this.videoPlayerState.stop();
  }
}
