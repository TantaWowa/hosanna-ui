
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import type { Device, DeviceRunResult } from '../device/types.js';
import type { DeviceRunCommandOptions } from '../device/device-cli.js';
import { createDefaultDriverRegistry, runDeviceRunCommand } from '../device/device-cli.js';
import { findExistingTcpConnectionPids, killTcpConnectionPids } from '../device/log-stream.js';
import { checkPortInUse } from '../lib/port-utils.js';
import { runDevProcesses } from '../support-tools/dev-runner.js';
import type { RunPlatform, RunPlatformInput, RunResult, RunSession, RunTargetInput, RunTargetKind } from './types.js';
import { canonicalizeRunPlatform, canonicalizeRunTargetKind, isRunTargetInput, resolveRokuWebPreset } from './types.js';
import { findMatchingRunSession, findWebRunSessionByPort, recordRunSession } from './session-manager.js';
import { loadRunConfig, type RunConfig } from './run-config.js';
import { findTcpPortOwners, killPortOwners, terminateProcess, waitForTcpPortRelease } from './process-utils.js';
import type { StructuredRunCommand } from './planner.js';

export interface RunHosannaOptions {
  cwd: string;
  platform?: RunPlatformInput;
  target?: RunTargetInput;
  appName?: string;
  appConfig?: string;
  device?: string;
  vitePort?: number;
  webAppPort?: number;
  deviceAppPort?: number;
  extensionPort?: number;
  managementPort?: number;
  noBuild?: boolean;
  noLogs?: boolean;
  buildCmd?: string;
  /** Structured development-server override resolved once by the run planner. */
  devCommand?: StructuredRunCommand;
  /** Vite config selecting the compile-time host composition for Web DOM emulators. */
  viteConfig?: string;
  appId?: string;
  appPackage?: string;
  sourceRoot?: string;
  sourceMapRoot?: string;
  files?: string[];
  deployTimeoutMs?: number;
  installerPassword?: string;
  buildOnly?: boolean;
  passthroughArgs?: string[];
  logs?: boolean;
  applySourceMapToPaths?: boolean;
  nonInteractive?: boolean;
  open?: boolean;
  reuse?: boolean;
  replace?: boolean;
  sessionDir?: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  startDev?: (options: Parameters<typeof runDevProcesses>[0]) => Promise<void> | void;
  runDevice?: (options: DeviceRunCommandOptions) => Promise<void | DeviceRunResult>;
  resolveDevice?: (options: DeviceRunCommandOptions) => Promise<Device>;
  checkPortInUse?: (port: number, host?: string) => Promise<boolean>;
  findSession?: (options: { cwd: string; appName: string; platform: RunPlatform; target: RunTargetKind; deviceId?: string }) => RunSession | undefined;
  findWebSessionByPort?: (options: { cwd: string; vitePort: number }) => RunSession | undefined;
  recordSession?: (options: Parameters<typeof recordRunSession>[0]) => RunSession | void;
  loadConfig?: (options: { cwd: string }) => RunConfig;
  findPortOwners?: (port: number) => number[];
  killPortOwners?: (pids: number[]) => Promise<void> | void;
  terminateSessionProcess?: (pid: number) => Promise<void> | void;
  waitForPortRelease?: (port: number) => Promise<void> | void;
  findDeviceResourceOwners?: (host: string, port: number) => number[];
  killDeviceResourceOwners?: (pids: number[]) => Promise<void> | void;
  confirmReplace?: (message: string) => Promise<boolean> | boolean;
  openUrl?: (url: string) => Promise<void> | void;
}

export const WEB_RUN_DEFAULT_DEVICE_PRESETS: Record<RunPlatform, string> = {
  browser: 'rokufhd',
  roku: 'rokufhd',
};

export function createWebRunUrl(options: { platform: RunPlatformInput; vitePort: number; device?: string; appConfig?: string }): string {
  const platform = canonicalizeRunPlatform(options.platform);
  if (!platform) throw new Error('Hosanna launches only Roku or Roku emulated in web.');
  const url = new URL(`http://localhost:${options.vitePort}/`);
  const device = resolveRokuWebPreset(options.device ?? WEB_RUN_DEFAULT_DEVICE_PRESETS[platform]);
  if (device) {
    url.searchParams.set('device', device);
  }
  const appConfig = options.appConfig?.trim();
  if (appConfig) {
    url.searchParams.set('appConfig', appConfig);
  }
  return url.toString();
}

