/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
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

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { PerfettoUtil } from './PerfettoUtil';
import { IROPerfetto } from '@hs-src/hosanna-bridge-core/brs-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

// Mock CreateObject
const mockTracer: IROPerfetto = {
  instantEvent: vi.fn(),
  beginEvent: vi.fn(),
  endEvent: vi.fn(),
  createScopedEvent: vi.fn(),
  flowEvent: vi.fn(),
  terminateFlow: vi.fn(),
};

vi.stubGlobal('CreateObject', (type: string) => {
  if (type === 'roPerfetto') {
    return mockTracer;
  }
  return undefined;
});

describe('PerfettoUtil', () => {
  let perfettoUtil: PerfettoUtil;
  let mockHosannaDevice: any;
  let mockPerfettoFlags: JsonData;

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup mock device info with OS version 15.1 (supported)
    mockHosannaDevice = {
      deviceInfo: {
        GetOSVersion: vi.fn().mockReturnValue({
          major: 15,
          minor: 1,
        }),
      },
    };

    // Setup default perfetto flags (enabled)
    mockPerfettoFlags = {
      enabled: true,
    };

    // Create PerfettoUtil instance
    new IoCContainer([{ key: 'hosannaDevice', value: mockHosannaDevice }]);
    perfettoUtil = new PerfettoUtil();
    (perfettoUtil as any).hosannaDevice = mockHosannaDevice;
    (perfettoUtil as any).perfettoFlags = mockPerfettoFlags;
  });

  describe('instantEvent', () => {
    it('should call tracer.instantEvent when enabled', () => {
      perfettoUtil.instantEvent('test.event');
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('test.event');
    });

    it('should call tracer.instantEvent with params when provided', () => {
      const params = { key: 'value' };
      perfettoUtil.instantEvent('test.event', params);
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('test.event', params);
    });

    it('should not call tracer when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      perfettoUtil.instantEvent('test.event');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
    });

    it('should handle tracer errors gracefully', () => {
      mockTracer.instantEvent = vi.fn().mockImplementation(() => {
        throw new Error('Tracer error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      expect(() => perfettoUtil.instantEvent('test.event')).not.toThrow();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] instantEvent failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('beginEvent', () => {
    it('should call tracer.beginEvent when enabled', () => {
      perfettoUtil.beginEvent('test.event');
      expect(mockTracer.beginEvent).toHaveBeenCalledWith('test.event');
    });

    it('should call tracer.beginEvent with params when provided', () => {
      const params = { key: 'value' };
      perfettoUtil.beginEvent('test.event', params);
      expect(mockTracer.beginEvent).toHaveBeenCalledWith('test.event', params);
    });

    it('should not call tracer when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      perfettoUtil.beginEvent('test.event');
      expect(mockTracer.beginEvent).not.toHaveBeenCalled();
    });

    it('should handle tracer errors gracefully', () => {
      mockTracer.beginEvent = vi.fn().mockImplementation(() => {
        throw new Error('Tracer error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      expect(() => perfettoUtil.beginEvent('test.event')).not.toThrow();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] beginEvent failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('endEvent', () => {
    it('should call tracer.endEvent when enabled', () => {
      perfettoUtil.endEvent();
      expect(mockTracer.endEvent).toHaveBeenCalled();
    });

    it('should not call tracer when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      perfettoUtil.endEvent();
      expect(mockTracer.endEvent).not.toHaveBeenCalled();
    });

    it('should handle tracer errors gracefully', () => {
      mockTracer.endEvent = vi.fn().mockImplementation(() => {
        throw new Error('Tracer error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      expect(() => perfettoUtil.endEvent()).not.toThrow();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] endEvent failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('createScopedEvent', () => {
    it('should return scoped event when enabled', () => {
      const mockScopedEvent = { end: vi.fn() };
      mockTracer.createScopedEvent = vi.fn().mockReturnValue(mockScopedEvent);

      const result = perfettoUtil.createScopedEvent('test.event');
      expect(result).toBeDefined();
      expect(result?.end).toBeDefined();
      expect(mockTracer.createScopedEvent).toHaveBeenCalledWith('test.event');
    });

    it('should return scoped event with params when provided', () => {
      const mockScopedEvent = { end: vi.fn() };
      const params = { key: 'value' };
      mockTracer.createScopedEvent = vi.fn().mockReturnValue(mockScopedEvent);

      const result = perfettoUtil.createScopedEvent('test.event', params);
      expect(result).toBeDefined();
      expect(mockTracer.createScopedEvent).toHaveBeenCalledWith('test.event', params);
    });

    it('should return null when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      const result = perfettoUtil.createScopedEvent('test.event');
      expect(result).toBeNull();
    });

    it('should wrap end method to handle errors', () => {
      const mockScopedEvent = {
        end: vi.fn().mockImplementation(() => {
          throw new Error('End error');
        }),
      };
      mockTracer.createScopedEvent = vi.fn().mockReturnValue(mockScopedEvent);
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      const result = perfettoUtil.createScopedEvent('test.event');
      expect(result).toBeDefined();

      // Call the wrapped end method
      expect(() => result?.end()).not.toThrow();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] createScopedEvent.end() failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });

    it('should handle tracer.createScopedEvent errors gracefully', () => {
      mockTracer.createScopedEvent = vi.fn().mockImplementation(() => {
        throw new Error('Tracer error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      const result = perfettoUtil.createScopedEvent('test.event');
      expect(result).toBeNull();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] createScopedEvent failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('flowEvent', () => {
    it('should call tracer.flowEvent when enabled with valid flowId', () => {
      perfettoUtil.flowEvent(123, 'test.flow');
      expect(mockTracer.flowEvent).toHaveBeenCalledWith(123, 'test.flow');
    });

    it('should not call tracer when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      perfettoUtil.flowEvent(123, 'test.flow');
      expect(mockTracer.flowEvent).not.toHaveBeenCalled();
    });

    it('should not call tracer when flowId is invalid', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      perfettoUtil.flowEvent(0, 'test.flow');
      expect(mockTracer.flowEvent).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid flowId (0)')
      );
      consoleErrorSpy.mockRestore();
    });

    it('should not call tracer when flowId is negative', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      perfettoUtil.flowEvent(-1, 'test.flow');
      expect(mockTracer.flowEvent).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid flowId (-1)')
      );
      consoleErrorSpy.mockRestore();
    });

    it('should handle tracer errors gracefully', () => {
      mockTracer.flowEvent = vi.fn().mockImplementation(() => {
        throw new Error('Tracer error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      expect(() => perfettoUtil.flowEvent(123, 'test.flow')).not.toThrow();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] flowEvent failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('terminateFlow', () => {
    it('should call tracer.terminateFlow when enabled with valid flowId', () => {
      perfettoUtil.terminateFlow(123, 'test.flow');
      expect(mockTracer.terminateFlow).toHaveBeenCalledWith(123, 'test.flow');
    });

    it('should not call tracer when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      perfettoUtil.terminateFlow(123, 'test.flow');
      expect(mockTracer.terminateFlow).not.toHaveBeenCalled();
    });

    it('should not call tracer when flowId is invalid', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      perfettoUtil.terminateFlow(0, 'test.flow');
      expect(mockTracer.terminateFlow).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid flowId (0)')
      );
      consoleErrorSpy.mockRestore();
    });

    it('should handle tracer errors gracefully', () => {
      mockTracer.terminateFlow = vi.fn().mockImplementation(() => {
        throw new Error('Tracer error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      expect(() => perfettoUtil.terminateFlow(123, 'test.flow')).not.toThrow();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] terminateFlow failed:'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });
  });

  describe('helper methods', () => {
    beforeEach(() => {
      // Reset mock for helper methods
      mockTracer.instantEvent = vi.fn();
    });

    it('tracePlayerStart should call instantEvent with correct name', () => {
      perfettoUtil.tracePlayerStart();
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('player.start');
    });

    it('traceDataLoad should call instantEvent with correct name', () => {
      perfettoUtil.traceDataLoad('operation');
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('data.load.operation');
    });

    it('traceDataLoad should call instantEvent with params when provided', () => {
      const params = { key: 'value' };
      perfettoUtil.traceDataLoad('operation', params);
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('data.load.operation', params);
    });

    it('traceRender should call instantEvent with correct name', () => {
      perfettoUtil.traceRender('component');
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('render.component');
    });

    it('traceRender should call instantEvent with params when provided', () => {
      const params = { key: 'value' };
      perfettoUtil.traceRender('component', params);
      expect(mockTracer.instantEvent).toHaveBeenCalledWith('render.component', params);
    });
  });

  describe('playback flow methods', () => {
    beforeEach(() => {
      mockTracer.flowEvent = vi.fn();
      mockTracer.terminateFlow = vi.fn();
    });

    it('startPlaybackFlow should call flowEvent when enabled', () => {
      perfettoUtil.startPlaybackFlow(123, 'video123');
      expect(mockTracer.flowEvent).toHaveBeenCalledWith(123, 'video.playback.start');
    });

    it('startPlaybackFlow should not call flowEvent when disabled', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      perfettoUtil.startPlaybackFlow(123);
      expect(mockTracer.flowEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[PerfettoUtil] startPlaybackFlow: Perfetto is not enabled')
      );
      consoleWarnSpy.mockRestore();
    });

    it('startPlaybackFlow should not call flowEvent when flowId is invalid', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      perfettoUtil.startPlaybackFlow(0);
      expect(mockTracer.flowEvent).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid flowId (0)')
      );
      consoleErrorSpy.mockRestore();
    });

    it('endPlaybackFlow should call terminateFlow with correct reason', () => {
      perfettoUtil.endPlaybackFlow(123, 'completed');
      expect(mockTracer.terminateFlow).toHaveBeenCalledWith(123, 'video.playback.completed');
    });

    it('endPlaybackFlow should use default reason when not provided', () => {
      perfettoUtil.endPlaybackFlow(123);
      expect(mockTracer.terminateFlow).toHaveBeenCalledWith(123, 'video.playback.completed');
    });

    it('endPlaybackFlow should not call terminateFlow when flowId is invalid', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      perfettoUtil.endPlaybackFlow(0);
      expect(mockTracer.terminateFlow).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid flowId (0)')
      );
      consoleErrorSpy.mockRestore();
    });
  });

  describe('OS version support', () => {
    it('should enable when OS version is 15.1', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue({
        major: 15,
        minor: 1,
      });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).toHaveBeenCalled();
    });

    it('should enable when OS version is 15.2', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue({
        major: 15,
        minor: 2,
      });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).toHaveBeenCalled();
    });

    it('should enable when OS version is 16.0', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue({
        major: 16,
        minor: 0,
      });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).toHaveBeenCalled();
    });

    it('should disable when OS version is 15.0', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue({
        major: 15,
        minor: 0,
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Perfetto requires Roku OS 15.1+')
      );
      consoleWarnSpy.mockRestore();
    });

    it('should disable when OS version is 14.5', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue({
        major: 14,
        minor: 5,
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Perfetto requires Roku OS 15.1+')
      );
      consoleWarnSpy.mockRestore();
    });

    it('should handle string OS version numbers', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue({
        major: '15',
        minor: '1',
      });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).toHaveBeenCalled();
    });

    it.each([
      [undefined, 0],
      [{}, 0],
      [{ major: '15' }, 0],
      [{ major: '15', minor: 'invalid' }, 0],
      [{ major: '16' }, 1],
    ])('handles incomplete OS version %j', (version, count) => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockReturnValue(version);
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).toHaveBeenCalledTimes(count);
    });

    it('should handle missing deviceInfo gracefully', () => {
      mockHosannaDevice.deviceInfo = undefined;
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Cannot determine OS version')
      );
      consoleWarnSpy.mockRestore();
    });

    it('should handle missing GetOSVersion method gracefully', () => {
      mockHosannaDevice.deviceInfo = {};
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
      // When GetOSVersion is missing, calling it throws; catch block warns "Error checking OS version"
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Error checking OS version')
      );
      consoleWarnSpy.mockRestore();
    });

    it('should handle GetOSVersion throwing error gracefully', () => {
      mockHosannaDevice.deviceInfo.GetOSVersion = vi.fn().mockImplementation(() => {
        throw new Error('OS version error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Error checking OS version')
      );
      consoleWarnSpy.mockRestore();
    });
  });

  describe('tracer creation', () => {
    it('should create tracer on first use', () => {
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).toHaveBeenCalled();
    });

    it('should reuse tracer instance', () => {
      perfettoUtil.instantEvent('test1');
      perfettoUtil.instantEvent('test2');
      // CreateObject should only be called once
      expect(mockTracer.instantEvent).toHaveBeenCalledTimes(2);
    });

    it('should handle CreateObject returning undefined', () => {
      vi.stubGlobal('CreateObject', () => undefined);
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      // Create new instance to get fresh tracer
      const newUtil = new PerfettoUtil();
      (newUtil as any).hosannaDevice = mockHosannaDevice;
      (newUtil as any).perfettoFlags = mockPerfettoFlags;

      newUtil.instantEvent('test');
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to create roPerfetto instance')
      );
      consoleWarnSpy.mockRestore();
    });

    it('should handle CreateObject throwing error', () => {
      vi.stubGlobal('CreateObject', () => {
        throw new Error('CreateObject error');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      // Create new instance to get fresh tracer
      const newUtil = new PerfettoUtil();
      (newUtil as any).hosannaDevice = mockHosannaDevice;
      (newUtil as any).perfettoFlags = mockPerfettoFlags;

      newUtil.instantEvent('test');
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to create roPerfetto instance'),
        expect.any(Error)
      );
      consoleWarnSpy.mockRestore();
    });
  });

  describe('flag handling', () => {
    it('should disable when perfettoFlags is undefined', () => {
      (perfettoUtil as any).perfettoFlags = undefined;
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
    });

    it('should disable when enabled is false', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: false };
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
    });

    it('should disable when enabled is not boolean', () => {
      (perfettoUtil as any).perfettoFlags = { enabled: 'true' };
      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
    });

    it('should handle isEnabled throwing error gracefully', () => {
      // Make perfettoFlags throw when accessed
      Object.defineProperty(perfettoUtil, 'perfettoFlags', {
        get: () => {
          throw new Error('Flag access error');
        },
        configurable: true,
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      perfettoUtil.instantEvent('test');
      expect(mockTracer.instantEvent).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Error checking if Perfetto is enabled'),
        expect.any(Error)
      );
      consoleWarnSpy.mockRestore();
    });
  });
});
