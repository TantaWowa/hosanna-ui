/* eslint-disable @typescript-eslint/no-explicit-any */
/*
  Command Debugger WebSocket proxy
*/
import http from 'http';
import os from 'os';
import { Buffer } from 'buffer';
import { CVDiagnosticEngine } from './mcp-server/cv-diagnostic-engine.js';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WS: any = require('ws');
type WSClient = any;
type RawData = any;

export type StartDebuggerOptions = {
  webAppPort?: number;
  deviceAppPort?: number;
  extensionPort?: number;
  managementPort?: number;
  defaultClientType?: 'web' | 'device';
  /** Display name for default web/device debugger entries (e.g. fanduel-hosanna). */
  defaultAppName?: string;
  maxApps?: number;
  /** If an app does not connect via WebSocket within this many ms after assign-port, the port is released. Default 60000. */
  assignPortConnectionTimeoutMs?: number;
};

type NullableWS = WSClient | null;

const APP_HEARTBEAT_INTERVAL_MS = 10_000;
const APP_HEARTBEAT_STALE_AFTER_MS = 60_000;

export interface AppInfo {
  appId: string;
  port: number;
  appType: 'web' | 'device';
  wsClient: WSClient | null;
  connected: boolean;
  connectedAt?: number;
  metadata?: {
    name?: string;
    version?: string;
    expression?: string;
    platform?: string;
    platformId?: string;
    platformOS?: string;
    testRunId?: string;
  };
}

export interface AppLogEntry {
  timestamp: number;
  appId?: string;
  level: string;
  message: string;
  data?: Record<string, unknown>;
  raw: string;
}

