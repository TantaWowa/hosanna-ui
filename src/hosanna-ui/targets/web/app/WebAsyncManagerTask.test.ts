/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IROSGNodeEvent, TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IAsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';

const { runMock, configureMock, managerCtorMock } = vi.hoisted(() => {
  const runMock = vi.fn();
  const configureMock = vi.fn(() => {
    const aa = (globalThis as any).GetGlobalAA();
    aa.isAsyncManagerTask = true;
  });
  const managerCtorMock = vi.fn(function (this: any) {
    this.run = runMock;
  });
  return { runMock, configureMock, managerCtorMock };
});

vi.mock('../../../async/AsyncManager', () => ({
  AsyncManager: managerCtorMock,
  configureHosannaForAsyncTask: configureMock,
}));

import { addWebGlobals, createWebTaskGlobalAA, runWithGlobalAA } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { WebAsyncManagerTask } from './WebAsyncManagerTask';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { VirtualRoMessagePort } from '@hs-src/hosanna-bridge-targets/web/brs/VirtualRoMessagePort';
import { AsyncTaskMessageLoop } from '@hs-src/hosanna-ui/async/AsyncTaskMessageLoop';

describe('WebAsyncManagerTask', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addWebGlobals();
    (globalThis as any).SetGlobalAA({
      scene: { appendChild: vi.fn() },
      global: { shared: true },
      __hs_container: { appOnly: true },
    });
  });

  it('starts AsyncManager once inside a task-scoped GlobalAA', () => {
    const task = new WebAsyncManagerTask();
    task.id = 'web-task-1';
    const appAA = (globalThis as any).GetGlobalAA();
    const scopedAAs: any[] = [];
    configureMock.mockImplementation(() => {
      scopedAAs.push((globalThis as any).GetGlobalAA());
      scopedAAs[0].isAsyncManagerTask = true;
    });
    runMock.mockImplementation(() => {
      scopedAAs.push((globalThis as any).GetGlobalAA());
    });

    task.onTaskControl({ getData: () => TaskControl.Run } as any);
    task.onTaskControl({ getData: () => TaskControl.Run } as any);

    expect(configureMock).toHaveBeenCalledTimes(1);
    expect(managerCtorMock).toHaveBeenCalledTimes(1);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(scopedAAs).toHaveLength(2);
    expect(scopedAAs[0]).toBe(scopedAAs[1]);
    expect(scopedAAs[0]).not.toBe(appAA);
    expect(scopedAAs[0].scene).toBe(appAA.scene);
    expect(scopedAAs[0].global).toBe(appAA.global);
    expect(scopedAAs[0].top).toBe(task);
    expect(scopedAAs[0].top.getScene()).toBe(appAA.scene);
    expect(scopedAAs[0].__hs_container).toEqual({});
    expect(scopedAAs[0].__hs_task_id).toBe('web-task-1');
    expect(scopedAAs[0].isAsyncManagerTask).toBe(true);
    expect((globalThis as any).GetGlobalAA()).toBe(appAA);
  });

  it('runs task loop callbacks inside the task GlobalAA after startup', () => {
    const task = new WebAsyncManagerTask();
    task.id = 'web-task-1';
    const appAA = (globalThis as any).GetGlobalAA();
    let scopedAA: unknown;

    task.onTaskControl({ getData: () => TaskControl.Run } as any);
    task.runTaskScoped(() => {
      scopedAA = (globalThis as any).GetGlobalAA();
    });

    expect(scopedAA).not.toBe(appAA);
    expect((scopedAA as any).top).toBe(task);
    expect((scopedAA as any).__hs_task_id).toBe('web-task-1');
    expect((globalThis as any).GetGlobalAA()).toBe(appAA);
  });

  it('keeps the foreground and both task scopes when Vite reloads the task module', async () => {
    const foreground = GetGlobalAA();
    const services = foreground.__hs_container;
    vi.resetModules();
    const { WebAsyncManagerTask: ReloadedTask } = await import('./WebAsyncManagerTask');
    const tasks = ['default-0', 'imageGenerator-0'].map(id => {
      const task = new ReloadedTask();
      task.id = id;
      return task;
    });

    for (const task of tasks) {
      let startupScope: ReturnType<typeof GetGlobalAA> | undefined;
      configureMock.mockImplementationOnce(() => { startupScope = GetGlobalAA(); });
      task.control = TaskControl.Run;

      expect(startupScope?.__hs_task_id).toBe(task.id);
      expect(startupScope?.__hs_container).not.toBe(services);
      expect(task.runTaskScoped(() => GetGlobalAA())).toBe(startupScope);
      expect(GetGlobalAA()).toBe(foreground);
      expect(GetGlobalAA().__hs_container).toBe(services);
    }
    expect(tasks[0].runTaskScoped(() => GetGlobalAA())).not.toBe(tasks[1].runTaskScoped(() => GetGlobalAA()));
  });

  it('pumps a private session port in its Task scope after returning to the foreground', () => {
    const task = new WebAsyncManagerTask();
    task.id = 'video-0';
    const appAA = GetGlobalAA();
    const port = new VirtualRoMessagePort();
    let timers: TimerService;
    let callbackScope: unknown;
    let session: AsyncTaskMessageLoop;
    configureMock.mockImplementation(() => {
      const scope = GetGlobalAA();
      scope.isAsyncManagerTask = true;
      scope.__hs_container.systemService = { id: 'clock', now: () => 16, _tick() {} };
      timers = new TimerService();
      scope.__hs_container.timerService = timers;
    });
    managerCtorMock.mockImplementationOnce(function (this: any) {
      this.run = () => {
        session = new AsyncTaskMessageLoop(port, () => {
          callbackScope = GetGlobalAA();
          session.stop();
        });
        session.run();
      };
      this.runWebLoop = () => timers._tick(16);
    });

    task.onTaskControl({ getData: () => TaskControl.Run } as any);
    expect(GetGlobalAA()).toBe(appAA);
    port.pushMessage('stop');
    const manager = managerCtorMock.mock.instances[managerCtorMock.mock.instances.length - 1] as { runWebLoop(): void };
    manager.runWebLoop();

    expect(callbackScope).not.toBe(appAA);
    expect((callbackScope as any).__hs_task_id).toBe('video-0');
    expect(GetGlobalAA()).toBe(appAA);
  });

  it('runs task field function observers in the GlobalAA scope that registered them', () => {
    const task = new WebAsyncManagerTask();
    task.id = 'web-task-1';
    const appAA = (globalThis as any).GetGlobalAA();
    const taskAA = createWebTaskGlobalAA(task.id, appAA);
    let commandObserverAA: unknown;
    let eventObserverAA: unknown;

    runWithGlobalAA(taskAA, () => {
      task.observeFieldScoped('command', (event: IROSGNodeEvent<IAsyncCommand<unknown>>) => {
        expect(event.getData().id).toBe('cmd-1');
        commandObserverAA = (globalThis as any).GetGlobalAA();
      });
    });
    task.observeFieldScoped('event', () => {
      eventObserverAA = (globalThis as any).GetGlobalAA();
    });

    task.command = { id: 'cmd-1', scope: 'scope', handler: 'handler' };
    runWithGlobalAA(taskAA, () => {
      task.event = { id: 'cmd-1', state: 'completed' } as any;
    });

    expect(commandObserverAA).toBe(taskAA);
    expect(eventObserverAA).toBe(appAA);
    expect((globalThis as any).GetGlobalAA()).toBe(appAA);
  });
});
