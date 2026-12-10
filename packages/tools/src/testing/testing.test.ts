import { afterEach, describe, expect, it, vi } from 'vitest';
import { envSecret, redactSecrets, resolveSecrets } from './config';
import {
  HosannaControlLocator,
  HosannaTestClient,
  HosannaWaitApi,
  imageReadinessFailures,
} from './client';
import { RemoteDebugCommand } from '../support-tools/mcp-server/types.js';
import { HosannaDebuggerClient } from '../support-tools/mcp-server/client.js';
import {
  assertHosannaTestPortLayout,
  capabilitiesFor,
  encodeHosannaTestBuildConfigOverlay,
  createHosannaTestChildEnv,
  isHosannaTestStatusReady,
  parseCommandResponse,
  resolveHosannaTestDebuggerAppId,
  resolveHosannaNativeVideoPlatform,
  resolveHosannaTestVideo,
  selectHosannaTestDebugHost,
} from './launcher';

afterEach(() => {
  delete process.env.HOSANNA_TEST_SECRET_EXAMPLE;
  vi.useRealTimers();
});

describe('test secrets', () => {
  it('keeps values behind explicit reveal and redacts diagnostics', () => {
    process.env.HOSANNA_TEST_SECRET_EXAMPLE = 'do-not-print-me';
    const definitions = { password: envSecret('HOSANNA_TEST_SECRET_EXAMPLE') };
    const secrets = resolveSecrets(definitions);

    expect(String(secrets.password)).toBe('<secret:HOSANNA_TEST_SECRET_EXAMPLE>');
    expect(JSON.stringify(secrets.password)).toBe('"<secret:HOSANNA_TEST_SECRET_EXAMPLE>"');
    expect(secrets.password.reveal()).toBe('do-not-print-me');
    expect(redactSecrets('value=do-not-print-me', definitions)).toBe(
      'value=<secret:HOSANNA_TEST_SECRET_EXAMPLE>',
    );
  });

  it('fails with the environment label rather than an absent value', () => {
    const secrets = resolveSecrets({ password: envSecret('HOSANNA_TEST_SECRET_EXAMPLE') });
    expect(() => secrets.password.reveal()).toThrow('HOSANNA_TEST_SECRET_EXAMPLE');
  });
});

describe('debug response parsing', () => {
  it('parses the debugger message envelope', () => {
    expect(parseCommandResponse({ message: '{"phase":"ready"}' })).toEqual({ phase: 'ready' });
    expect(parseCommandResponse({ message: { phase: 'ready' } })).toEqual({ phase: 'ready' });
  });
});

describe('test app startup readiness', () => {
  const status = {
    testRunId: 'run-1',
    appId: 'client2',
    platform: 'web',
    phase: 'booting' as const,
    capabilities: {
      remote: true,
      touch: true,
      text: true,
      deepLink: true,
      screenshot: true,
      registry: true,
      logs: true,
    },
  };

  it('requires the ready phase by default', () => {
    expect(isHosannaTestStatusReady(status, 'client2', 'run-1')).toBe(false);
    expect(isHosannaTestStatusReady({ ...status, phase: 'ready' }, 'client2', 'run-1')).toBe(true);
  });

  it('accepts configured terminal startup phases for blocking UI', () => {
    expect(isHosannaTestStatusReady(
      status,
      'client2',
      'run-1',
      ['booting', 'root-mounted', 'ready'],
    )).toBe(true);
  });

  it('still requires the matching app and test run', () => {
    const phases = ['booting', 'ready'] as const;
    expect(isHosannaTestStatusReady(status, 'another-app', 'run-1', phases)).toBe(false);
    expect(isHosannaTestStatusReady(status, 'client2', 'another-run', phases)).toBe(false);
  });
});

