/**
 * Client for communicating with the Hosanna debug proxy server.
 */

import WebSocket from 'ws';
import { EventEmitter } from 'node:events';
import { appendMcpLogFile, getDefaultCommandTimeoutMs } from './mcp-runtime-config.js';

/** Logs when HOSANNA_MCP_DEBUG=1 or HOSANNA_VERBOSE is set (stderr only — safe for MCP stdio). */
function mcpDebugEnabled(): boolean {
  const m = process.env.HOSANNA_MCP_DEBUG;
  const v = process.env.HOSANNA_VERBOSE;
  return (
    m === '1' ||
    m === 'true' ||
    m === 'yes' ||
    v === '1' ||
    v === 'true'
  );
}

function mcpDebug(...args: unknown[]): void {
  if (mcpDebugEnabled()) {
    console.error('[hosanna-mcp:debug]', ...args);
  }
}

function normalizePositiveLimit(limit: number | undefined, defaultLimit: number): number {
  return typeof limit === 'number' && Number.isFinite(limit) && limit > 0
    ? Math.floor(limit)
    : defaultLimit;
}

function stringifyLogMessage(value: unknown): string {
  if (typeof value === 'string') return value;
  const json = JSON.stringify(value);
  return typeof json === 'string' ? json : '';
}

function asPlainRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function getSetErrorMessage(message: unknown): string {
  let payload = message;
  if (typeof payload === 'string') {
    const rawPayload = payload;
    try {
      payload = JSON.parse(payload) as unknown;
    } catch {
      return rawPayload || 'Unknown app error';
    }
  }

  const record = asPlainRecord(payload);
  const error = record?.error ?? record?.message;
  return typeof error === 'string' && error.length > 0
    ? error
    : 'Unknown app error';
}

import type {
  AppInfo,
  ConnectedAppsResponse,
  RemoteDebugCommand,
  RemoteDebugMessage,
  JsonData,
  CVBatchNotification,
  CVRecordingStoppedNotification,
} from './types.js';

/** Single WebSocket to the debugger extension port (same path as the VS Code Hosanna extension). */
const EXTENSION_WS_KEY = '__extension__';

/** Timeout (ms) for the WebSocket connection handshake itself. */
const WS_CONNECT_TIMEOUT_MS = 8000;

interface PendingRequest {
  resolve: (value: JsonData) => void;
  reject: (reason: Error) => void;
  timeout: NodeJS.Timeout;
  command: string;
  requestId: string;
  appId: string;
  startedAt: number;
}

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  /** Per-attempt timeout override (ms). Defaults to client's defaultTimeoutMs. */
  perAttemptTimeoutMs?: number;
  /** Reconnect WebSocket on transient failures. Defaults to true. */
  reconnectOnFailure?: boolean;
}

/** Payload for unsolicited NotifyKeyEvent messages from the app. */
export interface KeyEventNotification {
  key: string;
  id: string;
  _hid: string;
  name: string;
}

/** Buffered app log entry received via RemoteDebugCommand.SendLogs. */
export interface AppLogEntry {
  timestamp: number;
  appId?: string;
  level: string;
  message: string;
  data?: Record<string, unknown>;
  raw: string;
}

export class HosannaDebuggerClient {
  private httpBaseUrl: string;
  private readonly host: string;
  private readonly managementPort: number;
  private readonly extensionPort: number;
  private wsConnections = new Map<string, WebSocket>();
  private extensionConnectPromise: Promise<WebSocket> | null = null;
  private pendingRequests = new Map<string, PendingRequest>();
  private messageBuffers = new Map<string, JsonData[]>();
  private appLogBuffer: AppLogEntry[] = [];
  private maxAppLogBufferSize = 5000;
  private requestIdCounter = 0;
  private defaultTimeoutMs: number;
  private eventEmitter = new EventEmitter();
  private appStatusCache = new Map<string, { info: AppInfo; expiresAt: number }>();
  private static readonly APP_STATUS_CACHE_TTL_MS = 3000;

  constructor(managementPort = 59150, host = 'localhost', extensionPort?: number) {
    this.httpBaseUrl = `http://${host}:${managementPort}`;
    this.host = host;
    this.managementPort = managementPort;
    this.extensionPort =
      extensionPort ?? parseInt(process.env.HOSANNA_EXTENSION_PORT ?? '59153', 10);
    this.defaultTimeoutMs = getDefaultCommandTimeoutMs();
  }

