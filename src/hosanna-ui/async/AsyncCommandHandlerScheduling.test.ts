import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { TaskControl, type ISGNTask, type IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AsyncCommand, AsyncCommandState, AsyncEventType, type IAsyncCommand, type IAsyncEvent } from './AsyncApi';
import { AsyncCommandHandler } from './AsyncCommandHandler';
import { AsyncManager } from './AsyncManager';

vi.mock('@hs-generated-async/AsyncManager-generated-map', () => ({ __hosanna_integrateGeneratedInfo: vi.fn() }));

// Keep the handler and queue real; emulate only the task's command/event boundary.
class TestTask {
  id = '';
  constructor(private readyOnRun = true, private throwOnRun = false) {}

  set control(value: TaskControl) {
    if (value === TaskControl.Run) {
      if (this.throwOnRun) throw new Error('Worker startup failed');
      if (this.readyOnRun) this.ready();
    }
  }

  ready() {
    this.onEvent?.({
      getData: () => ({ id: this.id, type: AsyncEventType.TaskReady, state: AsyncCommandState.Idle }),
    } as IROSGNodeEvent<IAsyncEvent<unknown>>);
  }

  unobserveFieldScoped() { this.onEvent = undefined; }
  commands: IAsyncCommand<unknown>[] = [];
  onCommand?: (command: IAsyncCommand<unknown>) => void;
  private onEvent?: (event: IROSGNodeEvent<IAsyncEvent<unknown>>) => void;

  set command(command: IAsyncCommand<unknown>) {
    this.commands.push(command);
    this.onCommand?.(command);
  }

  observeFieldScoped(field: string, callback: (event: IROSGNodeEvent<IAsyncEvent<unknown>>) => void) {
    if (field === 'event') {
      this.onEvent = callback;
    }
  }

  complete(command: IAsyncCommand<unknown>, data?: unknown, state = AsyncCommandState.Completed) {
    this.onEvent?.({
      getData: () => ({ id: command.id, state, data }),
    } as IROSGNodeEvent<IAsyncEvent<unknown>>);
  }
}

function makeCommand(taskId = 'default'): AsyncCommand {
  const command = new AsyncCommand();
  command._scope = 'Test';
  command._handler = 'run';
  command.taskId = taskId;
  command.promise = new HsPromise<unknown>();
  return command;
}

