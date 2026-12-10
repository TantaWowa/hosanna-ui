import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Video } from 'playwright';
import { chromium } from 'playwright';
import { checkPortInUse } from '../lib/port-utils.js';
import { createWebRunUrl } from '../run/run-controller.js';
import { resolveTestStreamBaseUrl } from './stream-config.js';
import { startCommandDebugger } from '../support-tools/command-debugger.js';
import { HOSANNA_TEST_BUILD_CONFIG_OVERLAY_ENV } from '../support-tools/build-config-resolver.js';
import { waitForPort } from '../support-tools/dev-runner.js';
import { HosannaDebuggerClient } from '../support-tools/mcp-server/client.js';
import { RokuDeviceClient } from '../support-tools/mcp-server/roku-device-client.js';
import { RokuLogClient } from '../support-tools/mcp-server/roku-log-client.js';
import { RemoteDebugCommand, type AppInfo } from '../support-tools/mcp-server/types.js';
import {
  resolveVideoCaptureSource,
  startVideoCapture,
  type VideoCapturePlatform,
  type VideoCaptureSession,
  type VideoCaptureSource,
} from '../capture/video-capture.js';
import { redactSecrets, resolveHosannaTestTimeoutMs } from './config.js';
import { relaunchRokuTestApp } from './physical-tv.js';
import { createNativeTestLaunchArgs } from './launch-args.js';
import { resolveHosannaTestTarget } from './target.js';
import type {
  HosannaTestCapabilities,
  HosannaTestConfig,
  HosannaTestTargetContext,
  HosannaTestRuntime,
  HosannaTestRuntimeExit,
  HosannaTestSessionDescriptor,
  HosannaTestStatus,
  SecretDefinitions,
} from './types.js';

const DEFAULT_PORTS = {
  vite: 5173,
  management: 59150,
  webApp: 59151,
  deviceApp: 59152,
  extension: 59153,
  browser: 59200,
};
const DEBUGGER_MAX_APPS = 10;
const DEFAULT_BROWSER_VIEWPORT = { width: 1920, height: 1080 } as const;

export interface HosannaResolvedTestPorts {
  vite: number;
  management: number;
  webApp: number;
  deviceApp: number;
  extension: number;
  browser: number;
}

export interface HosannaResolvedTestVideo {
  enabled: boolean;
  size: {
    width: number;
    height: number;
  };
}

export function resolveHosannaTestVideo(
  video: HosannaTestConfig['video'],
): HosannaResolvedTestVideo {
  if (video === false || video === undefined) {
    return { enabled: false, size: { ...DEFAULT_BROWSER_VIEWPORT } };
  }
  const enabled = video === true || video.enabled !== false;
  const size = video === true || !video.size
    ? { ...DEFAULT_BROWSER_VIEWPORT }
    : video.size;
  if (
    !Number.isInteger(size.width) ||
    size.width <= 0 ||
    !Number.isInteger(size.height) ||
    size.height <= 0
  ) {
    throw new Error('Hosanna test video size must contain positive integer width and height values.');
  }
  return { enabled, size: { ...size } };
}

export function resolveHosannaNativeVideoPlatform(platform: string, target: string, _video: Exclude<HosannaTestConfig['video'], boolean | undefined>): VideoCapturePlatform {
  if (platform === 'roku' && target === 'device') return 'roku';
  throw new Error(`Hosanna test video capture is not supported for ${platform}/${target}.`);
}

export function assertHosannaTestPortLayout(
  ports: HosannaResolvedTestPorts,
  target: string,
): void {
  const fixedPorts = [
    ['management', ports.management],
    ['webApp', ports.webApp],
    ['deviceApp', ports.deviceApp],
    ['extension', ports.extension],
    ...(target === 'web'
      ? [['vite', ports.vite], ['browser', ports.browser]]
      : []),
  ] as Array<[string, number]>;
  const namesByPort = new Map<number, string[]>();
  for (const [name, port] of fixedPorts) {
    const names = namesByPort.get(port) ?? [];
    names.push(name);
    namesByPort.set(port, names);
  }
  const duplicates = [...namesByPort.entries()].filter(([, names]) => names.length > 1);
  if (duplicates.length > 0) {
    throw new Error(
      `Hosanna test ports must be unique; ${duplicates
        .map(([port, names]) => `${names.join('/')} all use ${port}`)
        .join(', ')}.`,
    );
  }

  if (target !== 'web') return;
  const dynamicStart = Math.min(ports.webApp, ports.deviceApp);
  const dynamicEnd = Math.max(ports.webApp, ports.deviceApp) + DEBUGGER_MAX_APPS;
  for (const [name, port] of [['vite', ports.vite], ['browser', ports.browser]] as const) {
    if (port >= dynamicStart && port <= dynamicEnd) {
      throw new Error(
        `Hosanna test ${name} port ${port} overlaps the debugger app allocation range ` +
        `${dynamicStart}-${dynamicEnd}. Choose a port outside that range.`,
      );
    }
  }
}

