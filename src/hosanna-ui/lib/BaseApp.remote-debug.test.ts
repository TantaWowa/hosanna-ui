import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  BaseApp,
  isHosannaTestLaunch,
  resolveHosannaTestLaunchArgs,
  resolveRemoteDebugHost,
  resolveRemoteDebugPort,
} from './BaseApp';

function makeRemoteDebugConfig(overrides: Partial<NonNullable<ReturnType<BaseApp['loadBuildConfig']>>> = {}) {
  return {
    host: '127.0.0.1',
    deviceAppServerPort: 59152,
    webAppServerPort: 59151,
    managementServerPort: 59150,
    isEnabled: true,
    mcpEnabled: false,
    ...overrides,
  };
}

function makeApp(config: ReturnType<typeof makeRemoteDebugConfig>) {
  const app = Object.create(BaseApp.prototype) as BaseApp;
  vi.spyOn(app as unknown as { loadBuildConfig: () => typeof config }, 'loadBuildConfig').mockReturnValue(config);
  vi.spyOn(app as unknown as { isMcpRemoteDebugEnabled: () => boolean }, 'isMcpRemoteDebugEnabled').mockReturnValue(false);
  return app;
}

describe('BaseApp remote debug connection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
  });

  it('connects Roku through the dynamic multi-app flow without forcing the configured device port', () => {
    const app = makeApp(makeRemoteDebugConfig());
    const connect = vi.fn();
    (app as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      configure: vi.fn(),
      getIsConnected: vi.fn().mockReturnValue(false),
      connect,
    };
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

    app.connectRemoteDebugClient();

    expect(connect).toHaveBeenCalledWith('127.0.0.1');
    expect(connect).not.toHaveBeenCalledWith('127.0.0.1', 59152);
  });

  it('keeps web on the dynamic multi-app flow', () => {
    const app = makeApp(makeRemoteDebugConfig());
    const connect = vi.fn();
    (app as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      configure: vi.fn(),
      getIsConnected: vi.fn().mockReturnValue(false),
      connect,
    };
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);

    app.connectRemoteDebugClient(true);

    expect(connect).toHaveBeenCalledWith('127.0.0.1');
  });

  it('uses the local debugger host when enabled config omits remoteDebug.host', () => {
    const app = makeApp(makeRemoteDebugConfig({ host: undefined }));
    const connect = vi.fn();
    (app as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      configure: vi.fn(),
      getIsConnected: vi.fn().mockReturnValue(false),
      connect,
    };
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

    app.connectRemoteDebugClient();

    expect(connect).toHaveBeenCalledWith('127.0.0.1');
    expect(connect).not.toHaveBeenCalledWith(undefined);
  });

  it('does not connect non-web apps when remote debug is disabled', () => {
    const app = makeApp(makeRemoteDebugConfig({ isEnabled: false }));
    const connect = vi.fn();
    (app as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      configure: vi.fn(),
      getIsConnected: vi.fn().mockReturnValue(false),
      connect,
    };
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

    app.connectRemoteDebugClient();

    expect(connect).not.toHaveBeenCalled();
  });

  it('connects an identified native test launch when ordinary remote debug is disabled', () => {
    const app = makeApp(makeRemoteDebugConfig({ isEnabled: false }));
    Object.assign(app, { launchArgs: { hsTestMode: true, hsTestRunId: 'roku-run-123' } });
    const connect = vi.fn();
    (app as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      configure: vi.fn(),
      getIsConnected: vi.fn().mockReturnValue(false),
      connect,
    };
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

    app.connectRemoteDebugClient();

    expect(connect).toHaveBeenCalledWith('127.0.0.1');
  });

  it('configures an existing remote debug client with the build-config app name before connecting', () => {
    const app = makeApp(makeRemoteDebugConfig({ appName: 'sample-app', assignPortConnectionTimeoutMs: 15000 }));
    const configure = vi.fn();
    const connect = vi.fn();
    (app as unknown as { remoteDebugClient: unknown }).remoteDebugClient = {
      configure,
      getIsConnected: vi.fn().mockReturnValue(false),
      connect,
    };
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

    app.connectRemoteDebugClient();

    expect(configure).toHaveBeenCalledWith(app, 59151, 59152, 15000, 'sample-app', 59150);
    expect(connect).toHaveBeenCalledWith('127.0.0.1');
  });
});

describe('BaseApp build config loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads and validates immutable build config only once per app process', () => {
    const app = Object.create(BaseApp.prototype) as BaseApp;
    const configJson = {
      remoteDebug: {
        host: '127.0.0.1',
        deviceAppServerPort: 59152,
        webAppServerPort: 59151,
        isEnabled: false,
        appName: 'sample-app'
      },
      mcp: { isEnabled: false }
    };
    const configurationLoader = { loadBuildConfig: vi.fn().mockReturnValue(configJson) };
    const configurationValidator = {
      validateBuildConfig: vi.fn().mockReturnValue({ isValid: true, errors: [], warnings: [] })
    };
    const buildConfig = {
      loadConfig: vi.fn(),
      getConfig: vi.fn().mockImplementation((key: string) => {
        const values: Record<string, unknown> = {
          'remoteDebug.host': '127.0.0.1',
          'remoteDebug.deviceAppServerPort': 59152,
          'remoteDebug.webAppServerPort': 59151,
          'remoteDebug.isEnabled': false,
          'remoteDebug.appName': 'sample-app',
          'mcp.isEnabled': false
        };
        return values[key];
      })
    };
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'configurationLoader') return configurationLoader as never;
      if (key === 'configurationValidator') return configurationValidator as never;
      if (key === 'buildConfig') return buildConfig as never;
      return undefined as never;
    });

    const loadBuildConfig = (app as unknown as { loadBuildConfig(): unknown }).loadBuildConfig.bind(app);
    const firstResult = loadBuildConfig();
    const secondResult = loadBuildConfig();

    expect(secondResult).toBe(firstResult);
    expect(configurationLoader.loadBuildConfig).toHaveBeenCalledOnce();
    expect(configurationValidator.validateBuildConfig).toHaveBeenCalledOnce();
    expect(buildConfig.loadConfig).toHaveBeenCalledOnce();
  });
});

