import { afterEach, describe, expect, it, vi } from 'vitest';
import { ISGNNode, ISGNTask, ISGNVideo } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IAsyncManager } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { AsyncCommandState } from '@hs-src/hosanna-ui/async/AsyncApi';
import { AsyncTaskMessageLoop } from '@hs-src/hosanna-ui/async/AsyncTaskMessageLoop';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { VideoTaskRigCommands } from './VideoTaskRigCommands';

describe('VideoTaskRigCommands observer registration', () => {
  afterEach(() => vi.restoreAllMocks());

  it('cleans earlier registrations and releases the session when a port registration fails', () => {
    prepareUITestEnv({
      __hs_container: {
        hsFetch: {},
        developerUtils: { getFlag: vi.fn() },
        timerService: { registerTickable: vi.fn(), unregisterTickable: vi.fn() },
      },
    });
    const context = CreateObject<ISGNNode>('roSGNode', 'Node');
    // Only SG observer/control behavior is under test; no HTML media renderer is needed.
    const video = CreateObject<ISGNVideo>('roSGNode', 'Node');
    video.addFields({ state: 'none', position: 0, control: 'none' });
    const probe = CreateObject<ISGNNode>('roSGNode', 'Node');
    context.addField('video', 'node', false);
    context.addField('probe', 'node', false);
    context.addField('command', 'assocarray', true);
    context.addField('status', 'assocarray', true);
    context.setField('video', video);
    context.setField('probe', probe);
    probe.addField('signal', 'integer', true);
    const observeContext = vi.spyOn(context, 'observeFieldScopedEx');
    const observeProbe = vi.spyOn(probe, 'observeFieldScopedEx');
    const observeVideo = video.observeFieldScopedEx.bind(video);
    vi.spyOn(video, 'observeFieldScopedEx').mockImplementation((field, port, infoFields) =>
      field === 'position' ? false : observeVideo(field, port, infoFields));
    const run = vi.spyOn(AsyncTaskMessageLoop.prototype, 'run');
    const complete = vi.fn<IAsyncManager['completeCommandWithEvent']>();
    const manager: IAsyncManager = {
      taskId: 'video-0', taskNode: CreateObject<ISGNTask>('roSGNode', 'Task'),
      completeCommandWithEvent: complete, cancelCommand: vi.fn(),
    };
    const handler = new VideoTaskRigCommands(manager, {});
    const command = {
      id: 'failed-registration', scope: 'VideoTaskRigCommands', handler: 'RunSession',
      args: { sessionId: 'session-1', context, video, probe },
    };
    handler.runSession(command);

    expect(run).not.toHaveBeenCalled();
    expect(observeProbe).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({
      state: AsyncCommandState.Failed, data: expect.objectContaining({ phase: 'failed', cleaned: true, started: false }),
    }));
    const port = observeContext.mock.calls[0]![1];
    context.setField('command', { sessionId: 'session-1', sequence: 1, action: 'stop' });
    expect(port.GetMessage()).toBeNull();
    handler.runSession(command);
    expect(observeContext).toHaveBeenCalledTimes(2);
    expect(complete).toHaveBeenCalledTimes(2);
  });
});