describe('AsyncCommandHandler frame scheduling', () => {
  let handler: AsyncCommandHandler;
  let tasks: TestTask[];
  let readyOnRun: boolean;
  let throwOnRun: boolean;

  function startHandler(config = { default: 1, files: 1 }) {
    tasks = [];
    handler = new AsyncCommandHandler();
    Object.assign(handler, { timerService: { registerTickable: vi.fn() } });
    handler.start(config);
  }

  beforeEach(() => {
    readyOnRun = true;
    throwOnRun = false;
    tasks = [];
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    const testGlobalAA = {
      __hs_pre_init_commands: [],
      __hs_container: {
        timerService: { registerTickable: vi.fn(), unregisterTickable: vi.fn() },
        systemService: { _tick: vi.fn() },
      },
    };
    vi.stubGlobal('GetGlobalAA', () => testGlobalAA);
    (AppUtils.instance as unknown as { __hs_global: unknown }).__hs_global = testGlobalAA;
    vi.stubGlobal('CreateObject', () => {
      const task = new TestTask(readyOnRun, throwOnRun);
      tasks.push(task);
      return task;
    });
    startHandler();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('defers a new command until the first frame after enqueueing', () => {
    const command = makeCommand();
    handler.handleCommand(command);

    expect(tasks[0].commands).toEqual([]);
    expect(command.assignedTask).toBeUndefined();

    handler._tick(16);

    expect(tasks[0].commands.map(item => item.id)).toEqual([command.id]);
    expect(command.assignedTask).toBe(tasks[0]);
  });

  it('wakes the UI on enqueue and on a later Task event without running the handler inline', () => {
    const requestFrame = vi.fn();
    const timerService = { registerTickable: vi.fn(), frameClock: { requestFrame } };
    const sleepingHandler = new AsyncCommandHandler();
    Object.assign(sleepingHandler, { timerService });
    sleepingHandler.start({ default: 1 });
    const task = tasks.at(-1)!;
    requestFrame.mockClear();
    const command = makeCommand();
    sleepingHandler.handleCommand(command);
    expect(requestFrame).toHaveBeenCalledOnce();
    expect(task.commands).toHaveLength(0);
    sleepingHandler._tick(16);
    expect(task.commands).toHaveLength(1);
    requestFrame.mockClear();
    task.complete(task.commands[0]);
    expect(requestFrame).toHaveBeenCalledOnce();
  });

  it('keeps a synchronous completion chain deferred until the following frame', () => {
    const first = makeCommand();
    const second = makeCommand();
    first.promise!.then(() => handler.handleCommand(second));
    tasks[0].onCommand = command => tasks[0].complete(command);
    handler.handleCommand(first);

    handler._tick(16);

    expect(tasks[0].commands.map(item => item.id)).toEqual([first.id]);
    expect(second.assignedTask).toBeUndefined();

    handler._tick(16);

    expect(tasks[0].commands.map(item => item.id)).toEqual([first.id, second.id]);
  });

  it('dispatches a burst in FIFO order once and accepts work after idle frames', () => {
    const commands = [makeCommand(), makeCommand(), makeCommand()];
    for (const command of commands) {
      handler.handleCommand(command);
    }

    handler._tick(16);
    handler._tick(16);
    handler._tick(16);

    expect(tasks[0].commands.map(item => item.id)).toEqual(commands.map(command => command.id));

    const later = makeCommand();
    handler.handleCommand(later);
    expect(tasks[0].commands).toHaveLength(3);
    handler._tick(16);
    expect(tasks[0].commands.map(item => item.id)).toEqual([...commands.map(command => command.id), later.id]);
  });

  it('allows a pending command to be cancelled before its dispatch frame', () => {
    const cancelled = makeCommand();
    const remaining = makeCommand();
    handler.handleCommand(cancelled);
    handler.handleCommand(remaining);
    handler.cancelCommand(cancelled);

    handler._tick(16);

    expect(cancelled.assignedTask).toBeUndefined();
    expect(tasks[0].commands.map(item => item.id)).toEqual([remaining.id]);
  });

  it('does not dispatch a cancelled sibling from the frame already being drained', async () => {
    const first = makeCommand();
    const second = makeCommand();
    tasks[0].onCommand = command => tasks[0].complete(command);
    first.promise!.then(() => handler.cancelCommand(second));
    handler.handleCommand(first);
    handler.handleCommand(second);
    handler._tick(16);
    expect(tasks[0].commands.map(item => item.id)).toEqual([first.id]);
    expect(second.state).toBe(AsyncCommandState.Cancelled);
    await expect(Promise.resolve(second.promise)).rejects.toThrow(/cancelled/i);
  });

  it('keeps progress on the command and detaches the terminal callback before settling', async () => {
    const command = makeCommand();
    const states: AsyncCommandState[] = [];
    const callback = vi.fn((event: IAsyncEvent<unknown>) => {
      states.push(event.state);
      if (event.state === AsyncCommandState.Completed) {
        expect(command.callback).toBeUndefined();
        expect(command.assignedTask).toBeUndefined();
        throw new Error('observer failed');
      }
    });
    command.callback = callback;
    handler.handleCommand(command);
    handler._tick(16);
    const task = tasks[0];
    const sent = task.commands[0];
    task.complete(sent, 0, AsyncCommandState.Updated);
    expect(command.callback).toBe(callback);
    expect(command.assignedTask).toBe(task);
    expect(() => task.complete(sent, false)).toThrow('observer failed');
    await expect(Promise.resolve(command.promise)).resolves.toBe(false);
    expect(states).toEqual([AsyncCommandState.Updated, AsyncCommandState.Completed]);
    expect(callback.mock.contexts).toEqual([command, undefined]);
    expect(callback.mock.calls).toEqual([
      [{ id: command.id, state: AsyncCommandState.Updated, data: 0 }],
      [{ id: command.id, state: AsyncCommandState.Completed, data: false }],
    ]);
  });

  it('detaches before terminal callbacks can cancel, reenter or deliver the same event twice', async () => {
    const command = makeCommand();
    const callback = vi.fn(() => handler.cancelCommand(command));
    command.callback = callback;
    handler.handleCommand(command);
    handler._tick(16);
    tasks[0].complete(tasks[0].commands[0], 'first');
    tasks[0].complete(tasks[0].commands[0], 'duplicate');
    expect(callback).toHaveBeenCalledOnce();
    expect(command.callback).toBeUndefined();
    expect(tasks[0].commands).toHaveLength(1);
    await expect(Promise.resolve(command.promise)).resolves.toBe('first');
  });

  it('drains named and fallback pools on the next frame', () => {
    const fileCommand = makeCommand('files');
    const fallbackCommand = makeCommand('missing');
    handler.handleCommand(fileCommand);
    handler.handleCommand(fallbackCommand);

    expect(tasks.every(task => task.commands.length === 0)).toBe(true);
    handler._tick(16);

    expect(tasks[0].commands.map(item => item.id)).toEqual([fallbackCommand.id]);
    expect(tasks[1].commands.map(item => item.id)).toEqual([fileCommand.id]);
  });

  it('defers a resumed command until the next frame without redispatching it later', () => {
    const command = makeCommand('files');
    handler.handleCommand(command);
    handler._tick(16);
    handler.pauseCommand(command);
    handler.resumeCommand(command);

    expect(tasks[1].commands).toHaveLength(1);
    handler._tick(16);
    handler._tick(16);
    expect(tasks[1].commands.map(item => item.id)).toEqual([command.id, command.id]);
  });

  it('waits for every worker without dispatching or counting duplicate ready events', () => {
    readyOnRun = false;
    startHandler({ default: 2, files: 1 });
    const first = makeCommand();
    const second = makeCommand();
    const dispatched: string[] = [];
    tasks[0].onCommand = command => dispatched.push(command.id);
    tasks[1].onCommand = command => dispatched.push(command.id);
    handler.handleCommand(first);
    handler.handleCommand(second);

    handler._tick(16);
    tasks[0].ready();
    tasks[0].ready();
    handler._tick(16);
    expect(dispatched).toEqual([]);
    expect(first.assignedTask).toBeUndefined();

    tasks[1].ready();
    expect(dispatched).toEqual([]);
    handler._tick(16);
    expect(dispatched).toEqual([first.id, second.id]);
  });

  it('keeps work cancellable while startup broadcasts occur before readiness', () => {
    readyOnRun = false;
    startHandler();
    const cancelled = makeCommand();
    const remaining = makeCommand();
    handler.handleCommand(cancelled);
    handler.handleCommand(remaining);
    handler._tick(16);
    handler.broadcastCurrentDesignResolution(undefined);
    handler.cancelCommand(cancelled);
    handler._tick(16);
    expect(tasks[0].commands.some(command => command.scope === 'Test')).toBe(false);

    tasks[0].ready();
    handler._tick(16);
    expect(cancelled.assignedTask).toBeUndefined();
    expect(tasks[0].commands.filter(command => command.scope === 'Test').map(command => command.id)).toEqual([remaining.id]);
  });

  it('rejects work when synchronous worker startup fails instead of waiting forever', () => {
    throwOnRun = true;
    startHandler();
    const command = makeCommand();
    const reject = vi.spyOn(command.promise!, 'reject');
    handler.handleCommand(command);
    handler._tick(16);
    expect(reject).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('No tasks available') }));
  });

});