export function startCommandDebugger(options: StartDebuggerOptions = {}) {
  const webAppBasePort = options.webAppPort ?? 59151;
  const deviceAppBasePort = options.deviceAppPort ?? 59152;
  const extensionPort = options.extensionPort ?? 59153;
  const managementPort = options.managementPort ?? 59150;
  const DEFAULT_CLIENT_TYPE = options.defaultClientType ?? 'web';
  const defaultAppName = options.defaultAppName?.trim() || undefined;
  const maxApps = options.maxApps ?? 10;
  const assignPortConnectionTimeoutMs = options.assignPortConnectionTimeoutMs ?? 60000;

  // App registry for multi-app support
  const appRegistry = new Map<string, AppInfo>();
  const wsServers = new Map<number, any>();
  const portToAppId = new Map<number, string>();
  /** Timeouts that release port if app never connects after assign-port (dynamic apps only). */
  const connectionTimeoutByAppId = new Map<string, ReturnType<typeof setTimeout>>();

  // Legacy single-client support (for backwards compatibility)
  let webAppClient: NullableWS = null;
  let deviceAppClient: NullableWS = null;
  /** All clients connected on the extension port (VS Code extension, MCP, etc.) — app broadcasts go to every member. */
  const extensionClients = new Set<WSClient>();

  /** Keydown→keyup gap for emulated presses (matches real remote timing; keep in sync across HTTP key endpoints). */
  const KEY_UP_DELAY_MS = 85;

  /** Cached CV diagnostic report for agent consumption via GET /tools/cv_diagnostic_report. */
  let cachedDiagnosticReport: Record<string, unknown> | null = null;
  const appLogBuffer: AppLogEntry[] = [];
  const maxAppLogBufferSize = 10000;

  function broadcastToExtensionClients(payload: string): void {
    for (const ext of extensionClients) {
      if (ext.readyState === WS.OPEN) {
        try {
          ext.send(payload);
        } catch (err) {
          console.log(`[BROADCAST] Failed to send to extension client: ${err}`);
        }
      }
    }
  }

  function mergeAppMetadata(appInfo: AppInfo, metadata: AppInfo['metadata']): void {
    if (!metadata) return;
    const nextMetadata = {
      ...(appInfo.metadata ?? {}),
      ...Object.fromEntries(
        Object.entries(metadata).filter(([, value]) => typeof value === 'string' && value.trim().length > 0)
      ),
    };
    appInfo.metadata = Object.keys(nextMetadata).length > 0 ? nextMetadata : undefined;
  }

  function readRemoteDebugMetadata(data: any): AppInfo['metadata'] {
    const message = typeof data?.message === 'string'
      ? safeJsonParse(data.message)
      : data?.message;
    return {
      name: message?.appName,
      expression: message?.expression,
      platform: message?.platform,
      platformId: message?.platformId,
      platformOS: message?.platformOS,
      version: message?.version,
      testRunId: message?.testRunId,
    };
  }

  function safeJsonParse(value: string): any {
    try {
      return JSON.parse(value);
    } catch {
      return undefined;
    }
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

  function parseAppLogEntry(appId: string, data: any): AppLogEntry | undefined {
    if (data?.command !== 'SendLogs') {
      return undefined;
    }
    const raw = stringifyLogMessage(data.message);
    const payload = typeof data.message === 'string' ? safeJsonParse(data.message) : data.message;
    const p = asPlainRecord(payload);
    return {
      timestamp: Date.now(),
      appId,
      level: typeof p?.level === 'string' ? p.level : 'info',
      message: typeof p?.msg === 'string' ? p.msg : raw,
      data: asPlainRecord(p?.data),
      raw,
    };
  }

  function appendAppLog(entry: AppLogEntry): void {
    appLogBuffer.push(entry);
    if (appLogBuffer.length > maxAppLogBufferSize) {
      appLogBuffer.splice(0, appLogBuffer.length - maxAppLogBufferSize);
    }
  }

  function getBufferedAppLogs(options: {
    appId?: string | null;
    level?: string | null;
    sinceMs?: string | null;
    limit?: string | null;
    sessionId?: string | null;
  }): AppLogEntry[] {
    let logs = [...appLogBuffer];
    if (options.appId) {
      logs = logs.filter((log) => log.appId === options.appId);
    }
    if (options.level) {
      logs = logs.filter((log) => log.level === options.level);
    }
    if (options.sinceMs) {
      const sinceMs = parseInt(options.sinceMs, 10);
      if (!Number.isNaN(sinceMs) && sinceMs >= 0) {
        const since = Date.now() - sinceMs;
        logs = logs.filter((log) => log.timestamp >= since);
      }
    }
    if (options.sessionId) {
      logs = logs.filter((log) => (log.data?.sid as string | undefined) === options.sessionId || log.message.includes(options.sessionId!));
    }
    const limit = options.limit ? parseInt(options.limit, 10) : 100;
    return logs.slice(-(Number.isNaN(limit) || limit < 1 ? 100 : limit));
  }

  // Reserved: management HTTP and fixed WS (web, device, extension) must never be assigned to dynamic apps
  const reservedPorts = new Set([managementPort, webAppBasePort, deviceAppBasePort, extensionPort]);

  // Track next available ports for each app type
  let nextWebPort = webAppBasePort;
  let nextDevicePort = deviceAppBasePort;
  // Track freed ports for reclamation
  const freedWebPorts: number[] = [];
  const freedDevicePorts: number[] = [];
  // Lock for port allocation to prevent race conditions
  let portAllocationLock = false;

  // Helper to find next available port (skips reserved ports so they are never assigned)
  function findNextAvailablePort(basePort: number, appType: 'web' | 'device'): number {
    // Check freed ports first (reclamation)
    const freedPorts = appType === 'web' ? freedWebPorts : freedDevicePorts;
    while (freedPorts.length > 0) {
      const port = freedPorts.shift()!;
      if (!reservedPorts.has(port) && !wsServers.has(port)) {
        return port;
      }
    }

    // Otherwise, find next sequential port
    let port = appType === 'web' ? nextWebPort : nextDevicePort;
    const maxPort = Math.max(webAppBasePort, deviceAppBasePort) + maxApps;

    while (port <= maxPort) {
      if (reservedPorts.has(port) || wsServers.has(port)) {
        port++;
        continue;
      }
      if (appType === 'web') {
        nextWebPort = port + 1;
      } else {
        nextDevicePort = port + 1;
      }
      return port;
    }
    throw new Error(`No available ports for ${appType} apps (max ${maxApps} apps)`);
  }

  function clearConnectionTimeout(appId: string): void {
    const t = connectionTimeoutByAppId.get(appId);
    if (t !== undefined) {
      clearTimeout(t);
      connectionTimeoutByAppId.delete(appId);
    }
  }

  /** Release port and remove app from registry if it never connected (used after assign-port timeout). */
  function cleanupUnconnectedApp(appId: string): void {
    connectionTimeoutByAppId.delete(appId);
    const appInfo = appRegistry.get(appId);
    if (!appInfo || appInfo.connected) return;
    const port = appInfo.port;
    const appType = appInfo.appType;
    appRegistry.delete(appId);
    const server = wsServers.get(port);
    if (server) {
      server.close(() => {
        // Defer port reclaim until server fully closed to avoid EADDRINUSE when
        // findNextAvailablePort immediately reassigns this port
        if (appType === 'web') {
          freedWebPorts.push(port);
        } else {
          freedDevicePorts.push(port);
        }
        wsServers.delete(port);
        portToAppId.delete(port);
        console.log(`[Management] Closed WebSocket server on port ${port} (connection timeout)`);
      });
    } else {
      wsServers.delete(port);
      portToAppId.delete(port);
      if (appType === 'web') freedWebPorts.push(port);
      else freedDevicePorts.push(port);
    }
  }

  const listenHost = '0.0.0.0'; // Listen on all interfaces so LAN IP works (not just localhost)
  const appHeartbeatIntervals = new Set<ReturnType<typeof setInterval>>();

  // Helper to create WebSocket server for an app
  function createAppWebSocketServer(
    port: number,
    appId: string,
    appType: 'web' | 'device',
    options: { logErrors?: boolean } = {},
  ): any {
    const server = new WS.Server({ port, host: listenHost });
    portToAppId.set(port, appId);
    wsServers.set(port, server);

    // Ping frequently, but give device runtimes enough time to finish expensive
    // debug commands that temporarily block their WebSocket event loop.
    const heartbeatInterval = setInterval(() => {
      server.clients.forEach((ws: WSClient) => {
        const now = Date.now();
        const lastActivityAt = typeof ws.lastActivityAt === 'number'
          ? ws.lastActivityAt
          : now;
        const staleForMs = now - lastActivityAt;
        if (staleForMs >= APP_HEARTBEAT_STALE_AFTER_MS) {
          console.log(
            `[${appType.toUpperCase()}] App "${appId}" connection dead ` +
            `(no activity for ${staleForMs}ms), terminating`,
          );
          return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, APP_HEARTBEAT_INTERVAL_MS);
    heartbeatInterval.unref?.();
    appHeartbeatIntervals.add(heartbeatInterval);

    const stopHeartbeat = () => {
      clearInterval(heartbeatInterval);
      appHeartbeatIntervals.delete(heartbeatInterval);
    };
    server.on('close', stopHeartbeat);
    server.on('error', (error: Error) => {
      stopHeartbeat();
      if (options.logErrors !== false) {
        console.error(`[${appType.toUpperCase()}] WebSocket server error on port ${port}:`, error);
      }
    });

    server.on('connection', (ws: WSClient) => {
      const markAppActivity = () => {
        ws.isAlive = true;
        ws.lastActivityAt = Date.now();
      };

      // Initialize heartbeat state and refresh it for either a protocol-level
      // pong or an application message. Some Roku runtimes can keep processing
      // commands while pong handling is delayed.
      markAppActivity();
      ws.on('pong', () => {
        markAppActivity();
      });

      let appInfo = appRegistry.get(appId);
      // Re-register default apps if they were disconnected
      if (!appInfo && (appId === 'default-web' || appId === 'default-device')) {
        const defaultMetadata = defaultAppName ? { name: defaultAppName } : undefined;
        appInfo = {
          appId,
          port,
          appType,
          wsClient: null,
          connected: false,
          metadata: defaultMetadata,
        };
        appRegistry.set(appId, appInfo);
      }
      if (appInfo) {
        const previousClient = appInfo.wsClient;
        appInfo.wsClient = ws;
        appInfo.connected = true;
        appInfo.connectedAt = Date.now();
        clearConnectionTimeout(appId);
        if (previousClient && previousClient !== ws && previousClient.readyState !== WS.CLOSED) {
          console.log(`[${appType.toUpperCase()}] Superseding the previous app connection for "${appId}"`);
          previousClient.terminate();
        }
        console.log(`[${appType.toUpperCase()}] App "${appId}" connected on port ${port}`);
      }

      // For backwards compatibility, update legacy client variables for first app
      if (appType === 'web' && !webAppClient) {
        webAppClient = ws;
      } else if (appType === 'device' && !deviceAppClient) {
        deviceAppClient = ws;
      }

      ws.on('message', (message: RawData) => {
        let data: any;
        try {
          const str = typeof message === 'string' ? message : message.toString();
          data = JSON.parse(str);
        } catch {
          return;
        }

        // Some device runtimes do not surface WebSocket pong frames reliably.
        // A valid app response proves the connection is alive just as strongly.
        markAppActivity();

        console.log(`[${appType.toUpperCase()}] App "${appId}" -> Extension: command=${data?.command}, id=${data?.id}`);

        if (data?.command === 'RokuConnected') {
          const appInfo = appRegistry.get(appId);
          if (appInfo) {
            mergeAppMetadata(appInfo, readRemoteDebugMetadata(data));
          }
        }
        const appLog = parseAppLogEntry(appId, data);
        if (appLog) {
          appendAppLog(appLog);
        }

        // Send to all connected extensions (Hosanna VS Code extension, MCP, etc.)
        if (extensionClients.size > 0) {
          const messageWithAppId = {
            ...data,
            appId: appId,
          };
          broadcastToExtensionClients(JSON.stringify(messageWithAppId));
        }
      });

      ws.on('close', () => {
        clearConnectionTimeout(appId);
        console.log(`[${appType.toUpperCase()}] App "${appId}" disconnected from port ${port}`);

        const appInfo = appRegistry.get(appId);
        if (appInfo) {
          if (appInfo.wsClient !== ws) {
            console.log(`[${appType.toUpperCase()}] Ignoring stale close for app "${appId}" on port ${port}`);
            return;
          }

          // For default apps, keep in registry but mark as disconnected (allows reconnection)
          if (appId === 'default-web' || appId === 'default-device') {
            appInfo.wsClient = null;
            appInfo.connected = false;
          } else {
            // For dynamic apps, remove from registry and reclaim port
            appRegistry.delete(appId);
          }
        }

        // Clean up WebSocket server for this port (unless it's a default port)
        if (port !== webAppBasePort && port !== deviceAppBasePort) {
          const server = wsServers.get(port);
          if (server) {
            server.close(() => {
              // Defer port reclaim until server fully closed to avoid EADDRINUSE
              if (appType === 'web') {
                freedWebPorts.push(port);
              } else {
                freedDevicePorts.push(port);
              }
              wsServers.delete(port);
              portToAppId.delete(port);
              console.log(`[Management] Closed WebSocket server on port ${port}`);
            });
          } else {
            wsServers.delete(port);
            portToAppId.delete(port);
            if (appType === 'web') freedWebPorts.push(port);
            else freedDevicePorts.push(port);
          }
        }

        // Clean up legacy client if this was the first app
        if (appType === 'web' && webAppClient === ws) {
          webAppClient = null;
        } else if (appType === 'device' && deviceAppClient === ws) {
          deviceAppClient = null;
        }
      });
    });

    return server;
  }

  function waitForWebSocketServerToListen(server: any): Promise<void> {
    return new Promise((resolve, reject) => {
      if (server?._server?.listening === true) {
        resolve();
        return;
      }

      const cleanup = () => {
        server.removeListener('listening', onListening);
        server.removeListener('error', onError);
      };
      const onListening = () => {
        cleanup();
        resolve();
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };

      server.once('listening', onListening);
      server.once('error', onError);
    });
  }

  async function bindNextAvailableAppWebSocketServer(
    basePort: number,
    appId: string,
    appType: 'web' | 'device',
  ): Promise<number> {
    while (true) {
      const port = findNextAvailablePort(basePort, appType);
      const server = createAppWebSocketServer(port, appId, appType, { logErrors: false });
      try {
        await waitForWebSocketServerToListen(server);
        server.on('error', (error: Error) => {
          console.error(`[${appType.toUpperCase()}] WebSocket server error on port ${port}:`, error);
        });
        return port;
      } catch (error) {
        if (wsServers.get(port) === server) wsServers.delete(port);
        portToAppId.delete(port);

        if ((error as NodeJS.ErrnoException)?.code === 'EADDRINUSE') {
          console.warn(`[Management] Dynamic port ${port} is already in use; trying the next port`);
          continue;
        }
        throw error;
      }
    }
  }

  // Create default servers for backwards compatibility (first app uses these)
  createAppWebSocketServer(deviceAppBasePort, 'default-device', 'device');
  createAppWebSocketServer(webAppBasePort, 'default-web', 'web');
  const extensionServer = new WS.Server({ port: extensionPort, host: listenHost });

  // Heartbeat interval for extension clients (MCP agents, VS Code extension, etc.)
  const EXTENSION_HEARTBEAT_INTERVAL_MS = 15000;
  const extensionHeartbeatInterval = setInterval(() => {
    extensionClients.forEach((ws: WSClient) => {
      if (ws.isAlive === false) {
        console.log(`[EXTENSION] Client connection dead (no pong), terminating`);
        extensionClients.delete(ws);
        return ws.terminate();
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, EXTENSION_HEARTBEAT_INTERVAL_MS);
  extensionHeartbeatInterval.unref?.();

  extensionServer.on('close', () => {
    clearInterval(extensionHeartbeatInterval);
  });

  // Register default apps in registry (for backwards compatibility)
  const defaultMetadata = defaultAppName ? { name: defaultAppName } : undefined;
  appRegistry.set('default-web', {
    appId: 'default-web',
    port: webAppBasePort,
    appType: 'web',
    wsClient: null,
    connected: false,
    metadata: defaultMetadata,
  });
  appRegistry.set('default-device', {
    appId: 'default-device',
    port: deviceAppBasePort,
    appType: 'device',
    wsClient: null,
    connected: false,
    metadata: defaultMetadata,
  });

  const localIPs = getLocalIPs();
  const lanIp = localIPs[0];

  console.log(
    `Command Debugger proxy started. Web: ws://localhost:${webAppBasePort}, Device: ws://localhost:${deviceAppBasePort}, Extension: ws://localhost:${extensionPort}, Management: http://localhost:${managementPort}`
  );

  if (lanIp) {
    console.log(
      `LAN access: Management http://${lanIp}:${managementPort}, Web ws://${lanIp}:${webAppBasePort}, Device ws://${lanIp}:${deviceAppBasePort}`
    );
  } else {
    console.log('No local network IP addresses found.');
  }

  extensionServer.on('connection', (ws: WSClient) => {
    // Initialize heartbeat state for this extension client
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    extensionClients.add(ws);
    console.log(`Extension connected (${extensionClients.size} total)`);

    ws.on('message', async (message: RawData) => {
      let data: any;
      try {
        const str = typeof message === 'string' ? message : message.toString();
        data = JSON.parse(str);
      } catch {
        return;
      }

      const stringifiedData = JSON.stringify(data);

      // Intercept server-handled commands
      if (data?.command === 'PostToDevice') {
        let inner: any = null;
        try {
          inner = typeof data.message === 'string' ? JSON.parse(data.message) : data.message;
        } catch {
          inner = null;
        }

        if (inner && inner.type === 'http.fetch') {
          const { deviceIp, query, params, method, body, headers, timeoutMs } = inner;
          const result = await performDeviceHttpFetch({ deviceIp, query, params, method, body, headers, timeoutMs });
          ws.send(JSON.stringify({ command: 'Status', message: JSON.stringify({ kind: 'http.fetch', ...result }) }));
          return; // Do not forward
        }
      }

      // Multi-app routing: if appId is specified, route to that app
      const targetAppId = data?.appId;
      let targetClient: WSClient | null = null;

      if (targetAppId) {
        const appInfo = appRegistry.get(targetAppId);
        if (appInfo && appInfo.wsClient && appInfo.wsClient.readyState === WS.OPEN) {
          targetClient = appInfo.wsClient;
          console.log(`Extension -> App "${targetAppId}" (${appInfo.appType}): command=${data?.command}, id=${data?.id}`);
        } else {
          ws.send(JSON.stringify({ command: 'ServerError', message: `App "${targetAppId}" not connected`, id: data?.id }));
          return;
        }
      } else {
        // Legacy routing: expect 'device' or 'web'
        const dataType = data?.type || DEFAULT_CLIENT_TYPE;
        targetClient = dataType === 'device' ? deviceAppClient : webAppClient;
        console.log(`Extension -> ${dataType} (legacy): ${data?.command}`);
      }

      if (targetClient && targetClient.readyState === WS.OPEN) {
        try {
          targetClient.send(stringifiedData);
        } catch (sendErr) {
          console.error('[command-debugger] Failed to send to target client:', sendErr);
          ws.send(JSON.stringify({ command: 'ServerError', message: `Send failed: ${sendErr}`, id: data?.id }));
        }
      } else {
        const appIdMsg = targetAppId ? `App "${targetAppId}"` : (data?.type || DEFAULT_CLIENT_TYPE);
        ws.send(JSON.stringify({ command: 'ServerError', message: `${appIdMsg} client not connected`, id: data?.id }));
      }
    });

    ws.on('close', () => {
      extensionClients.delete(ws);
      console.log(`Extension disconnected (${extensionClients.size} remaining)`);
    });

    ws.on('error', (err: any) => {
      console.error('[command-debugger] Extension client error:', err);
      extensionClients.delete(ws);
    });
  });

  // HTTP Management Server for port assignment and app discovery
  const managementServer = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    const pathname = url.pathname;

    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    if (pathname === '/assign-port' && req.method === 'GET') {
      const appId = url.searchParams.get('appId');
      const appType = url.searchParams.get('appType') as 'web' | 'device' | null;
      const appName = url.searchParams.get('appName'); // Optional: human-readable app name
      const expression = url.searchParams.get('expression'); // Optional: app-provided expression (tv/web/phone/tablet)
      const platform = url.searchParams.get('platform'); // Optional: app-provided platform/runtime
      const platformId = url.searchParams.get('platformId'); // Optional: Web DOM host identity
      const platformOS = url.searchParams.get('platformOS'); // Optional: Web DOM host OS
      const timeoutMsParam = url.searchParams.get('timeoutMs'); // Optional: from app debug flag

      if (!appId || !appType || (appType !== 'web' && appType !== 'device')) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid appId or appType (must be "web" or "device")' }));
        return;
      }

      try {
        // Synchronize port allocation to prevent race conditions
        if (portAllocationLock) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Port allocation in progress, please retry' }));
          return;
        }

        // Check if app already registered (same appId) — return existing port
        const existingApp = appRegistry.get(appId);
        if (existingApp) {
          mergeAppMetadata(existingApp, {
            name: appName ?? undefined,
            expression: expression ?? undefined,
            platform: platform ?? undefined,
            platformId: platformId ?? undefined,
            platformOS: platformOS ?? undefined,
          });
          // If app not yet connected, refresh connection timeout when client re-calls assign-port
          if (
            !existingApp.connected &&
            appId !== 'default-web' &&
            appId !== 'default-device' &&
            timeoutMsParam != null &&
            timeoutMsParam !== ''
          ) {
            const requested = parseInt(timeoutMsParam, 10);
            if (!Number.isNaN(requested) && requested >= 1000 && requested <= 300000) {
              clearConnectionTimeout(appId);
              const t = setTimeout(() => cleanupUnconnectedApp(appId), requested);
              connectionTimeoutByAppId.set(appId, t);
            }
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ port: existingApp.port, appId: existingApp.appId }));
          return;
        }

        // Enforce maxApps limit (accounting for default-web and default-device)
        const dynamicAppCount = Array.from(appRegistry.values()).filter(
          app => app.appId !== 'default-web' && app.appId !== 'default-device'
        ).length;
        if (dynamicAppCount >= maxApps) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Maximum number of apps reached (${maxApps}). Please disconnect an app first.` }));
          return;
        }

        portAllocationLock = true;
        try {
          // Bind the next available port before returning it. A port can be
          // occupied by another process even when it is absent from wsServers.
          const basePort = appType === 'web' ? webAppBasePort : deviceAppBasePort;
          const port = await bindNextAvailableAppWebSocketServer(basePort, appId, appType);

        // Register app in registry with optional metadata
        const appInfo: AppInfo = {
          appId,
          port,
          appType,
          wsClient: null,
          connected: false,
          metadata: {
            ...(appName ? { name: appName } : {}),
            ...(expression ? { expression } : {}),
            ...(platform ? { platform } : {}),
            ...(platformId ? { platformId } : {}),
            ...(platformOS ? { platformOS } : {}),
          },
        };
        if (Object.keys(appInfo.metadata ?? {}).length === 0) {
          appInfo.metadata = undefined;
        }
        appRegistry.set(appId, appInfo);

        console.log(`[Management] Assigned port ${port} to ${appType} app "${appId}"`);

        // If app does not connect within timeout, release the port (dynamic apps only)
        if (appId !== 'default-web' && appId !== 'default-device') {
          let effectiveTimeoutMs = assignPortConnectionTimeoutMs;
          if (timeoutMsParam != null && timeoutMsParam !== '') {
            const requested = parseInt(timeoutMsParam, 10);
            if (!Number.isNaN(requested) && requested >= 1000 && requested <= 300000) {
              effectiveTimeoutMs = requested;
            }
          }
          const t = setTimeout(() => cleanupUnconnectedApp(appId), effectiveTimeoutMs);
          connectionTimeoutByAppId.set(appId, t);
        }

          // Ensure clean JSON response for HsFetch to parse correctly
          const responseData = { port, appId };
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(responseData));
        } finally {
          portAllocationLock = false;
        }
      } catch (error: any) {
        portAllocationLock = false;
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message || 'Failed to assign port' }));
      }
    } else if (pathname === '/connected-apps' && req.method === 'GET') {
      const apps = Array.from(appRegistry.values()).map(app => ({
        appId: app.appId,
        port: app.port,
        appType: app.appType,
        connected: app.connected,
        connectedAt: app.connectedAt,
        metadata: app.metadata,
      }));

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ apps }));
    } else if (pathname === '/tools/app_logs' && req.method === 'GET') {
      const logs = getBufferedAppLogs({
        appId: url.searchParams.get('appId'),
        level: url.searchParams.get('level'),
        sinceMs: url.searchParams.get('sinceMs'),
        limit: url.searchParams.get('limit'),
        sessionId: url.searchParams.get('sessionId'),
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ logs, totalBuffered: appLogBuffer.length }));
    } else if (pathname === '/tools/app_logs/clear' && req.method === 'POST') {
      const appId = url.searchParams.get('appId');
      if (appId) {
        for (let i = appLogBuffer.length - 1; i >= 0; i--) {
          if (appLogBuffer[i].appId === appId) {
            appLogBuffer.splice(i, 1);
          }
        }
      } else {
        appLogBuffer.splice(0, appLogBuffer.length);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, appId: appId ?? undefined, totalBuffered: appLogBuffer.length }));
    } else if (pathname === '/app-status' && req.method === 'GET') {
      const appId = url.searchParams.get('appId');

      if (!appId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'appId parameter required' }));
        return;
      }

      const appInfo = appRegistry.get(appId);
      if (!appInfo) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'App not found' }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        appId: appInfo.appId,
        port: appInfo.port,
        appType: appInfo.appType,
        connected: appInfo.connected,
        connectedAt: appInfo.connectedAt,
        metadata: appInfo.metadata,
      }));
    } else if (req.method === 'POST' && pathname.startsWith('/keypress/')) {
      // POST /keypress/:key?appId=xxx - full press (down + up)
      const keyMatch = pathname.match(/^\/keypress\/(.+)$/);
      const key = keyMatch ? decodeURIComponent(keyMatch[1]) : null;
      const appId = url.searchParams.get('appId');
      const appInfo = appId ? appRegistry.get(appId) : null;

      if (!key || !appId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'keypress requires appId and key in path (e.g. /keypress/Left?appId=generalapp)' }));
        return;
      }
      if (!appInfo || !appInfo.wsClient || appInfo.wsClient.readyState !== WS.OPEN) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `App "${appId}" not found or not connected` }));
        return;
      }

      const msgDown = JSON.stringify({ command: 'SendKeyEvent', message: { key, pressed: true } });
      const msgUp = JSON.stringify({ command: 'SendKeyEvent', message: { key, pressed: false } });
      appInfo.wsClient.send(msgDown);
      // Delay keyup to emulate real keypress timing - allows app tick loop to process down before up
      setTimeout(() => {
        if (appInfo.wsClient && appInfo.wsClient.readyState === WS.OPEN) {
          appInfo.wsClient.send(msgUp);
        }
      }, KEY_UP_DELAY_MS);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, key, appId }));
    } else if (req.method === 'POST' && pathname.startsWith('/keydown/')) {
      // POST /keydown/:key?appId=xxx
      const keyMatch = pathname.match(/^\/keydown\/(.+)$/);
      const key = keyMatch ? decodeURIComponent(keyMatch[1]) : null;
      const appId = url.searchParams.get('appId');
      const appInfo = appId ? appRegistry.get(appId) : null;

      if (!key || !appId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'keydown requires appId and key in path (e.g. /keydown/Left?appId=generalapp)' }));
        return;
      }
      if (!appInfo || !appInfo.wsClient || appInfo.wsClient.readyState !== WS.OPEN) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `App "${appId}" not found or not connected` }));
        return;
      }

      const msg = JSON.stringify({ command: 'SendKeyEvent', message: { key, pressed: true } });
      appInfo.wsClient.send(msg);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, key, appId }));
    } else if (req.method === 'POST' && pathname.startsWith('/keyup/')) {
      // POST /keyup/:key?appId=xxx
      const keyMatch = pathname.match(/^\/keyup\/(.+)$/);
      const key = keyMatch ? decodeURIComponent(keyMatch[1]) : null;
      const appId = url.searchParams.get('appId');
      const appInfo = appId ? appRegistry.get(appId) : null;

      if (!key || !appId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'keyup requires appId and key in path (e.g. /keyup/Left?appId=generalapp)' }));
        return;
      }
      if (!appInfo || !appInfo.wsClient || appInfo.wsClient.readyState !== WS.OPEN) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `App "${appId}" not found or not connected` }));
        return;
      }

      const msg = JSON.stringify({ command: 'SendKeyEvent', message: { key, pressed: false } });
      appInfo.wsClient.send(msg);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, key, appId }));
    } else if (pathname === '/tools/health' && req.method === 'GET') {
      // Health check endpoint - quick verification that debugger is working
      const apps = Array.from(appRegistry.values());
      const connectedApps = apps.filter(app => app.connected);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        status: connectedApps.length > 0 ? 'ok' : 'no_apps',
        connected_apps: connectedApps.map(a => a.appId),
        total_apps: apps.length,
        proxy_url: `http://localhost:${managementPort}`,
        extension_ws: `ws://localhost:${extensionPort}`,
      }));
    } else if (pathname === '/tools/get_state' && req.method === 'GET') {
      // GET /tools/get_state?appId=xxx - Get focus, context, and CV state
      const appId = url.searchParams.get('appId');
      const appInfo = appId ? appRegistry.get(appId) : Array.from(appRegistry.values()).find(a => a.connected);

      if (!appInfo || !appInfo.wsClient || appInfo.wsClient.readyState !== WS.OPEN) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `App "${appId || 'any'}" not found or not connected` }));
        return;
      }

      // Execute GetFocusedView command via WebSocket and wait for response
      const commandId = `http_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const responsePromise = waitForWsResponse(appInfo.wsClient, commandId, 5000);

      appInfo.wsClient.send(JSON.stringify({
        command: 'GetFocusedView',
        id: commandId,
        message: '',
      }));

      void (async () => {
        try {
          const focusResponse = await responsePromise;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            appId: appInfo.appId,
            focus: focusResponse,
          }));
        } catch (e: any) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e?.message || 'Timeout waiting for response' }));
        }
      })();
    } else if (pathname === '/tools/drive' && req.method === 'POST') {
      // POST /tools/drive?appId=xxx with body { keys: ["Down", "Select"] }
      const appId = url.searchParams.get('appId');
      const appInfo = appId ? appRegistry.get(appId) : Array.from(appRegistry.values()).find(a => a.connected);

      if (!appInfo || !appInfo.wsClient || appInfo.wsClient.readyState !== WS.OPEN) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `App "${appId || 'any'}" not found or not connected` }));
        return;
      }

      // Read request body
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      const driveAppId = appInfo.appId;
      req.on('end', async () => {
        try {
          const { keys = [], delay_ms = 200 } = JSON.parse(body || '{}');

          if (!Array.isArray(keys) || keys.length === 0) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'keys array required in body' }));
            return;
          }

          // Send keys with delay (re-resolve ws after each await — app may disconnect mid-body)
          for (const key of keys) {
            const fresh = appRegistry.get(driveAppId);
            const wsDown = fresh?.wsClient;
            if (!wsDown || wsDown.readyState !== WS.OPEN) {
              res.writeHead(404, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: `App "${driveAppId}" not found or not connected` }));
              return;
            }
            const msgDown = JSON.stringify({ command: 'SendKeyEvent', message: { key, pressed: true } });
            const msgUp = JSON.stringify({ command: 'SendKeyEvent', message: { key, pressed: false } });
            wsDown.send(msgDown);
            await new Promise(r => setTimeout(r, KEY_UP_DELAY_MS));
            const freshUp = appRegistry.get(driveAppId);
            const wsUp = freshUp?.wsClient;
            if (!wsUp || wsUp.readyState !== WS.OPEN) {
              res.writeHead(404, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: `App "${driveAppId}" not found or not connected` }));
              return;
            }
            wsUp.send(msgUp);
            await new Promise(r => setTimeout(r, delay_ms));
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, keys_sent: keys, appId: driveAppId }));
        } catch (e: any) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e?.message || 'Invalid request body' }));
        }
      });
    } else if (pathname === '/tools/check' && req.method === 'POST') {
      // POST /tools/check?appId=xxx with body { type: "focus", expected: "434" }
      const appId = url.searchParams.get('appId');
      const appInfo = appId ? appRegistry.get(appId) : Array.from(appRegistry.values()).find(a => a.connected);

      if (!appInfo || !appInfo.wsClient || appInfo.wsClient.readyState !== WS.OPEN) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `App "${appId || 'any'}" not found or not connected` }));
        return;
      }

      const checkAppId = appInfo.appId;
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      req.on('end', async () => {
        try {
          const { type, expected } = JSON.parse(body || '{}');

          if (!type || !expected) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'type and expected required in body' }));
            return;
          }

          if (type === 'focus') {
            const fresh = appRegistry.get(checkAppId);
            const ws = fresh?.wsClient;
            if (!ws || ws.readyState !== WS.OPEN) {
              res.writeHead(404, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: `App "${checkAppId}" not found or not connected` }));
              return;
            }
            const commandId = `http_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            const responsePromise = waitForWsResponse(ws, commandId, 5000);

            ws.send(JSON.stringify({
              command: 'GetFocusedView',
              id: commandId,
              message: '',
            }));

            const focusResponse = await responsePromise;
            const actual = focusResponse?._hid || focusResponse?.id;
            const passed = actual === expected;

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ passed, type, expected, actual }));
          } else {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Unsupported check type: ${type}. HTTP endpoint only supports 'focus'.` }));
          }
        } catch (e: any) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e?.message || 'Check failed' }));
        }
      });
    } else if (pathname === '/tools/analyze_cv_recording' && req.method === 'POST') {
      // POST /tools/analyze_cv_recording - Run CV diagnostic engine on recording data
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      req.on('end', () => {
        try {
          const { snapshots, diffs = [] } = JSON.parse(body || '{}');

          if (!Array.isArray(snapshots)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'snapshots array required in body' }));
            return;
          }

          const engine = new CVDiagnosticEngine();
          const issues = engine.analyze(snapshots, diffs);

          // Build summary
          const byType: Record<string, number> = {};
          let errors = 0;
          let warnings = 0;
          for (const issue of issues) {
            byType[issue.type] = (byType[issue.type] ?? 0) + 1;
            if (issue.severity === 'error') errors++;
            if (issue.severity === 'warning') warnings++;
          }

          const definite = issues.filter((i) => i.confidence === 'definite').length;
          const likely = issues.filter((i) => i.confidence === 'likely').length;

          const summary = { totalIssues: issues.length, errors, warnings, definite, likely, byType };

          // Build and cache rich report for agent consumption
          const affectedRowIndices = new Set<number>();
          for (const issue of issues) {
            const ri = issue.values?.rowIndex ?? issue.values?.row1Index;
            if (typeof ri === 'number') affectedRowIndices.add(ri);
          }

          // Extract affected row details from snapshots
          const affectedRows: Record<number, { index: number; label: string; rowKind?: string; numberOfItems: number; renderedCellCount: number; height?: number; isOnScreen: boolean }> = {};
          for (const snap of snapshots) {
            for (const row of snap.rows) {
              if (affectedRowIndices.has(row.index) && !affectedRows[row.index]) {
                affectedRows[row.index] = {
                  index: row.index,
                  label: row.label,
                  numberOfItems: row.numberOfItems,
                  renderedCellCount: row.renderedCellCount,
                  height: row.height,
                  isOnScreen: row.isOnScreen,
                };
              }
            }
          }

          // Key snapshots: first, last, and first occurrence of each issue
          const issueSteps = new Set(issues.map((i) => i.step));
          const keySnapshotIndices = new Set<number>();
          if (snapshots.length > 0) {
            keySnapshotIndices.add(0);
            keySnapshotIndices.add(snapshots.length - 1);
          }
          for (const step of issueSteps) {
            const idx = snapshots.findIndex((s) => s.step === step);
            if (idx >= 0) keySnapshotIndices.add(idx);
            if (keySnapshotIndices.size >= 5) break; // cap at 5 key snapshots
          }

          const keySnapshots = [...keySnapshotIndices].sort((a, b) => a - b).map((idx) => {
            const s = snapshots[idx];
            return {
              step: s.step,
              trigger: s.trigger,
              focusedRowIndex: s.focusedRowIndex,
              focusedItemIndex: s.focusedItemIndex,
              virtualY: Math.round(s.virtualY),
              cvIsAnimating: s.cvIsAnimating,
              rowCount: s.rows.length,
              visibleRange: [s.firstVisibleRow, s.lastVisibleRow],
            };
          });

          // Extract key sequence from diffs for agent replay
          const keySequence = diffs
            .filter((d: Record<string, unknown>) => d.key && d.key !== 'initial')
            .map((d: Record<string, unknown>) => ({
              key: d.key as string,
              step: d.step as number,
              deltaMs: d.deltaMs as number,
              hasIssue: issueSteps.has(d.step as number),
            }));

          cachedDiagnosticReport = {
            timestamp: Date.now(),
            engineVersion: 2,
            summary,
            issues,
            context: {
              totalSnapshots: snapshots.length,
              recordingDurationMs: snapshots.length > 1
                ? snapshots[snapshots.length - 1].timestamp - snapshots[0].timestamp
                : 0,
              viewportHeight: snapshots[0]?.viewportHeight ?? 0,
              affectedRows: Object.values(affectedRows),
              keySnapshots,
            },
            replay: {
              keys: keySequence.map((k: Record<string, unknown>) => k.key as string),
              keySequence,
              issueSteps: [...issueSteps],
              affectedRowIndices: [...affectedRowIndices],
            },
          };

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ engineVersion: 2, snapshotsAnalyzed: snapshots.length, summary, issues }));
        } catch (e: any) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: e?.message || 'Invalid request body' }));
        }
      });
    } else if (pathname === '/tools/cv_diagnostic_report' && req.method === 'GET') {
      // GET /tools/cv_diagnostic_report - Return cached diagnostic report for agent consumption
      if (!cachedDiagnosticReport) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'No diagnostic report available. Run Diagnose in the extension first.' }));
      } else {
        const ageMs = Date.now() - (cachedDiagnosticReport.timestamp as number);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ...cachedDiagnosticReport, ageMs }));
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    }
  });

  managementServer.listen(managementPort, listenHost, () => {
    console.log(`[Management] HTTP server listening on port ${managementPort} (LAN accessible)`);
  });

  function close(): Promise<void> {
    // Clear all connection and heartbeat timers so they don't keep the event loop alive or run cleanup after shutdown
    clearInterval(extensionHeartbeatInterval);
    for (const interval of appHeartbeatIntervals) {
      clearInterval(interval);
    }
    appHeartbeatIntervals.clear();
    for (const t of connectionTimeoutByAppId.values()) {
      clearTimeout(t);
    }
    connectionTimeoutByAppId.clear();

    const terminateClient = (client: NullableWS): void => {
      if (!client) return;
      try {
        if (typeof client.terminate === 'function') {
          client.terminate();
        } else if (typeof client.close === 'function') {
          client.close();
        }
      } catch {
        // Best-effort shutdown for tests and CLI teardown.
      }
    };

    const closeHttpConnections = (httpServer: { closeAllConnections?: () => void } | null | undefined): void => {
      try {
        httpServer?.closeAllConnections?.();
      } catch {
        // Best-effort shutdown for tests and CLI teardown.
      }
    };

    const getUnderlyingHttpServer = (server: unknown): { closeAllConnections?: () => void } | undefined =>
      (server as { _server?: { closeAllConnections?: () => void } } | undefined)?._server ?? undefined;

    terminateClient(webAppClient);
    terminateClient(deviceAppClient);
    for (const client of extensionClients) {
      terminateClient(client);
    }
    for (const client of extensionServer.clients ?? []) {
      terminateClient(client);
    }
    for (const app of appRegistry.values()) {
      terminateClient(app.wsClient);
    }
    const activeWsServers = Array.from(wsServers.values());
    for (const server of activeWsServers) {
      for (const client of server.clients ?? []) {
        terminateClient(client);
      }
    }

    return new Promise((resolve) => {
      let pending = 0;
      const done = () => {
        pending--;
        if (pending === 0) resolve();
      };
      pending++;
      managementServer.close(done);
      closeHttpConnections(managementServer);
      // Capture underlying HTTP servers before ws.Server.close(), which clears this._server synchronously.
      const extensionHttpServer = getUnderlyingHttpServer(extensionServer);
      pending++;
      extensionServer.close(done);
      closeHttpConnections(extensionHttpServer);
      for (const server of activeWsServers) {
        const wsHttpServer = getUnderlyingHttpServer(server);
        pending++;
        server.close(done);
        closeHttpConnections(wsHttpServer);
      }
      if (pending === 0) resolve();
    });
  }

  return { webAppPort: webAppBasePort, deviceAppPort: deviceAppBasePort, extensionPort, managementPort, close };
}

// ================================
// Helpers
// ================================

/**
 * Wait for a WebSocket response with matching command ID.
 * Used by HTTP tool endpoints to get responses from the app.
 */
function waitForWsResponse(ws: any, commandId: string, timeoutMs: number): Promise<any> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.removeListener('message', handler);
      reject(new Error('Timeout waiting for response'));
    }, timeoutMs);

    const handler = (data: any) => {
      try {
        const str = typeof data === 'string' ? data : data.toString();
        const parsed = JSON.parse(str);
        if (parsed.id === commandId) {
          clearTimeout(timeout);
          ws.removeListener('message', handler);
          // Parse the message field if it's a JSON string
          let result = parsed;
          if (typeof parsed.message === 'string') {
            try {
              result = JSON.parse(parsed.message);
            } catch {
              result = parsed;
            }
          } else if (parsed.message && typeof parsed.message === 'object') {
            result = parsed.message;
          }
          resolve(result);
        }
      } catch {
        // Ignore parse errors
      }
    };

    ws.on('message', handler);
  });
}

function getLocalIPs(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name] || [];
    for (const iface of list) {
      if (iface && iface.family === 'IPv4' && !iface.internal && !ips.includes(iface.address)) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

// Server-side HTTP request to device (ECP)
function performDeviceHttpFetch({
  deviceIp,
  query,
  params,
  method = 'GET',
  body,
  headers = {},
  timeoutMs = 5000,
  maxBytes = 256 * 1024,
}: {
  deviceIp?: string;
  query?: string;
  params?: Record<string, unknown>;
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
}): Promise<
  | { ok: false; error: string }
  | { ok: true; statusCode: number; headers: http.IncomingHttpHeaders; body: string }
> {
  return new Promise((resolve) => {
    try {
      if (!deviceIp || !isPrivateIp(deviceIp)) {
        return resolve({ ok: false, error: 'Invalid device IP (must be private LAN)' });
      }

      const path = sanitizePath(query || '/');
      const qs = buildQuery(params);
      const url = `http://${deviceIp}:8060${path}${qs}`;
      const req = http.request(url, { method, headers }, (res) => {
        const chunks: Buffer[] = [];
        let size = 0;

        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy(new Error('Response too large'));
            return;
          }
          chunks.push(c);
        });

        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const text = buf.toString('utf8');
          const statusCode = res.statusCode || 0;

          resolve({
            ok: statusCode >= 200 && statusCode < 300,
            statusCode,
            headers: res.headers,
            body: text,
          } as any);
        });
      });

      req.setTimeout(timeoutMs, () => req.destroy(new Error('Request timeout')));

      req.on('error', (err: any) => {
        resolve({ ok: false, error: err?.message || String(err) });
      });

      if (method === 'POST' && body) {
        if (typeof body === 'string' || Buffer.isBuffer(body)) {
          req.write(body);
        } else {
          return resolve({ ok: false, error: 'Body must be string or Buffer' });
        }
      }

      req.end();
    } catch (e: any) {
      resolve({ ok: false, error: e?.message ? e.message : 'Unknown error' });
    }
  });
}

function isPrivateIp(ip: string): boolean {
  return (
    /^10\.(\d{1,3}\.){2}\d{1,3}$/.test(ip) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.(\d{1,3}\.)\d{1,3}$/.test(ip) ||
    /^192\.168\.(\d{1,3}\.)\d{1,3}$/.test(ip) ||
    /^169\.254\.(\d{1,3}\.)\d{1,3}$/.test(ip)
  );
}

function sanitizePath(query?: string): string {
  const q = query && query.startsWith('/') ? query : `/${query || ''}`;
  if (!/^\/(keypress|keydown|keyup|query|launch)\b/.test(q)) {
    throw new Error('Path not allowed');
  }
  return q;
}

function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return '';
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