describe('test debugger transport selection', () => {
  const app = (
    appId: string,
    metadata?: { name?: string; testRunId?: string },
  ) => ({
    appId,
    appType: 'device' as const,
    port: 59152,
    connected: true,
    metadata,
  });

  it('prefers the exact app registry id', () => {
    expect(resolveHosannaTestDebuggerAppId([
      app('default-device', { name: 'Client2', testRunId: 'run-1' }),
      app('client2', { name: 'Client2', testRunId: 'run-1' }),
    ], 'client2', 'run-1')).toBe('client2');
  });

  it('uses the fixed-port device fallback only for matching app and run metadata', () => {
    expect(resolveHosannaTestDebuggerAppId([
      app('default-device', { name: 'Client2', testRunId: 'run-1' }),
    ], 'client2', 'run-1')).toBe('default-device');

    expect(resolveHosannaTestDebuggerAppId([
      app('default-device', { name: 'Another App', testRunId: 'run-1' }),
    ], 'client2', 'run-1')).toBeUndefined();
    expect(resolveHosannaTestDebuggerAppId([
      app('default-device', { name: 'Client2', testRunId: 'another-run' }),
    ], 'client2', 'run-1')).toBeUndefined();
    expect(resolveHosannaTestDebuggerAppId([
      app('another-id', { name: 'Client2', testRunId: 'run-1' }),
    ], 'client2', 'run-1')).toBeUndefined();
  });

  it('rejects ambiguous exact and fallback registrations', () => {
    expect(() => resolveHosannaTestDebuggerAppId([
      app('client2'),
      app('client2'),
    ], 'client2', 'run-1')).toThrow('Ambiguous Hosanna test connection');
    expect(() => resolveHosannaTestDebuggerAppId([
      app('default-device', { name: 'Client2', testRunId: 'run-1' }),
      app('default-device', { name: 'Client2', testRunId: 'run-1' }),
    ], 'client2', 'run-1')).toThrow('Ambiguous Hosanna test connection');
  });

  it('carries a distinct debugger transport id into test commands', async () => {
    const executeCommand = vi.spyOn(HosannaDebuggerClient.prototype, 'executeCommand')
      .mockResolvedValue({ message: '{"phase":"ready"}' });
    const client = new HosannaTestClient({
      version: 1,
      testRunId: 'run-1',
      appId: 'client2',
      debuggerAppId: 'default-device',
      appName: 'Client2',
      platform: 'roku',
      target: 'device',
      managementHost: '127.0.0.1',
      managementPort: 59150,
      extensionPort: 59153,
      capabilities: capabilitiesFor('roku', 'device'),
      startedAt: Date.now(),
    }, { cwd: '/app', appName: 'Client2' });

    await client.app.status();

    expect(executeCommand).toHaveBeenCalledWith(
      'default-device',
      RemoteDebugCommand.GetTestStatus,
      undefined,
      undefined,
    );
    executeCommand.mockRestore();
  });
});

describe('touch capabilities', () => {

  it('advertises test navigation and screenshots for Roku devices', () => {
    expect(capabilitiesFor('roku', 'device')).toMatchObject({ deepLink: true, screenshot: true });
  });
});

describe('canonical touch gestures', () => {
  const descriptor = {
    version: 1 as const,
    testRunId: 'run',
    appId: 'app',
    appName: 'app',
    platform: 'browser' as const,
    target: 'web' as const,
    managementHost: '127.0.0.1',
    managementPort: 59150,
    extensionPort: 59153,
    capabilities: capabilitiesFor('browser', 'web'),
    startedAt: Date.now(),
  };

  it('sends tap, long-press, speed-based swipe, and repeated scroll timelines through the debugger', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    const command = vi.spyOn(client.debug, 'command').mockResolvedValue({ success: true });

    await client.touch.tapAt({ x: 10, y: 20 });
    await client.touch.longPressAt({ x: 30, y: 40 });
    await client.touch.swipe({
      from: { x: 0, y: 500 },
      to: { x: 0, y: 100 },
      speedPxPerSecond: 800,
    });
    await client.touch.scroll({
      from: { x: 100, y: 700 },
      to: { x: 100, y: 200 },
      durationMs: 250,
      repeat: 3,
      intervalMs: 0,
    });

    expect(command).toHaveBeenCalledTimes(6);
    expect(command).toHaveBeenNthCalledWith(
      1,
      RemoteDebugCommand.SendTouchSequence,
      expect.objectContaining({
        coordinateSpace: 'scene',
        events: [
          { phase: 'start', x: 10, y: 20, atMs: 0 },
          { phase: 'end', x: 10, y: 20, atMs: 50 },
        ],
      }),
      5_050,
    );
    const swipePayload = command.mock.calls[2][1] as { events: Array<{ atMs: number }> };
    expect(swipePayload.events.at(-1)?.atMs).toBe(500);
  });

  it.each([
    ['an app error payload', { error: 'Touch input is unavailable' }, 'Touch input is unavailable'],
    ['a raw proxy error', 'ServerError', 'ServerError'],
    ['a response without a positive acknowledgement', {}, 'positive acknowledgement'],
  ])('rejects %s', async (_label, response, expectedMessage) => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    vi.spyOn(client.debug, 'command').mockResolvedValue(response);

    await expect(client.touch.tapAt({ x: 10, y: 20 })).rejects.toThrow(expectedMessage);
  });
});

