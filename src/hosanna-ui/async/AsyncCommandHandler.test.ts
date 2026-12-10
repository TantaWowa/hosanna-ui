/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '../lib/test-utils';
mockPlatformModules();

import { describe, beforeEach, afterEach, it, expect, beforeAll } from 'vitest';
import jest from 'jest-mock';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ISGIMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { WebRoMessagePort } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoMessagePort';
import { WebAsyncManagerTask } from '../targets/web/app/WebAsyncManagerTask';
import { prepareUITestEnv } from '../lib/test-utils';
import { AsyncCommandHandler } from './AsyncCommandHandler';
import { AsyncCommand, AsyncCommandState, ITaskConfigJson } from './AsyncApi';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { IAsyncManager } from './AbstractAsyncHandler';

let mockTimerService: TimerService;
let mockAsyncManager: IAsyncManager;

describe.skip('AsyncCommandHandler', () => {
  beforeAll(() => {
    mockTimerService = {
      _tick: jest.fn(),
      registerTickable: jest.fn(),
      unregisterTickable: jest.fn(),
    } as unknown as TimerService;

    mockAsyncManager = {
      completeCommandWithEvent: jest.fn(),
      cancelCommand: jest.fn(),
      taskNode: {} as any,
      taskId: 'test-task-1',
    } as unknown as IAsyncManager;

    prepareUITestEnv({
      __hs_container: {
        timerService: mockTimerService,
        asyncManager: mockAsyncManager,
      },
      __hs_ioc: {
        resolve: jest.fn().mockImplementation((key: unknown) => {
          if (key === 'timerService') {
            return mockTimerService;
          }
          if (key === 'asyncManager') {
            return mockAsyncManager;
          }
          return undefined;
        }),
      },
    });


    global['CreateObject'] = jest.fn((objectType, ...args) => {
      if (objectType === 'roSGNode') {
        return {
          control: TaskControl.Run,
          observeField: jest.fn(),
        } as any;
      } else if (objectType === 'roMessagePort') {
        return {
          postMessage: jest.fn(),
          WaitMessage: jest.fn(),
          PushMessage: jest.fn(),
          GetMessage: jest.fn(),
          PeekMessage: jest.fn(),
        } as ISGIMessagePort;
      }
      throw new Error(`Unexpected CreateObject type: ${objectType}`);
    });
  });

  beforeEach(() => {
    // mockTask = {
    //   control: TaskControl.Run,
    //   observeField: jest.fn(),
    // } as unknown as jest.Mocked<ISGNTask>;
  });

  afterEach(() => {
    //FIXME - doest not work
    // jest.clearAllMocks();
  });

  describe('Task Creation', () => {
    let mockWebHosannaTask: jest.Mocked<WebAsyncManagerTask>;
    let mockMessagePort: jest.Mocked<WebRoMessagePort>;

    beforeEach(() => {
      //remove the spy on AppUtils.getPlatform
      jest.spyOn(AppUtils, 'getPlatform').mockRestore();

      mockWebHosannaTask = {
        control: TaskControl.Run,
        observeField: jest.fn(),
      } as unknown as jest.Mocked<WebAsyncManagerTask>;


      global['CreateObject'] = jest.fn((objectType, ...args) => {
        if (objectType === 'roSGNode') {
          return mockWebHosannaTask as any;
        }
        if (objectType === 'roMessagePort') {

          //CHECK ME
          //CHECK ME
          //CHECK ME
          //CHECK ME
          //CHECK ME
          //CHECK ME
          //CHECK ME
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          return mockMessagePort as any;
        }
        throw new Error(`Unexpected CreateObject type: ${objectType}`);
      });
    });

    describe('when platform is Roku', () => {
      it('should create Roku tasks and set them to TaskControl.Run', () => {
        jest.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

        const asyncCommandHandler = new AsyncCommandHandler();
        asyncCommandHandler['timerService'] = mockTimerService;
        const taskConfig: ITaskConfigJson = { default: 2 };
        asyncCommandHandler.start(taskConfig);

        expect(global.CreateObject).toHaveBeenCalledTimes(2);
        const defaultQueue = asyncCommandHandler['commandQueuesByTaskId'].get('default');
        expect(defaultQueue).toBeDefined();
        expect(defaultQueue!.getTaskCount()).toBe(2);
      });
    });

    describe('when platform is Web', () => {
      it('should create WebAsyncManagerTask instances and set them to TaskControl.Run', () => {
        const asyncCommandHandler = new AsyncCommandHandler();
        asyncCommandHandler['timerService'] = mockTimerService;
        const taskConfig: ITaskConfigJson = { default: 2 };
        asyncCommandHandler.start(taskConfig);

        const defaultQueue = asyncCommandHandler['commandQueuesByTaskId'].get('default');
        expect(defaultQueue).toBeDefined();
        expect(defaultQueue!.getTaskCount()).toBe(2);

        const tasks = defaultQueue!.getTasks();
        tasks.forEach((task) => {
          expect(task).toBeInstanceOf(WebAsyncManagerTask);
          expect(task.control).toBe(TaskControl.Run);
        });
      });

      it('should create multiple task pools from config', () => {
        const asyncCommandHandler = new AsyncCommandHandler();
        asyncCommandHandler['timerService'] = mockTimerService;
        const taskConfig: ITaskConfigJson = { default: 1, analytics: 2, storeOnly: 1 };
        asyncCommandHandler.start(taskConfig);

        expect(asyncCommandHandler['commandQueuesByTaskId'].size).toBe(3);
        expect(asyncCommandHandler['commandQueuesByTaskId'].get('default')!.getTaskCount()).toBe(1);
        expect(asyncCommandHandler['commandQueuesByTaskId'].get('analytics')!.getTaskCount()).toBe(2);
        expect(asyncCommandHandler['commandQueuesByTaskId'].get('storeOnly')!.getTaskCount()).toBe(1);
      });
    });
  });

  describe('AsyncCommandHandler - Command Dispatching', () => {
    it('should handle a command and route it to default pool', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 2 };
      asyncCommandHandler.start(taskConfig);
      const mockCommand = new AsyncCommand();
      mockCommand.taskId = 'default';
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());

      asyncCommandHandler.handleCommand(mockCommand);
      asyncCommandHandler._tick(0); // Process the command

      const defaultQueue = asyncCommandHandler['commandQueuesByTaskId'].get('default');
      expect(defaultQueue).toBeDefined();
    });

    it('should route command to correct task pool based on taskId', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 1, analytics: 2 };
      asyncCommandHandler.start(taskConfig);

      const analyticsCommand = new AsyncCommand();
      analyticsCommand.taskId = 'analytics';
      analyticsCommand.dispatch('TestScope.handle', {}, jest.fn());

      asyncCommandHandler.handleCommand(analyticsCommand);
      asyncCommandHandler._tick(0);

      const analyticsQueue = asyncCommandHandler['commandQueuesByTaskId'].get('analytics');
      expect(analyticsQueue).toBeDefined();
    });

    it('should default to default pool when taskId is not specified', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 1 };
      asyncCommandHandler.start(taskConfig);
      const mockCommand = new AsyncCommand();
      // taskId defaults to 'default'
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());

      asyncCommandHandler.handleCommand(mockCommand);
      asyncCommandHandler._tick(0);

      const defaultQueue = asyncCommandHandler['commandQueuesByTaskId'].get('default');
      expect(defaultQueue).toBeDefined();
    });

    it('should cancel a pending command, before it is assigned a task', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 2 };
      asyncCommandHandler.start(taskConfig);
      const mockCommand = new AsyncCommand();
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());
      asyncCommandHandler.handleCommand(mockCommand);

      asyncCommandHandler.cancelCommand(mockCommand);

      // Command should be cancelled
      expect(mockCommand.state).toBe(AsyncCommandState.Cancelled);
    });

    it('should cancel a command that is already assigned to a task', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 2 };
      asyncCommandHandler.start(taskConfig);
      const mockCommand = new AsyncCommand();
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());
      asyncCommandHandler.handleCommand(mockCommand);
      asyncCommandHandler._tick(0); // Process the command

      asyncCommandHandler.cancelCommand(mockCommand);
      asyncCommandHandler._tick(0); // Process the command

      expect(mockCommand.state).toBe(AsyncCommandState.Cancelled);
    });

    it('should pause a command', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 2 };
      asyncCommandHandler.start(taskConfig);
      const mockCommand = new AsyncCommand();
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());
      asyncCommandHandler.handleCommand(mockCommand);
      asyncCommandHandler._tick(0); // Process the command

      asyncCommandHandler.pauseCommand(mockCommand);

      // Command should be paused
      expect(mockCommand.state).toBe(AsyncCommandState.Pending);
    });

    it('should resume a paused command', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 2 };
      asyncCommandHandler.start(taskConfig);
      const mockCommand = new AsyncCommand();
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());
      asyncCommandHandler.handleCommand(mockCommand);
      asyncCommandHandler._tick(0); // Process the command
      asyncCommandHandler.pauseCommand(mockCommand);

      asyncCommandHandler.resumeCommand(mockCommand);
      asyncCommandHandler._tick(0); // Process the resumed command

      // Command should be back in queue
      expect(mockCommand.state).toBe(AsyncCommandState.Pending);
    });

    it('should reject promise when no default queue is available', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      // Don't start the handler, so no queues exist
      const mockCommand = new AsyncCommand();
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());
      mockCommand.taskId = 'nonexistent';

      const rejectSpy = jest.spyOn(mockCommand.promise!, 'reject');
      asyncCommandHandler.handleCommand(mockCommand);

      expect(rejectSpy).toHaveBeenCalledWith(expect.any(Error));
      expect(rejectSpy).toHaveBeenCalledWith(expect.objectContaining({
        message: expect.stringContaining('No queue available for taskId "nonexistent" and no default queue found')
      }));
    });

    it('should reject promise when processing pre-init queued command fails', () => {
      const asyncCommandHandler = new AsyncCommandHandler();
      asyncCommandHandler['timerService'] = mockTimerService;
      const taskConfig: ITaskConfigJson = { default: 2 };

      // Create a command that will fail when processed
      const mockCommand = new AsyncCommand();
      mockCommand.dispatch('TestScope.handle', {}, jest.fn());

      // Manually add to pre-init queue to simulate pre-init scenario
      const globalAA: any = {};
      globalAA.__hs_pre_init_commands = [mockCommand];
      (global as any).GetGlobalAA = jest.fn(() => globalAA);

      // Mock handleCommand to throw an error
      jest.spyOn(asyncCommandHandler, 'handleCommand').mockImplementation(() => {
        throw new Error('Test error');
      });

      const rejectSpy = jest.spyOn(mockCommand.promise!, 'reject');
      asyncCommandHandler.start(taskConfig);

      expect(rejectSpy).toHaveBeenCalledWith(expect.any(Error));
      expect(rejectSpy).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Test error'
      }));
    });
  });
});
