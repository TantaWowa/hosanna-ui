import { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { IROSGNodeEvent, ISGNNode, ISGNVideo, VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AbstractAsyncHandler, command, commandCategory } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import { AsyncTaskMessageLoop } from '@hs-src/hosanna-ui/async/AsyncTaskMessageLoop';

export interface VideoTaskRigRequest {
  sessionId: string;
  sequence: number;
  action: string;
}

export interface VideoTaskRigStatus {
  sessionId: string;
  taskId: string;
  phase: string;
  acknowledgement: number;
  action: string;
  sameVideo: boolean;
  sameProbe: boolean;
  started: boolean;
  state: string;
  position: number;
  cleaned: boolean;
  probeValue: number;
}

export interface VideoTaskRigCleanup {
  taskId: string;
  probeValue: number;
  sameProbe: boolean;
  receivedAfterCleanup: boolean;
  reachedEmptyPort: boolean;
}

interface VideoTaskRigArgs {
  sessionId: string;
  context: ISGNNode;
  video: ISGNVideo;
  probe: ISGNNode;
}

/** A deliberately small consumer of the dedicated Task message-loop API. */
@commandCategory('VideoTaskRigCommands')
export class VideoTaskRigCommands extends AbstractAsyncHandler {
  private activeSessionId = '';
  private activeLoop: AsyncTaskMessageLoop<IROSGNodeEvent<VideoTaskRigRequest | number>> | undefined;
  private previousPort?: ISGROMessagePort;
  private previousProbe?: ISGNNode;

  @command('RunSession')
  runSession(command: IAsyncCommand<VideoTaskRigArgs>): void {
    if (this.manager.taskId !== 'video-0') {
      this.complete({ id: command.id, state: AsyncCommandState.Failed, data: { error: 'The video rig requires a dedicated video pool with one Task.' } });
      return;
    }
    const args = command.args!;
    if (this.activeSessionId) {
      this.complete({ id: command.id, state: AsyncCommandState.Failed, data: { error: 'The video Task still owns its previous session.' } });
      return;
    }
    this.activeSessionId = args.sessionId;
    const context = args.context;
    const video = context.getField<ISGNVideo>('video');
    const probe = context.getField<ISGNNode>('probe');
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    const status: VideoTaskRigStatus = {
      sessionId: args.sessionId,
      taskId: this.manager.taskId,
      phase: 'ready',
      acknowledgement: 0,
      action: '',
      sameVideo: video.isSameNode(args.video),
      sameProbe: probe.isSameNode(args.probe),
      started: false,
      state: video.state ?? '',
      position: video.position ?? 0,
      cleaned: false,
      probeValue: 0,
    };
    const publish = (): VideoTaskRigStatus => {
      status.state = video.state ?? '';
      status.position = video.position ?? 0;
      const snapshot: VideoTaskRigStatus = {
        sessionId: status.sessionId,
        taskId: status.taskId,
        phase: status.phase,
        acknowledgement: status.acknowledgement,
        action: status.action,
        sameVideo: status.sameVideo,
        sameProbe: status.sameProbe,
        started: status.started,
        state: status.state,
        position: status.position,
        cleaned: status.cleaned,
        probeValue: status.probeValue,
      };
      context.setField('status', snapshot);
      return snapshot;
    };
    const finish = (failed: boolean): void => {
      context.unobserveFieldScoped('command');
      video.unobserveFieldScoped('state');
      video.unobserveFieldScoped('position');
      probe.unobserveFieldScoped('signal');
      video.control = VideoControl.Stop;
      status.cleaned = true;
      status.phase = failed ? 'failed' : 'stopped';
      const result = publish();
      this.activeLoop = undefined;
      this.activeSessionId = '';
      // Deliberately retain this port until the foreground tests a post-cleanup signal.
      this.previousPort = port;
      this.previousProbe = probe;
      this.complete({ id: command.id, state: failed ? AsyncCommandState.Failed : AsyncCommandState.Completed, data: result });
    };
    const handleRequest = (request: VideoTaskRigRequest | undefined): void => {
      if (!request || request.sessionId !== args.sessionId || request.sequence <= status.acknowledgement) return;
      status.acknowledgement = request.sequence;
      status.action = request.action;
      if (request.action === 'stop') {
        status.phase = 'stopping';
        video.control = VideoControl.Stop;
        this.activeLoop?.stop();
      } else if (request.action === 'pause') {
        video.control = VideoControl.Pause;
      } else if (request.action === 'resume' && video.content?.getField<string>('url')) {
        video.control = VideoControl.Resume;
      }
      publish();
    };
    const loop = new AsyncTaskMessageLoop<IROSGNodeEvent<VideoTaskRigRequest | number>>(port, event => {
      const value = event.getData();
      if (event.getRoSGNode().isSameNode(context) && typeof value !== 'number') handleRequest(value);
      else {
        if (event.getRoSGNode().isSameNode(probe) && typeof value === 'number') status.probeValue = value;
        publish();
      }
    });
    this.activeLoop = loop;
    if (!context.observeFieldScopedEx('command', port) ||
      !video.observeFieldScopedEx('state', port) ||
      !video.observeFieldScopedEx('position', port) ||
      !probe.observeFieldScopedEx('signal', port)) {
      finish(true);
      return;
    }
    probe.setField('ownerTask', this.manager.taskId);
    // Read after observing so a Stop issued before the Task starts is retained.
    handleRequest(context.getField<VideoTaskRigRequest>('command'));
    if (status.phase === 'ready') {
      video.control = VideoControl.Stop;
      if (video.content?.getField<string>('url')) {
        video.control = VideoControl.Play;
        status.started = true;
      }
      publish();
    }
    loop.run().then<void>(() => finish(false)).catch(() => finish(true));
  }

  @command('ProbeCleanup')
  probeCleanup(command: IAsyncCommand<{ probe: ISGNNode; value: number }>): void {
    const port = this.previousPort;
    const args = command.args!;
    if (!port || this.activeSessionId || this.manager.taskId !== 'video-0') {
      this.complete({ id: command.id, state: AsyncCommandState.Failed, data: { error: 'A completed video session is required.' } });
      return;
    }
    const result: VideoTaskRigCleanup = {
      taskId: this.manager.taskId,
      probeValue: args.probe.getField<number>('signal'),
      sameProbe: this.previousProbe?.isSameNode(args.probe) === true,
      receivedAfterCleanup: false,
      reachedEmptyPort: false,
    };
    for (let index = 0; index < 1000; index++) {
      const event: IROSGNodeEvent<number> | undefined = port.GetMessage();
      if (!event) {
        result.reachedEmptyPort = true;
        break;
      }
      if (event.getRoSGNode().isSameNode(args.probe) && event.getField() === 'signal' && event.getData() === args.value) {
        result.receivedAfterCleanup = true;
      }
    }
    this.previousPort = undefined;
    this.previousProbe = undefined;
    this.complete({
      id: command.id,
      state: AsyncCommandState.Completed,
      data: {
        taskId: result.taskId,
        probeValue: result.probeValue,
        sameProbe: result.sameProbe,
        receivedAfterCleanup: result.receivedAfterCleanup,
        reachedEmptyPort: result.reachedEmptyPort,
      },
    });
  }
}