describe('Roku test debugger host selection', () => {
  it('prefers an explicit host', () => {
    expect(selectHosannaTestDebugHost({}, 'roku-debugger.example.test')).toBe('roku-debugger.example.test');
  });

  it('selects a physical private IPv4 interface ahead of virtual interfaces', () => {
    expect(selectHosannaTestDebugHost({
      utun3: [{ address: '10.99.0.1', family: 'IPv4', internal: false, netmask: '255.255.255.0', cidr: '10.99.0.1/24', mac: '00:00:00:00:00:00' }],
      en0: [{ address: '10.23.45.67', family: 'IPv4', internal: false, netmask: '255.255.255.0', cidr: '10.23.45.67/24', mac: '00:00:00:00:00:01' }],
    }, undefined)).toBe('10.23.45.67');
  });
});

describe('physical TV test launch environment', () => {
  it('uses one selected LAN host for launch metadata and generated build config', () => {
    const nativeLaunchArgs = {
      hsTestMode: 'true',
      hsTestRunId: 'run-123',
      hsTestDebugHost: '192.0.2.44',
      testStreamBaseUrl: 'http://192.0.2.44:5180/fixtures',
    };

    const env = createHosannaTestChildEnv({
      baseEnv: {},
      environment: 'dev',
      testRunId: 'run-123',
      nativeLaunchArgs,
      testDebugHost: '192.0.2.44',
    });

    expect(env.HS_REMOTE_DEBUG_HOST).toBe('192.0.2.44');
    expect(env.HS_TEST_DEBUG_HOST).toBe('192.0.2.44');
    expect(JSON.parse(env.HS_TEST_LAUNCH_ARGS_JSON!)).toEqual(nativeLaunchArgs);
  });
});

describe('test port layout', () => {
  const ports = {
    management: 59150,
    webApp: 59151,
    deviceApp: 59152,
    extension: 59153,
    vite: 6173,
    browser: 60200,
  };

  it('accepts separated debugger, Vite, and browser ports', () => {
    expect(() => assertHosannaTestPortLayout(ports, 'web')).not.toThrow();
  });

  it('rejects duplicate fixed ports', () => {
    expect(() => assertHosannaTestPortLayout({
      ...ports,
      browser: ports.vite,
    }, 'web')).toThrow('must be unique');
  });

  it('rejects Vite inside the debugger dynamic app range', () => {
    expect(() => assertHosannaTestPortLayout({
      ...ports,
      vite: 59155,
    }, 'web')).toThrow('overlaps the debugger app allocation range');
  });
});

describe('test build-config overlay', () => {
  it('can select different non-secret values for web and a physical Roku', () => {
    const config = {
      cwd: '/app',
      appName: 'app',
      buildConfig: ({ platform, target }: { platform: string; target: string }) => ({
        purchases: {
          provider: platform === 'roku' && target === 'device' ? 'roku-pay' : 'mock',
        },
      }),
    };

    const web = encodeHosannaTestBuildConfigOverlay(
      config,
      { platform: 'web', target: 'web' },
      'test',
    );
    const roku = encodeHosannaTestBuildConfigOverlay(
      config,
      { platform: 'roku', target: 'device' },
      'test',
    );

    expect(JSON.parse(Buffer.from(web!, 'base64').toString('utf8'))).toEqual({
      purchases: { provider: 'mock' },
    });
    expect(JSON.parse(Buffer.from(roku!, 'base64').toString('utf8'))).toEqual({
      purchases: { provider: 'roku-pay' },
    });
  });

  it('rejects any inline overlay for production', () => {
    expect(() => encodeHosannaTestBuildConfigOverlay({
      cwd: '/app',
      appName: 'app',
      buildConfig: { purchases: { provider: 'mock' } },
    }, { platform: 'web', target: 'web' }, 'prod')).toThrow('forbidden for prod');
  });
});

