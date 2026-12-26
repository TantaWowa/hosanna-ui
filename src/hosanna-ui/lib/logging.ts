import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { redactLogError, redactLogString, redactLogValue } from '@hs-src/hosanna-bridge-core/log-redaction';
import { RemoteDebugClient } from './debugger/RemoteDebugClient';
import { RemoteDebugCommand } from './debugger/remote-debug-types';
import { IDeveloperUtils } from '../views/lib/DeveloperUtils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { HsCancellationToken, IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { AsyncCommand } from '../async/AsyncApi';
import { Http } from '@hs-generated-async/AsyncManagerCommands';

/**
 * Web only: when `__REMOTE_LOGGING__` is on, `addWebGlobals` stores unwrapped `console` on
 * `globalThis.__hs_originalConsole` so diagnostics here do not re-enter the `console.*` → `remote.log`
 * forwarder. On Roku there is no such polyfill; this resolves to `console`.
 */
function hsConsoleFallback(): Console {
  const orig = (globalThis as { __hs_originalConsole?: Console }).__hs_originalConsole;
  return orig ?? console;
}

function formatUnknownForLocalLog(value: unknown): string {
  if (value instanceof Error) {
    return redactLogError(value);
  }
  if (typeof value === 'object' && value !== null) {
    try {
      return JSON.stringify(redactLogValue(value));
    } catch {
      return redactLogString(String(value));
    }
  }
  return redactLogString(String(value));
}

/** Single string + try/catch — Roku `console` can throw on multi-arg calls; avoids taking down init. */
function safeLocalLog(level: 'info' | 'warn', message: string): void {
  try {
    const c = hsConsoleFallback();
    const fn = level === 'warn' ? c.warn : c.info;
    if (typeof fn === 'function') {
      fn.call(c, message);
    } else {
      hs_native_log(`[RemoteLogger:${level}] ${message}`);
    }
  } catch {
    try {
      hs_native_log(`[RemoteLogger:${level}] ${message}`);
    } catch {
      /* ignore */
    }
  }
}

interface RemoteLoggingConfig {
  enabled?: boolean;
  httpUrl?: string;
  authToken?: string;
}

/**
 * Remote logging utility for Hosanna UI applications.
 * Provides a remote logger class for efficient WebSocket-based logging.
 *
 * Usage:
 * ```typescript
 * import { remote } from 'hosanna-ui/lib/logging';
 *
 * // Simple string logging
 * remote.log('User clicked button');
 *
 * // Structured logging with objects
 * remote.log({
 *   level: 'error',
 *   message: 'API call failed',
 *   data: { endpoint: '/api/user', statusCode: 500 }
 * });
 *
 * // Check if remote logging is available
 * if (remote.isAvailable()) {
 *   // Remote logging is connected and ready
 * }
 * ```
 */

/**
 * RemoteLogger class - Singleton wrapper for RemoteDebugClient
 * Handles WebSocket logging with optimized performance and caching.
 */
export class RemoteLogger {
  private remoteDebugClient: RemoteDebugClient | null = null;
  private remoteConfig?: RemoteLoggingConfig;
  private isInitialized = false;
  /** NDJSON lines waiting for WebSocket `on_open` (connect is async after `connectRemoteDebugClient`). */
  private pendingLogEntries: string[] = [];

  /**
   * Initialize the logger with RemoteDebugClient
   * Called once during app bootstrap
   */
  initialize(): void {
    if (this.isInitialized) return;

    try {
      // Check debug flag to see if remote logging is enabled
      const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils');
      const isRemoteLoggingEnabled = developerUtils?.getFlag<boolean>('remoteDebug.enableRemoteLogging') ?? true;

      if (!isRemoteLoggingEnabled) {
        safeLocalLog('info', '[RemoteLogger] Remote logging disabled by debug flag');
        return;
      }

      this.remoteDebugClient = AppUtils.resolve<RemoteDebugClient>('remoteDebugClient');
      this.remoteDebugClient.addOnConnectionOpenListener(() => this.flushPendingLogs());

      // Initialize HTTP client for remote server
      this.remoteConfig = developerUtils?.getFlag<RemoteLoggingConfig>('remoteLogging');
      if (this.remoteConfig?.enabled && this.remoteConfig.httpUrl) {
        safeLocalLog(
          'info',
          `[RemoteLogger] Remote server logging enabled: ${String(this.remoteConfig.httpUrl)}`
        );
      }

      this.isInitialized = true;
      // Roku: `hs_console_remote` in hs_bridge_core.brs resolves `remoteLog` from the global container.
      AppUtils.register('remoteLog', (msg: string) => _remoteLogger.log(msg));
      safeLocalLog('info', '[RemoteLogger] Remote logging initialized successfully');
    } catch (error) {
      safeLocalLog('warn', '[RemoteLogger] Failed to initialize remote logging: ' + formatUnknownForLocalLog(error));
    }
  }

  dispatch<T>(command: string, args?: Record<string, unknown>, cancellationToken?: HsCancellationToken): HsPromise<T> {
    const asyncCommand = new AsyncCommand();
    asyncCommand.dispatch(command, args, undefined, cancellationToken);
    return asyncCommand.promise as HsPromise<T>;
  }

