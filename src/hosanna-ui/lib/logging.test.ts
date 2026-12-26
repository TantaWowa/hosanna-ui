/* eslint-disable @typescript-eslint/no-explicit-any */

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

// Mock dispatch on remoteLogger
vi.spyOn(_remoteLogger, 'dispatch').mockResolvedValue({ ok: true });

// Mock AppUtils with a getter so we can access the mock function
let mockAppUtilsResolve: any = vi.fn();
vi.mock('../../hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    register: vi.fn(),
    get resolve() {
      return mockAppUtilsResolve;
    },
    set resolve(fn: any) {
      mockAppUtilsResolve = fn;
    },
    instance: {
      __hs_global: {}
    },
  }
}));

import { describe, it, expect, beforeEach, vi, afterEach, beforeAll } from 'vitest';
import { prepareUITestEnv } from './test-utils';
import { remote, _remoteLogger } from './logging';
import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { AppUtils } from '../../hosanna-bridge-core/AppUtils';

describe('remote logging', () => {
  let mockRemoteDebugClient: any;
  let mockDeveloperUtils: any;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {},
        timerService: {
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn()
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    // Reset the singleton logger
    (_remoteLogger as any).isInitialized = false;
    (_remoteLogger as any).remoteDebugClient = null;
    (_remoteLogger as any).remoteConfig = null;
    (_remoteLogger as any).pendingLogEntries = [];
    (_remoteLogger as any).isInitialized = false;

    // Reset the dispatch mock
    vi.clearAllMocks();

    // Mock dependencies
    mockRemoteDebugClient = {
      getIsConnected: vi.fn().mockReturnValue(true),
      dispatchRemoteDebugCommand: vi.fn(),
      initialize: vi.fn(),
      addOnConnectionOpenListener: vi.fn()
    };

    mockDeveloperUtils = {
      getFlag: vi.fn()
    };

    // Setup AppUtils.resolve mock for this test
    mockAppUtilsResolve.mockImplementation((key: string) => {
      if (key === 'remoteDebugClient') return mockRemoteDebugClient;
      if (key === 'developerUtils') return mockDeveloperUtils;
      if (key === 'deviceRegistry') return { getDeviceId: () => 'test-device' };
      return null;
    });

  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  describe('remote.log', () => {
    it('keeps redacted structured data and defaults when HTTP settings or message fields are absent', () => {
      const dispatch = vi.fn<(payload: { command: string; message: string }) => void>();
      mockRemoteDebugClient.dispatchRemoteDebugCommand = dispatch;
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => key === 'remoteLogging' ? { enabled: true } : true);
      _remoteLogger.initialize();
      remote.log({ data: { value: 0, active: false, password: 'hidden' }, source: 'rig' });
      remote.log({ level: 'warn', message: 'retry', data: { attempt: 2 } });

      expect(_remoteLogger.dispatch).not.toHaveBeenCalled();
      expect(dispatch).toHaveBeenCalledTimes(2);
      expect(dispatch.mock.calls[0][0].command).toBe('SendLogs');
      const nested = { value: 0, active: false, password: '[REDACTED]' };
      expect(JSON.parse(dispatch.mock.calls[0][0].message)).toMatchObject({
        deviceId: 'test-device', level: 'info', msg: '', data: { data: nested, source: 'rig', ...nested },
      });
      expect(JSON.parse(dispatch.mock.calls[1][0].message)).toMatchObject({
        level: 'warn', msg: 'retry', data: { level: 'warn', message: 'retry', attempt: 2, data: { attempt: 2 } },
      });
    });

    it('should send string messages to WebSocket and remote server', async () => {
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        if (key === 'remoteLogging') return { enabled: true, httpUrl: 'http://test.com/logs' };
        return null;
      });

      _remoteLogger.initialize();
      remote.log('Test message');

      expect(mockRemoteDebugClient.dispatchRemoteDebugCommand).toHaveBeenCalledWith({
        command: 'SendLogs',
        message: expect.stringContaining('"msg":"Test message"')
      });

      expect(_remoteLogger.dispatch).toHaveBeenCalledWith(
        Http.Post,
        expect.objectContaining({
          url: 'http://test.com/logs',
          body: expect.stringContaining('"msg":"Test message"'),
          headers: expect.objectContaining({
            'Content-Type': 'application/x-ndjson'
          })
        })
      );
    });

    it('should send object messages with proper formatting', async () => {
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        if (key === 'remoteLogging') return { enabled: true, httpUrl: 'http://test.com/logs' };
        return null;
      });

      _remoteLogger.initialize();

      const testObj = {
        level: 'error',
        message: 'Test error',
        data: { code: 500, userId: 123 }
      };

      remote.log(testObj);

      expect(mockRemoteDebugClient.dispatchRemoteDebugCommand).toHaveBeenCalledWith({
        command: 'SendLogs',
        message: expect.stringContaining('"level":"error"')
      });

      expect(_remoteLogger.dispatch).toHaveBeenCalledWith(
        Http.Post,
        expect.objectContaining({
          url: 'http://test.com/logs',
          body: expect.stringContaining('"level":"error"'),
          headers: expect.objectContaining({
            'Content-Type': 'application/x-ndjson'
          })
        })
      );
    });

    it('should handle WebSocket disconnection gracefully', () => {
      mockRemoteDebugClient.getIsConnected.mockReturnValue(false);
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        if (key === 'remoteLogging') return { enabled: false };
        return null;
      });

      _remoteLogger.initialize();

      expect(() => remote.log('Test')).not.toThrow();
      expect(mockRemoteDebugClient.dispatchRemoteDebugCommand).not.toHaveBeenCalled();
    });

    it('should handle HTTP failures gracefully', async () => {
      vi.mocked(_remoteLogger.dispatch).mockRejectedValueOnce(new Error('Network error'));
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        if (key === 'remoteLogging') return { enabled: true, httpUrl: 'http://test.com/logs' };
        return null;
      });

      _remoteLogger.initialize();

      // Should not throw despite HTTP failure
      expect(() => remote.log('Test')).not.toThrow();
      expect(_remoteLogger.dispatch).toHaveBeenCalled();
    });

    it('should include auth token in HTTP requests when configured', async () => {
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        if (key === 'remoteLogging') return {
          enabled: true,
          httpUrl: 'http://test.com/logs',
          authToken: 'test-token'
        };
        return null;
      });

      _remoteLogger.initialize();

      remote.log('Test');

      expect(_remoteLogger.dispatch).toHaveBeenCalledWith(
        Http.Post,
        expect.objectContaining({
          url: 'http://test.com/logs',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-token'
          })
        })
      );
    });
  });

  describe('remote.isAvailable', () => {
    it('should return false when not initialized', () => {
      expect(remote.isAvailable()).toBe(false);
    });

    it('should return false when WebSocket is not connected', () => {
      mockRemoteDebugClient.getIsConnected.mockReturnValue(false);
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        return null;
      });

      _remoteLogger.initialize();

      expect(remote.isAvailable()).toBe(false);
    });

    it('should return true when WebSocket is connected', () => {
      mockRemoteDebugClient.getIsConnected.mockReturnValue(true);
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        return null;
      });

      _remoteLogger.initialize();

      expect(remote.isAvailable()).toBe(true);
    });
  });

  describe('remoteLog bridge registration', () => {
    it('registers remoteLog with AppUtils when initialize succeeds', () => {
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        return null;
      });
      _remoteLogger.initialize();
      expect(vi.mocked(AppUtils.register)).toHaveBeenCalledWith('remoteLog', expect.any(Function));
    });

    it('does not register remoteLog when remoteDebug.enableRemoteLogging is false', () => {
      vi.mocked(AppUtils.register).mockClear();
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return false;
        return null;
      });
      _remoteLogger.initialize();
      expect(vi.mocked(AppUtils.register)).not.toHaveBeenCalled();
    });
  });

  describe('remote.getStatus', () => {
    it('should return initialization and connection status', () => {
      mockRemoteDebugClient.getIsConnected.mockReturnValue(true);
      mockDeveloperUtils.getFlag.mockImplementation((key: string) => {
        if (key === 'remoteDebug.enableRemoteLogging') return true;
        return null;
      });

      _remoteLogger.initialize();

      const status = remote.getStatus();
      expect(status).toEqual({
        initialized: true,
        connected: true
      });
    });
  });

  describe('log formatting', () => {
    it('should format string messages correctly', () => {
      const formatted = (_remoteLogger as any).formatLogEntry('Test message');
      const parsed = JSON.parse(formatted);

      expect(parsed.msg).toBe('Test message');
      expect(parsed.level).toBe('info');
      expect(parsed.app).toBe('hosanna-ui');
      expect(parsed.deviceId).toBe('test-device');
      expect(parsed.ts).toBeDefined();
    });

    it('should format object messages with level override', () => {
      const testObj = {
        level: 'error',
        message: 'Custom error',
        data: { extra: 'info' }
      };

      const formatted = (_remoteLogger as any).formatLogEntry(testObj);
      const parsed = JSON.parse(formatted);

      expect(parsed.level).toBe('error');
      expect(parsed.msg).toBe('Custom error');
      expect(parsed.data.extra).toBe('info');
    });

    it('should handle empty objects', () => {
      const formatted = (_remoteLogger as any).formatLogEntry({});
      const parsed = JSON.parse(formatted);

      expect(parsed.msg).toBe('');
      expect(parsed.level).toBe('info');
    });
  });
});

