// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VideoResumeRigViewStruct, VideoResumeRig } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoResumeRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VideoResumeRigState } from '@hs-generated/hosanna-ui-examples/rigs/video/VideoResumeRig-generated-struct';
export { VideoResumeRigViewStruct, VideoResumeRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ISGNContentNode, MediaType } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const DEFAULT_VIDEO_URL = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
export const VIDEO_RESUME_POSITION_SECONDS = 60;
export const VIDEO_RESUME_PROGRESS_WIDTH = 1560;
const RESET_PROOF_DURATION_MS = 2_000;

export function resolveVideoResumeProgressWidth(
  position: number,
  duration: number,
  showResetState: boolean,
): number {
  if (showResetState || !Number.isFinite(duration) || duration <= 0) return 0;
  const ratio = Math.max(0, Math.min(position / duration, 1));
  return Math.round(VIDEO_RESUME_PROGRESS_WIDTH * ratio);
}

@view('VideoResumeRig')
export class VideoResumeRigView extends BaseExampleScreenView<VideoResumeRigState> {
  @observable(['duration', 'position', 'state'])
  videoPlayerState = new SharedVideoPlayerState();

  @state contentNode: ISGNContentNode | undefined = undefined;
  @state resumeRequested = false;
  @state showResetState = false;

  private videoUrl = DEFAULT_VIDEO_URL;
  private resetProofTimer: ReturnType<typeof setTimeout> | undefined;

  protected override getViews(): ViewStruct<ViewState>[] {
    const progressWidth = this.progressWidth();
    return [
      Rectangle({ id: 'videoResumeBackground', color: '#07141F', width: 1920, height: 1080 }),
      VideoPlayer({
        id: 'videoResumeVideo',
        videoPlayerState: this.videoPlayerState,
        content: this.contentNode,
        width: 1920,
        height: 1080,
        mute: true,
      }).canReceiveFocus(false),
      Rectangle({
        id: 'videoResumeScrim',
        color: '#07141FCC',
        width: 1920,
        height: 330,
      }).translation([0, 750]),
      Label({
        id: 'videoResumeTitle',
        text: 'Same-source video resume regression',
        width: 1560,
        height: 54,
      }).translation([180, 782]),
      Rectangle({
        id: 'videoResumeProgressTrack',
        color: '#52606D',
        width: VIDEO_RESUME_PROGRESS_WIDTH,
        height: 12,
      }).translation([180, 858]),
      Rectangle({
        id: 'videoResumeProgressFill',
        color: '#D52349',
        width: progressWidth,
        height: 12,
      }).translation([180, 858]),
      Label({
        id: 'videoResumeStatus',
        text: this.statusText(progressWidth),
        width: 1560,
        height: 54,
      }).translation([180, 892]),
      Button({
        id: 'videoResumeAction',
        text: 'Resume same video at 60 seconds',
        width: 620,
        height: 68,
      })
        .translation([180, 970])
        .isInitialFocus()
        .onClick(() => this.resumeSameSource()),
    ];
  }

  override onAppear(): void {
    this.cancelResetProofTimer();
    this.videoUrl = this.resolveVideoUrl();
    this.resumeRequested = false;
    this.showResetState = false;
    this.contentNode = this.createContentNode(0);
    this.videoPlayerState.play();
  }

  override onDisappear(): void {
    this.cancelResetProofTimer();
    this.videoPlayerState.stop();
    this.contentNode = undefined;
  }

  override onWillReuse(): void {
    this.cancelResetProofTimer();
    this.videoPlayerState.reset();
    this.contentNode = undefined;
    this.resumeRequested = false;
    this.showResetState = false;
    super.onWillReuse();
  }

  private resumeSameSource(): void {
    this.cancelResetProofTimer();
    this.resumeRequested = true;
    this.showResetState = true;
    this.videoPlayerState.duration = 0;
    this.videoPlayerState.position = 0;
    this.contentNode = this.createContentNode(VIDEO_RESUME_POSITION_SECONDS);
    this.videoPlayerState.play();
    this.resetProofTimer = setTimeout(() => {
      this.resetProofTimer = undefined;
      this.showResetState = false;
    }, RESET_PROOF_DURATION_MS);
  }

  private createContentNode(playStart: number): ISGNContentNode {
    const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    content.url = this.videoUrl;
    content.streamFormat = MediaType.HLS;
    content.playStart = playStart;
    return content;
  }

  private progressWidth(): number {
    if (!this.resumeRequested) return VIDEO_RESUME_PROGRESS_WIDTH;
    return resolveVideoResumeProgressWidth(
      this.videoPlayerState.position,
      this.videoPlayerState.duration,
      this.showResetState,
    );
  }

  private statusText(progressWidth: number): string {
    if (!this.resumeRequested) return 'phase=ready progress=100%';
    if (this.showResetState) {
      return `phase=reset playStart=${VIDEO_RESUME_POSITION_SECONDS} progress=0% duration=pending`;
    }
    const duration = this.videoPlayerState.duration;
    const position = this.videoPlayerState.position;
    const progress = Math.round((progressWidth / VIDEO_RESUME_PROGRESS_WIDTH) * 100);
    if (!Number.isFinite(duration) || duration <= 0) {
      return `phase=loading playStart=${VIDEO_RESUME_POSITION_SECONDS} progress=0% duration=pending`;
    }
    return `phase=resumed playStart=${VIDEO_RESUME_POSITION_SECONDS} position=${Math.round(position)} duration=${Math.round(duration)} progress=${progress}%`;
  }

  private resolveVideoUrl(): string {
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    const configured = app?.launchArgs?.videoResumeUrl;
    if (typeof configured === 'string' && configured.trim().length > 0) {
      return configured.trim();
    }
    return DEFAULT_VIDEO_URL;
  }

  private cancelResetProofTimer(): void {
    if (this.resetProofTimer === undefined) return;
    clearTimeout(this.resetProofTimer);
    this.resetProofTimer = undefined;
  }
}