interface DebuggerHandle {
  close(): Promise<void>;
}

function appIdFromName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}

export function capabilitiesFor(platform: string, target: string): HosannaTestCapabilities {
  const browser = target === 'web';
  const roku = platform === 'roku' && target === 'device';
  return { remote: true, touch: browser, text: browser, deepLink: browser || roku, screenshot: browser || roku, registry: true, logs: true };
}

export function encodeHosannaTestBuildConfigOverlay<
  TSecrets extends SecretDefinitions,
  TServices extends Record<string, unknown>,
>(
  config: HosannaTestConfig<TSecrets, TServices>,
  target: HosannaTestTargetContext,
  environment: string,
): string | undefined {
  if (!config.buildConfig) return undefined;
  if (environment === 'prod') {
    throw new Error('Test build-config overlays are forbidden for prod launches.');
  }
  const overlay = typeof config.buildConfig === 'function'
    ? config.buildConfig(target)
    : config.buildConfig;
  if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay)) {
    throw new Error('Hosanna test buildConfig must resolve to a JSON object.');
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(overlay);
  } catch (error) {
    throw new Error(`Hosanna test buildConfig must be JSON-serializable: ${String(error)}`);
  }
  return Buffer.from(serialized, 'utf8').toString('base64');
}

export function selectHosannaTestDebugHost(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
  configuredHost: string | undefined = process.env.HS_TEST_DEBUG_HOST,
): string | undefined {
  if (configuredHost?.trim()) return configuredHost.trim();

  const candidates = Object.entries(interfaces).flatMap(([name, addresses]) =>
    (addresses ?? [])
      .filter(address => address.family === 'IPv4' && !address.internal)
      .map(address => ({ name, address: address.address })),
  );
  const isVirtual = (name: string): boolean =>
    /^(?:lo|utun|awdl|llw|bridge|docker|veth|vmnet|vbox|tailscale)/i.test(name);
  const isPrivate = (address: string): boolean =>
    /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);

  return candidates.find(candidate => !isVirtual(candidate.name) && isPrivate(candidate.address))?.address
    ?? candidates.find(candidate => !isVirtual(candidate.name))?.address
    ?? candidates[0]?.address;
}

function resolveCliPath(): string {
  const cliPath = path.resolve(__dirname, '../cli.js');
  if (!fs.existsSync(cliPath)) {
    throw new Error(
      `Hosanna testing requires the built hst package. Missing ${cliPath}; run the hosanna-tools build first.`,
    );
  }
  return cliPath;
}

function createRuntimeLock(managementPort: number): () => void {
  const lockPath = path.join(os.tmpdir(), `hosanna-vitest-${managementPort}.lock`);
  if (fs.existsSync(lockPath)) {
    try {
      const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { pid?: number };
      if (typeof lock.pid === 'number' && Number.isInteger(lock.pid) && lock.pid > 0) {
        process.kill(lock.pid, 0);
      } else {
        fs.rmSync(lockPath, { force: true });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH' || error instanceof SyntaxError) {
        fs.rmSync(lockPath, { force: true });
      }
    }
  }
  try {
    const fd = fs.openSync(lockPath, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
    fs.closeSync(fd);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `A Hosanna UI test runtime already owns debugger port ${managementPort}. ` +
        `Stop the other Vitest process. Lock: ${lockPath}.`,
      );
    }
    throw error;
  }
  return () => {
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // Best-effort cleanup.
    }
  };
}

async function assertPortsAvailable(ports: number[]): Promise<void> {
  const occupied: number[] = [];
  for (const port of ports) {
    if (await checkPortInUse(port, '127.0.0.1')) occupied.push(port);
  }
  if (occupied.length > 0) {
    throw new Error(`Hosanna UI test ports are already in use: ${occupied.join(', ')}.`);
  }
}