describe('browser run video', () => {
  it('is disabled unless the application opts in', () => {
    expect(resolveHosannaTestVideo(undefined)).toEqual({
      enabled: false,
      size: { width: 1920, height: 1080 },
    });
  });

  it('uses the full browser viewport by default', () => {
    expect(resolveHosannaTestVideo(true)).toEqual({
      enabled: true,
      size: { width: 1920, height: 1080 },
    });
  });

  it('accepts a custom recording size and rejects invalid dimensions', () => {
    expect(resolveHosannaTestVideo({
      size: { width: 1280, height: 720 },
    })).toEqual({
      enabled: true,
      size: { width: 1280, height: 720 },
    });
    expect(() => resolveHosannaTestVideo({
      size: { width: 0, height: 720 },
    })).toThrow('positive integer');
  });
});

describe('Channel Store test outcomes', () => {
  const descriptor = (target: 'web' | 'device') => ({
    version: 1 as const,
    testRunId: 'run',
    appId: 'app',
    appName: 'app',
    platform: target === 'device' ? 'roku' as const : 'web' as const,
    target,
    managementHost: '127.0.0.1',
    managementPort: 59150,
    extensionPort: 59153,
    capabilities: {
      remote: true,
      touch: target === 'web',
      text: target === 'web',
      deepLink: true,
      screenshot: true,
      registry: true,
      logs: true,
    },
    startedAt: Date.now(),
  });

  it('stores a deterministic browser outcome in the test registry', async () => {
    const client = new HosannaTestClient(descriptor('web'), { cwd: '/app', appName: 'app' });
    const set = vi.spyOn(client.registry, 'set').mockResolvedValue(undefined);

    await client.mocks.channelStore.setPurchaseOutcome('cancelled');

    expect(set).toHaveBeenCalledWith('hosannaTest.purchaseOutcome', 'cancelled');
  });

  it('refuses to fake the Channel Store on a physical Roku', async () => {
    const client = new HosannaTestClient(descriptor('device'), { cwd: '/app', appName: 'app' });

    await expect(client.mocks.channelStore.setPurchaseOutcome('success'))
      .rejects.toThrow('Roku Pay billing testing');
  });
});

