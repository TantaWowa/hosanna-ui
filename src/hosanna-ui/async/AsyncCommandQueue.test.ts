/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { AsyncCommandQueue } from './AsyncCommandQueue';
import { AsyncCommand, AsyncCommandState } from './AsyncApi';
import { describe, beforeEach, it, expect, beforeAll } from 'vitest';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { TaskControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../lib/test-utils';

describe.skip('AsyncCommandQueue', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {},
    });

    global['CreateObject'] = vi.fn((objectType: string) => {
      if (objectType === 'roSGNode') {
        return {
          id: '',
          control: TaskControl.Run,
          functionName: '',
          observeFieldScoped: vi.fn(),
        } as any;
      }
      throw new Error(`Unexpected CreateObject type: ${objectType}`);
    });
  });

  beforeEach(() => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
  });

  describe('Task Creation', () => {
    it('should create tasks with correct IDs for a task pool', () => {
      const queue = new AsyncCommandQueue('analytics');
      queue.createTasks(2);

      const tasks = queue.getTasks();
      expect(tasks).toHaveLength(2);
      expect(tasks[0].id).toBe('analytics-0');
      expect(tasks[1].id).toBe('analytics-1');
    });

    it('should create tasks with default pool ID format', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);

      const tasks = queue.getTasks();
      expect(tasks).toHaveLength(1);
      expect(tasks[0].id).toBe('default-0');
    });
  });

  describe('Command Handling', () => {
    it('should handle a command and add it to the queue', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});

      queue.handleCommand(command);

      expect(command.state).toBe(AsyncCommandState.Pending);
    });

    it('should process command queue and dispatch commands', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});

      queue.handleCommand(command);
      queue.processCommandQueue();

      // Command should be dispatched (assignedTask should be set)
      expect(command.assignedTask).toBeDefined();
    });
  });

  describe('Command Cancellation', () => {
    it('should cancel a pending command', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});

      queue.handleCommand(command);
      queue.cancelCommand(command);

      // Command should be removed from queue
      queue.processCommandQueue();
      expect(command.assignedTask).toBeUndefined();
    });
  });

  describe('Command Pause/Resume', () => {
    it('should pause a running command', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});

      queue.handleCommand(command);
      queue.processCommandQueue();
      queue.pauseCommand(command);

      expect(command.state).toBe(AsyncCommandState.Pending);
    });

    it('should resume a paused command', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});

      queue.handleCommand(command);
      queue.processCommandQueue();
      queue.pauseCommand(command);
      queue.resumeCommand(command);

      expect(command.state).toBe(AsyncCommandState.Pending);
    });
  });

  describe('Promise Rejection', () => {
    it('should reject promise when no tasks are available to dispatch command', () => {
      const queue = new AsyncCommandQueue('default');
      // Don't create tasks, so queue has no tasks available
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});

      const rejectSpy = vi.spyOn(command.promise!, 'reject');
      queue.handleCommand(command);
      queue.processCommandQueue();

      expect(rejectSpy).toHaveBeenCalledWith(expect.any(Error));
      expect(rejectSpy).toHaveBeenCalledWith(expect.objectContaining({
        message: expect.stringContaining('No tasks available in task pool "default"')
      }));
    });

    it('should log error when command has no promise to reject', () => {
      const queue = new AsyncCommandQueue('default');
      // Don't create tasks
      const command = new AsyncCommand();
      command.dispatch('TestScope.handle', {});
      // Remove the promise to test the error path
      command.promise = undefined;

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      queue.handleCommand(command);
      queue.processCommandQueue();

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Command'),
        expect.stringContaining('has no promise to reject!')
      );
      consoleErrorSpy.mockRestore();
    });
  });

  describe('Command Queue Processing', () => {
    it('should copy command queue array before clearing to prevent iteration issues', () => {
      const queue = new AsyncCommandQueue('default');
      queue.createTasks(1);
      const command1 = new AsyncCommand();
      command1.dispatch('TestScope.handle1', {});
      const command2 = new AsyncCommand();
      command2.dispatch('TestScope.handle2', {});
      const command3 = new AsyncCommand();
      command3.dispatch('TestScope.handle3', {});

      queue.handleCommand(command1);
      queue.handleCommand(command2);
      queue.handleCommand(command3);

      // Verify all commands are in the queue
      expect((queue as any).commandQueue.length).toBe(3);

      // Process the queue - this should copy the array before clearing
      queue.processCommandQueue();

      // Queue should be cleared after processing
      expect((queue as any).commandQueue.length).toBe(0);

      // All commands should have been dispatched (assignedTask should be set)
      expect(command1.assignedTask).toBeDefined();
      expect(command2.assignedTask).toBeDefined();
      expect(command3.assignedTask).toBeDefined();
    });
  });
});
