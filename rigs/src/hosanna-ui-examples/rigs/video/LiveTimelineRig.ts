// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LiveTimelineRigViewStruct, LiveTimelineRig } from '@hs-generated/hosanna-ui-examples/rigs/video/LiveTimelineRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LiveTimelineRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/LiveTimelineRig-generated-struct';
export { LiveTimelineRigViewStruct, LiveTimelineRig };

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

@view('LiveTimelineRig')
export class LiveTimelineRigView extends BaseExampleScreenView<LiveTimelineRigState> {
  @observable(['isLive', 'isSeeking', 'isAtLiveEdge', 'duration', 'position', 'state'])
  videoPlayerState = new SharedVideoPlayerState();

  @state contentNode: ISGNContentNode | undefined = undefined;

  protected override getViews(): ViewStruct<ViewState>[] {
    const timelineLabel = this.liveTimelineLabel();
    const report = [
      `live=${this.videoPlayerState.isLive}`,
      `seeking=${this.videoPlayerState.isSeeking}`,
      `duration=${this.formatSeconds(this.videoPlayerState.duration)}`,
      `position=${this.formatSeconds(this.videoPlayerState.position)}`,
      `edge=${this.videoPlayerState.isAtLiveEdge}`,
    ].join(' ');

    return [
      Rectangle({ color: '#101820', width: 1920, height: 1080 }),
      VideoPlayer({
        id: 'liveTimelineVideo',
        videoPlayerState: this.videoPlayerState,
        content: this.contentNode,
        width: 1920,
        height: 1080,
        mute: true,
      }).canReceiveFocus(false),
      VGroup([
        Label({ text: 'Live timeline contract', width: 1440, height: 72 }),
        Label({
          id: 'liveTimelineLabel',
          text: timelineLabel,
          width: 480,
          height: 96,
        }),
        Label({
          id: 'liveTimelineStatus',
          text: report,
          width: 1440,
          height: 64,
        }),
        Button({
          id: 'liveTimelineDvr',
          text: 'Simulate two minutes behind live',
          width: 620,
          height: 64,
        })
          .isInitialFocus()
          .onClick(() => this.showControlledDvrPosition()),
        Button({
          id: 'liveTimelineGoLive',
          text: 'Return to live edge',
          width: 620,
          height: 64,
        }).onClick(() => this.showControlledLiveEdge()),
        Button({
          id: 'liveTimelineVod',
          text: 'Show normal video duration',
          width: 620,
          height: 64,
        }).onClick(() => this.showControlledVodPosition()),
      ]).itemSpacing(24).translation([120, 96]),
    ];
  }

  override onAppear(): void {
    this.showUnavailableLiveTimeline();

    const liveTimelineUrl = this.resolveLiveTimelineUrl();
    if (liveTimelineUrl === undefined) return;

    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = liveTimelineUrl;
    content.streamFormat = MediaType.HLS;
    content.live = true;
    this.contentNode = content;
    this.videoPlayerState.play();
  }

  override onDisappear(): void {
    this.videoPlayerState.stop();
    this.contentNode = undefined;
  }

  private showUnavailableLiveTimeline(): void {
    this.videoPlayerState.isLive = true;
    this.videoPlayerState.isSeeking = false;
    this.videoPlayerState.duration = 0;
    this.videoPlayerState.position = 0;
  }

  private showControlledDvrPosition(): void {
    this.videoPlayerState.isLive = true;
    this.videoPlayerState.isSeeking = false;
    this.videoPlayerState.duration = 180;
    this.videoPlayerState.position = 60;
  }

  private showControlledLiveEdge(): void {
    this.videoPlayerState.isLive = true;
    this.videoPlayerState.isSeeking = false;
    this.videoPlayerState.duration = 180;
    this.videoPlayerState.position = 180;
  }

  private showControlledVodPosition(): void {
    this.videoPlayerState.isLive = false;
    this.videoPlayerState.isSeeking = false;
    this.videoPlayerState.duration = 180;
    this.videoPlayerState.position = 60;
  }

  private liveTimelineLabel(): string {
    if (this.videoPlayerState.isLive) return 'LIVE';
    return `${this.formatClock(this.videoPlayerState.position)} / ${this.formatClock(this.videoPlayerState.duration)}`;
  }

  private formatClock(value: number): string {
    const safeValue = Number.isFinite(value) && value > 0 ? value : 0;
    const minutes = Math.floor(safeValue / 60).toString().padStart(2, '0');
    const seconds = Math.floor(safeValue % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  private formatSeconds(value: number): string {
    if (!Number.isFinite(value) || value < 0) return '0';
    return `${Math.round(value)}`;
  }

  private resolveLiveTimelineUrl(): string | undefined {
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    const configured = app?.launchArgs?.liveTimelineUrl;
    return typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim()
      : undefined;
  }
}