describe('introspection helpers', () => {
  const descriptor = {
    version: 1 as const,
    testRunId: 'run',
    appId: 'app',
    appName: 'app',
    platform: 'web' as const,
    target: 'web' as const,
    managementHost: '127.0.0.1',
    managementPort: 59150,
    extensionPort: 59153,
    url: 'http://127.0.0.1:5173/?hsTestMode=true',
    capabilities: {
      remote: true,
      touch: true,
      text: true,
      deepLink: true,
      screenshot: true,
      registry: true,
      logs: true,
    },
    startedAt: Date.now(),
  };

  it('reads one registry value case-insensitively', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    vi.spyOn(client.debug, 'command').mockResolvedValue([
      { key: 'client1.currentlanguagecode', value: 'es-419' },
    ]);

    await expect(client.registry.get('Client1.currentLanguageCode')).resolves.toBe('es-419');
  });

  it('reloads and relaunches web apps through the app command plane', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    const command = vi.spyOn(client.debug, 'command').mockResolvedValue({ ok: true });

    await client.app.reload();
    await client.app.relaunch();

    expect(command).toHaveBeenNthCalledWith(1, RemoteDebugCommand.ReloadPage);
    expect(command).toHaveBeenNthCalledWith(2, RemoteDebugCommand.ReloadPage, { url: descriptor.url });
  });

  it('returns typed semantic collection state and rows', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    vi.spyOn(client.debug, 'command').mockResolvedValue([{
      id: 'collectionView',
      focusedRowIndex: 2,
      focusedItemIndex: 0,
      totalRowCount: 3,
      serializedRowCount: 3,
      rowsTruncatedInPayload: false,
      rows: [{
        index: 2,
        dataSourceRowId: 'featured',
        dataSourceRowType: 'regular',
        dataSourceSettingsKey: 'rows.regular',
        dataSourceItemCount: 1,
        cells: [{ index: 0, cellContentId: 'program-1' }],
      }],
    }]);

    const collection = client.collection.byId('collectionView');
    await expect(collection.state()).resolves.toMatchObject({ focusedRowIndex: 2 });
    await expect(collection.rows()).resolves.toMatchObject([{
      dataSourceRowType: 'regular',
      cells: [{ cellContentId: 'program-1' }],
    }]);
  });

  it('waits for a hierarchy image to report ready with positive rendered and load dimensions', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    const hierarchy = vi.spyOn(client.views, 'hierarchy')
      .mockResolvedValueOnce([{
        id: 'poster',
        image: {
          uri: 'pkg:/assets/poster.jpg',
          loadStatus: 'loading',
          width: 384,
          height: 216,
          loadWidth: 384,
          loadHeight: 216,
        },
      }])
      .mockResolvedValue([{
        id: 'poster',
        image: {
          uri: 'pkg:/assets/poster.jpg',
          loadStatus: 'ready',
          width: 384,
          height: 216,
          loadWidth: 384,
          loadHeight: 216,
          bitmapWidth: 1280,
          bitmapHeight: 720,
        },
      }]);

    await expect(client.image.byId('poster').waitForLoaded({
      intervalMs: 1,
      stableMs: 0,
      requireBitmapSize: true,
    })).resolves.toMatchObject({
      loadStatus: 'ready',
      width: 384,
      height: 216,
    });
    expect(hierarchy).toHaveBeenCalledTimes(2);
  });

  it('locates an image in a semantic collection row without depending on row order', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    vi.spyOn(client.debug, 'command').mockResolvedValue([{
      id: 'collectionView',
      focusedRowIndex: 4,
      focusedItemIndex: 0,
      totalRowCount: 5,
      serializedRowCount: 5,
      rowsTruncatedInPayload: false,
      rows: [{
        index: 4,
        dataSourceRowId: 'featured',
        dataSourceRowType: 'regular',
        dataSourceSettingsKey: 'rows.regular',
        dataSourceItemCount: 1,
        cells: [{
          index: 0,
          cellContentId: 'program-1',
          cellSize: [384, 216],
          children: [{
            id: 'fragment',
            children: [{
              id: 'poster',
              image: {
                uri: 'pkg:/assets/poster.jpg',
                loadStatus: 'ready',
                width: 0,
                height: 0,
                loadWidth: 0,
                loadHeight: 0,
                bitmapWidth: 1280,
                bitmapHeight: 720,
              },
            }],
          }],
        }],
      }],
    }]);

    await expect(client.image.inCollectionCell({
      collectionId: 'collectionView',
      rowSettingsKey: 'rows.regular',
      cellIndex: 0,
      imageId: 'poster',
    }).state()).resolves.toMatchObject({
      uri: 'pkg:/assets/poster.jpg',
      loadStatus: 'ready',
      width: 384,
      height: 216,
      loadWidth: 0,
      loadHeight: 0,
    });
  });
});

describe('image assertions', () => {
  it('reports empty, failed, and zero-sized image state precisely', () => {
    expect(imageReadinessFailures({
      uri: '',
      loadStatus: 'failed',
      width: 0,
      height: 0,
      loadWidth: 0,
      loadHeight: 0,
      bitmapWidth: 0,
      bitmapHeight: 0,
    })).toEqual([
      'uri is empty',
      'loadStatus is "failed", expected "ready"',
      'rendered width 0 is below 1',
      'rendered height 0 is below 1',
      'bitmap width 0 is not positive',
      'bitmap height 0 is not positive',
    ]);
  });

  it('supports exact rendered and load dimensions', () => {
    expect(imageReadinessFailures({
      uri: 'pkg:/assets/poster.jpg',
      loadStatus: 'ready',
      width: 384,
      height: 216,
      loadWidth: 384,
      loadHeight: 216,
      bitmapWidth: 1280,
      bitmapHeight: 720,
    }, {
      width: 384,
      height: 216,
      loadWidth: 384,
      loadHeight: 216,
    })).toEqual([]);
  });
});

