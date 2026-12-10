
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hsLog, LogLevel, parseLogLevel, logLevelToString } from './HsLogger';

describe('HsLogger', () => {
  beforeEach(() => {
    // Reset to default level before each test
    hsLog.setLevel(LogLevel.INFO);
  });

  describe('parseLogLevel', () => {
    it('should parse "off" and "none" to OFF', () => {
      expect(parseLogLevel('off')).toBe(LogLevel.OFF);
      expect(parseLogLevel('none')).toBe(LogLevel.OFF);
      expect(parseLogLevel('OFF')).toBe(LogLevel.OFF);
    });

    it('should parse log levels correctly', () => {
      expect(parseLogLevel('error')).toBe(LogLevel.ERROR);
      expect(parseLogLevel('warn')).toBe(LogLevel.WARN);
      expect(parseLogLevel('info')).toBe(LogLevel.INFO);
      expect(parseLogLevel('debug')).toBe(LogLevel.DEBUG);
      expect(parseLogLevel('trace')).toBe(LogLevel.TRACE);
      expect(parseLogLevel('all')).toBe(LogLevel.ALL);
    });

    it('should default to INFO for unknown levels', () => {
      expect(parseLogLevel('unknown')).toBe(LogLevel.INFO);
      expect(parseLogLevel('')).toBe(LogLevel.INFO);
    });
  });

  describe('logLevelToString', () => {
    it('should convert log levels to strings', () => {
      expect(logLevelToString(LogLevel.OFF)).toBe('off');
      expect(logLevelToString(LogLevel.ERROR)).toBe('error');
      expect(logLevelToString(LogLevel.WARN)).toBe('warn');
      expect(logLevelToString(LogLevel.INFO)).toBe('info');
      expect(logLevelToString(LogLevel.DEBUG)).toBe('debug');
      expect(logLevelToString(LogLevel.TRACE)).toBe('trace');
      expect(logLevelToString(LogLevel.ALL)).toBe('all');
    });
  });

  describe('setLevel and getLevel', () => {
    it('should set and get log level', () => {
      hsLog.setLevel(LogLevel.DEBUG);
      expect(hsLog.getLevel()).toBe(LogLevel.DEBUG);
      expect(hsLog.getLevelString()).toBe('debug');
    });

    it('should accept string log levels', () => {
      hsLog.setLevel('debug');
      expect(hsLog.getLevel()).toBe(LogLevel.DEBUG);
    });
  });

  describe('lazy evaluation', () => {
    it('should not evaluate functions when log level is OFF', () => {
      hsLog.setLevel(LogLevel.OFF);
      const expensiveFn = vi.fn(() => 'expensive computation');

      hsLog.error(expensiveFn);
      hsLog.warn(expensiveFn);
      hsLog.info(expensiveFn);
      hsLog.debug(expensiveFn);
      hsLog.trace(expensiveFn);

      // Function should never be called
      expect(expensiveFn).not.toHaveBeenCalled();
    });

    it('should not evaluate functions below current log level', () => {
      hsLog.setLevel(LogLevel.WARN);
      const debugFn = vi.fn(() => 'debug message');
      const infoFn = vi.fn(() => 'info message');
      const warnFn = vi.fn(() => 'warn message');
      const errorFn = vi.fn(() => 'error message');

      hsLog.debug(debugFn);
      hsLog.info(infoFn);
      hsLog.warn(warnFn);
      hsLog.error(errorFn);

      // Only warn and error should be called
      expect(debugFn).not.toHaveBeenCalled();
      expect(infoFn).not.toHaveBeenCalled();
      expect(warnFn).toHaveBeenCalled();
      expect(errorFn).toHaveBeenCalled();
    });

    it('should evaluate functions when log level is enabled', () => {
      hsLog.setLevel(LogLevel.DEBUG);
      const debugFn = vi.fn(() => 'debug message');

      hsLog.debug(debugFn);

      expect(debugFn).toHaveBeenCalledTimes(1);
    });

    it('should handle multiple lazy arguments', () => {
      hsLog.setLevel(LogLevel.INFO);
      const fn1 = vi.fn(() => 'message 1');
      const fn2 = vi.fn(() => 'message 2');

      hsLog.info(fn1, fn2);

      expect(fn1).toHaveBeenCalledTimes(1);
      expect(fn2).toHaveBeenCalledTimes(1);
    });

    it('should format object messages as JSON', () => {
      hsLog.setLevel(LogLevel.INFO);
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      hsLog.info(() => ({ key: 'value' }));

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"key":"value"'));

      consoleSpy.mockRestore();
    });
  });

  describe('log level hierarchy', () => {
    it('should respect log level hierarchy', () => {
      // Test that higher levels include lower levels
      hsLog.setLevel(LogLevel.ERROR);
      const errorFn = vi.fn(() => 'error');
      const warnFn = vi.fn(() => 'warn');

      hsLog.error(errorFn);
      hsLog.warn(warnFn);

      expect(errorFn).toHaveBeenCalled();
      expect(warnFn).not.toHaveBeenCalled();

      // Set to WARN - both should be called
      hsLog.setLevel(LogLevel.WARN);
      errorFn.mockClear();
      warnFn.mockClear();

      hsLog.error(errorFn);
      hsLog.warn(warnFn);

      expect(errorFn).toHaveBeenCalled();
      expect(warnFn).toHaveBeenCalled();
    });
  });
});

