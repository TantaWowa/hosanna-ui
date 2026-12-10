import { isIP } from 'net';
import { loadRunConfig } from './run-config.js';
import { collectRunTargets, formatRunTargetsText } from './targets.js';
import type { RunTarget } from './types.js';
import { createInstalledRokuLaunchUrls, runInstalledRokuLaunch, type InstalledRokuLaunchUrls } from './installed-roku-launch.js';

export const INSTALLED_LAUNCH_PLATFORMS = ['roku'] as const;
export type InstalledLaunchPlatform = typeof INSTALLED_LAUNCH_PLATFORMS[number];

export interface InstalledLaunchOptions {
  cwd: string;
  platform: InstalledLaunchPlatform;
  app?: string;
  appId?: string;
  launchArgs?: Record<string, string>;
  launchEnv?: Record<string, string>;
  device?: string;
  target?: 'device';
  env?: NodeJS.ProcessEnv;
  loadConfig?: typeof loadRunConfig;
  collectTargets?: typeof collectRunTargets;
}

interface InstalledLaunchIdentity {
  cwd: string;
  app?: string;
  appId: string;
  target: 'device';
  deviceId: string;
  deviceName: string;
}

export type InstalledLaunchPlan = InstalledLaunchIdentity & { platform: 'roku'; urls: InstalledRokuLaunchUrls };

/** Resolve an installed app without invoking the build planner or preparing project output. */
export async function createInstalledLaunchPlan(options: InstalledLaunchOptions): Promise<InstalledLaunchPlan> {
  if (!INSTALLED_LAUNCH_PLATFORMS.includes(options.platform)) throw new Error(`Unsupported installed-app platform: ${options.platform}`);
  const env = options.env ?? process.env;
  const config = (options.loadConfig ?? loadRunConfig)({ cwd: options.cwd });
  const app = options.app ?? env.HOSANNA_RUN_APP ?? config.defaults?.app;
  const appConfig = app ? config.apps?.[app] : undefined;
  if (app && !appConfig) throw new Error(`Unknown app "${app}" in .hosanna-tools/run.json.`);
  const defaults = { ...config.defaults?.platforms?.[options.platform], ...appConfig?.platforms?.[options.platform] };
  const target = options.target ?? 'device';
  if (target !== 'device') throw new Error('Installed Roku launches require --target device.');
  if (Object.keys(options.launchEnv ?? {}).length) throw new Error('Roku launches accept --launch-arg, not process environment variables.');
  const appId = options.appId ?? defaults.appId;
  if (!appId) {
    throw new Error('Specify the installed channel ID with --app-id, or set platforms.roku.appId for this app in .hosanna-tools/run.json. Use dev for the sideloaded channel.');
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(appId)) throw new Error(`Invalid installed app ID: ${appId}`);
  const selector = options.device ?? defaults.device ?? (options.platform === 'roku' ? env.ROKU_IP : undefined);
  let device: RunTarget;
  if (options.platform === 'roku' && selector && isIP(selector)) {
    device = { platform: 'roku', target: 'device', id: selector, name: selector, formFactor: 'tv', source: 'env' };
  } else {
    const targets = await (options.collectTargets ?? collectRunTargets)({ cwd: options.cwd, platform: options.platform, target, env });
    device = selectInstalledTarget(targets, selector);
  }
  if (device.online === false) {
    throw new Error(`Device "${device.name}" is not running or reachable. Start/connect it first, then retry hst launch.`);
  }
  const identity: InstalledLaunchIdentity = {
    cwd: options.cwd, app, appId, target, deviceId: device.id, deviceName: device.name,
  };
  return { ...identity, platform: 'roku', urls: createInstalledRokuLaunchUrls({ deviceIp: device.id, appId, launchArgs: options.launchArgs }) };
}

/** Split only the first equals sign; values are opaque application-owned strings. */
export function parseInstalledLaunchValues(values: string[] = [], option = '--launch-arg'): Record<string, string> {
  return Object.fromEntries(values.map(value => {
    const equals = value.indexOf('=');
    if (equals < 1 || value.includes('\0')) throw new Error(`${option} requires KEY=value with a nonempty key and no NUL characters.`);
    const key = value.slice(0, equals);
    if (option === '--launch-env' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Invalid environment variable name: ${key}`);
    }
    return [key, value.slice(equals + 1)];
  }));
}

function selectInstalledTarget(targets: RunTarget[], selector?: string): RunTarget {
  const needle = selector?.trim().toLowerCase();
  let matches: RunTarget[];
  if (needle) {
    const values = (target: RunTarget): string[] => {
      const raw = target.raw && typeof target.raw === 'object' ? target.raw as Record<string, unknown> : {};
      return [target.id, target.name, raw.controlId, raw.serial]
        .filter((value): value is string => typeof value === 'string').map(value => value.toLowerCase());
    };
    const exact = targets.filter(target => values(target).includes(needle));
    matches = exact.length ? exact : targets.filter(target => values(target).some(value => value.includes(needle)));
  } else {
    const preferred = targets.filter(target => target.isPreferred || target.isDefault);
    matches = preferred.length ? preferred : targets.filter(target => target.online !== false && target.state !== 'Shutdown');
  }
  if (matches.length !== 1) {
    throw new Error(`${matches.length ? 'Multiple devices match' : 'No device matches'}${selector ? ` "${selector}"` : ''}. Specify --device with an exact name or ID.\n${formatRunTargetsText(targets)}`);
  }
  return matches[0];
}

export interface ExecuteInstalledLaunchOptions {
  launchRoku?: typeof runInstalledRokuLaunch;
}

export async function executeInstalledLaunch(plan: InstalledLaunchPlan, options: ExecuteInstalledLaunchOptions = {}): Promise<void> {
  if (plan.platform !== 'roku') throw new Error('Hosanna launches only Roku or Roku emulated in web.');
  await (options.launchRoku ?? runInstalledRokuLaunch)(plan.urls);
}
