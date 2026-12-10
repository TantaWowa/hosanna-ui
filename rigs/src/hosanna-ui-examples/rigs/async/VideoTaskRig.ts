// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VideoTaskRig, VideoTaskRigViewStruct, VideoTaskRigState } from '@hs-generated/hosanna-ui-examples/rigs/async/VideoTaskRig-generated-struct';
export { VideoTaskRig, VideoTaskRigViewStruct };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { IROSGNodeEvent, ISGNContentNode, ISGNNode, MediaType } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VideoPlayer, VideoPlayerView } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { Http, TaskIdRigCommands, VideoTaskRigCommands } from '@hs-generated-async/AsyncManagerCommands';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { VideoTaskRigCleanup, VideoTaskRigRequest, VideoTaskRigStatus } from './VideoTaskRigCommands';

@view('VideoTaskRig')
export class VideoTaskRigView extends BaseExampleScreenView<VideoTaskRigState> {
  @state reportText = '{}';
  private playerState = new SharedVideoPlayerState();
  private context?: ISGNNode;
  private probe?: ISGNNode;
  private status?: VideoTaskRigStatus;
  private sessionId = '';
  private sessionNumber = 0;
  private sequence = 0;
  private defaultTaskId = '';
  private ordinaryWorkDuringSession = false;
  private ordinaryHttpCompleted = false;
  private fixtureBaseUrl = '';
  private probeSequence = 0;
  private foregroundProbeValue = 0;
  private cleanup?: VideoTaskRigCleanup;

