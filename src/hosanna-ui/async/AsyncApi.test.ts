/* eslint-disable @typescript-eslint/no-explicit-any */
// NOTE: We don't call mockPlatformModules() here because this test needs the real AsyncCommand class
// Mock platform-only modules that don't exist in test environment
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { describe, beforeEach, afterEach, it, expect, beforeAll } from 'vitest';
import { AsyncCommand, AsyncCommandState, IAsyncCommandHandler } from './AsyncApi';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { AsyncCommandHandler } from './AsyncCommandHandler';
import { prepareUITestEnv } from '../lib/test-utils';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';

describe('AsyncCommand', () => {
  let mockHandler: IAsyncCommandHandler;
  let mockTimerService: TimerService;
  let testGlobalAA: any;

  beforeAll(() => {
    mockTimerService = {
      _tick: vi.fn(),
      registerTickable: vi.fn(),
      unregisterTickable: vi.fn(),
    } as unknown as TimerService;

    mockHandler = {
      handleCommand: vi.fn(),
      cancelCommand: vi.fn(),
      pauseCommand: vi.fn(),
      resumeCommand: vi.fn(),
      start: vi.fn(),
      _tick: vi.fn(),
    } as unknown as IAsyncCommandHandler;
  });

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();

    // Create mock systemService
    const mockSystemService = {
      _tick: vi.fn(),
      now: vi.fn().mockReturnValue(Date.now()),
    };

    // Create test globalAA with __hs_pre_init_commands initialized
    testGlobalAA = {
      __hs_pre_init_commands: [],
      __hs_container: {
        timerService: mockTimerService,
        asyncCommandHandler: mockHandler,
        systemService: mockSystemService,
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'timerService') {
            return mockTimerService;
          }
          if (key === 'asyncCommandHandler') {
            return mockHandler;
          }
          if (key === 'systemService') {
            return mockSystemService;
          }
          return undefined;
        }),
      },
    };

    prepareUITestEnv(testGlobalAA);

    // Get the actual globalAA object that prepareUITestEnv set up
    testGlobalAA = GetGlobalAA();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('dispatch()', () => {
    it('should dispatch command immediately when handler is available', () => {
      const command = new AsyncCommand();
      const testCommand = 'test.scope';
      const testArgs = { foo: 'bar' };
      const testCallback = vi.fn();

      command.dispatch(testCommand, testArgs, testCallback);

      expect(mockHandler.handleCommand).toHaveBeenCalledTimes(1);
      expect(mockHandler.handleCommand).toHaveBeenCalledWith(command);
      expect(command.command).toBe(testCommand);
      expect(command.args).toBe(testArgs);
      expect(command.callback).toBe(testCallback);
    });

    it('should queue command when handler is not initialized', () => {
      // Mock AppUtils.resolve to return undefined (handler not available)
      vi.spyOn(AppUtils, 'resolve').mockImplementation(() => {
        throw new Error('Service asyncCommandHandler not found');
      });

      const command = new AsyncCommand();
      const testCommand = 'test.scope';
      const testArgs = { foo: 'bar' };

      const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      command.dispatch(testCommand, testArgs);

      // Handler should not be called
      expect(mockHandler.handleCommand).not.toHaveBeenCalled();

      // Command should be queued
      expect(testGlobalAA.__hs_pre_init_commands).toHaveLength(1);
      expect(testGlobalAA.__hs_pre_init_commands[0]).toBe(command);

      // Should log queuing message
      expect(consoleInfoSpy).toHaveBeenCalledWith(
        expect.stringContaining('[AsyncCommand] Handler not initialized, queuing command for later dispatch')
      );

      consoleInfoSpy.mockRestore();
    });

    it('should initialize queue array if it does not exist', () => {
      // Mock AppUtils.resolve to return undefined
      vi.spyOn(AppUtils, 'resolve').mockImplementation(() => {
        throw new Error('Service asyncCommandHandler not found');
      });

      // Clear the queue array
      delete testGlobalAA.__hs_pre_init_commands;

      const command = new AsyncCommand();
      command.dispatch('test.scope');

      // Queue should be initialized
      expect(Array.isArray(testGlobalAA.__hs_pre_init_commands)).toBe(true);
      expect(testGlobalAA.__hs_pre_init_commands).toHaveLength(1);
    });

  });

  describe('cancel()', () => {
    it('should cancel command when handler is available', () => {
      const command = new AsyncCommand();
      command.dispatch('test.scope');

      command.cancel();

      expect(mockHandler.cancelCommand).toHaveBeenCalledTimes(1);
      expect(mockHandler.cancelCommand).toHaveBeenCalledWith(command);
    });

    it('should log warning when handler is not initialized', () => {
      vi.spyOn(AppUtils, 'resolve').mockImplementation(() => {
        throw new Error('Service asyncCommandHandler not found');
      });

      const command = new AsyncCommand();
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      command.cancel();

      expect(mockHandler.cancelCommand).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[AsyncCommand] Handler not initialized, cannot cancel command')
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('pause()', () => {
    it('should pause command when handler is available', () => {
      const command = new AsyncCommand();
      command.dispatch('test.scope');

      command.pause();

      expect(mockHandler.pauseCommand).toHaveBeenCalledTimes(1);
      expect(mockHandler.pauseCommand).toHaveBeenCalledWith(command);
    });

    it('should log warning when handler is not initialized', () => {
      vi.spyOn(AppUtils, 'resolve').mockImplementation(() => {
        throw new Error('Service asyncCommandHandler not found');
      });

      const command = new AsyncCommand();
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      command.pause();

      expect(mockHandler.pauseCommand).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[AsyncCommand] Handler not initialized, cannot pause command')
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('resume()', () => {
    it('should resume command when handler is available', () => {
      const command = new AsyncCommand();
      command.dispatch('test.scope');

      command.resume();

      expect(mockHandler.resumeCommand).toHaveBeenCalledTimes(1);
      expect(mockHandler.resumeCommand).toHaveBeenCalledWith(command);
    });

    it('should log warning when handler is not initialized', () => {
      vi.spyOn(AppUtils, 'resolve').mockImplementation(() => {
        throw new Error('Service asyncCommandHandler not found');
      });

      const command = new AsyncCommand();
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      command.resume();

      expect(mockHandler.resumeCommand).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[AsyncCommand] Handler not initialized, cannot resume command')
      );

      consoleWarnSpy.mockRestore();
    });
  });
});

describe('AsyncCommandHandler - Pre-init Queue Processing', () => {
  let mockTimerService: TimerService;
  let testGlobalAA: any;
  let handler: AsyncCommandHandler;

  beforeAll(() => {
    mockTimerService = {
      _tick: vi.fn(),
      registerTickable: vi.fn(),
      unregisterTickable: vi.fn(),
    } as unknown as TimerService;
  });

  beforeEach(() => {
    vi.clearAllMocks();

    // Create mock systemService
    const mockSystemService = {
      _tick: vi.fn(),
      now: vi.fn().mockReturnValue(Date.now()),
    };

    // Create test globalAA with __hs_pre_init_commands initialized
    testGlobalAA = {
      __hs_pre_init_commands: [],
      __hs_container: {
        timerService: mockTimerService,
        systemService: mockSystemService,
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'timerService') {
            return mockTimerService;
          }
          if (key === 'systemService') {
            return mockSystemService;
          }
          return undefined;
        }),
      },
    };

    prepareUITestEnv(testGlobalAA);

    // Get the actual globalAA object that prepareUITestEnv set up
    testGlobalAA = GetGlobalAA();

    handler = new AsyncCommandHandler();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should process queued commands when handler starts', () => {
    // Create commands and queue them
    const command1 = new AsyncCommand();
    command1.command = 'test.scope1';
    command1._scope = 'test';
    command1._handler = 'scope1';
    command1.taskId = 'default';

    const command2 = new AsyncCommand();
    command2.command = 'test.scope2';
    command2._scope = 'test';
    command2._handler = 'scope2';
    command2.taskId = 'default';

    testGlobalAA.__hs_pre_init_commands = [command1, command2];

    const handleCommandSpy = vi.spyOn(handler, 'handleCommand');

    // Start the handler
    handler.start({ default: 1 });

    // Should process both queued commands
    expect(handleCommandSpy).toHaveBeenCalledTimes(2);
    expect(handleCommandSpy).toHaveBeenCalledWith(command1);
    expect(handleCommandSpy).toHaveBeenCalledWith(command2);

    // Queue should be cleared
    expect(testGlobalAA.__hs_pre_init_commands).toHaveLength(0);
  });

  it('should log when processing queued commands', () => {
    const command = new AsyncCommand();
    command.command = 'test.scope';
    command._scope = 'test';
    command._handler = 'scope';
    command.taskId = 'default';

    testGlobalAA.__hs_pre_init_commands = [command];

    const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    handler.start({ default: 1 });

    expect(consoleInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining('[AsyncCommandHandler] Processing')
    );
    expect(consoleInfoSpy).toHaveBeenCalledWith(
      expect.stringContaining('[AsyncCommandHandler] ✅ Processed')
    );

    consoleInfoSpy.mockRestore();
  });

  it('should continue processing remaining commands if one fails', () => {
    const command1 = new AsyncCommand();
    command1.command = 'test.scope1';
    command1._scope = 'test';
    command1._handler = 'scope1';
    command1.taskId = 'default';

    const command2 = new AsyncCommand();
    command2.command = 'test.scope2';
    command2._scope = 'test';
    command2._handler = 'scope2';
    command2.taskId = 'default';

    testGlobalAA.__hs_pre_init_commands = [command1, command2];

    const handleCommandSpy = vi.spyOn(handler, 'handleCommand');
    handleCommandSpy.mockImplementation((cmd) => {
      if (cmd === command1) {
        throw new Error('Test error');
      }
    });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    handler.start({ default: 1 });

    // Should attempt to process both commands
    expect(handleCommandSpy).toHaveBeenCalledTimes(2);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[AsyncCommandHandler] Failed to process queued command'),
      expect.any(Error)
    );

    // Queue should still be cleared
    expect(testGlobalAA.__hs_pre_init_commands).toHaveLength(0);

    consoleErrorSpy.mockRestore();
  });

  it('should handle empty queue gracefully', () => {
    testGlobalAA.__hs_pre_init_commands = [];

    const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    handler.start({ default: 1 });

    // Should not log processing message for empty queue
    expect(consoleInfoSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('[AsyncCommandHandler] Processing')
    );

    consoleInfoSpy.mockRestore();
  });

});