export async function runHosanna(inputOptions: RunHosannaOptions): Promise<RunResult> {
  const options = { ...inputOptions, platform: canonicalizeRunPlatform(inputOptions.platform) };
  if (inputOptions.platform && !options.platform) throw new Error('Hosanna launches only Roku or Roku emulated in web.');
  if (!options.platform) {
    throw new Error('--platform is required for hst run.');
  }
  const config = (options.loadConfig ?? loadRunConfig)({ cwd: options.cwd });
  const platformDefaults = config.defaults?.platforms?.[options.platform] ?? {};
  const target = resolveTargetKind(options.platform, options.target ?? platformDefaults.target);
  const appName = options.appName ?? config.defaults?.appName ?? inferAppName(options.cwd);
  const device = options.device ?? envString(options.env, 'HS_TARGET') ?? platformDefaults.device;

  if (target === 'web') {
    return runWebTarget(options, options.platform, appName, options.device, options.vitePort ?? platformDefaults.vitePort ?? config.defaults?.vitePort ?? 5173);
  }

  if (target === 'device') {
    if (options.platform !== 'roku') {
      throw new Error(`hst run --platform ${options.platform} --target device is not implemented in this phase.`);
    }
    if (options.buildOnly) {
      return { status: 'started', platform: options.platform, target, appName };
    }
    const resolvedDevice = await resolveRunDevice(options, device, options.platform);
    const deviceId = options.platform === 'roku' ? resolvedDevice.ip ?? resolvedDevice.id : resolvedDevice.id;
    const deviceName = resolvedDevice.name;
    const findSession = options.findSession ?? ((args) => findMatchingRunSession({ ...args, sessionDir: options.sessionDir }));
    const existingSession = findSession({ cwd: options.cwd, appName, platform: options.platform, target, deviceId });
    if (existingSession) {
      if (options.reuse) {
        return {
          status: 'reused',
          platform: options.platform,
          target,
          appName,
          session: existingSession,
        };
      }
      const shouldReplace = await confirmReplacement(options, `${options.platform} device "${deviceName}" already has a recorded run session for ${appName}.`);
      if (!shouldReplace) {
        return {
          status: 'reused',
          platform: options.platform,
          target,
          appName,
          session: existingSession,
        };
      }
    }

    const wantsLogs = options.platform === 'roku' && options.noLogs !== true;
    if (wantsLogs) {
      const telnetPort = 8085;
      const owners = (options.findDeviceResourceOwners ?? findExistingTcpConnectionPids)(deviceId, telnetPort);
      if (owners.length > 0) {
        const shouldRestart = await confirmReplacement(options, `Roku telnet log resources are in use for ${deviceName} (${deviceId}:${telnetPort}).`);
        if (!shouldRestart) {
          throw new Error('Run cancelled; Roku telnet log resources are still in use.');
        }
        await (options.killDeviceResourceOwners ?? killTcpConnectionPids)(owners);
      }
    }

    const runDevice = options.runDevice ?? runDeviceRunCommand;
    await runDevice({
      cwd: options.cwd,
      type: options.platform,
      device,
      resolvedDevice,
      noBuild: options.noBuild,
      noLogs: options.noLogs,
      buildCmd: options.buildCmd,
      appId: options.appId,
      appPackage: options.appPackage,
      sourceRoot: options.sourceRoot,
      sourceMapRoot: options.sourceMapRoot,
      files: options.files,
      deployTimeoutMs: options.deployTimeoutMs,
      installerPassword: options.installerPassword,
      logs: options.logs,
      applySourceMapToPaths: options.applySourceMapToPaths,
      env: options.env,
    });
    const recorded = (options.recordSession ?? recordRunSession)({
      sessionDir: options.sessionDir,
      cwd: options.cwd,
      appName,
      platform: options.platform,
      target,
      pid: process.pid,
      liveness: 'device',
      deviceId,
      deviceName,
      ports: {
        deviceApp: options.deviceAppPort ?? 59152,
      },
    }) as RunSession | undefined;
    return { status: 'started', platform: options.platform, target, appName, session: recorded };
  }

  throw new Error(`hst run --platform ${options.platform} --target ${target} is not implemented in this phase.`);
}

