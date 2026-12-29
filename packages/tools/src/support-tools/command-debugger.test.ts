import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import net from 'net';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { checkPortInUse } from '../lib/port-utils';
import WebSocket from 'ws';
import { startCommandDebugger, type AppInfo } from './command-debugger';
import { waitForPort } from './dev-runner';

describe('command-debugger', () => {
  const debuggerHandles: Array<{ close: () => Promise<void> }> = [];
  const reservations: net.Server[] = [];
  let mainPorts: Awaited<ReturnType<typeof debuggerPorts>>;
  let BASE_URL: string;

  async function debuggerPorts() {
    const block = 16;
    for (let attempt = 0; attempt < 20; attempt++) {
      const base = randomInt(1000, 2000) * block;
      const reservation = net.createServer(socket => socket.destroy());
      try {
        reservation.listen(base + block - 1, '127.0.0.1');
        await once(reservation, 'listening');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') continue;
        throw error;
      }
      const busy = await Promise.all(Array.from({ length: block - 1 }, (_, index) => checkPortInUse(base + index, '0.0.0.0')));
      if (busy.some(Boolean)) {
        reservation.close();
        continue;
      }
      reservations.push(reservation);
      return { managementPort: base, webAppPort: base + 1, extensionPort: base + 2, deviceAppPort: base + 3 };
    }
    throw new Error('Unable to reserve a debugger test port range.');
  }

  beforeAll(async () => {
    mainPorts = await debuggerPorts();
    BASE_URL = `http://localhost:${mainPorts.managementPort}`;
    debuggerHandles.push(startCommandDebugger(mainPorts));
    await waitForPort(mainPorts.managementPort, '127.0.0.1', 30000);
  });

  afterAll(async () => {
    for (const reservation of reservations) reservation.close();
    await Promise.all(debuggerHandles.map(handle => handle.close()));
  });

  describe('/assign-port endpoint with appName', () => {

    it('should accept appName parameter and store it in metadata', async () => {
      const appId = 'test-app-123';
      const appType = 'web';
      const appName = 'hosanna';

      const response = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}&appName=${encodeURIComponent(appName)}`
      );

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.port).toBeGreaterThan(mainPorts.managementPort);
      expect(data.appId).toBe(appId);

      // Verify app name is stored by checking /connected-apps
      const appsResponse = await fetch(`${BASE_URL}/connected-apps`);
      expect(appsResponse.ok).toBe(true);
      const appsData = await appsResponse.json();
      const app = appsData.apps.find((a: AppInfo) => a.appId === appId);
      expect(app).toBeDefined();
      expect(app.metadata?.name).toBe(appName);
    });

    it('should work without appName parameter (backward compatibility)', async () => {
      const appId = 'test-app-456';
      const appType = 'web';

      const response = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );

      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.port).toBeGreaterThan(mainPorts.managementPort);

      // Verify app exists but has no metadata.name
      const appsResponse = await fetch(`${BASE_URL}/connected-apps`);
      const appsData = await appsResponse.json();
      const app = appsData.apps.find((a: AppInfo) => a.appId === appId);
      expect(app).toBeDefined();
      expect(app.metadata).toBeUndefined();
    });

    it('should return existing port if app already registered', async () => {
      const appId = 'test-app-789';
      const appType = 'web';
      const appName = 'fanduel';

      // First registration
      const response1 = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}&appName=${encodeURIComponent(appName)}`
      );
      expect(response1.ok).toBe(true);
      const data1 = await response1.json();
      const port1 = data1.port;

      // Second registration (should return same port)
      const response2 = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}&appName=${encodeURIComponent(appName)}`
      );
      expect(response2.ok).toBe(true);
      const data2 = await response2.json();
      expect(data2.port).toBe(port1);
      expect(data2.appId).toBe(appId);
    });

    it('should accept app-provided expression metadata without changing the app type', async () => {
      const appId = 'test-app-expression';
      const appType = 'device';
      const appName = 'hosanna';
      const expression = 'tv';

      const response = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}&appName=${encodeURIComponent(appName)}&expression=${encodeURIComponent(expression)}`
      );

      expect(response.ok).toBe(true);

      const appsResponse = await fetch(`${BASE_URL}/connected-apps`);
      const appsData = await appsResponse.json();
      const app = appsData.apps.find((a: AppInfo) => a.appId === appId);
      expect(app).toBeDefined();
      expect(app.appType).toBe('device');
      expect(app.metadata?.name).toBe(appName);
      expect(app.metadata?.expression).toBe(expression);
    });

    it('retains Web DOM host identity while appType remains web', async () => {
      const appId = 'test-app-roku';
      const response = await fetch(
        `${BASE_URL}/assign-port?appId=${appId}&appType=web&platform=roku&platformId=roku&platformOS=roku`
      );
      expect(response.ok).toBe(true);

      const apps = await fetch(`${BASE_URL}/connected-apps`).then((value) => value.json());
      const app = apps.apps.find((value: AppInfo) => value.appId === appId);
      expect(app).toMatchObject({
        appType: 'web',
        metadata: { platform: 'roku', platformId: 'roku', platformOS: 'roku' },
      });
    });
  });

  describe('dynamic port allocation', () => {
    it('skips an externally occupied candidate port without crashing the debugger', async () => {
      const { managementPort, webAppPort, deviceAppPort, extensionPort } = await debuggerPorts();
      const occupiedCandidatePort = deviceAppPort + 1;
      const blocker = net.createServer();
      await new Promise<void>((resolve, reject) => {
        blocker.once('error', reject);
        blocker.listen(occupiedCandidatePort, '0.0.0.0', resolve);
      });

      let debuggerHandle: ReturnType<typeof startCommandDebugger> | undefined;
      let ws: WebSocket | undefined;
      try {
        debuggerHandle = startCommandDebugger({
          managementPort,
          webAppPort,
          deviceAppPort,
          extensionPort,
        });
        await waitForPort(managementPort, '127.0.0.1', 30000);

        const appId = `occupied-port-${Date.now()}`;
        const response = await fetch(
          `http://localhost:${managementPort}/assign-port?appId=${encodeURIComponent(appId)}&appType=device`,
        );
        expect(response.ok).toBe(true);
        const data = await response.json();
        // Other traffic may occupy later ports too. Verify the occupied port
        // was skipped, then connect to prove the returned port is usable.
        expect(data.port).toBeGreaterThan(occupiedCandidatePort);

        ws = new WebSocket(`ws://localhost:${data.port}`);
        await new Promise<void>((resolve, reject) => {
          ws!.once('open', resolve);
          ws!.once('error', reject);
        });
      } finally {
        ws?.terminate();
        await debuggerHandle?.close();
        await new Promise<void>((resolve, reject) => {
          blocker.close((error) => error ? reject(error) : resolve());
        });
      }
    });
  });

  describe('app heartbeat liveness', () => {
    it('keeps an active app alive across missed pongs and terminates it only after the stale threshold', async () => {
      const { managementPort, webAppPort, deviceAppPort, extensionPort } = await debuggerPorts();
      const appHeartbeatCallbacks: Array<() => void> = [];
      let now = 1_000_000;
      const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
      const originalSetInterval = globalThis.setInterval;
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(
        ((callback: () => void, delay?: number) => {
          if (delay === 10_000) {
            appHeartbeatCallbacks.push(callback);
          }
          return originalSetInterval(callback, delay);
        }) as typeof globalThis.setInterval,
      );

      let debuggerHandle: ReturnType<typeof startCommandDebugger> | undefined;
      let appWs: WebSocket | undefined;
      let extensionWs: WebSocket | undefined;
      try {
        debuggerHandle = startCommandDebugger({
          managementPort,
          webAppPort,
          deviceAppPort,
          extensionPort,
        });
        await waitForPort(managementPort, '127.0.0.1', 30_000);
        expect(appHeartbeatCallbacks).toHaveLength(2);

        appWs = new WebSocket(`ws://localhost:${deviceAppPort}`, {
          autoPong: false,
        });
        extensionWs = new WebSocket(`ws://localhost:${extensionPort}`);
        await Promise.all([
          new Promise<void>((resolve, reject) => {
            appWs!.once('open', resolve);
            appWs!.once('error', reject);
          }),
          new Promise<void>((resolve, reject) => {
            extensionWs!.once('open', resolve);
            extensionWs!.once('error', reject);
          }),
        ]);

        const runHeartbeat = () => {
          for (const heartbeat of appHeartbeatCallbacks) heartbeat();
        };
        const expectHeartbeatPing = async () => {
          const ping = new Promise<void>((resolve) => appWs!.once('ping', () => resolve()));
          runHeartbeat();
          await ping;
          expect(appWs!.readyState).toBe(WebSocket.OPEN);
        };

        // Missing consecutive pong frames must not make an otherwise recently
        // connected app look dead.
        now += 10_000;
        await expectHeartbeatPing();
        now += 10_000;
        await expectHeartbeatPing();

        const forwardedResponse = new Promise<void>((resolve) => {
          extensionWs!.on('message', (raw) => {
            const message = JSON.parse(raw.toString());
            if (message.command === 'GetHsViews' && message.id === 'active-roku-response') {
              resolve();
            }
          });
        });
        appWs.send(JSON.stringify({
          command: 'GetHsViews',
          id: 'active-roku-response',
          message: '{}',
        }));
        await forwardedResponse;

        // The valid response resets the liveness window. Five more missed pong
        // frames remain within the 60-second grace period.
        for (let tick = 0; tick < 5; tick++) {
          now += 10_000;
          await expectHeartbeatPing();
        }

        // At 60 seconds with neither a pong nor another valid app message, the
        // socket is genuinely stale and is terminated on the next heartbeat.
        const closed = new Promise<void>((resolve) => appWs!.once('close', () => resolve()));
        now += 10_000;
        runHeartbeat();
        await closed;
        expect(appWs.readyState).toBe(WebSocket.CLOSED);
      } finally {
        appWs?.terminate();
        extensionWs?.terminate();
        await debuggerHandle?.close();
        setIntervalSpy.mockRestore();
        dateNowSpy.mockRestore();
      }
    });
  });

  describe('/connected-apps endpoint with metadata', () => {
    it('should return apps with metadata.name in /connected-apps', async () => {
      // Register apps with names
      await fetch(`${BASE_URL}/assign-port?appId=hosanna-1&appType=web&appName=hosanna`);
      await fetch(`${BASE_URL}/assign-port?appId=fanduel-1&appType=web&appName=fanduel`);

      const response = await fetch(`${BASE_URL}/connected-apps`);
      expect(response.ok).toBe(true);
      const data = await response.json();
      expect(data.apps).toBeInstanceOf(Array);
      expect(data.apps.length).toBeGreaterThanOrEqual(2);

      const hosannaApp = data.apps.find((a: AppInfo) => a.appId === 'hosanna-1');
      const fanduelApp = data.apps.find((a: AppInfo) => a.appId === 'fanduel-1');

      expect(hosannaApp).toBeDefined();
      expect(hosannaApp.metadata?.name).toBe('hosanna');
      expect(fanduelApp).toBeDefined();
      expect(fanduelApp.metadata?.name).toBe('fanduel');
    });
  });

  describe('disconnect cleanup (multi-port)', () => {
    it('should refresh app metadata from the app connection payload', async () => {
      const appId = `metadata-refresh-${Date.now()}`;
      const appType = 'device';

      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();
      const assignedPort = assignData.port as number;

      const ws = new WebSocket(`ws://localhost:${assignedPort}`);
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      ws.send(JSON.stringify({
        command: 'RokuConnected',
        message: {
          appId,
          appName: 'Configured App',
          expression: 'tv',
          platform: 'web',
          platformId: 'roku',
          platformOS: 'roku',
          testRunId: 'test-run-123',
        },
      }));

      await new Promise((r) => setTimeout(r, 50));

      const apps = await fetch(`${BASE_URL}/connected-apps`).then((r) => r.json());
      const app = apps.apps.find((a: AppInfo) => a.appId === appId);
      expect(app.metadata?.name).toBe('Configured App');
      expect(app.metadata?.expression).toBe('tv');
      expect(app.metadata?.platform).toBe('web');
      expect(app.metadata?.platformId).toBe('roku');
      expect(app.metadata?.platformOS).toBe('roku');
      expect(app.metadata?.testRunId).toBe('test-run-123');

      ws.close();
    });

    it('should ignore stale closes when an app reconnects on the same port', async () => {
      const ws1 = new WebSocket(`ws://localhost:${mainPorts.deviceAppPort}`);
      await new Promise<void>((resolve, reject) => {
        ws1.on('open', () => resolve());
        ws1.on('error', reject);
      });
      const firstConnectionClosed = new Promise<void>((resolve) => {
        ws1.on('close', () => resolve());
      });

      const ws2 = new WebSocket(`ws://localhost:${mainPorts.deviceAppPort}`);
      await new Promise<void>((resolve, reject) => {
        ws2.on('open', () => resolve());
        ws2.on('error', reject);
      });

      await firstConnectionClosed;
      await new Promise((r) => setTimeout(r, 150));

      const appsAfterStaleClose = await fetch(`${BASE_URL}/connected-apps`).then((r) => r.json());
      const deviceApp = appsAfterStaleClose.apps.find((a: AppInfo) => a.appId === 'default-device');
      expect(deviceApp).toBeDefined();
      expect(deviceApp.connected).toBe(true);

      const received: Array<{ message: { key: string; pressed: boolean } }> = [];
      ws2.on('message', (data: Buffer) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.command === 'SendKeyEvent') received.push(parsed);
      });

      const keypressRes = await fetch(
        `${BASE_URL}/keydown/Left?appId=default-device`,
        { method: 'POST', body: '' }
      );
      expect(keypressRes.ok).toBe(true);

      await new Promise((r) => setTimeout(r, 50));
      expect(received).toHaveLength(1);
      expect(received[0].message).toEqual({ key: 'Left', pressed: true });

      ws2.close();
    });

    it('should remove app from /connected-apps and close dynamic port when WebSocket disconnects', async () => {
      const appId = `disconnect-test-${Date.now()}`;
      const appType = 'device';

      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();
      const assignedPort = assignData.port as number;
      expect(assignedPort).toBeGreaterThan(mainPorts.deviceAppPort);

      const wsUrl = `ws://localhost:${assignedPort}`;
      const ws = new WebSocket(wsUrl);

      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      let appsAfterConnect = await fetch(`${BASE_URL}/connected-apps`).then((r) => r.json());
      const appAfterConnect = appsAfterConnect.apps.find((a: AppInfo) => a.appId === appId);
      expect(appAfterConnect).toBeDefined();
      expect(appAfterConnect.connected).toBe(true);

      ws.close();

      await new Promise<void>((resolve) => {
        ws.on('close', () => resolve());
      });

      await new Promise((r) => setTimeout(r, 150));

      const appsAfterDisconnect = await fetch(`${BASE_URL}/connected-apps`).then((r) => r.json());
      const appAfterDisconnect = appsAfterDisconnect.apps.find((a: AppInfo) => a.appId === appId);
      expect(appAfterDisconnect).toBeUndefined();
    });
  });

  describe('keypress endpoints', () => {
    it('buffers SendLogs at the management proxy even when no extension client is connected', async () => {
      const appId = `logs-test-${Date.now()}`;
      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=web`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();

      const ws = new WebSocket(`ws://localhost:${assignData.port}`);
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      ws.send(JSON.stringify({
        command: 'SendLogs',
        message: JSON.stringify({
          ts: new Date().toISOString(),
          level: 'debug',
          msg: '[SCROLL-JANK] test-event',
          data: {
            source: 'scroll-jank',
            event: 'test-event',
            details: 'rowIndex=2 durationMs=7',
          },
        }),
      }));

      await new Promise((r) => setTimeout(r, 50));

      const logsRes = await fetch(`${BASE_URL}/tools/app_logs?appId=${encodeURIComponent(appId)}&limit=10`);
      expect(logsRes.ok).toBe(true);
      const logsData = await logsRes.json();
      expect(logsData.logs).toHaveLength(1);
      expect(logsData.logs[0]).toMatchObject({
        appId,
        level: 'debug',
        message: '[SCROLL-JANK] test-event',
        data: {
          source: 'scroll-jank',
          event: 'test-event',
        },
      });

      const clearRes = await fetch(`${BASE_URL}/tools/app_logs/clear?appId=${encodeURIComponent(appId)}`, {
        method: 'POST',
        body: '',
      });
      expect(clearRes.ok).toBe(true);
      const emptyLogsRes = await fetch(`${BASE_URL}/tools/app_logs?appId=${encodeURIComponent(appId)}&limit=10`);
      const emptyLogsData = await emptyLogsRes.json();
      expect(emptyLogsData.logs).toHaveLength(0);

      ws.close();
    });

    it('normalizes malformed SendLogs payloads before buffering', async () => {
      const appId = `logs-shape-test-${Date.now()}`;
      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=web`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();

      const ws = new WebSocket(`ws://localhost:${assignData.port}`);
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      ws.send(JSON.stringify({ command: 'SendLogs' }));
      ws.send(JSON.stringify({
        command: 'SendLogs',
        message: JSON.stringify({
          level: 'debug',
          msg: 'array-data',
          data: ['not', 'a', 'record'],
        }),
      }));

      await new Promise((r) => setTimeout(r, 50));

      const logsRes = await fetch(`${BASE_URL}/tools/app_logs?appId=${encodeURIComponent(appId)}&limit=10`);
      expect(logsRes.ok).toBe(true);
      const logsData = await logsRes.json();
      expect(logsData.logs).toHaveLength(2);
      expect(logsData.logs[0]).toMatchObject({
        appId,
        level: 'info',
        message: '',
        raw: '',
      });
      expect(logsData.logs[0].data).toBeUndefined();
      expect(logsData.logs[1]).toMatchObject({
        appId,
        level: 'debug',
        message: 'array-data',
      });
      expect(logsData.logs[1].data).toBeUndefined();

      ws.close();
    });

    it('POST /keypress/:key?appId=xxx should send SendKeyEvent down then up to connected app', async () => {
      const appId = `keypress-test-${Date.now()}`;
      const appType = 'web';

      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();
      const assignedPort = assignData.port as number;

      const wsUrl = `ws://localhost:${assignedPort}`;
      const ws = new WebSocket(wsUrl);

      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      const received: Array<{ command: string; message: { key: string; pressed: boolean } }> = [];
      ws.on('message', (data: Buffer) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.command === 'SendKeyEvent' && parsed.message) {
          received.push({ command: parsed.command, message: parsed.message });
        }
      });

      const keypressRes = await fetch(
        `${BASE_URL}/keypress/Left?appId=${encodeURIComponent(appId)}`,
        { method: 'POST', body: '' }
      );
      expect(keypressRes.ok).toBe(true);
      const keypressData = await keypressRes.json();
      expect(keypressData.ok).toBe(true);
      expect(keypressData.key).toBe('Left');
      expect(keypressData.appId).toBe(appId);

      await new Promise((r) => setTimeout(r, 100)); // keyup is delayed ~85ms after keydown

      expect(received).toHaveLength(2);
      expect(received[0].message).toEqual({ key: 'Left', pressed: true });
      expect(received[1].message).toEqual({ key: 'Left', pressed: false });

      ws.close();
    });

    it('POST /keydown/:key?appId=xxx should send single SendKeyEvent with pressed true', async () => {
      const appId = `keydown-test-${Date.now()}`;
      const appType = 'web';

      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();
      const assignedPort = assignData.port as number;

      const ws = new WebSocket(`ws://localhost:${assignedPort}`);
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      const received: Array<{ message: { key: string; pressed: boolean } }> = [];
      ws.on('message', (data: Buffer) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.command === 'SendKeyEvent') received.push(parsed);
      });

      const res = await fetch(
        `${BASE_URL}/keydown/Right?appId=${encodeURIComponent(appId)}`,
        { method: 'POST', body: '' }
      );
      expect(res.ok).toBe(true);

      await new Promise((r) => setTimeout(r, 50));

      expect(received).toHaveLength(1);
      expect(received[0].message).toEqual({ key: 'Right', pressed: true });

      ws.close();
    });

    it('POST /keyup/:key?appId=xxx should send single SendKeyEvent with pressed false', async () => {
      const appId = `keyup-test-${Date.now()}`;
      const appType = 'web';

      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();
      const assignedPort = assignData.port as number;

      const ws = new WebSocket(`ws://localhost:${assignedPort}`);
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve());
        ws.on('error', reject);
      });

      const received: Array<{ message: { key: string; pressed: boolean } }> = [];
      ws.on('message', (data: Buffer) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.command === 'SendKeyEvent') received.push(parsed);
      });

      const res = await fetch(
        `${BASE_URL}/keyup/Select?appId=${encodeURIComponent(appId)}`,
        { method: 'POST', body: '' }
      );
      expect(res.ok).toBe(true);

      await new Promise((r) => setTimeout(r, 50));

      expect(received).toHaveLength(1);
      expect(received[0].message).toEqual({ key: 'Select', pressed: false });

      ws.close();
    });

    it('should return 400 when appId is missing', async () => {
      const res = await fetch(`${BASE_URL}/keypress/Left`, { method: 'POST', body: '' });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('appId');
    });

    it('should return 404 when appId is unknown', async () => {
      const res = await fetch(
        `${BASE_URL}/keypress/Left?appId=nonexistent-app-${Date.now()}`,
        { method: 'POST', body: '' }
      );
      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.error).toContain('not found');
    });

    it('should return 404 when app is registered but not connected', async () => {
      const appId = `unconnected-keypress-${Date.now()}`;
      await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=web`
      );
      // Do NOT open WebSocket - app is registered but not connected
      const res = await fetch(
        `${BASE_URL}/keypress/Left?appId=${encodeURIComponent(appId)}`,
        { method: 'POST', body: '' }
      );
      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.error).toContain('not connected');
    });
  });

  describe('assign-port connection timeout', () => {
    let timeoutPorts: Awaited<ReturnType<typeof debuggerPorts>>;
    let TIMEOUT_BASE_URL: string;

    beforeAll(async () => {
      timeoutPorts = await debuggerPorts();
      TIMEOUT_BASE_URL = `http://localhost:${timeoutPorts.managementPort}`;
      debuggerHandles.push(startCommandDebugger({ ...timeoutPorts, assignPortConnectionTimeoutMs: 1500 }));
      await waitForPort(timeoutPorts.managementPort, '127.0.0.1', 30000);
    });

    it('should remove app and release port if WebSocket never connects within timeout', async () => {
      const appId = `timeout-test-${Date.now()}`;
      const appType = 'device';

      const assignRes = await fetch(
        `${TIMEOUT_BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignRes.ok).toBe(true);
      const assignData = await assignRes.json();
      const assignedPort = assignData.port as number;
      expect(assignedPort).toBeGreaterThan(timeoutPorts.deviceAppPort);

      // Do NOT open a WebSocket; wait for timeout to fire
      await new Promise((r) => setTimeout(r, 2200));

      const appsAfterTimeout = await fetch(`${TIMEOUT_BASE_URL}/connected-apps`).then((r) => r.json());
      const appAfterTimeout = appsAfterTimeout.apps.find((a: AppInfo) => a.appId === appId);
      expect(appAfterTimeout).toBeUndefined();

      // Port should be reclaimed: same appId can get a new assignment
      const assignAgain = await fetch(
        `${TIMEOUT_BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assignAgain.ok).toBe(true);
      const dataAgain = await assignAgain.json();
      expect(dataAgain.port).toBeDefined();
      expect(dataAgain.appId).toBe(appId);
    });

    it('should use timeoutMs from assign-port query when valid', async () => {
      const appId = `timeout-param-${Date.now()}`;
      const appType = 'web';

      const assignRes = await fetch(
        `${TIMEOUT_BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}&timeoutMs=2000`
      );
      expect(assignRes.ok).toBe(true);

      // Server uses 2s from query; do not connect; wait for timeout
      await new Promise((r) => setTimeout(r, 2600));

      const appsAfter = await fetch(`${TIMEOUT_BASE_URL}/connected-apps`).then((r) => r.json());
      const appAfter = appsAfter.apps.find((a: AppInfo) => a.appId === appId);
      expect(appAfter).toBeUndefined();
    });

    it('should refresh connection timeout when re-calling assign-port for unconnected app', async () => {
      const appId = `timeout-refresh-${Date.now()}`;
      const appType = 'web';

      const assign1 = await fetch(
        `${TIMEOUT_BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}`
      );
      expect(assign1.ok).toBe(true);
      const { port } = await assign1.json();

      // Wait 1s (less than default 1500ms) - app would timeout with original timer
      await new Promise((r) => setTimeout(r, 1000));

      // Re-call assign-port with longer timeout - should refresh the timer
      const assign2 = await fetch(
        `${TIMEOUT_BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=${appType}&timeoutMs=2500`
      );
      expect(assign2.ok).toBe(true);
      const data2 = await assign2.json();
      expect(data2.port).toBe(port);

      // After 1s more (2s total since refresh), app should still be present (new timeout is 2.5s)
      await new Promise((r) => setTimeout(r, 1200));
      const appsMid = await fetch(`${TIMEOUT_BASE_URL}/connected-apps`).then((r) => r.json());
      expect(appsMid.apps.find((a: AppInfo) => a.appId === appId)).toBeDefined();

      // After 2.5s from refresh, app should be removed
      await new Promise((r) => setTimeout(r, 1500));
      const appsAfter = await fetch(`${TIMEOUT_BASE_URL}/connected-apps`).then((r) => r.json());
      expect(appsAfter.apps.find((a: AppInfo) => a.appId === appId)).toBeUndefined();
    });
  });

  describe('multi-extension broadcast', () => {
    it('should deliver app-originated JSON to every extension websocket', async () => {
      const appId = `multi-ext-${Date.now()}`;
      const assignRes = await fetch(
        `${BASE_URL}/assign-port?appId=${encodeURIComponent(appId)}&appType=web`
      );
      expect(assignRes.ok).toBe(true);
      const { port } = await assignRes.json();

      const ext1Msgs: string[] = [];
      const ext2Msgs: string[] = [];
      const ext1 = new WebSocket(`ws://localhost:${mainPorts.extensionPort}`);
      const ext2 = new WebSocket(`ws://localhost:${mainPorts.extensionPort}`);

      await Promise.all([
        new Promise<void>((resolve, reject) => {
          ext1.on('open', () => resolve());
          ext1.on('error', reject);
        }),
        new Promise<void>((resolve, reject) => {
          ext2.on('open', () => resolve());
          ext2.on('error', reject);
        }),
      ]);

      ext1.on('message', (d) => ext1Msgs.push(d.toString()));
      ext2.on('message', (d) => ext2Msgs.push(d.toString()));

      await new Promise<void>((resolve, reject) => {
        const appWs = new WebSocket(`ws://localhost:${port}`);
        appWs.on('open', () => {
          appWs.send(JSON.stringify({ command: 'MultiExtTest', payload: 42 }));
          setTimeout(() => resolve(), 80);
        });
        appWs.on('error', reject);
      });

      expect(ext1Msgs.length).toBeGreaterThan(0);
      expect(ext2Msgs.length).toBeGreaterThan(0);
      const last1 = JSON.parse(ext1Msgs[ext1Msgs.length - 1]!);
      const last2 = JSON.parse(ext2Msgs[ext2Msgs.length - 1]!);
      expect(last1.appId).toBe(appId);
      expect(last1.command).toBe('MultiExtTest');
      expect(last2.appId).toBe(appId);
      expect(last2.command).toBe('MultiExtTest');

      ext1.close();
      ext2.close();
    });

    it('closes promptly even when an HTTP keep-alive connection stays open on the management port', async () => {
      const { managementPort, webAppPort, deviceAppPort, extensionPort } = await debuggerPorts();
      const handle = startCommandDebugger({
        managementPort,
        webAppPort,
        deviceAppPort,
        extensionPort,
      });
      await waitForPort(managementPort, '127.0.0.1', 30_000);

      // Keep a raw HTTP/1.1 keep-alive connection open against managementServer
      const keepAliveSocket = net.createConnection({ host: '127.0.0.1', port: managementPort });
      await new Promise<void>((resolve, reject) => {
        keepAliveSocket.once('connect', () => {
          keepAliveSocket.write(
            `GET /tools/health HTTP/1.1\r\nHost: 127.0.0.1:${managementPort}\r\nConnection: keep-alive\r\n\r\n`,
          );
        });
        keepAliveSocket.once('data', () => resolve());
        keepAliveSocket.once('error', reject);
      });

      const startedAt = Date.now();
      try {
        await handle.close();
      } finally {
        keepAliveSocket.destroy();
      }
      expect(Date.now() - startedAt).toBeLessThan(2000);
    });
  });
});