describe('canonical text entry', () => {
  const descriptor = {
    version: 1 as const,
    testRunId: 'run',
    appId: 'app',
    appName: 'app',
    platform: 'web' as const,
    target: 'web' as const,
    managementHost: '127.0.0.1',
    managementPort: 59150,
    extensionPort: 59153,
    capabilities: {
      remote: true,
      touch: true,
      text: true,
      deepLink: true,
      screenshot: true,
      registry: true,
      logs: true,
    },
    startedAt: Date.now(),
  };

  it('fills and submits the focused host input', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    const hostInput = {
      isVisible: vi.fn().mockResolvedValue(true),
      waitFor: vi.fn(),
      fill: vi.fn().mockResolvedValue(undefined),
      press: vi.fn().mockResolvedValue(undefined),
    };
    const page = {
      mouse: { click: vi.fn().mockResolvedValue(undefined) },
      locator: vi.fn((selector: string) =>
        selector === '.hsd-backdrop.is-visible input.hsd-form-control:visible, .hsd-backdrop.is-visible input.hsk-tv-input:visible'
          ? { isVisible: vi.fn().mockResolvedValue(false) }
          : hostInput),
    };
    (client as unknown as { browserPage: () => Promise<typeof page> }).browserPage = async () => page;
    const control = {
      query: { id: 'emailInput' },
      state: async () => ({ x: 10, y: 20, width: 100, height: 40 }),
    } as HosannaControlLocator;

    await client.text.enter(control, 'person@example.test');

    expect(page.mouse.click).toHaveBeenCalledWith(60, 40);
    expect(hostInput.fill).toHaveBeenCalledWith('person@example.test');
    expect(hostInput.press).toHaveBeenCalledWith('Enter');
  });

  it('opens a TV keyboard dialog when clicking does not focus a host input', async () => {
    const client = new HosannaTestClient(descriptor, { cwd: '/app', appName: 'app' });
    const hostInput = {
      isVisible: vi.fn().mockResolvedValue(false),
      waitFor: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      press: vi.fn().mockResolvedValue(undefined),
    };
    const page = {
      mouse: { click: vi.fn().mockResolvedValue(undefined) },
      locator: vi.fn().mockReturnValue(hostInput),
    };
    (client as unknown as { browserPage: () => Promise<typeof page> }).browserPage = async () => page;
    const select = vi.spyOn(client.remote, 'press').mockResolvedValue(undefined);
    const control = {
      query: { id: 'passwordInput' },
      state: async () => ({ x: 0, y: 0, width: 80, height: 40 }),
    } as HosannaControlLocator;

    await client.text.enter(control, 'password');

    expect(select).toHaveBeenCalledWith('Select');
    expect(hostInput.waitFor).toHaveBeenCalledWith({ state: 'visible', timeout: 5_000 });
    expect(hostInput.fill).toHaveBeenCalledWith('password');
    expect(hostInput.press).toHaveBeenCalledWith('Enter');
  });
});

