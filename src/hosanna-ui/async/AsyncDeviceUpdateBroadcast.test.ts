import { describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { HsInternalCommand, ISystemDeviceInfoEventData, ISystemEvent, SystemEventType } from '../hosanna-api';
import { AsyncCommandQueue } from './AsyncCommandQueue';
import { IAsyncCommand } from './AsyncApi';
import { IHosannaCurrentDesignResolution } from '../lib/HosannaDeviceUpdateManager';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { AsyncCommandHandler } from './AsyncCommandHandler';

interface TestTask {
  id: string;
  command?: unknown;
}

function setQueueTasks(queue: AsyncCommandQueue, tasks: TestTask[]): void {
  (queue as unknown as { tasks: TestTask[] }).tasks = tasks;
}

describe('async device update broadcast', () => {
  it('broadcasts roDeviceInfoEvent updates directly to every task in a queue', () => {
    const queue = new AsyncCommandQueue('default');
    const tasks: TestTask[] = [{ id: 'default-0' }, { id: 'default-1' }];
    const event: ISystemEvent<ISystemDeviceInfoEventData> = {
      type: SystemEventType.RoDeviceInfoEvent,
      data: { linkStatus: true },
    };

    setQueueTasks(queue, tasks);
    queue.broadcastSystemDeviceInfoEvent(event);

    const commands = tasks.map(task => task.command as IAsyncCommand<{ event: ISystemEvent<ISystemDeviceInfoEventData> }>);
    expect(commands).toHaveLength(2);
    expect(commands[0]).toMatchObject({
      scope: HsInternalCommand.SystemDeviceInfoEvent,
      handler: '',
      taskId: 'default',
      args: { event },
    });
    expect(commands[1]).toMatchObject({
      scope: HsInternalCommand.SystemDeviceInfoEvent,
      handler: '',
      taskId: 'default',
      args: { event },
    });
    expect(commands[0].id).not.toBe(commands[1].id);
  });

  it('broadcasts currentDesignResolution updates directly to every task in a queue', () => {
    const queue = new AsyncCommandQueue('metrics');
    const tasks: TestTask[] = [{ id: 'metrics-0' }];
    const update: IHosannaCurrentDesignResolution = {
      reason: 'orientation',
      orientation: DeviceLayoutOrientation.Landscape,
      expression: Expression.TV,
      designWidth: 852,
      designHeight: 393,
    };

    setQueueTasks(queue, tasks);
    queue.broadcastCurrentDesignResolution(update);

    const command = tasks[0].command as IAsyncCommand<{ update: IHosannaCurrentDesignResolution }>;
    expect(command).toMatchObject({
      scope: HsInternalCommand.CurrentDesignResolutionChanged,
      handler: '',
      taskId: 'metrics',
      args: { update },
    });
  });

  it('replays the latest render-side device update snapshot into newly available queues', () => {
    new IoCContainer([{ key: 'timerService', value: { registerTickable: vi.fn(), unregisterTickable: vi.fn() } }]);
    const handler = new AsyncCommandHandler();
    const event: ISystemEvent<ISystemDeviceInfoEventData> = {
      type: SystemEventType.RoDeviceInfoEvent,
      data: { internetStatus: true },
    };
    const update: IHosannaCurrentDesignResolution = {
      reason: 'viewport',
      designWidth: 1920,
      designHeight: 1080,
    };
    const queue = {
      broadcastDeviceUpdateSnapshot: vi.fn(),
    } as unknown as AsyncCommandQueue;

    handler.broadcastSystemDeviceInfoEvent(event);
    handler.broadcastCurrentDesignResolution(update);

    const internals = handler as unknown as {
      commandQueuesByTaskId: Map<string, AsyncCommandQueue>;
      replayDeviceUpdatesToTasks(): void;
    };
    internals.commandQueuesByTaskId.set('default', queue);
    internals.replayDeviceUpdatesToTasks();

    expect(queue.broadcastDeviceUpdateSnapshot).toHaveBeenCalledWith(event, update, true);
  });
});