async function finalizeBrowserVideo(
  video: Video | undefined,
  outputPath: string | undefined,
): Promise<void> {
  if (!video || !outputPath) return;
  const recordedPath = await video.path();
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  if (path.resolve(recordedPath) === path.resolve(outputPath)) return;
  try {
    await fs.promises.rename(recordedPath, outputPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
    await fs.promises.copyFile(recordedPath, outputPath);
    await fs.promises.rm(recordedPath, { force: true });
  }
}

function spawnHstRun<
  TSecrets extends SecretDefinitions,
  TServices extends Record<string, unknown>,
>(options: {
  config: HosannaTestConfig<TSecrets, TServices>;
  appName: string;
  testRunId: string;
  target: 'web' | 'device' | 'sim';
  ports: typeof DEFAULT_PORTS;
  buildConfigOverlay?: string;
  testDebugHost?: string;
}): { child: ChildProcess; exit: Promise<HosannaTestRuntimeExit>; output: () => string } {
  const environment = options.config.environment ?? 'dev';
  const args = [
    resolveCliPath(),
    'run',
    options.config.platform ?? 'browser',
    environment,
    options.target,
    '--appName',
    options.appName,
    '--vitePort',
    String(options.ports.vite),
    '--webAppPort',
    String(options.ports.webApp),
    '--deviceAppPort',
    String(options.ports.deviceApp),
    '--extensionPort',
    String(options.ports.extension),
    '--managementPort',
    String(options.ports.management),
    '--no-open',
    '--non-interactive',
    '--replace',
  ];
  if (options.config.appConfig) args.push('--app-config', options.config.appConfig);
  if (options.config.platform === 'roku' && options.config.roku?.hscProject) {
    args.push('--hsc-project', options.config.roku.hscProject);
  }
  const rokuIp = options.config.roku?.ip ?? process.env.HOSANNA_ROKU_DEVICE_IP ?? process.env.ROKU_DEVICE_IP;
  const device = resolveHosannaTestDevice(options.config, options.target, process.env, rokuIp);
  if (device) args.push('--device', device);
  if (options.target !== 'web') args.push('--no-logs');

  const rokuPasswordEnvironmentVariable =
    options.config.roku?.developerPasswordEnvironmentVariable ?? 'HOSANNA_ROKU_DEV_PASSWORD';
  const rokuDeveloperPassword = process.env.ROKU_DEVPASSWORD
    ?? process.env[rokuPasswordEnvironmentVariable]
    ?? process.env.ROKU_DEV_PASSWORD;
  const nativeLaunchArgs = createNativeTestLaunchArgs({
    testRunId: options.testRunId,
    platform: options.config.platform ?? 'browser',
    debugHost: options.testDebugHost,
    webAppPort: options.ports.webApp,
    deviceAppPort: options.ports.deviceApp,
    managementPort: options.ports.management,
    testStreamBaseUrl: resolveTestStreamBaseUrl(process.env),
  });
  nativeLaunchArgs.debugAppName = options.appName;
  nativeLaunchArgs.hosannaAppName = options.appName;

  const child = spawn(process.execPath, args, {
    cwd: options.config.cwd,
    env: createHosannaTestChildEnv({
      baseEnv: process.env,
      environment,
      testRunId: options.testRunId,
      nativeLaunchArgs,
      testDebugHost: options.testDebugHost,
      buildConfigOverlay: options.buildConfigOverlay,
      rokuDeveloperPassword,
    }),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let bufferedOutput = '';
  const append = (chunk: Buffer): void => {
    const value = chunk.toString();
    bufferedOutput = `${bufferedOutput}${value}`.slice(-64_000);
    if (process.env.HOSANNA_TEST_VERBOSE === '1') process.stderr.write(value);
  };
  child.stdout?.on('data', append);
  child.stderr?.on('data', append);
  const exit = new Promise<HosannaTestRuntimeExit>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  return { child, exit, output: () => bufferedOutput };
}

export function createHosannaTestChildEnv(options: {
  baseEnv: NodeJS.ProcessEnv | Record<string, string | undefined>;
  environment: string;
  testRunId: string;
  nativeLaunchArgs: Record<string, string>;
  testDebugHost?: string;
  buildConfigOverlay?: string;
  rokuDeveloperPassword?: string;
}): NodeJS.ProcessEnv {
  return {
    ...options.baseEnv,
    HS_ENV: options.environment,
    HOSANNA_BUILD_ENV: options.environment,
    HS_TEST_MODE: 'true',
    HS_TEST_RUN_ID: options.testRunId,
    VITE_HOSANNA_TEST_MODE: 'true',
    VITE_HOSANNA_TEST_RUN_ID: options.testRunId,
    VITE_HOSANNA_TEST_LAUNCH_ARGS_JSON: JSON.stringify(options.nativeLaunchArgs),
    HS_TEST_LAUNCH_ARGS_JSON: JSON.stringify(options.nativeLaunchArgs),
    ...(options.testDebugHost
      ? {
          HS_TEST_DEBUG_HOST: options.testDebugHost,
          HS_REMOTE_DEBUG_HOST: options.testDebugHost,
        }
      : {}),
    ...(options.buildConfigOverlay
      ? { [HOSANNA_TEST_BUILD_CONFIG_OVERLAY_ENV]: options.buildConfigOverlay }
      : {}),
    ...(options.rokuDeveloperPassword ? { ROKU_DEVPASSWORD: options.rokuDeveloperPassword } : {}),
  };
}

export function resolveHosannaTestDevice(
  config: Pick<HosannaTestConfig, 'device' | 'platform'>,
  target: 'web' | 'device' | 'sim',
  environment: NodeJS.ProcessEnv = process.env,
  rokuIp?: string,
): string | undefined {
  return config.device
    ?? (target === 'sim' || target === 'device' ? environment.HS_TEST_DEVICE : undefined)
    ?? (config.platform === 'roku' ? rokuIp : undefined);
}

export function isHosannaTestStatusReady(
  status: HosannaTestStatus | undefined,
  appId: string,
  testRunId: string,
  startupReadyPhases: readonly HosannaTestStatus['phase'][] = ['ready'],
): boolean {
  return status?.appId === appId &&
    status.testRunId === testRunId &&
    startupReadyPhases.includes(status.phase);
}

export function resolveHosannaTestDebuggerAppId(
  apps: readonly AppInfo[],
  expectedAppId: string,
  testRunId: string,
): string | undefined {
  const connected = apps.filter(app => app.connected);
  const exactMatches = connected.filter(app => app.appId === expectedAppId);
  if (exactMatches.length > 1) {
    throw new Error(
      `Ambiguous Hosanna test connection: ${exactMatches.length} connected apps use id "${expectedAppId}".`,
    );
  }
  if (exactMatches.length === 1) return exactMatches[0].appId;

  const fallbackMatches = connected.filter(app =>
    app.appId === 'default-device' &&
    appIdFromName(app.metadata?.name ?? '') === expectedAppId &&
    app.metadata?.testRunId === testRunId
  );
  if (fallbackMatches.length > 1) {
    throw new Error(
      `Ambiguous Hosanna test connection: ${fallbackMatches.length} connected fallback apps match ` +
      `"${expectedAppId}" and test run ${testRunId}.`,
    );
  }
  return fallbackMatches[0]?.appId;
}

async function waitForConnectedApp(options: {
  client: HosannaDebuggerClient;
  appId: string;
  testRunId: string;
  timeoutMs: number;
  childExit: Promise<HosannaTestRuntimeExit>;
  childOutput: () => string;
  allowSuccessfulExit?: boolean;
  startupReadyPhases?: readonly HosannaTestStatus['phase'][];
}): Promise<string> {
  const deadline = Date.now() + options.timeoutMs;
  let lastApps = 'none';
  let lastStatus = 'none';
  while (Date.now() < deadline) {
    const earlyExit = await Promise.race([
      options.childExit.then((result) => result),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 0)),
    ]);
    if (earlyExit && (earlyExit.code !== 0 || !options.allowSuccessfulExit)) {
      throw new Error(
        `hst run exited before the app connected (code=${String(earlyExit.code)}, signal=${String(earlyExit.signal)}).\n` +
        options.childOutput(),
      );
    }
    try {
      const apps = await options.client.getConnectedApps();
      lastApps = apps.map((app) =>
        `${app.appId}:${app.connected ? 'connected' : 'waiting'}` +
        `[name=${String(app.metadata?.name)},testRunId=${String(app.metadata?.testRunId)}]`
      ).join(', ') || 'none';
      const debuggerAppId = resolveHosannaTestDebuggerAppId(apps, options.appId, options.testRunId);
      const match = debuggerAppId ? apps.find(app => app.appId === debuggerAppId && app.connected) : undefined;
      if (match) {
        if (match.metadata?.testRunId !== options.testRunId) {
          lastStatus = `registration testRunId=${String(match.metadata?.testRunId)}`;
          await delay(100);
          continue;
        }
        try {
          const raw = await options.client.executeCommand(
            debuggerAppId,
            RemoteDebugCommand.GetTestStatus,
            undefined,
            2_000,
          );
          const status = parseCommandResponse<HosannaTestStatus>(raw);
          lastStatus = JSON.stringify(status);
          if (isHosannaTestStatusReady(
            status,
            options.appId,
            options.testRunId,
            options.startupReadyPhases,
          )) return debuggerAppId;
        } catch (error) {
          lastStatus = String(error);
        }
      }
    } catch (error) {
      if (String(error).includes('Ambiguous Hosanna test connection')) throw error;
      // Proxy or application may still be starting.
    }
    await delay(150);
  }
  throw new Error(
    `Timed out waiting for Hosanna app "${options.appId}" and test run ${options.testRunId}. ` +
    `Observed apps: ${lastApps}. Last test status: ${lastStatus}.\n${options.childOutput()}`,
  );
}

export function parseCommandResponse<T>(response: unknown): T | undefined {
  if (response == null) return undefined;
  if (typeof response === 'object' && response && 'message' in response) {
    const message = (response as { message?: unknown }).message;
    if (typeof message === 'string') {
      try {
        return JSON.parse(message) as T;
      } catch {
        return message as T;
      }
    }
    return message as T;
  }
  return response as T;
}

export async function launchHosannaTestApp<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
>(config: HosannaTestConfig<TSecrets, TServices>): Promise<HosannaTestRuntime> {
  const timeoutMs = resolveHosannaTestTimeoutMs(config);
  const { platform, target } = resolveHosannaTestTarget(config);
  const environment = config.environment ?? 'dev';
  const video = target === 'web'
    ? resolveHosannaTestVideo(config.video)
    : { enabled: false, size: { ...DEFAULT_BROWSER_VIEWPORT } };
  const buildConfigOverlay = encodeHosannaTestBuildConfigOverlay(config, {
    platform,
    target,
    ...(config.appConfig ? { appConfig: config.appConfig } : {}),
  }, environment);
  const ports = {
    vite: config.ports?.vite ?? DEFAULT_PORTS.vite,
    management: config.ports?.management ?? DEFAULT_PORTS.management,
    webApp: config.ports?.webApp ?? DEFAULT_PORTS.webApp,
    deviceApp: config.ports?.deviceApp ?? DEFAULT_PORTS.deviceApp,
    extension: config.ports?.extension ?? DEFAULT_PORTS.extension,
    browser: config.ports?.browser ?? DEFAULT_PORTS.browser,
  };
  assertHosannaTestPortLayout(ports, target);
  const releaseLock = createRuntimeLock(ports.management);
  let debuggerHandle: DebuggerHandle | undefined;
  let browserContext: BrowserContext | undefined;
  let browserProfileDirectory: string | undefined;
  let browserVideo: Video | undefined;
  let browserVideoOutputPath: string | undefined;
  let externalVideoCapture: VideoCaptureSession | undefined;
  let externalVideoOutputPath: string | undefined;
  let externalVideoSource: VideoCaptureSource | undefined;
  let rokuLogClient: RokuLogClient | undefined;
  let rokuLogDirectory: string | undefined;
  let rokuLogPath: string | undefined;
  let page: Page | undefined;
  let runProcess: ReturnType<typeof spawnHstRun> | undefined;
  let browserOutput = '';
  let stopped = false;
  let testRunId: string | undefined;

  try {
    await assertPortsAvailable([
      ports.management,
      ports.webApp,
      ports.deviceApp,
      ports.extension,
      ...(target === 'web' ? [ports.vite, ports.browser] : []),
    ]);
    testRunId = randomUUID();
    const launchAppName = config.appName;
    const expectedAppId = appIdFromName(launchAppName);
    const rokuDevice = target === 'device' && platform === 'roku';
    const physicalTvDevice = rokuDevice;
    const rokuIp = config.roku?.ip ?? process.env.HOSANNA_ROKU_DEVICE_IP ?? process.env.ROKU_DEVICE_IP;
    const testDebugHost = physicalTvDevice ? selectHosannaTestDebugHost() : undefined;
    if (rokuDevice && !rokuIp) {
      throw new Error(
        'Roku device tests require config.roku.ip, HOSANNA_ROKU_DEVICE_IP, or ROKU_DEVICE_IP.',
      );
    }
    if (physicalTvDevice && !testDebugHost) {
      throw new Error(
        `${platform} device tests could not determine a debugger host reachable from the TV. Set HS_TEST_DEBUG_HOST.`,
      );
    }

    debuggerHandle = startCommandDebugger({
      managementPort: ports.management,
      webAppPort: ports.webApp,
      deviceAppPort: ports.deviceApp,
      extensionPort: ports.extension,
      defaultClientType: target === 'web' ? 'web' : 'device',
      defaultAppName: launchAppName,
      maxApps: DEBUGGER_MAX_APPS,
    });

    if (target === 'device' && platform === 'roku' && rokuIp) {
      rokuLogDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-test-roku-'));
      rokuLogPath = path.join(rokuLogDirectory, 'roku-logs.jsonl');
      rokuLogClient = new RokuLogClient();
      rokuLogClient.onLog(entry => {
        const safeMessage = redactSecrets(entry.message, config.secrets);
        fs.appendFileSync(rokuLogPath!, `${JSON.stringify({
          timestamp: entry.timestamp,
          appId: expectedAppId,
          level: entry.type === 'raw' || entry.type === 'log' ? 'info' : entry.type,
          message: safeMessage,
          data: { source: 'roku', nativeSource: entry.source },
          raw: safeMessage,
        })}\n`);
      });
      try {
        await rokuLogClient.connect(rokuIp);
      } catch (error) {
        throw new Error(`Roku test log connection failed: ${String(error)}\n${runProcess?.output() ?? ''}`);
      }
    }

    runProcess = spawnHstRun({
      config: { ...config, platform },
      appName: launchAppName,
      testRunId,
      target,
      ports,
      buildConfigOverlay,
      testDebugHost,
    });

    let url: string | undefined;
    if (target === 'web') {
      try {
        await waitForPort(ports.vite, '127.0.0.1', timeoutMs);
      } catch {
        throw new Error(`Vite did not become ready on port ${ports.vite}.\n${runProcess.output()}`);
      }
      const base = new URL(createWebRunUrl({
        platform,
        vitePort: ports.vite,
        device: config.device,
        appConfig: config.appConfig,
      }));
      base.searchParams.set('env', config.environment ?? 'dev');
      base.searchParams.set('hsTestMode', 'true');
      base.searchParams.set('hsTestRunId', testRunId);
      base.searchParams.set('hsTestPlatform', platform);
      base.searchParams.set('hsTestWebAppPort', String(ports.webApp));
      base.searchParams.set('hsTestDeviceAppPort', String(ports.deviceApp));
      base.searchParams.set('hsTestManagementPort', String(ports.management));
      base.searchParams.set('debugAppName', launchAppName);
      url = base.toString();
      browserProfileDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-test-browser-'));
      const runArtifactDirectory = path.resolve(
        config.cwd,
        config.artifactDirectory ?? 'test-results',
        testRunId,
      );
      browserVideoOutputPath = video.enabled
        ? path.join(runArtifactDirectory, `${platform}-${target}`, 'run.webm')
        : undefined;
      browserContext = await chromium.launchPersistentContext(browserProfileDirectory, {
        headless: config.headless !== false,
        viewport: { ...DEFAULT_BROWSER_VIEWPORT },
        hasTouch: true,
        args: [`--remote-debugging-port=${ports.browser}`],
        ...(video.enabled
          ? {
              recordVideo: {
                dir: path.join(browserProfileDirectory, 'videos'),
                size: video.size,
              },
            }
          : {}),
      });
      page = browserContext.pages()[0] ?? await browserContext.newPage();
      browserVideo = page.video() ?? undefined;
      page.on('dialog', dialog => {
        void dialog.dismiss().catch(() => undefined);
      });
      const browserLogPath = path.join(browserProfileDirectory, 'browser-logs.jsonl');
      const appendBrowserOutput = (line: string): void => {
        const safeLine = redactSecrets(line, config.secrets);
        browserOutput = `${browserOutput}${safeLine}\n`.slice(-64_000);
        if (process.env.HOSANNA_TEST_VERBOSE === '1') process.stderr.write(`${safeLine}\n`);
      };
      const appendBrowserLog = (level: string, message: string): void => {
        const safeMessage = redactSecrets(message, config.secrets);
        fs.appendFileSync(browserLogPath, `${JSON.stringify({
          timestamp: Date.now(),
          appId: expectedAppId,
          level,
          message: safeMessage,
          data: { source: 'browser' },
          raw: safeMessage,
        })}\n`);
      };
      page.on('console', message => {
        appendBrowserOutput(`[browser:${message.type()}] ${message.text()}`);
        const level = message.type() === 'warning'
          ? 'warn'
          : message.type() === 'log'
            ? 'info'
            : message.type();
        appendBrowserLog(level, message.text());
      });
      page.on('pageerror', error => {
        appendBrowserOutput(`[browser:pageerror] ${String(error)}`);
        appendBrowserLog('error', String(error));
      });
      page.on('requestfailed', request => {
        const message = `${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`;
        appendBrowserOutput(`[browser:requestfailed] ${message}`);
        appendBrowserLog('error', message);
      });
      await page.goto(url, { timeout: timeoutMs });
    } else if (platform === 'roku') {
      const channelId = config.roku?.channelId ?? 'dev';
      if (rokuIp) {
        const deploymentExit = await raceWithTimeout(runProcess.exit, timeoutMs);
        if (!deploymentExit) {
          throw new Error(`Timed out waiting for hst to deploy the Roku channel.\n${runProcess.output()}`);
        }
        if (deploymentExit.code !== 0) {
          throw new Error(
            `hst failed to deploy the Roku channel (code=${String(deploymentExit.code)}, signal=${String(deploymentExit.signal)}).\n` +
            runProcess.output(),
          );
        }
        const roku = new RokuDeviceClient();
        roku.configure(rokuIp);
        // Deployment auto-launches the channel without test arguments. Stop that
        // instance so ECP applies this run's identity and debugger settings.
        await relaunchRokuTestApp(roku, channelId, {
          hsTestMode: 'true',
          hsTestRunId: testRunId,
          hsTestPlatform: platform,
          hsTestDebugHost: testDebugHost!,
          hsTestWebAppPort: String(ports.webApp),
          hsTestDeviceAppPort: String(ports.deviceApp),
          hsTestManagementPort: String(ports.management),
        });
      }
    }

    const client = new HosannaDebuggerClient(ports.management, '127.0.0.1', ports.extension);
    const debuggerAppId = await waitForConnectedApp({
      client,
      appId: expectedAppId,
      testRunId,
      timeoutMs,
      childExit: runProcess.exit,
      childOutput: () => `${runProcess!.output()}\n${browserOutput}`,
      allowSuccessfulExit: physicalTvDevice,
      startupReadyPhases: config.startupReadyPhases,
    });
    await client.executeCommand(debuggerAppId, RemoteDebugCommand.GetDebugContext, undefined, 5_000);

    const videoEnabled = config.video === true || (typeof config.video === 'object' && config.video.enabled !== false);
    if (target !== 'web' && videoEnabled) {
      const captureConfig = typeof config.video === 'object' ? config.video : {};
      const capturePlatform = resolveHosannaNativeVideoPlatform(platform, target, captureConfig);
      externalVideoSource = resolveVideoCaptureSource({
        platform: capturePlatform,
        source: captureConfig.source,
        windowId: captureConfig.windowId,
        application: captureConfig.application,
        display: captureConfig.display,
        rect: captureConfig.rect,
      });
      const extension = externalVideoSource === 'macos-screen' || externalVideoSource === 'macos-window'
        ? 'mov'
        : 'mp4';
      const runArtifactDirectory = path.resolve(
        config.cwd,
        config.artifactDirectory ?? 'test-results',
        testRunId,
      );
      externalVideoOutputPath = path.join(
        runArtifactDirectory,
        `${platform}-${target}`,
        `run.${extension}`,
      );
      externalVideoCapture = await startVideoCapture({
        platform: capturePlatform,
        source: captureConfig.source,
        cwd: config.cwd,
        outputPath: externalVideoOutputPath,
        timeoutSeconds: captureConfig.timeoutSeconds,
        videoDevice: captureConfig.videoDevice,
        audioDevice: captureConfig.audioDevice,
        frameRate: captureConfig.frameRate,
        videoBitrate: captureConfig.videoBitrate,
        display: captureConfig.display,
        windowId: captureConfig.windowId,
        application: captureConfig.application,
        windowTitle: captureConfig.windowTitle,
        rect: captureConfig.rect,
        showCursor: captureConfig.showCursor,
        showClicks: captureConfig.showClicks,
      });
    }

    const descriptor: HosannaTestSessionDescriptor = {
      version: 1,
      testRunId,
      appId: expectedAppId,
      debuggerAppId: debuggerAppId === expectedAppId ? undefined : debuggerAppId,
      appName: launchAppName,
      platform,
      target,
      appConfig: config.appConfig,
      managementHost: '127.0.0.1',
      managementPort: ports.management,
      extensionPort: ports.extension,
      webAppPort: ports.webApp,
      deviceAppPort: ports.deviceApp,
      vitePort: target === 'web' ? ports.vite : undefined,
      url,
      browserCdpEndpoint: target === 'web' ? `http://127.0.0.1:${ports.browser}` : undefined,
      browserLogPath: target === 'web' && browserProfileDirectory
        ? path.join(browserProfileDirectory, 'browser-logs.jsonl')
        : undefined,
      videoPath: (browserVideoOutputPath ?? externalVideoOutputPath)
        ? path.relative(
            path.resolve(config.cwd, config.artifactDirectory ?? 'test-results', testRunId),
            browserVideoOutputPath ?? externalVideoOutputPath!,
          ).split(path.sep).join('/')
        : undefined,
      videoMimeType: browserVideoOutputPath
        ? 'video/webm'
        : externalVideoOutputPath
          ? (externalVideoSource === 'macos-screen' || externalVideoSource === 'macos-window' ? 'video/quicktime' : 'video/mp4')
          : undefined,
      rokuLogPath,
      rokuIp: config.roku?.ip ?? process.env.HOSANNA_ROKU_DEVICE_IP ?? process.env.ROKU_DEVICE_IP,
      rokuChannelId: config.roku?.channelId ?? 'dev',
      testDebugHost,
      nativeLaunchArgs: createNativeTestLaunchArgs({
        testRunId,
        platform,
        debugHost: testDebugHost,
        webAppPort: ports.webApp,
        deviceAppPort: ports.deviceApp,
        managementPort: ports.management,
        testStreamBaseUrl: resolveTestStreamBaseUrl(process.env),
      }),
      capabilities: capabilitiesFor(platform, target),
      startedAt: Date.now(),
    };

    const relaunch = async (options?: { deepLink?: Record<string, string> }): Promise<void> => {
      if (target === 'web') {
        if (!page) throw new Error('Owned browser page is unavailable.');
        const next = new URL(url!);
        for (const [key, value] of Object.entries(options?.deepLink ?? {})) next.searchParams.set(key, value);
        await page.goto(next.toString(), { timeout: timeoutMs });
        return;
      }
      if (platform === 'roku' && descriptor.rokuIp) {
        const roku = new RokuDeviceClient();
        roku.configure(descriptor.rokuIp);
        await relaunchRokuTestApp(roku, descriptor.rokuChannelId ?? 'dev', {
          hsTestMode: 'true',
          hsTestRunId: testRunId,
          hsTestPlatform: platform,
          ...(descriptor.testDebugHost ? { hsTestDebugHost: descriptor.testDebugHost } : {}),
          ...(descriptor.webAppPort ? { hsTestWebAppPort: String(descriptor.webAppPort) } : {}),
          ...(descriptor.deviceAppPort ? { hsTestDeviceAppPort: String(descriptor.deviceAppPort) } : {}),
          hsTestManagementPort: String(descriptor.managementPort),
          ...(options?.deepLink ?? {}),
        });
        return;
      }
      throw new Error(`Relaunch is not implemented for ${platform}/${target}.`);
    };

    const stop = async (): Promise<void> => {
      if (stopped) return;
      stopped = true;
      client.close();
      await externalVideoCapture?.stop('requested').then(result => {
        if (result.state === 'failed') console.warn(`[hosanna-test] Failed to finalize target video: ${result.error}`);
      }).catch((error) => {
        console.warn(`[hosanna-test] Failed to finalize target video: ${String(error)}`);
      });
      try { await browserContext?.close(); } catch { /* best effort */ }
      await finalizeBrowserVideo(browserVideo, browserVideoOutputPath).catch((error) => {
        console.warn(`[hosanna-test] Failed to finalize browser video: ${String(error)}`);
      });
      if (browserProfileDirectory) fs.rmSync(browserProfileDirectory, { recursive: true, force: true });
      rokuLogClient?.close();
      if (rokuLogDirectory) fs.rmSync(rokuLogDirectory, { recursive: true, force: true });
      await stopProcessTree(runProcess);
      try { await debuggerHandle?.close(); } finally { releaseLock(); }
    };

    return { descriptor, exit: runProcess.exit, relaunch, stop };
  } catch (error) {
    await externalVideoCapture?.stop('start-failed').catch(() => undefined);
    try { await browserContext?.close(); } catch { /* best effort */ }
    await finalizeBrowserVideo(browserVideo, browserVideoOutputPath).catch(() => undefined);
    if (browserProfileDirectory) fs.rmSync(browserProfileDirectory, { recursive: true, force: true });
    rokuLogClient?.close();
    if (rokuLogPath && testRunId && fs.existsSync(rokuLogPath)) {
      // Keep native startup evidence even when no test runtime/report was created.
      // Do not embed its contents in the error: only configured secrets are redacted.
      const startupLogPath = path.resolve(
        config.cwd, config.artifactDirectory ?? 'test-results', testRunId,
        'roku-device', 'startup-logs.jsonl',
      );
      try {
        fs.mkdirSync(path.dirname(startupLogPath), { recursive: true });
        const fd = fs.openSync(startupLogPath, 'wx', 0o600);
        try { fs.writeFileSync(fd, fs.readFileSync(rokuLogPath)); }
        finally { fs.closeSync(fd); }
        console.warn(`[hosanna-test] Roku startup logs: ${startupLogPath}`);
      } catch {
        console.warn('[hosanna-test] Could not preserve Roku startup logs.');
      }
    }
    if (rokuLogDirectory) fs.rmSync(rokuLogDirectory, { recursive: true, force: true });
    await stopProcessTree(runProcess);
    try { await debuggerHandle?.close(); } finally { releaseLock(); }
    throw error;
  }
}

async function stopProcessTree(runProcess: ReturnType<typeof spawnHstRun> | undefined): Promise<void> {
  const child = runProcess?.child;
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  const stopped = (await raceWithTimeout(runProcess!.exit.then(() => true), 3_000)) ?? false;
  if (stopped) return;
  try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
  await raceWithTimeout(runProcess!.exit, 2_000);
}

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), timeoutMs);
      timer.unref?.();
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
