/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Performance-optimized logging system with lazy evaluation.
 * Log arguments are only evaluated if the log level is enabled,
 * preventing expensive computations when logging is disabled.
 *
 * Log levels match index.ts: OFF, ERROR, WARN, INFO, DEBUG, TRACE, ALL
 * Hierarchy: OFF < ERROR < WARN < INFO < DEBUG < TRACE < ALL
 *
 * Usage:
 * ```typescript
 * import { hsLog } from 'hosanna-ui/lib/HsLogger';
 *
 * // Lazy evaluation - expensive() only called if DEBUG level enabled
 * hsLog.debug(() => `Computed value: ${expensive()}`);
 *
 * // Multiple lazy arguments
 * hsLog.info(() => 'User action', () => getUserData());
 * ```
 */

export enum LogLevel {
  OFF = 0,
  ERROR = 1,
  WARN = 2,
  INFO = 3,
  DEBUG = 4,
  TRACE = 5,
  ALL = 6
}

/**
 * Convert string log level to enum (matching index.ts values)
 */
export function parseLogLevel(level: string): LogLevel {
  const normalized = level.toLowerCase().trim();
  switch (normalized) {
    case 'off':
    case 'none':
      return LogLevel.OFF;
    case 'error':
      return LogLevel.ERROR;
    case 'warn':
      return LogLevel.WARN;
    case 'info':
      return LogLevel.INFO;
    case 'debug':
      return LogLevel.DEBUG;
    case 'trace':
      return LogLevel.TRACE;
    case 'all':
      return LogLevel.ALL;
    default:
      return LogLevel.INFO; // Default to INFO
  }
}

/**
 * Convert log level enum to string
 */
export function logLevelToString(level: LogLevel): string {
  switch (level) {
    case LogLevel.OFF:
      return 'off';
    case LogLevel.ERROR:
      return 'error';
    case LogLevel.WARN:
      return 'warn';
    case LogLevel.INFO:
      return 'info';
    case LogLevel.DEBUG:
      return 'debug';
    case LogLevel.TRACE:
      return 'trace';
    case LogLevel.ALL:
      return 'all';
    default:
      return 'info';
  }
}

/**
 * Type for lazy log message evaluators
 */
type LazyMessage = () => string | any;

/**
 * HsLogger class - Singleton logger with lazy evaluation
 */
class HsLogger {
  private currentLevel: LogLevel = LogLevel.INFO; // Default matches index.ts

  /**
   * Set the current log level (string or enum)
   */
  setLevel(level: LogLevel | string): void {
    if (typeof level === 'string') {
      this.currentLevel = parseLogLevel(level);
    } else {
      this.currentLevel = level;
    }
  }

  /**
   * Get the current log level
   */
  getLevel(): LogLevel {
    return this.currentLevel;
  }

  /**
   * Get the current log level as string
   */
  getLevelString(): string {
    return logLevelToString(this.currentLevel);
  }

  /**
   * Check if a log level should be output
   */
  private shouldLog(level: LogLevel): boolean {
    return this.currentLevel >= level;
  }

  /**
   * Evaluate lazy messages and format them
   */
  private formatMessages(...lazyMessages: LazyMessage[]): string[] {
    return lazyMessages.map(msg => {
      try {
        const result = msg();
        if (typeof result === 'string') {
          return result;
        } else if (result && typeof result === 'object') {
          try {
            return JSON.stringify(result);
          } catch {
            return String(result);
          }
        } else {
          return String(result);
        }
      } catch (error) {
        return `[Log evaluation error: ${error}]`;
      }
    });
  }

  /**
   * Log error message (level 1)
   */
  error(...lazyMessages: LazyMessage[]): void {
    if (!this.shouldLog(LogLevel.ERROR)) return;
    const messages = this.formatMessages(...lazyMessages);
    console.error(...messages);
  }

  /**
   * Log warning message (level 2)
   */
  warn(...lazyMessages: LazyMessage[]): void {
    if (!this.shouldLog(LogLevel.WARN)) return;
    const messages = this.formatMessages(...lazyMessages);
    console.warn(...messages);
  }

  /**
   * Log info message (level 3)
   */
  info(...lazyMessages: LazyMessage[]): void {
    if (!this.shouldLog(LogLevel.INFO)) return;
    const messages = this.formatMessages(...lazyMessages);
    console.info(...messages);
  }

  /**
   * Log debug message (level 4)
   */
  debug(...lazyMessages: LazyMessage[]): void {
    if (!this.shouldLog(LogLevel.DEBUG)) return;
    const messages = this.formatMessages(...lazyMessages);
    console.debug(...messages);
  }

  /**
   * Log trace message (level 5)
   */
  trace(...lazyMessages: LazyMessage[]): void {
    if (!this.shouldLog(LogLevel.TRACE)) return;
    const messages = this.formatMessages(...lazyMessages);
    console.trace(...messages);
  }
}

// Singleton instance
export const hsLog = new HsLogger();