  private flushPendingLogs(): void {
    if (!this.remoteDebugClient?.getIsConnected() || this.pendingLogEntries.length === 0) {
      return;
    }
    const entries = this.pendingLogEntries;
    this.pendingLogEntries = [];
    for (const entry of entries) {
      this.remoteDebugClient.dispatchRemoteDebugCommand({
        command: RemoteDebugCommand.SendLogs,
        message: entry,
      });
    }
  }

  /**
   * Send a log message to WebSocket (if connected) and remote server (if configured)
   */
  log(message: string | object): void {
    if (!this.isInitialized) {
      safeLocalLog('info', '[RemoteLog] ' + formatUnknownForLocalLog(message));
      return;
    }

    // Format log entry as NDJSON
    const logEntry = this.formatLogEntry(message);

    // Send to WebSocket if available (queue until open — connect is asynchronous)
    try {
      if (this.remoteDebugClient?.getIsConnected()) {
        this.remoteDebugClient.dispatchRemoteDebugCommand({
          command: RemoteDebugCommand.SendLogs,
          message: logEntry,
        });
      } else if (this.remoteDebugClient) {
        this.pendingLogEntries.push(logEntry);
      } else {
        safeLocalLog('info', '[RemoteLog] (no remote debug client) ' + logEntry);
      }
    } catch (error) {
      safeLocalLog('warn', '[RemoteLogger] WebSocket logging failed: ' + formatUnknownForLocalLog(error));
      safeLocalLog('info', '[RemoteLog] (fallback) ' + logEntry);
    }

    // Send to remote server if configured
    if (this.remoteConfig?.enabled && this.remoteConfig.httpUrl) {
      this.dispatch<IHsFetchResponse>(Http.Post, {
        url: this.remoteConfig.httpUrl,
        body: logEntry + '\n',
        headers: {
          'Content-Type': 'application/x-ndjson',
          ...(this.remoteConfig.authToken ? { 'Authorization': `Bearer ${this.remoteConfig.authToken}` } : {})
        }
      })
        .then<void>((response: IHsFetchResponse) => {
          safeLocalLog(
            'info',
            '[RemoteLogger] Remote server logging successful: ' + formatUnknownForLocalLog(response)
          );
        })
        .catch((reason: unknown): void => {
          safeLocalLog(
            'warn',
            '[RemoteLogger] Remote server logging failed: ' + formatUnknownForLocalLog(reason)
          );
        });
    }
  }

  /**
   * Format log entry as NDJSON string
   */
  private formatLogEntry(message: string | object): string {
    const safeMessage = typeof message === 'string'
      ? redactLogString(message)
      : redactLogValue(message);
    const entry: Record<string, unknown> = {
      ts: new HsDate().toISOString(),
      level: 'info', // Default
      deviceId: this.getDeviceId(),
      app: 'hosanna-ui',
      msg: typeof safeMessage === 'string' ? safeMessage : '',
      data: typeof safeMessage === 'object' && safeMessage !== null ? safeMessage : {}
    };

    if (typeof safeMessage === 'object' && safeMessage !== null) {
      if ('level' in safeMessage && safeMessage.level) entry.level = safeMessage.level;
      if ('message' in safeMessage && safeMessage.message) entry.msg = safeMessage.message;
      if ('data' in safeMessage && safeMessage.data) {
        const data = { ...safeMessage };
        Object.assign(data, safeMessage.data);
        entry.data = data;
      }
    }

    return JSON.stringify(entry);
  }

  /**
   * Get device ID
   */
  private getDeviceId(): string {
    try {
      // Use device registry if available
      const deviceRegistry = AppUtils.resolve<{ getDeviceId?(): string }>('deviceRegistry');
      return deviceRegistry?.getDeviceId?.() || 'roku-device';
    } catch {
      return 'roku-device';
    }
  }

  /**
   * Check if remote logging is available and connected
   */
  isAvailable(): boolean {
    return this.isInitialized && !!(this.remoteDebugClient && this.remoteDebugClient.getIsConnected());
  }

  /**
   * Get the connection status
   */
  getConnectionStatus(): { initialized: boolean; connected: boolean } {
    return {
      initialized: this.isInitialized,
      connected: !!(this.remoteDebugClient && this.remoteDebugClient.getIsConnected())
    };
  }
}

// Singleton instance - cached and reused for all log calls
export const _remoteLogger = new RemoteLogger();

/**
 * Global remote logging API
 * Optimized singleton - no instantiation overhead on each call
 */
export const remote = {
  log: (message: string | object) => _remoteLogger.log(message),
  isAvailable: () => _remoteLogger.isAvailable(),
  getStatus: () => _remoteLogger.getConnectionStatus(),
};

/**
 * Initializes remote logging by setting up the RemoteLogger singleton.
 * Should be called during app bootstrap after the RemoteDebugClient is registered.
 */
export function initRemoteLogging() {
  _remoteLogger.initialize();
}

/**
 * Legacy compatibility - redirect to new remote.log API
 * @deprecated Use remote.log() instead
 */
export function remoteLog(message: string | object) {
  remote.log(message);
}

/**
 * Checks if remote logging is available and connected.
 * @returns true if remote logging is ready to send messages
 * @deprecated Use remote.isAvailable() instead
 */
export function isRemoteLoggingAvailable(): boolean {
  return remote.isAvailable();
}

