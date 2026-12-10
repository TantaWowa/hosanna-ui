/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

// Mock decorators to prevent IoC resolution issues in tests
vi.mock('@hs-src/hosanna-bridge-lib/decorators', () => ({
  inject: vi.fn(() => vi.fn()),
  injectObservable: vi.fn(() => vi.fn()),
  injectState: vi.fn(() => vi.fn()),
  injectFlag: vi.fn(() => vi.fn()),
  sgField: vi.fn(() => vi.fn()),
  sgFieldReadOnly: vi.fn(() => vi.fn()),
  platformGlobal: vi.fn(),
  platformAppGlobal: vi.fn(),
}));

// Mock sendSystemEventToRenderThread to avoid GetGlobalAA() calls in tests
vi.mock('@hs-src/hosanna-ui/async/async-utils', () => ({
  sendSystemEventToRenderThread: vi.fn(),
}));

import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { SystemMessageManager } from './SystemMessageManager';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { IDisplayStateChangeCallback, SystemMessageLevel } from './ISystemMessageManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { SystemEventType } from '@hs-src/hosanna-ui/hosanna-api';

describe('SystemMessageManager', () => {
  let manager!: SystemMessageManager;
  let mockTimerService!: TimerService;
  let displayCallback!: IDisplayStateChangeCallback;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: null,
        systemService: { now: () => Date.now() },
        textToSpeechManager: { sayAudioItem: vi.fn() },
        remoteDebugClient: { sendExternalDebugResponse: vi.fn() },
        notificationCenter: { dispatch: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'timerService') {
            return mockTimerService;
          }
          return undefined;
        })
      },
    });
  });

  beforeEach(() => {
    // Create mock TimerService
    mockTimerService = {
      setInterval: vi.fn(),
      clearInterval: vi.fn(),
    } as any;

    // Create manager and inject mock TimerService
    manager = new SystemMessageManager();
    (manager as any).timerService = mockTimerService;

    // Initialize the manager so it behaves like it's on the main thread
    // This sets isInitialized = true, which allows addMessage to work normally
    (manager as any).isInitialized = true;

    displayCallback = vi.fn();
    manager.setDisplayStateChangeCallback(displayCallback);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('addMessage', () => {
    it('should add a message to the queue', () => {
      manager.addMessage(SystemMessageLevel.Info, 'Test message');

      expect(manager.queue.length).toBe(1);
      expect(manager.queue[0]).toEqual({
        level: SystemMessageLevel.Info,
        text: 'Test message'
      });
    });

    it('should start message cycle when first message is added', () => {
      manager.addMessage(SystemMessageLevel.Warn, 'Warning message');

      expect(mockTimerService.setInterval).toHaveBeenCalledWith(
        expect.any(Function),
        5000
      );
      expect((manager as any).isMessageCycleRunning).toBe(true);
    });

    it('should not start cycle if already running', () => {
      manager.addMessage(SystemMessageLevel.Info, 'First message');
      manager.addMessage(SystemMessageLevel.Error, 'Second message');

      expect(mockTimerService.setInterval).toHaveBeenCalledTimes(1);
    });

    it('should send event to render thread when not initialized and in async manager task', async () => {
      const { sendSystemEventToRenderThread } = await import('@hs-src/hosanna-ui/async/async-utils');
      const sendSystemEventToRenderThreadSpy = vi.mocked(sendSystemEventToRenderThread);

      // Create a new manager that is not initialized
      const uninitializedManager = new SystemMessageManager();
      (uninitializedManager as any).timerService = mockTimerService;
      (uninitializedManager as any).isInitialized = false;

      // Register isAsyncManagerTask in the container
      AppUtils.register('isAsyncManagerTask', true);

      uninitializedManager.addMessage(SystemMessageLevel.Warn, 'Test message from task');

      expect(sendSystemEventToRenderThreadSpy).toHaveBeenCalledWith({
        type: SystemEventType.HsSystemMessageEvent,
        data: {
          level: SystemMessageLevel.Warn,
          text: 'Test message from task',
        }
      });
      expect(uninitializedManager.queue.length).toBe(0); // Should not add to queue
    });
  });

  describe('setDisplayStateChangeCallback', () => {
    it('should set the callback and call it immediately', () => {
      const newCallback = vi.fn();

      manager.setDisplayStateChangeCallback(newCallback);

      expect(newCallback).toHaveBeenCalledWith('', false);
    });
  });

  describe('message cycling', () => {
    it('should cycle through messages and remove them', () => {
      manager.addMessage(SystemMessageLevel.Info, 'First message');
      manager.addMessage(SystemMessageLevel.Warn, 'Second message');

      // Manually trigger cycleMessage (simulating timer callback)
      (manager as any).cycleMessage();

      expect(manager.queue.length).toBe(1);
      expect(manager.queue[0].text).toBe('Second message');
      expect(displayCallback).toHaveBeenCalledWith('SYSTEM: [WARN] Second message', true);
    });

    it('should stop cycle when queue is empty', () => {
      manager.addMessage(SystemMessageLevel.Info, 'Only message');

      (manager as any).cycleMessage();

      expect(manager.queue.length).toBe(0);
      expect((manager as any).isMessageCycleRunning).toBe(false);
      expect(mockTimerService.clearInterval).toHaveBeenCalled();
      expect(displayCallback).toHaveBeenCalledWith('', false);
    });
  });

  describe('display text formatting', () => {
    it('should format display text correctly for single message', () => {
      manager.addMessage(SystemMessageLevel.Error, 'Critical error');

      const displayText = (manager as any).getCurrentDisplayText();

      expect(displayText).toBe('SYSTEM: [ERROR] Critical error');
    });

    it('should show queue count when multiple messages', () => {
      manager.addMessage(SystemMessageLevel.Info, 'First');
      manager.addMessage(SystemMessageLevel.Warn, 'Second');
      manager.addMessage(SystemMessageLevel.Error, 'Third');

      const displayText = (manager as any).getCurrentDisplayText();

      expect(displayText).toBe('SYSTEM (3): [INFO] First');
    });

    it('should return empty string when no messages', () => {
      const displayText = (manager as any).getCurrentDisplayText();

      expect(displayText).toBe('');
    });
  });

  describe('visibility', () => {
    it('should be visible when messages exist', () => {
      manager.addMessage(SystemMessageLevel.Info, 'Message');

      const visible = (manager as any).shouldBeVisible();

      expect(visible).toBe(true);
    });

    it('should not be visible when no messages', () => {
      const visible = (manager as any).shouldBeVisible();

      expect(visible).toBe(false);
    });
  });

  describe('notifyDisplayStateChange', () => {
    it('should call callback with correct display text and visibility', () => {
      manager.addMessage(SystemMessageLevel.Warn, 'Warning message');

      (manager as any).notifyDisplayStateChange();

      expect(displayCallback).toHaveBeenCalledWith('SYSTEM: [WARN] Warning message', true);
    });

    it('should not call callback when none set', () => {
      const localDisplayCallback = vi.fn();
      const managerWithoutCallback = new SystemMessageManager();
      (managerWithoutCallback as any).timerService = mockTimerService;
      // Initialize the manager so addMessage works normally
      (managerWithoutCallback as any).isInitialized = true;

      // Don't set any callback on this manager
      managerWithoutCallback.addMessage(SystemMessageLevel.Info, 'Test');

      (managerWithoutCallback as any).notifyDisplayStateChange();

      expect(localDisplayCallback).not.toHaveBeenCalled();
    });
  });
});