  /** Default WS command timeout (ms). From `HOSANNA_MCP_COMMAND_TIMEOUT_MS`, default 5000. */
  getDefaultTimeoutMs(): number {
    return this.defaultTimeoutMs;
  }

  /** Refresh default from env (tests / late env injection). */
  refreshDefaultTimeoutFromEnv(): void {
    this.defaultTimeoutMs = getDefaultCommandTimeoutMs();
  }

  /**
   * Get the management port (for health check response).
   */
  getManagementPort(): number {
    return this.managementPort;
  }

  /**
   * Quick check if WebSocket appears connected (doesn't verify responsiveness).
   */
  isWebSocketConnected(): boolean {
    const ws = this.wsConnections.get(EXTENSION_WS_KEY);
    return ws !== undefined && ws.readyState === WebSocket.OPEN;
  }

  /**
   * Get count of pending requests (useful for debugging hangs).
   */
  getPendingRequestCount(): number {
    return this.pendingRequests.size;
  }

  /**
   * Check connection health with a lightweight ping.
   * Returns true if responsive within timeout, false otherwise.
   */
  async checkConnectionHealth(timeoutMs: number = 3000): Promise<boolean> {
    if (!this.isWebSocketConnected()) {
      return false;
    }
    try {
      // Use getConnectedApps as a lightweight health check
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${this.httpBaseUrl}/connected-apps`, { signal: controller.signal });
      clearTimeout(timeout);
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Force reset the connection - use when stuck.
   * Clears pending requests and drops WebSocket for fresh reconnect.
   */
  forceReset(reason: string = 'Force reset requested'): { droppedRequests: number; wasConnected: boolean } {
    const wasConnected = this.isWebSocketConnected();
    const droppedRequests = this.clearPendingRequests(reason);
    this.dropExtensionSocket();
    mcpDebug('client.forceReset()', { reason, droppedRequests, wasConnected });
    return { droppedRequests, wasConnected };
  }

  /**
   * Get list of connected Hosanna apps.
   */
  async getConnectedApps(): Promise<AppInfo[]> {
    const res = await fetch(`${this.httpBaseUrl}/connected-apps`);
    if (!res.ok) {
      throw new Error(`Failed to get connected apps: ${res.status}`);
    }
    const data = (await res.json()) as ConnectedAppsResponse;
    return data.apps;
  }

  /**
   * Get the first connected app, or null if none.
   */
  async getFirstConnectedApp(): Promise<AppInfo | null> {
    const apps = await this.getConnectedApps();
    const connected = apps.filter((app) => app.connected);
    return connected.length > 0 ? connected[0] : null;
  }

  /**
   * Runtime of the first connected app (`web` vs `device`), from the debug proxy registry.
   * Matches RemoteDebugClient / BaseApp: Roku registers as `device`, web as `web`.
   */
  async getPrimaryConnectedRuntime(): Promise<'web' | 'device' | 'none'> {
    const app = await this.getFirstConnectedApp();
    if (!app) {
      return 'none';
    }
    return app.appType;
  }

  /**
   * `appType` for a specific app when connected, or the first connected app when `appId` is omitted.
   */
  async getConnectedAppRuntime(appId?: string): Promise<'web' | 'device' | 'none'> {
    if (appId) {
      const status = await this.getAppStatus(appId);
      if (!status?.connected) {
        return 'none';
      }
      return status.appType;
    }
    return this.getPrimaryConnectedRuntime();
  }

  /**
   * Get app info by ID.
   */
  async getAppStatus(appId: string): Promise<AppInfo | null> {
    const cached = this.appStatusCache.get(appId);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.info;
    }

    const res = await fetch(`${this.httpBaseUrl}/app-status?appId=${encodeURIComponent(appId)}`);
    if (res.status === 404) {
      this.appStatusCache.delete(appId);
      return null;
    }
    if (!res.ok) {
      throw new Error(`Failed to get app status: ${res.status}`);
    }
    const info = (await res.json()) as AppInfo;
    this.appStatusCache.set(appId, {
      info,
      expiresAt: Date.now() + HosannaDebuggerClient.APP_STATUS_CACHE_TTL_MS,
    });
    return info;
  }

  /**
   * Send a keypress (down + up with 50ms delay) via HTTP API.
   */
  async sendKeypress(appId: string, key: string): Promise<void> {
    const res = await fetch(
      `${this.httpBaseUrl}/keypress/${encodeURIComponent(key)}?appId=${encodeURIComponent(appId)}`,
      { method: 'POST' }
    );
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Failed to send keypress: ${res.status} - ${body}`);
    }
  }

  /**
   * Send keydown event via HTTP API.
   */
  async sendKeydown(appId: string, key: string): Promise<void> {
    const res = await fetch(
      `${this.httpBaseUrl}/keydown/${encodeURIComponent(key)}?appId=${encodeURIComponent(appId)}`,
      { method: 'POST' }
    );
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Failed to send keydown: ${res.status} - ${body}`);
    }
  }

  /**
   * Send keyup event via HTTP API.
   */
  async sendKeyup(appId: string, key: string): Promise<void> {
    const res = await fetch(
      `${this.httpBaseUrl}/keyup/${encodeURIComponent(key)}?appId=${encodeURIComponent(appId)}`,
      { method: 'POST' }
    );
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Failed to send keyup: ${res.status} - ${body}`);
    }
  }

  /**
   * Force-close and discard the current extension WebSocket so the next
   * `connectExtension()` call creates a fresh connection.
   */
  private dropExtensionSocket(): void {
    const existing = this.wsConnections.get(EXTENSION_WS_KEY);
    if (existing) {
      try { existing.close(); } catch { /* best-effort */ }
      this.wsConnections.delete(EXTENSION_WS_KEY);
      this.messageBuffers.delete(EXTENSION_WS_KEY);
    }
    this.extensionConnectPromise = null;
    this.appStatusCache.clear();

    // Reject pending requests when dropping socket for reconnect
    const dropErr = new Error('WebSocket connection dropped for reconnect');
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timeout);
      pending.reject(dropErr);
    }
    this.pendingRequests.clear();
  }

  /**
   * WebSocket to the debugger extension port — same routing as the VS Code Hosanna extension (`appId` on each command).
   * Includes a connect-handshake timeout so a stalled TCP handshake doesn't block forever.
   */
  private async connectExtension(): Promise<WebSocket> {
    const existing = this.wsConnections.get(EXTENSION_WS_KEY);
    if (existing && existing.readyState === WebSocket.OPEN) {
      return existing;
    }

    // If the existing socket is in a non-OPEN state, clean it up
    if (existing) {
      this.dropExtensionSocket();
    }

    if (this.extensionConnectPromise) {
      return this.extensionConnectPromise;
    }

    mcpDebug(`connecting extension WebSocket ws://${this.host}:${this.extensionPort}`);
    this.extensionConnectPromise = new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${this.host}:${this.extensionPort}`);

      const connectTimeout = setTimeout(() => {
        this.extensionConnectPromise = null;
        try { ws.close(); } catch { /* best-effort */ }
        reject(new Error(`WebSocket connect to extension port ${this.extensionPort} timed out after ${WS_CONNECT_TIMEOUT_MS}ms`));
      }, WS_CONNECT_TIMEOUT_MS);

      ws.on('open', () => {
        clearTimeout(connectTimeout);
        this.extensionConnectPromise = null;
        this.wsConnections.set(EXTENSION_WS_KEY, ws);
        this.messageBuffers.set(EXTENSION_WS_KEY, []);
        mcpDebug('extension WebSocket open');
        resolve(ws);
      });

      ws.on('message', (data: Buffer | string) => {
        try {
          const message = JSON.parse(data.toString()) as JsonData;
          this.handleMessage(EXTENSION_WS_KEY, message);
        } catch {
          mcpDebug('extension WebSocket non-JSON message (ignored)');
        }
      });

      ws.on('close', (code, reason) => {
        clearTimeout(connectTimeout);
        mcpDebug('extension WebSocket closed', { code, reason: reason?.toString?.() });
        this.wsConnections.delete(EXTENSION_WS_KEY);
        this.messageBuffers.delete(EXTENSION_WS_KEY);
        this.extensionConnectPromise = null;

        // Reject all pending requests when WebSocket closes
        const closeErr = new Error(`WebSocket closed (code: ${code})`);
        for (const pending of this.pendingRequests.values()) {
          clearTimeout(pending.timeout);
          pending.reject(closeErr);
        }
        this.pendingRequests.clear();
      });

      ws.on('error', (err) => {
        clearTimeout(connectTimeout);
        console.error('[hosanna-mcp] extension WebSocket error:', err);
        this.extensionConnectPromise = null;
        this.wsConnections.delete(EXTENSION_WS_KEY);

        // Reject all pending requests when WebSocket errors
        const wsErr = err instanceof Error ? err : new Error(`WebSocket error: ${err}`);
        for (const pending of this.pendingRequests.values()) {
          clearTimeout(pending.timeout);
          pending.reject(wsErr);
        }
        this.pendingRequests.clear();

        reject(err);
      });
    });

    return this.extensionConnectPromise;
  }

  /**
   * Handle incoming WebSocket message.
   */
  private handleMessage(bufferKey: string, message: JsonData): void {
    if (message && typeof message === 'object' && !Array.isArray(message)) {
      const rec = message as Record<string, unknown>;
      mcpDebug(
        `[MCP-CLIENT] ← ws recv: command=${rec.command}, id=${rec.id}, pendingIds=[${[...this.pendingRequests.keys()].join(',')}]`
      );
    }

    if (message && typeof message === 'object' && !Array.isArray(message)) {
      const rec = message as Record<string, unknown>;
      // Coerce id to string — JSON may deserialize numeric ids; Map keys are always strings
      const id =
        rec.id === undefined || rec.id === null
          ? undefined
          : String(rec.id);
      const cmd = rec.command as string | undefined;
      if (id && this.pendingRequests.has(id)) {
        const pending = this.pendingRequests.get(id)!;
        clearTimeout(pending.timeout);
        this.pendingRequests.delete(id);
        const durationMs = Date.now() - pending.startedAt;
        if (cmd === 'SetError') {
          const errorMessage = getSetErrorMessage(rec.message);
          appendMcpLogFile({
            event: 'command_error',
            command: pending.command,
            responseCommand: cmd,
            requestId: id,
            appId: pending.appId,
            durationMs,
            error: errorMessage,
          });
          mcpDebug('← error response matched', { id, command: pending.command, error: errorMessage });
          pending.reject(new Error(`Command "${pending.command}" failed: ${errorMessage}`));
          return;
        }
        appendMcpLogFile({
          event: 'command_ok',
          command: cmd,
          requestId: id,
          appId: pending.appId,
          durationMs,
        });
        mcpDebug('← response matched', { id, command: cmd });
        pending.resolve(message);
        return;
      }
      if (id && mcpDebugEnabled()) {
        mcpDebug('← ws message id not matched to pending request (will buffer if applicable)', {
          id,
          command: cmd,
          pendingIds: [...this.pendingRequests.keys()],
        });
      }

      // Fallback: match by command name when response has no id (app didn't echo the request id)
      if (!id && cmd) {
        for (const [reqId, pending] of this.pendingRequests) {
          if (pending.command === cmd) {
            clearTimeout(pending.timeout);
            this.pendingRequests.delete(reqId);
            const durationMs = Date.now() - pending.startedAt;
            appendMcpLogFile({
              event: 'command_ok',
              command: cmd,
              requestId: reqId,
              appId: pending.appId,
              durationMs,
              match: 'by_command_no_id',
            });
            mcpDebug('← response matched by command (no id)', { reqId, command: cmd });
            pending.resolve(message);
            return;
          }
        }
      }
    }

    if (message && typeof message === 'object' && !Array.isArray(message)) {
      const rec = message as Record<string, unknown>;
      if (rec.command === 'NotifyKeyEvent') {
        const msgPayload = typeof rec.message === 'string' ? JSON.parse(rec.message) : rec.message;
        this.eventEmitter.emit('keyEvent', msgPayload as KeyEventNotification);
        return;
      }
      if (rec.command === 'SendLogs') {
        try {
          const payload = typeof rec.message === 'string' ? JSON.parse(rec.message) : rec.message;
          const p = asPlainRecord(payload);
          const raw = stringifyLogMessage(rec.message);
          this.appLogBuffer.push({
            timestamp: Date.now(),
            appId: (rec.appId as string) ?? undefined,
            level: typeof p?.level === 'string' ? p.level : 'info',
            message: typeof p?.msg === 'string' ? p.msg : raw,
            data: asPlainRecord(p?.data),
            raw,
          });
          if (this.appLogBuffer.length > this.maxAppLogBufferSize) {
            this.appLogBuffer = this.appLogBuffer.slice(-this.maxAppLogBufferSize);
          }
        } catch { /* ignore parse errors */ }
        return;
      }
      // Handle CV batch notifications from extension
      if (rec.command === 'NotifyBatchReady') {
        try {
          const payload = typeof rec.message === 'string' ? JSON.parse(rec.message) : rec.message;
          this.eventEmitter.emit('cvBatchReady', payload as CVBatchNotification);
        } catch { /* ignore parse errors */ }
        return;
      }
      // Handle CV recording stopped notification
      if (rec.command === 'NotifyRecordingStopped') {
        try {
          const payload = typeof rec.message === 'string' ? JSON.parse(rec.message) : rec.message;
          this.eventEmitter.emit('cvRecordingStopped', payload as CVRecordingStoppedNotification);
        } catch { /* ignore parse errors */ }
        return;
      }
    }

    const buffer = this.messageBuffers.get(bufferKey);
    if (buffer) {
      buffer.push(message);
      if (buffer.length > 1000) {
        buffer.shift();
      }
    }
  }

  /**
   * Execute a debug command and wait for response.
   */
  async executeCommand(
    appId: string,
    command: RemoteDebugCommand,
    payload?: object,
    timeoutMs?: number
  ): Promise<JsonData> {
    const appInfo = await this.getAppStatus(appId);
    if (!appInfo) {
      throw new Error(`App "${appId}" not found`);
    }
    if (!appInfo.connected) {
      throw new Error(`App "${appId}" is not connected`);
    }

    const ws = await this.connectExtension();

    const requestId = `mcp_${++this.requestIdCounter}_${Date.now()}`;

    const message: RemoteDebugMessage = {
      id: requestId,
      command,
      message: payload,
      appId,
    };

    const effectiveTimeout = timeoutMs ?? this.defaultTimeoutMs;
    const startedAt = Date.now();
    mcpDebug('→ executeCommand', {
      requestId,
      appId,
      command,
      timeoutMs: effectiveTimeout,
    });
    appendMcpLogFile({
      event: 'command_send',
      command,
      requestId,
      appId,
      timeoutMs: effectiveTimeout,
    });

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const pendingBefore = this.pendingRequests.size;
        this.pendingRequests.delete(requestId);
        const err = new Error(`Command "${command}" timed out after ${effectiveTimeout}ms`);
        console.error('[hosanna-mcp] command timeout', {
          requestId,
          appId,
          command,
          timeoutMs: effectiveTimeout,
          pendingRequestCount: pendingBefore,
        });
        appendMcpLogFile({
          event: 'command_timeout',
          command,
          requestId,
          appId,
          timeoutMs: effectiveTimeout,
          pendingRequestCountBeforeClear: pendingBefore,
          hint:
            'No matching WebSocket response before deadline. App busy, lost id echo, or extension stalled. See health.pending_requests; try reset_connection.',
        });
        reject(err);
      }, effectiveTimeout);

      this.pendingRequests.set(requestId, {
        resolve,
        reject,
        timeout,
        command,
        requestId,
        appId,
        startedAt,
      });

      try {
        mcpDebug(`[MCP-CLIENT] → ws send: command=${command}, id=${requestId}, appId=${appId}`);
        ws.send(JSON.stringify(message));
      } catch (sendErr) {
        clearTimeout(timeout);
        this.pendingRequests.delete(requestId);
        reject(new Error(`WebSocket send failed for "${command}": ${sendErr instanceof Error ? sendErr.message : String(sendErr)}`));
      }
    });
  }

  /**
   * Categorize an error as transient (retryable) or permanent.
   */
  private isTransientError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    if (/timed out/i.test(msg)) return true;
    if (/ECONNREFUSED|ECONNRESET|EPIPE|EHOSTUNREACH|ENETUNREACH/i.test(msg)) return true;
    if (/WebSocket.*close|WebSocket.*error|not open/i.test(msg)) return true;
    if (/socket hang up/i.test(msg)) return true;
    return false;
  }

  /**
   * Execute a debug command with automatic retry and exponential backoff.
   * Drops and reconnects the extension WebSocket on transient failures.
   */
  async executeCommandWithRetry(
    appId: string,
    command: RemoteDebugCommand,
    payload?: object,
    options?: RetryOptions
  ): Promise<JsonData> {
    const maxAttempts = options?.maxAttempts ?? 3;
    const initialDelay = options?.initialDelayMs ?? 500;
    const maxDelay = options?.maxDelayMs ?? 4000;
    const perAttemptTimeout = options?.perAttemptTimeoutMs ?? this.defaultTimeoutMs;
    const reconnectOnFailure = options?.reconnectOnFailure ?? true;

    let lastError: Error | undefined;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.executeCommand(appId, command, payload, perAttemptTimeout);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        const isTransient = this.isTransientError(err);
        mcpDebug(`executeCommandWithRetry: attempt ${attempt}/${maxAttempts} failed`, {
          command, appId, transient: isTransient, error: lastError.message,
        });

        if (!isTransient || attempt >= maxAttempts) {
          break;
        }

        if (reconnectOnFailure) {
          mcpDebug('dropping extension socket for fresh reconnect');
          this.dropExtensionSocket();
        }

        const delay = Math.min(initialDelay * Math.pow(2, attempt - 1), maxDelay);
        await new Promise((r) => setTimeout(r, delay));
      }
    }

    throw lastError ?? new Error(`Command "${command}" failed after ${maxAttempts} attempts`);
  }

  /**
   * Execute command without waiting for response.
   */
  async executeCommandNoWait(
    appId: string,
    command: RemoteDebugCommand,
    payload?: object
  ): Promise<void> {
    const appInfo = await this.getAppStatus(appId);
    if (!appInfo) {
      throw new Error(`App "${appId}" not found`);
    }
    if (!appInfo.connected) {
      throw new Error(`App "${appId}" is not connected`);
    }

    const ws = await this.connectExtension();
    const message: RemoteDebugMessage = {
      command,
      message: payload,
      appId,
    };
    mcpDebug('→ executeCommandNoWait', { appId, command });
    try {
      ws.send(JSON.stringify(message));
    } catch (sendErr) {
      throw new Error(`WebSocket send failed: ${sendErr instanceof Error ? sendErr.message : String(sendErr)}`);
    }
  }

  /**
   * Get buffered non-request messages on the extension connection (`appId` filter not applied).
   */
  getBufferedMessages(_appId: string): JsonData[] {
    return this.messageBuffers.get(EXTENSION_WS_KEY) ?? [];
  }

  /**
   * Clear buffered messages on the extension connection.
   */
  clearBufferedMessages(_appId: string): void {
    const buffer = this.messageBuffers.get(EXTENSION_WS_KEY);
    if (buffer) {
      buffer.length = 0;
    }
  }

  /**
   * Subscribe to unsolicited app events.
   * @param event `'keyEvent'` — fired when the app reports a key press via NotifyKeyEvent.
   * @param event `'cvBatchReady'` — fired when extension sends NotifyBatchReady for CV recording.
   * @param event `'cvRecordingStopped'` — fired when extension sends NotifyRecordingStopped.
   */
  on(event: 'keyEvent', listener: (data: KeyEventNotification) => void): this;
  on(event: 'cvBatchReady', listener: (data: CVBatchNotification) => void): this;
  on(event: 'cvRecordingStopped', listener: (data: CVRecordingStoppedNotification) => void): this;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): this {
    this.eventEmitter.on(event, listener);
    return this;
  }

  /**
   * Unsubscribe from unsolicited app events.
   */
  off(event: 'keyEvent', listener: (data: KeyEventNotification) => void): this;
  off(event: 'cvBatchReady', listener: (data: CVBatchNotification) => void): this;
  off(event: 'cvRecordingStopped', listener: (data: CVRecordingStoppedNotification) => void): this;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  off(event: string, listener: (...args: any[]) => void): this {
    this.eventEmitter.off(event, listener);
    return this;
  }

  /**
   * Clear all pending requests without closing the WebSocket.
   * Use this on timeout to drop the command queue but keep connection alive.
   */
  clearPendingRequests(reason: string = 'Operation aborted'): number {
    const count = this.pendingRequests.size;
    mcpDebug('client.clearPendingRequests()', { pendingRequests: count, reason });
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(reason));
    }
    this.pendingRequests.clear();
    return count;
  }

  /**
   * Get buffered app logs (received via SendLogs) with optional filtering.
   */
  getAppLogs(options?: { level?: string; sinceMs?: number; limit?: number; sessionId?: string; appId?: string }): AppLogEntry[] {
    let logs = [...this.appLogBuffer];
    if (options?.appId) {
      logs = logs.filter(l => l.appId === options.appId);
    }
    if (options?.level) {
      logs = logs.filter(l => l.level === options.level);
    }
    if (options?.sinceMs) {
      const since = Date.now() - options.sinceMs;
      logs = logs.filter(l => l.timestamp >= since);
    }
    if (options?.sessionId) {
      const sid = options.sessionId;
      logs = logs.filter(l => (l.data?.sid as string) === sid || l.message.includes(sid));
    }
    return logs.slice(-normalizePositiveLimit(options?.limit, 100));
  }

  /**
   * Get app logs retained by the debugger management proxy.
   *
   * The proxy sees every app -> extension SendLogs message even when MCP was not
   * already connected to the extension WebSocket, so this is the reliable source
   * for console-forwarded web logs.
   */
  async getProxyAppLogs(options?: { level?: string; sinceMs?: number; limit?: number; sessionId?: string; appId?: string }): Promise<AppLogEntry[]> {
    const params = new URLSearchParams();
    if (options?.appId) params.set('appId', options.appId);
    if (options?.level) params.set('level', options.level);
    if (options?.sinceMs !== undefined) params.set('sinceMs', String(options.sinceMs));
    if (options?.limit !== undefined) params.set('limit', String(options.limit));
    if (options?.sessionId) params.set('sessionId', options.sessionId);
    const url = `${this.httpBaseUrl}/tools/app_logs${params.size > 0 ? `?${params.toString()}` : ''}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch proxy app logs: HTTP ${res.status}`);
    }
    const body = await res.json() as { logs?: AppLogEntry[] };
    return Array.isArray(body.logs) ? body.logs : [];
  }

  async getAllAppLogs(options?: { level?: string; sinceMs?: number; limit?: number; sessionId?: string; appId?: string }): Promise<AppLogEntry[]> {
    const localLogs = this.getAppLogs(options);
    let proxyLogs: AppLogEntry[] = [];
    try {
      proxyLogs = await this.getProxyAppLogs(options);
    } catch (error) {
      mcpDebug('getProxyAppLogs failed; falling back to local buffer', error);
    }
    const deduped = new Map<string, AppLogEntry>();
    for (const log of [...localLogs, ...proxyLogs]) {
      deduped.set(`${log.timestamp}:${log.appId ?? ''}:${log.level}:${log.raw}`, log);
    }
    return [...deduped.values()]
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-normalizePositiveLimit(options?.limit, 100));
  }

  /**
   * Search buffered app logs by regex pattern.
   */
  searchAppLogs(pattern: string, caseSensitive = false, appId?: string): AppLogEntry[] {
    const regex = new RegExp(pattern, caseSensitive ? '' : 'i');
    let logs = this.appLogBuffer;
    if (appId) {
      logs = logs.filter(l => l.appId === appId);
    }
    return logs.filter(l => regex.test(l.message) || regex.test(l.raw));
  }

  /**
   * Clear the app log buffer.
   */
  clearAppLogs(appId?: string): void {
    if (appId) {
      this.appLogBuffer = this.appLogBuffer.filter(l => l.appId !== appId);
    } else {
      this.appLogBuffer = [];
    }
  }

  async clearProxyAppLogs(appId?: string): Promise<void> {
    const params = new URLSearchParams();
    if (appId) params.set('appId', appId);
    const url = `${this.httpBaseUrl}/tools/app_logs/clear${params.size > 0 ? `?${params.toString()}` : ''}`;
    const res = await fetch(url, { method: 'POST' });
    if (!res.ok) {
      throw new Error(`Failed to clear proxy app logs: HTTP ${res.status}`);
    }
  }

  async clearAllAppLogs(appId?: string): Promise<void> {
    this.clearAppLogs(appId);
    try {
      await this.clearProxyAppLogs(appId);
    } catch (error) {
      mcpDebug('clearProxyAppLogs failed; local buffer was cleared', error);
    }
  }

  /**
   * Close all connections.
   */
  close(): void {
    mcpDebug('client.close()', { pendingRequests: this.pendingRequests.size });
    for (const ws of this.wsConnections.values()) {
      ws.close();
    }
    this.wsConnections.clear();
    this.messageBuffers.clear();
    this.extensionConnectPromise = null;
    this.eventEmitter.removeAllListeners();

    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Client closed'));
    }
    this.pendingRequests.clear();
  }
}