describe('AsyncManager readiness publication', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([PlatformType.Web, PlatformType.Roku])(
    'publishes readiness after installing the command observer on %s', platform => {
      vi.useFakeTimers();
      vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(platform);
      vi.spyOn(AppUtils, 'register').mockImplementation(() => {});
      const taskGlobalAA = {
        __hs_container: {
          systemService: { _tick: vi.fn() },
          timerService: { registerTickable: vi.fn(), unregisterTickable: vi.fn() },
        },
      };
      vi.stubGlobal('GetGlobalAA', () => taskGlobalAA);
      (AppUtils.instance as unknown as { __hs_global: unknown }).__hs_global = taskGlobalAA;
      vi.stubGlobal('hs_GetAsyncManagerGeneratedInfo', () => ({ handlerMap: {}, functionMap: {} }));
      vi.stubGlobal('CreateObject', () => ({ Mark: vi.fn() }));
      const events: string[] = [];
      const readyStop = new Error('Stop after Roku readiness, before its blocking loop');
      const task = {
        id: 'default-0',
        observeField: () => events.push('observe'),
        observeFieldScoped: () => events.push('observe'),
        set event(event: IAsyncEvent<unknown>) {
          expect(event).toMatchObject({ id: 'default-0', type: AsyncEventType.TaskReady });
          events.push('ready');
          if (platform === PlatformType.Roku) throw readyStop;
        },
      } as unknown as ISGNTask;
      const manager = new AsyncManager(task);
      if (platform === PlatformType.Roku) {
        expect(() => manager.run()).toThrow(readyStop);
      } else {
        manager.run();
      }
      expect(events).toEqual(['observe', 'ready']);
    }
  );
});