  protected override getInitialFocusId(): string { return 'videoTaskStart'; }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VideoPlayer({ id: 'videoTaskPlayer', videoPlayerState: this.playerState, mute: true, width: 960, height: 540 }).translation([840, 40]),
      VGroup([
        Label({ text: 'Dedicated video Task', width: 740 }),
        Button({ id: 'videoTaskStart', text: 'Start session' }).isInitialFocus().onClick(() => this.startSession(false)),
        Button({ id: 'videoTaskPause', text: 'Pause' }).onClick(() => this.send('pause')),
        Button({ id: 'videoTaskResume', text: 'Resume' }).onClick(() => this.send('resume')),
        Button({ id: 'videoTaskAppStop', text: 'App stop while Task owns Video' }).onClick(() => { this.playerState.stop(); this.updateReport(); }),
        Button({ id: 'videoTaskOrdinary', text: 'Run ordinary async command' }).onClick(() => this.runOrdinaryCommand()),
        Button({ id: 'videoTaskProbe', text: 'Probe observers' }).onClick(() => this.sendProbe()),
        Button({ id: 'videoTaskStop', text: 'Stop session' }).onClick(() => this.send('stop')),
        Button({ id: 'videoTaskEarlyStop', text: 'Start with Stop already requested' }).onClick(() => this.startSession(true)),
      ]).itemSpacing(12).translation([40, 50]),
      Label({ id: 'videoTaskReport', text: this.reportText, width: 1740, height: 350, wrap: true, maxLines: 14 }).translation([40, 680]),
    ];
  }

  private startSession(earlyStop: boolean): void {
    if (this.context) return;
    const player = this.getSubView<VideoPlayerView>('videoTaskPlayer');
    const video = player?.renderer;
    if (!player || !video) return;
    this.sessionNumber++;
    const sessionId = `video-rig-${this.sessionNumber}`;
    this.sessionId = sessionId;
    this.sequence = 0;
    this.defaultTaskId = '';
    this.ordinaryWorkDuringSession = false;
    this.ordinaryHttpCompleted = false;
    this.status = undefined;
    const context = CreateObject<ISGNNode>('roSGNode', 'Node');
    const probe = this.probe ?? CreateObject<ISGNNode>('roSGNode', 'Node');
    if (!this.probe) {
      probe.addField('ownerTask', 'string', false);
      probe.addField('signal', 'integer', true);
      probe.observeFieldScoped('signal', (event: IROSGNodeEvent<number>) => this.onProbe(event));
    }
    context.id = sessionId;
    context.addField('video', 'node', false);
    context.addField('probe', 'node', false);
    context.addField('command', 'assocarray', true);
    context.addField('status', 'assocarray', true);
    context.setField('video', video);
    context.setField('probe', probe);
    this.context = context;
    this.probe = probe;
    const playerState = this.playerState;
    // Transfer ownership before the Task can issue Stop or replace content.
    playerState.beginExternalPlayback(sessionId);
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    const baseUrl = app?.launchArgs?.testStreamBaseUrl;
    this.fixtureBaseUrl = typeof baseUrl === 'string' ? baseUrl.replace(/\/$/, '') : '';
    if (typeof baseUrl === 'string' && baseUrl.length > 0) {
      const content = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
      content.url = `${this.fixtureBaseUrl}/contract/sample.mp4`;
      content.streamFormat = MediaType.MP4;
      video.content = content;
    }
    context.observeFieldScoped('status', (event: IROSGNodeEvent<VideoTaskRigStatus>) => {
      if (this.context?.isSameNode(context)) {
        this.status = event.getData();
        this.updateReport();
      }
    });
    if (earlyStop) this.send('stop');
    const completion = this.dispatch<VideoTaskRigStatus>(VideoTaskRigCommands.RunSession, { sessionId, context, video, probe }, undefined, 'video');
    player.retainRendererUntil(completion);
    completion.then<void>(status => {
        playerState.endExternalPlayback(sessionId);
        context.unobserveFieldScoped('status');
        if (this.context?.isSameNode(context)) {
          this.status = status;
          this.context = undefined;
          this.updateReport();
        }
      }).catch(() => {
        playerState.endExternalPlayback(sessionId);
        context.unobserveFieldScoped('status');
        if (this.context?.isSameNode(context)) {
          this.context = undefined;
          this.reportText = JSON.stringify({ sessionId, phase: 'failed' });
        }
      });
    this.updateReport();
  }

  private send(action: string): void {
    if (!this.context) return;
    this.sequence++;
    const request: VideoTaskRigRequest = { sessionId: this.sessionId, sequence: this.sequence, action };
    this.context.setField('command', request);
  }

  private runOrdinaryCommand(): void {
    const context = this.context;
    this.dispatch<{ taskId: string }>(TaskIdRigCommands.GetTaskId, undefined, undefined, 'default').then<void>(result => {
      if (context && this.context?.isSameNode(context)) {
        this.defaultTaskId = result.taskId;
        if (this.fixtureBaseUrl) {
          this.dispatch<IHsFetchResponse>(Http.Get, { url: `${this.fixtureBaseUrl}/contract/sample.vtt`, forceText: true }, undefined, 'default')
            .then<void>(response => {
              if (this.context?.isSameNode(context)) {
                this.ordinaryHttpCompleted = response.ok && response.text?.startsWith('WEBVTT') === true;
                this.ordinaryWorkDuringSession = this.status?.phase === 'ready';
                this.updateReport();
              }
            });
        } else {
          this.ordinaryWorkDuringSession = this.status?.phase === 'ready';
          this.updateReport();
        }
      }
    });
  }

  private sendProbe(): void {
    if (!this.probe) return;
    this.probeSequence++;
    this.cleanup = undefined;
    this.probe.setField('signal', this.probeSequence);
  }

  private onProbe(event: IROSGNodeEvent<number>): void {
    const probe = this.probe;
    if (!probe || !event.getRoSGNode().isSameNode(probe)) return;
    const value = event.getData();
    this.foregroundProbeValue = value;
    this.updateReport();
    if (!this.context) {
      this.dispatch<VideoTaskRigCleanup>(VideoTaskRigCommands.ProbeCleanup, { probe, value }, undefined, 'video').then<void>(result => {
        if (this.probe?.isSameNode(probe) && this.foregroundProbeValue === value) {
          this.cleanup = result;
          this.updateReport();
        }
      });
    }
  }

  private updateReport(): void {
    this.reportText = JSON.stringify({
      sessionId: this.sessionId,
      status: this.status,
      locked: this.playerState.isPlayerLocked,
      appState: this.playerState.state,
      appControl: this.playerState.control,
      probeTaskId: this.probe?.getField<string>('ownerTask'),
      defaultTaskId: this.defaultTaskId,
      ordinaryWorkDuringSession: this.ordinaryWorkDuringSession,
      ordinaryHttpCompleted: this.ordinaryHttpCompleted,
      foregroundProbeValue: this.foregroundProbeValue,
      cleanup: this.cleanup,
    });
  }

  override onDisappear(): void { this.send('stop'); super.onDisappear(); }

  override onWillReuse(): void {
    this.send('stop');
    this.context?.unobserveFieldScoped('status');
    this.probe?.unobserveFieldScoped('signal');
    this.context = undefined;
    this.probe = undefined;
    this.status = undefined;
    this.cleanup = undefined;
    this.probeSequence = 0;
    this.foregroundProbeValue = 0;
    this.playerState = new SharedVideoPlayerState();
    this.reportText = '{}';
    super.onWillReuse();
  }
}