async function runWebTarget(options: RunHosannaOptions, platform: RunPlatform, appName: string, devicePreset: string | undefined, vitePort: number): Promise<RunResult> {
  const target: RunTargetKind = 'web';
  const url = createWebRunUrl({ platform, vitePort, device: devicePreset, appConfig: options.appConfig ?? envString(options.env, 'HS_APP_CONFIG') });
  if (options.buildOnly) {
    return { status: 'started', platform, target, appName, url };
  }
  const findSession = options.findSession ?? ((args) => findMatchingRunSession({ ...args, sessionDir: options.sessionDir }));
  const session = findReusableWebRunSession(findSession, {
    cwd: options.cwd,
    appName,
    platform,
    vitePort,
  });
  if (session && !options.replace) {
    await openWebRunUrlIfRequested(options, url);
    return {
      status: 'reused',
      platform,
      target,
      appName,
      url,
      session,
    };
  }

  const conflictingSession = options.replace
    ? findRecordedWebSessionByPort(options, vitePort)
    : undefined;
  const isPortInUse = await (options.checkPortInUse ?? checkPortInUse)(vitePort);
  if (session || conflictingSession || isPortInUse) {
    if (!options.replace) {
      const shouldReplace = await confirmReplacement(options, `Port ${vitePort} is already in use and no reusable hst web session was found.`);
      if (!shouldReplace) {
        throw new Error(`Run cancelled; port ${vitePort} is still in use.`);
      }
    }
    await replaceWebSession(options, session ?? conflictingSession, vitePort, isPortInUse);
  }

  const recordSession = options.recordSession ?? recordRunSession;
  const recorded = recordSession({
    sessionDir: options.sessionDir,
    cwd: options.cwd,
    appName,
    platform,
    target,
    pid: process.pid,
    ports: {
      vite: vitePort,
      webApp: options.webAppPort ?? 59151,
      deviceApp: options.deviceAppPort ?? 59152,
      extension: options.extensionPort ?? 59153,
      management: options.managementPort ?? 59150,
    },
    url,
  }) as RunSession | undefined;

  const previousPlatform = process.env.HS_PLATFORM;
  const previousBuildPlatform = process.env.HOSANNA_BUILD_PLATFORM;
  if (platform !== 'browser') {
    process.env.HS_PLATFORM = platform;
    process.env.HOSANNA_BUILD_PLATFORM = platform;
  }
  try {
    const devExit = (options.startDev ?? runDevProcesses)({
      cwd: options.cwd,
      vitePort,
      webAppPort: options.webAppPort,
      deviceAppPort: options.deviceAppPort,
      extensionPort: options.extensionPort,
      managementPort: options.managementPort,
      defaultClientType: 'web',
      appName,
      viteConfig: options.viteConfig ?? defaultWebViteConfig(platform),
      devCommand: options.devCommand,
      env: options.env,
    });
    // Dev execution is intentionally non-blocking. CLI callers stay alive because
    // the owned watcher/Vite processes keep the event loop active; library callers
    // receive the run result as soon as launch has been initiated.
    if (devExit && typeof (devExit as PromiseLike<void>).then === 'function') {
      void Promise.resolve(devExit).catch(error => {
        console.error('[run] Development runtime exited with an error:', error);
      });
    }
    await openWebRunUrlIfRequested(options, url);
  } finally {
    restoreEnv('HS_PLATFORM', previousPlatform);
    restoreEnv('HOSANNA_BUILD_PLATFORM', previousBuildPlatform);
  }

  return {
    status: 'started',
    platform,
    target,
    appName,
    url,
    session: recorded,
  };
}

type FindRunSession = NonNullable<RunHosannaOptions['findSession']>;

function findReusableWebRunSession(findSession: FindRunSession, options: {
  cwd: string;
  appName: string;
  platform: RunPlatform;
  vitePort: number;
}): RunSession | undefined {
  for (const platform of prioritizeWebSessionPlatforms(options.platform)) {
    const session = findSession({
      cwd: options.cwd,
      appName: options.appName,
      platform,
      target: 'web',
    });
    if (session && sessionVitePort(session) === options.vitePort) {
      return session;
    }
  }
  return undefined;
}

function prioritizeWebSessionPlatforms(platform: RunPlatform): RunPlatform[] {
  return [
    platform,
    ...(platform === 'roku' ? ['browser' as const] : ['roku' as const]),
  ];
}

function defaultWebViteConfig(_platform: RunPlatform): string | undefined { return undefined; }

function sessionVitePort(session: RunSession): number | undefined {
  if (typeof session.ports.vite === 'number') {
    return session.ports.vite;
  }
  if (!session.url) {
    return undefined;
  }
  try {
    const parsed = new URL(session.url);
    const port = Number(parsed.port);
    return Number.isInteger(port) ? port : undefined;
  } catch {
    return undefined;
  }
}