describe('state waits', () => {
  it('requires the predicate to remain stable for the configured duration', async () => {
    vi.useFakeTimers();
    let value = false;
    const wait = new HosannaWaitApi({ diagnosticContext: async () => ({}) } as never);
    const promise = wait.until(
      async () => value,
      current => current,
      { intervalMs: 10, timeoutMs: 200, stableMs: 30 },
    );

    await vi.advanceTimersByTimeAsync(20);
    value = true;
    await vi.advanceTimersByTimeAsync(40);
    await expect(promise).resolves.toBe(true);
  });

  it('includes the last observation and diagnostic context on timeout', async () => {
    const wait = new HosannaWaitApi({
      diagnosticContext: async () => ({ screen: 'home', focus: { id: 'rail' } }),
    } as never);
    await expect(wait.until(async () => 'loading', () => false, {
      timeoutMs: 5,
      intervalMs: 1,
      description: 'home content',
    })).rejects.toThrow(/loading.*home.*rail/);
  });

  it('keeps polling when the focused control has not mounted yet', async () => {
    let attempts = 0;
    const client = {
      resolveFocusedControl: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('not mounted');
        return { id: 'playButton', isFocused: true };
      },
      focus: { current: async () => ({ id: 'playButton' }) },
      diagnosticContext: async () => ({}),
    };
    const wait = new HosannaWaitApi(client as never);

    await expect(wait.forFocus({ id: 'playButton' }, {
      timeoutMs: 50,
      intervalMs: 1,
    })).resolves.toMatchObject({ id: 'playButton', isFocused: true });
    expect(attempts).toBeGreaterThan(1);
  });
});

describe('canonical control activation', () => {
  it('uses remote selection for a TV app even when browser pointer input is available', async () => {
    const press = vi.fn().mockResolvedValue(undefined);
    const tap = vi.fn().mockResolvedValue(undefined);
    const client = {
      descriptor: { platform: 'web', appConfig: 'tv', capabilities: { touch: true } },
      remote: { press },
      touch: { tap },
    };

    await new HosannaControlLocator(client as never, { id: 'settingsButton' }).activate();

    expect(press).toHaveBeenCalledWith('Select');
    expect(tap).not.toHaveBeenCalled();
  });
});

describe('screenshot readiness', () => {
  it('treats a stable modal as idle before the framework reaches its normal ready phase', async () => {
    const wait = new HosannaWaitApi({
      app: {
        status: vi.fn().mockResolvedValue({
          testRunId: 'run',
          appId: 'app',
          platform: 'web',
          phase: 'booting',
          capabilities: {},
        }),
      },
      screen: { current: vi.fn().mockResolvedValue(undefined) },
      focus: { current: vi.fn().mockResolvedValue({ id: 'termsAcceptance' }) },
      views: { hierarchy: vi.fn().mockResolvedValue([{ id: 'dialog' }]) },
    } as never);

    await expect(wait.forIdle({
      timeoutMs: 100,
      intervalMs: 1,
      stableMs: 2,
    })).resolves.toMatchObject({ phase: 'booting' });
  });

  it('waits for an idle frame before capturing by default', async () => {
    const client = new HosannaTestClient({
      version: 1,
      testRunId: 'run',
      appId: 'app',
      appName: 'app',
      platform: 'web',
      target: 'web',
      managementHost: '127.0.0.1',
      managementPort: 59150,
      extensionPort: 59153,
      browserCdpEndpoint: 'http://127.0.0.1:9222',
      capabilities: {
        remote: true,
        touch: true,
        text: true,
        deepLink: true,
        screenshot: true,
        registry: true,
        logs: true,
      },
      startedAt: Date.now(),
    }, {
      cwd: '/tmp/hosanna-testing-screenshot',
      appName: 'app',
    });
    const idle = vi.spyOn(client.wait, 'forIdle').mockResolvedValue({
      testRunId: 'run',
      appId: 'app',
      platform: 'web',
      phase: 'ready',
      capabilities: client.descriptor.capabilities,
    });
    const screenshot = vi.fn().mockResolvedValue(undefined);
    (client as unknown as { browserPage: () => Promise<{ screenshot: typeof screenshot }> }).browserPage =
      async () => ({ screenshot });

    await client.screenshot.capture('stable', { settleMs: 0, minIntervalMs: 0 });

    expect(idle).toHaveBeenCalledWith(expect.objectContaining({
      timeoutMs: 10_000,
      stableMs: 300,
    }));
    expect(screenshot).toHaveBeenCalledOnce();
    idle.mockClear();
    await client.screenshot.capture('immediate', {
      waitForStable: false,
      settleMs: 0,
      minIntervalMs: 0,
    });
    expect(idle).not.toHaveBeenCalled();
    expect(screenshot).toHaveBeenCalledTimes(2);
  });
});