describe('resolveRemoteDebugHost', () => {
  it('uses a test launch host in a non-production test build', () => {
    expect(resolveRemoteDebugHost('localhost', {
      hsTestMode: 'true',
      hsTestDebugHost: '192.0.2.20',
    }, false)).toBe('192.0.2.20');
  });

  it('ignores a test launch host outside test mode', () => {
    expect(resolveRemoteDebugHost('debugger.example.test', {
      hsTestDebugHost: '192.0.2.20',
    }, false)).toBe('debugger.example.test');
  });

  it('ignores a test launch host in production', () => {
    expect(resolveRemoteDebugHost('debugger.example.test', {
      hsTestMode: true,
      hsTestDebugHost: '192.0.2.20',
    }, true)).toBe('debugger.example.test');
  });
});

describe('isHosannaTestLaunch', () => {
  it('does not read browser launch parameters on native targets', () => {
    vi.stubGlobal('__WEB__', false);
    vi.stubGlobal('__HS_WEB_LAUNCH_SEARCH', '?hsTestMode=true&hsTestDebugHost=browser-only');
    try {
      expect(resolveHosannaTestLaunchArgs({ appConfig: 'sample.tv' })).toEqual({ appConfig: 'sample.tv' });
      expect(resolveRemoteDebugHost('device-host', undefined, false)).toBe('device-host');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('enables the correlated MCP command client for non-production test launches', () => {
    expect(isHosannaTestLaunch({ hsTestMode: true }, false)).toBe(true);
    expect(isHosannaTestLaunch({ hsTestMode: 'true' }, false)).toBe(true);
  });

  it('does not enable test commands in production or ordinary launches', () => {
    expect(isHosannaTestLaunch({ hsTestMode: true }, true)).toBe(false);
    expect(isHosannaTestLaunch({}, false)).toBe(false);
  });

  it('recognizes test identity and debugger overrides from stored web launch parameters', () => {
    const args = resolveHosannaTestLaunchArgs(undefined,
      '?hsTestMode=true&hsTestRunId=web-run&hsTestPlatform=roku&hsTestDebugHost=127.0.0.2' +
      '&hsTestDeviceAppPort=60152&hsTestWebAppPort=60151&hsTestManagementPort=60150');

    expect(args).toMatchObject({
      hsTestMode: 'true',
      hsTestRunId: 'web-run',
      hsTestPlatform: 'roku',
      hsTestDebugHost: '127.0.0.2',
      hsTestDeviceAppPort: '60152',
      hsTestWebAppPort: '60151',
      hsTestManagementPort: '60150',
    });
    expect(isHosannaTestLaunch(undefined, false)).toBe(false);

    (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH =
      '?hsTestMode=true&hsTestDebugHost=127.0.0.2&hsTestWebAppPort=60151';
    expect(isHosannaTestLaunch(undefined, false)).toBe(true);
    expect(resolveRemoteDebugHost('localhost', undefined, false)).toBe('127.0.0.2');
    expect(resolveRemoteDebugPort(59151, resolveHosannaTestLaunchArgs(undefined).hsTestWebAppPort, undefined, false))
      .toBe(60151);
  });
});

describe('BaseApp test debug client selection', () => {
  it('uses the correlated MCP command client even when the ordinary MCP flag is disabled', () => {
    const app = Object.create(BaseApp.prototype) as BaseApp;
    Object.assign(app, { launchArgs: { hsTestMode: true, hsTestRunId: 'run-123' } });

    expect((app as unknown as {
      isMcpRemoteDebugEnabled: (config: ReturnType<typeof makeRemoteDebugConfig>) => boolean;
    }).isMcpRemoteDebugEnabled(makeRemoteDebugConfig({ mcpEnabled: false }))).toBe(true);
  });
});

describe('resolveRemoteDebugPort', () => {
  it('uses a valid test launch port in a non-production test build', () => {
    expect(resolveRemoteDebugPort(59152, '60152', { hsTestMode: true }, false)).toBe(60152);
  });

  it('ignores invalid and production test launch ports', () => {
    expect(resolveRemoteDebugPort(59152, 'not-a-port', { hsTestMode: true }, false)).toBe(59152);
    expect(resolveRemoteDebugPort(59152, '60152invalid', { hsTestMode: true }, false)).toBe(59152);
    expect(resolveRemoteDebugPort(59152, 60152, { hsTestMode: true }, true)).toBe(59152);
  });
});