async function replaceWebSession(
  options: RunHosannaOptions,
  matchingSession: RunSession | undefined,
  vitePort: number,
  isPortInUse: boolean,
): Promise<void> {
  const session = matchingSession ?? findRecordedWebSessionByPort(options, vitePort);
  const portOwners = (options.findPortOwners ?? findTcpPortOwners)(vitePort);

  if (portOwners.length > 0) {
    await (options.killPortOwners ?? killPortOwners)(portOwners);
  } else if (isPortInUse && !session) {
    throw new Error(`Port ${vitePort} is already in use, but hst could not identify a process to replace.`);
  }

  if (session && path.resolve(session.cwd) === path.resolve(options.cwd) && session.pid !== process.pid) {
    await (options.terminateSessionProcess ?? terminateProcess)(session.pid);
  }

  if (isPortInUse || portOwners.length > 0) {
    await (options.waitForPortRelease ?? waitForTcpPortRelease)(vitePort);
  }
}

function findRecordedWebSessionByPort(options: RunHosannaOptions, vitePort: number): RunSession | undefined {
  if (options.findWebSessionByPort) {
    return options.findWebSessionByPort({ cwd: options.cwd, vitePort });
  }
  if (options.findSession) {
    return undefined;
  }
  return findWebRunSessionByPort({ cwd: options.cwd, vitePort, sessionDir: options.sessionDir });
}

async function openWebRunUrlIfRequested(options: RunHosannaOptions, url: string): Promise<void> {
  if (!shouldOpenWebRunUrl(options)) {
    return;
  }
  await (options.openUrl ?? openUrlInDefaultBrowser)(url);
}

function shouldOpenWebRunUrl(options: RunHosannaOptions): boolean {
  if (options.open !== undefined) {
    return options.open;
  }
  if (options.nonInteractive) {
    return false;
  }
  return Boolean(process.stdin.isTTY);
}

function openUrlInDefaultBrowser(url: string): void {
  const command = process.platform === 'darwin'
    ? 'open'
    : process.platform === 'win32'
      ? 'cmd'
      : 'xdg-open';
  const args = process.platform === 'win32'
    ? ['/c', 'start', '', url]
    : [url];
  const child = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

function resolveTargetKind(platform: RunPlatform, target: RunTargetInput | undefined): RunTargetKind {
  if (target !== undefined && !isRunTargetInput(target)) {
    throw new Error(`Unsupported run target "${String(target)}".`);
  }
  if (target) return canonicalizeRunTargetKind(target);
  return platform === 'roku' ? 'device' : 'web';
}

async function resolveRunDevice(
  options: RunHosannaOptions,
  device: string | undefined,
  type: 'roku',
): Promise<Device> {
  const runOptions: DeviceRunCommandOptions = {
    cwd: options.cwd,
    type,
    device,
    env: options.env,
  };
  if (options.resolveDevice) {
    return options.resolveDevice(runOptions);
  }
  const registry = createDefaultDriverRegistry();
  return registry.resolveDevice({
    type,
    cwd: options.cwd,
    device,
    env: options.env,
    isTTY: false,
  });
}

async function confirmReplacement(options: RunHosannaOptions, message: string): Promise<boolean> {
  if (options.replace) return true;
  const hint = ' Re-run with --replace to restart/replace it, or --reuse to keep the existing session.';
  if (options.nonInteractive) {
    throw new Error(`${message}${hint}`);
  }
  if (options.confirmReplace) {
    return options.confirmReplace(message);
  }
  if (!process.stdin.isTTY) {
    throw new Error(`${message}${hint}`);
  }
  return promptForConfirmation(`${message} Replace it? [y/N] `);
}

function promptForConfirmation(question: string): Promise<boolean> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, answer => {
      rl.close();
      resolve(/^y(?:es)?$/i.test(answer.trim()));
    });
  });
}

function inferAppName(cwd: string): string {
  try {
    const pkgPath = path.join(cwd, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: unknown };
      if (typeof parsed.name === 'string' && parsed.name.trim()) return parsed.name.trim();
    }
  } catch {
    // Fall through to directory name.
  }
  return path.basename(path.resolve(cwd));
}

function envString(env: NodeJS.ProcessEnv | Record<string, string | undefined> | undefined, key: string): string | undefined {
  const value = env?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function restoreEnv(key: string, previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = previous;
  }
}
