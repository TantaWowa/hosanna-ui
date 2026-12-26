/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '../lib/test-utils';
mockPlatformModules();

import { describe, beforeEach, it, expect, afterAll, beforeAll } from 'vitest';
import jest from 'jest-mock';
import { HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNTask } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../lib/test-utils';
import { AsyncManager } from './AsyncManager';
import { AbstractAsyncHandler } from './AbstractAsyncHandler';
import { HsFetch } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { AsyncCommandState, IAsyncCommand, IAsyncEvent } from './AsyncApi';
import { WebAsyncManagerTask } from '../targets/web/app/WebAsyncManagerTask';
import { VirtualSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/VirtualSGNode';

let asyncManager: AsyncManager;
let mockTaskNode: ISGNTask;
let mockSystemService: ISystemService;
let mockTimerService: TimerService;
let mockPort: ISGROMessagePort;

function createAsyncManager() {
  mockTaskNode = {
    observeField: jest.fn(),
  } as unknown as ISGNTask;

  mockSystemService = {
    _tick: jest.fn(),
  } as unknown as ISystemService;

  mockTimerService = {
    _tick: jest.fn(),
    registerTickable: jest.fn(),
    unregisterTickable: jest.fn(),
  } as unknown as TimerService;

  mockPort = {
    GetMessage: jest.fn(),
  } as unknown as ISGROMessagePort;

  ioc.systemService = mockSystemService;
  ioc.timerService = mockTimerService;

  asyncManager = new AsyncManager(mockTaskNode);
  asyncManager['systemService'] = mockSystemService;
  asyncManager['timerService'] = mockTimerService;
  asyncManager['port'] = mockPort;
  asyncManager['commandHandlerClazzByScope'] = {};
  return asyncManager;
}

let ioc: any = {};
describe('AsyncManager', () => {
  beforeAll(() => {
    ioc = {
      systemService: mockSystemService,
      timerService: mockTimerService,
    };
    prepareUITestEnv({
      __hs_container: ioc,
    });
  });

  afterAll(() => {
    if (asyncManager) {
      clearInterval(asyncManager.runInterval! as any);
    }
  });

  beforeEach(() => {
    asyncManager = createAsyncManager();
  });

  it('loads the generated command maps during construction', () => {
    const manager = new AsyncManager(mockTaskNode);
    const info = hs_GetAsyncManagerGeneratedInfo();
    expect(manager['commandHandlerClazzByScope']).toBe(info.handlerMap);
    expect(manager['functionMap']).toBe(info.functionMap);
  });

  describe('Initialization and environment setup', () => {
    it('should initialize environment and register dependencies', () => {
      asyncManager = createAsyncManager();
      asyncManager.initializeEnvironment();

      //ensure that the hsFetch, eventDispatcher and eventQueue are registered
      expect(ioc['hsFetch']).toBeInstanceOf(HsFetch);
      expect(ioc['eventDispatcher']).toBe(asyncManager['eventDispatcher']);
      expect(ioc['eventQueue']).toBe(asyncManager['eventQueue']);
    });

    it('polls web task message ports every 100ms', () => {
      expect(asyncManager['loopFrequency']).toBe(100);
    });
  });

  //FIX THIS TEST
  describe.skip('Main Loop', () => {
    it('should call systemService and timerService ticks during runLoop', () => {
      asyncManager.runLoop();

      expect(mockSystemService._tick).toHaveBeenCalled();
      expect(mockTimerService._tick).toHaveBeenCalled();
    });

    it('should process command from message port if available', () => {
      const mockCommand: IAsyncCommand<unknown> = {
        id: '1',
        scope: 'TestScope',
        handler: 'testHandler',
      } as IAsyncCommand<unknown>;
      (mockPort.GetMessage as jest.Mock).mockReturnValue(mockCommand);

      const spyProcessCommand = jest.spyOn(asyncManager as any, 'processCommand');
      asyncManager.runLoop();

      expect(spyProcessCommand).toHaveBeenCalledWith(mockCommand);
    });
  });

  describe('Command Lifecycle', () => {
    it('should complete command with event and dispatch it', () => {
      const mockEvent: IAsyncEvent<any> = {
        id: '1',
        data: {},
        progress: 1,
        state: AsyncCommandState.Completed,
      };
      const spyDispatch = jest.spyOn(asyncManager['eventDispatcher'], 'dispatch');

      asyncManager['commandRegistry'].set(mockEvent.id, {} as IAsyncCommand<unknown>);
      asyncManager.completeCommandWithEvent(mockEvent);

      expect(spyDispatch).toHaveBeenCalledWith(mockEvent);
      expect(asyncManager['commandRegistry'].has(mockEvent.id)).toBe(false);
    });
  });

  describe('Command Processing', () => {
    it('preserves context and video identities when reading an init command set before task startup', () => {
      const task = new WebAsyncManagerTask();
      const context = new VirtualSGNode();
      const video = new VirtualSGNode();
      context.addField('video', 'node', false);
      context.setField('video', video);
      video.addField('context', 'node', false);
      video.setField('context', context);
      const args = { context, media: { title: 'Initial', nodes: [video] } };
      task.command = { id: 'video-session', scope: 'Video', handler: 'Begin', args };
      const handled: IAsyncCommand<typeof args>[] = [];
      class VideoHandler {
        handleCommand(command: IAsyncCommand<typeof args>) { handled.push(command); }
      }
      asyncManager.taskNode = task;
      asyncManager['commandHandlerClazzByScope'] = { Video: VideoHandler };

      asyncManager['processExistingCommandIfPresent']();

      expect(handled).toHaveLength(1);
      expect(handled[0].args?.context).toBe(context);
      expect(handled[0].args?.media.nodes[0]).toBe(video);
      expect(handled[0].args).not.toBe(args);
      expect(handled[0].args?.media).not.toBe(args.media);
      expect(handled[0].args?.context.getField('video').getField('context')).toBe(context);
    });

    it('calls the mapped instance method once with its receiver and reports lookup failures', () => {
      ioc.hsFetch = {};
      ioc.developerUtils = {};
      class Commands extends AbstractAsyncHandler {
        calls = 0;
        run(command: IAsyncCommand<unknown>) {
          this.calls++;
          this.complete({ id: command.id, state: AsyncCommandState.Completed, data: command.args });
        }
      }

      asyncManager['commandHandlerClazzByScope'] = { Test: Commands };
      asyncManager['functionMap'] = { Test: { Run: 'run', Bad: 'manager' } };
      const args = { value: false };
      const command = { id: 'first', scope: 'Test', handler: 'Run', args };
      asyncManager['processCommand'](command);
      expect(asyncManager.taskNode.event).toEqual({ id: 'first', state: AsyncCommandState.Completed, data: args });
      expect(asyncManager.taskNode.event?.data).toBe(args);

      asyncManager['processCommand']({ ...command, id: 'second', handler: 'Missing' });
      expect(asyncManager.taskNode.event).toEqual({
        id: 'second', state: AsyncCommandState.Failed, data: 'Unknown Task command Test.Missing',
      });
      asyncManager['processCommand']({ ...command, id: 'third', handler: 'Bad' });
      expect(asyncManager.taskNode.event).toEqual({
        id: 'third', state: AsyncCommandState.Failed, data: 'Failed Task command Test.Bad',
      });
      const instance = asyncManager['commandHandlersByScope'].Test;
      expect(instance).toMatchObject({ calls: 1 });
      expect(() => instance.handleCommand({ ...command, handler: 'Bad' })).toThrow(TypeError);
      expect(asyncManager['commandRegistry'].size).toBe(0);
    });

    it('should register and execute a command if handler is found', () => {
      const mockHandler = { handleCommand: jest.fn() };
      const mockCommand: IAsyncCommand<unknown> = {
        id: 'testCommand',
        scope: 'TestScope',
        handler: 'handle',
      };

      asyncManager['commandHandlersByScope']['TestScope'] = mockHandler;
      const spyRegisterCommand = jest.spyOn(asyncManager as any, 'registerCommand');

      asyncManager['processCommand'](mockCommand);

      expect(spyRegisterCommand).toHaveBeenCalledWith(mockCommand);
      expect(mockHandler.handleCommand).toHaveBeenCalledWith(mockCommand);
    });

    it('should log error if no handler is found for a command', () => {
      const mockCommand: IAsyncCommand<unknown> = {
        id: 'testCommand',
        scope: 'InvalidScope',
        handler: 'handle',
      };

      asyncManager['processCommand'](mockCommand);
    });

    it('should instantiate new command handler if not yet instantiated', () => {
      const mockCommand: IAsyncCommand<unknown> = {
        id: 'testCommand',
        scope: 'TestScope',
        handler: 'handle',
      };

      // Mock handler class with a Jest mock function for handleCommand
      class MockHandler {

        constructor(readonly manager: AsyncManager, readonly functionMap: Record<string, string>) { }
        handleCommand = jest.fn();
      }

      // Assign the mock class to commandHandlerClazzByScope
      asyncManager['commandHandlerClazzByScope']['TestScope'] = MockHandler;
      asyncManager['functionMap'] = { TestScope: { handle: 'handleCommand' } };

      const spyRegisterCommand = jest.spyOn(asyncManager as any, 'registerCommand');

      // Process the command, which should instantiate the handler and call handleCommand
      asyncManager['processCommand'](mockCommand);

      // Capture the instantiated handler from commandHandlersByScope
      const handlerInstance = asyncManager['commandHandlersByScope']['TestScope'];

      // Verify registerCommand was called
      expect(spyRegisterCommand).toHaveBeenCalledWith(mockCommand);

      // Verify handleCommand was called on the handler instance
      expect(handlerInstance).toMatchObject({ manager: asyncManager, functionMap: { handle: 'handleCommand' } });
      expect(handlerInstance.handleCommand).toHaveBeenCalledWith(mockCommand);
    });
  });

  describe('Command Cancellation', () => {
    it('should cancel command and log info', () => {
      const mockCommand: IAsyncCommand<unknown> = {
        id: 'testCommand',
        scope: 'TestScope',
        handler: 'handle',
        cancellationToken: new HsCancellationToken(),
      };

      asyncManager['commandRegistry'].set(mockCommand.id, mockCommand);
      asyncManager.cancelCommand(mockCommand.id);

      expect(mockCommand.cancellationToken!.isCancellationRequested()).toBe(true);
    });

    it('should do nothing if command to cancel does not exist', () => {
      asyncManager.cancelCommand('nonexistentCommandId');
    });
  });

  describe('Command Processing on Initialization', () => {
    it('should process existing command before observer is set up', () => {
      const mockCommand: IAsyncCommand<unknown> = {
        id: 'existingCommand',
        scope: 'TestScope',
        handler: 'handle',
      };

      // Set command on task node before observer is set up (simulating race condition)
      (mockTaskNode as any).command = mockCommand;

      const mockHandler = { handleCommand: jest.fn() };
      asyncManager['commandHandlersByScope']['TestScope'] = mockHandler;
      const spyProcessCommand = jest.spyOn(asyncManager as any, 'processCommand');

      // Test the extracted method directly
      asyncManager['processExistingCommandIfPresent']();

      expect(spyProcessCommand).toHaveBeenCalledWith(mockCommand);
    });

    it('should handle error when processing existing command fails', () => {
      const mockCommand: IAsyncCommand<unknown> = {
        id: 'existingCommand',
        scope: 'TestScope',
        handler: 'handle',
      };

      (mockTaskNode as any).command = mockCommand;

      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => { });
      const spyProcessCommand = jest.spyOn(asyncManager as any, 'processCommand').mockImplementation(() => {
        throw new Error('Test error');
      });

      // Test the extracted method directly
      asyncManager['processExistingCommandIfPresent']();

      expect(spyProcessCommand).toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('[AsyncManager] Error processing existing command:'),
        expect.any(Error)
      );
      consoleErrorSpy.mockRestore();
    });

    it('should do nothing when no existing command is present', () => {
      // Ensure no command is set
      (mockTaskNode as any).command = undefined;

      const spyProcessCommand = jest.spyOn(asyncManager as any, 'processCommand');

      asyncManager['processExistingCommandIfPresent']();

      expect(spyProcessCommand).not.toHaveBeenCalled();
    });
  });
});
/**
 });
 */
