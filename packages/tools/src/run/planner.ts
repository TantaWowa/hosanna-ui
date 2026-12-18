import fs from 'fs';
import { resolveCompilerCommand } from '../updater/compiler-project.js';
import path from 'path';
import { loadRunConfig, type RunAppDefaults, type RunConfig, type RunPlatformDefaults } from './run-config.js';
import type { RunPlatform, RunTargetInput } from './types.js';
import { canonicalizeRunPlatform, resolveRokuWebPreset } from './types.js';
import type { AppConfigCompilerSettings } from '../lib/app-config-compiler.js';

export type PublicRunTargetKind = 'emulator' | 'device';
export type BuildConfigPlatform = 'web' | 'roku';
export type RunPlanFormat = 'text' | 'json';

export interface StructuredRunCommand {
  command: string;
  args: string[];
}

export interface RunPlanFlags {
  platform?: string;
  env?: string;
  app?: string;
  target?: string;
  device?: string;
  profile?: string;
  appConfig?: string;
  noBuild?: boolean;
  buildOnly?: boolean;
  noLogs?: boolean;
  logs?: boolean;
  sourceRoot?: string;
  outputRoot?: string;
  appPackage?: string;
  files?: string[];
  deployTimeoutMs?: number;
  hsconfig?: string;
  config?: string;
  hscProject?: string;
  vitePort?: number;
  webAppPort?: number;
  deviceAppPort?: number;
  extensionPort?: number;
  managementPort?: number;
  appName?: string;
  replace?: boolean;
  nonInteractive?: boolean;
  dryRun?: boolean;
  format?: RunPlanFormat;
  explain?: boolean;
  allowProfileInProd?: boolean;
  passthroughArgs?: string[];
  shapeDelivery?: AppConfigCompilerSettings['shapeDelivery'];
  fontDelivery?: AppConfigCompilerSettings['fontDelivery'];
  bundleRevision?: string;
  rebuildAppConfig?: boolean;
  buildCmd?: string;
  viteConfig?: string;
  appId?: string;
}

export interface CreateRunPlanInput {
  cwd: string;
  argv?: string[];
  flags?: RunPlanFlags;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  loadConfig?: (options: { cwd: string }) => RunConfig;
}

export interface RunPlanResolved {
  artwork?: string | null;
  displayName?: string | null;
  appKey: string | null;
  platform: RunPlatform;
  buildConfigPlatform: BuildConfigPlatform;
  env: string;
  target: PublicRunTargetKind;
  profile: string | null;
  deviceSelector: string | null;
  appName: string;
  appConfig: string | null;
  vitePort: number;
  webAppPort: number;
  deviceAppPort: number;
  extensionPort: number;
  managementPort: number;
  sourceRoot: string | null;
  appPackage: string | null;
  files: string[];
  deployTimeoutMs: number | null;
  hsconfig: string | null;
  hscProject: string | null;
  noBuild: boolean;
  buildOnly: boolean;
  noLogs: boolean;
  logs: boolean;
  replace: boolean;
  nonInteractive: boolean;
  passthroughArgs: string[];
  appConfigCompiler: AppConfigCompilerSettings | null;
  buildCommand: StructuredRunCommand | null;
  viteConfig: string | null;
  appId: string | null;
  isolation?: RunPlanIsolation;
}

export interface RunPlanIsolation {
  outputRoot: string;
  buildConfig: string;
  appConfigGeneratedDir: string;
  appConfigBundleOutputDir: string;
  appConfigStageLedgerDir: string;
  compilerOutDir?: string;
  sourceRoot?: string;
  webAssetsRoot?: string;
  webOutDir?: string;
  webCacheDir?: string;
}

export interface RunPlanAction {
  type: string;
  label?: string;
  command?: string;
  args?: string[];
  options?: Record<string, unknown>;
}

export interface RunPlan {
  schemaVersion: 1;
  cwd: string;
  inputs: {
    argv: string[];
    flags?: Record<string, unknown>;
  };
  resolved: RunPlanResolved;
  sources: Record<string, string>;
  actions: RunPlanAction[];
  shellPreview: string[];
}

type Env = NodeJS.ProcessEnv | Record<string, string | undefined>;

const RUN_CONFIG_SOURCE = '.hosanna-tools/run.json';
const BUILD_CONFIG_OUT = 'assets/meta/build-config.json';
const ROKU_RUNTIME_CLEAN_PATHS = [
  'platforms/roku/src/assets/meta/*flags*.json',
];
const DEFAULT_ROKU_SOURCE_ROOT = 'platforms/roku/src';
const ROKU_RUNTIME_BUILD_CONFIG_PATH = 'assets/meta/build-config.json';

export function createRunPlan(input: CreateRunPlanInput): RunPlan {
  const cwd = path.resolve(input.cwd);
  const argv = input.argv ?? [];
  const flags = input.flags ?? {};
  const env = input.env ?? process.env;
  const config = (input.loadConfig ?? loadRunConfig)({ cwd });
  const hasProjectConfig = fs.existsSync(path.join(cwd, RUN_CONFIG_SOURCE));
  const configSource = hasProjectConfig ? RUN_CONFIG_SOURCE : 'run config';

  const sources: Record<string, string> = {};
  const platform = resolvePlatform({ argv, flags, env, sources });
  const appContext = resolveAppContext({ flags, env, config, sources, configSource });
  const appSource = appContext.appKey ? `${configSource} apps.${appContext.appKey}` : configSource;
  const globalPlatformDefaults: RunPlatformDefaults = platformDefaultsFor(config.defaults?.platforms, platform);
  const appPlatformDefaults: RunPlatformDefaults = platformDefaultsFor(appContext.defaults?.platforms, platform);
  const platformDefaults: RunPlatformDefaults = { ...globalPlatformDefaults, ...appPlatformDefaults };
  const isolation = resolveBuildIsolation({
    cwd,
    platform,
    flagValue: flags.outputRoot,
    configValue: platformDefaults.outputRoot,
    configSource: platformDefaultsSource('outputRoot', appPlatformDefaults, appSource, configSource),
    buildOnly: Boolean(flags.buildOnly),
    sources,
  });
  const runEnv = resolveRunEnv({ argv, flags, env, config, appDefaults: appContext.defaults, sources, configSource, appSource });
  const target = resolveTarget({ argv, flags, env, platform, platformDefaults, platformDefaultsSource: platformDefaultsSource('target', appPlatformDefaults, appSource, configSource), sources });
  const profile = resolveProfile({ flags, env, config, appDefaults: appContext.defaults, globalPlatformDefaults, appPlatformDefaults, sources, configSource, appSource });
  if (runEnv === 'prod' && profile && !flags.allowProfileInProd) {
    throw new Error(`Refusing to apply profile "${profile}" to prod without --allow-profile-in-prod`);
  }

  const deviceSelector = resolveDeviceSelector({ argv, flags, env, platform, target, platformDefaults, platformDefaultsSource: platformDefaultsSource('device', appPlatformDefaults, appSource, configSource), sources });
  if (target === 'emulator') resolveRokuWebPreset(deviceSelector);
  assertNonInteractiveSelector({ platform, target, deviceSelector, buildOnly: Boolean(flags.buildOnly), nonInteractive: Boolean(flags.nonInteractive) });
  const appName = resolveAppName({ cwd, flags, config, appDefaults: appContext.defaults, sources, configSource, appSource });
  const vitePortConfig = selectVitePortConfig({ config, appDefaults: appContext.defaults, globalPlatformDefaults, appPlatformDefaults, configSource, appSource });
  const vitePort = resolvePort({
    flagValue: flags.vitePort,
    flagName: 'vitePort',
    env,
    envNames: ['HS_VITE_PORT', 'HOSANNA_VITE_PORT'],
    configValue: vitePortConfig.value,
    configSource: vitePortConfig.source,
    builtin: 5173,
    sourceKey: 'vitePort',
    sources,
  });
  const webAppPort = resolvePort({ flagValue: flags.webAppPort, flagName: 'webAppPort', env, envNames: [], builtin: 59151, sourceKey: 'webAppPort', sources });
  const deviceAppPort = resolvePort({ flagValue: flags.deviceAppPort, flagName: 'deviceAppPort', env, envNames: [], builtin: 59152, sourceKey: 'deviceAppPort', sources });
  const extensionPort = resolvePort({ flagValue: flags.extensionPort, flagName: 'extensionPort', env, envNames: [], builtin: 59153, sourceKey: 'extensionPort', sources });
  const managementPort = resolvePort({ flagValue: flags.managementPort, flagName: 'managementPort', env, envNames: [], builtin: 59150, sourceKey: 'managementPort', sources });
  const sourceRoot = isolation?.sourceRoot ?? resolveString({
      flagValue: flags.sourceRoot,
      flagName: 'source-root',
      configValue: platformDefaults.sourceRoot,
      configSource: platformDefaultsSource('sourceRoot', appPlatformDefaults, appSource, configSource),
      builtin: platform === 'roku' ? 'platforms/roku/src' : undefined,
      sourceKey: 'sourceRoot',
      sources,
    });
  if (isolation?.sourceRoot) sources.sourceRoot = 'derived from outputRoot';
  const appPackage = resolveString({
    flagValue: flags.appPackage,
    flagName: 'app-package',
    configValue: platformDefaults.appPackage,
    configSource: platformDefaultsSource('appPackage', appPlatformDefaults, appSource, configSource),
    sourceKey: 'appPackage',
    sources,
  });
  const files = resolveFiles(flags, platformDefaults, sources, platformDefaultsSource('files', appPlatformDefaults, appSource, configSource));
  const deployTimeoutMs = resolveOptionalNumberFlag(flags.deployTimeoutMs, 'deploy-timeout-ms', 'deployTimeoutMs', sources);
  const hsconfig = shouldResolveHsconfig(platform, target)
    ? resolveHsconfig(
      cwd,
      platform,
      runEnv,
      flags,
      platformDefaults,
      {
        hsconfig: platformDefaultsSource('hsconfig', appPlatformDefaults, appSource, configSource),
        hscProject: platformDefaultsSource('hscProject', appPlatformDefaults, appSource, configSource),
      },
      sources,
    )
    : null;
  const hscProject = platform === 'roku' ? hsconfig : null;
  const appConfig = resolveAppConfig({ flags, env, config, appDefaults: appContext.defaults, globalPlatformDefaults, appPlatformDefaults, sources, configSource, appSource });
  const passthroughArgs = resolvePassthroughArgs({ flags, config, appDefaults: appContext.defaults, globalPlatformDefaults, appPlatformDefaults, sources, configSource, appSource });
  const configuredAppConfigCompiler = resolveAppConfigCompilerSettings({
    config,
    appDefaults: appContext.defaults,
    globalPlatformDefaults,
    appPlatformDefaults,
    appConfig,
    runPlatform: platform,
    env: runEnv,
    flags,
    sources,
    configSource,
    appSource,
  });
  const appConfigCompiler = isolateAppConfigCompiler(configuredAppConfigCompiler, isolation);
  const buildCommand = resolveBuildCommand(flags.buildCmd, platformDefaults.buildCmd, sources);
  if (isolation && platform === 'browser' && buildCommand) {
    throw new Error('--output-root cannot be combined with --build-cmd; isolated browser builds use app-local Vite so all outputs remain planned.');
  }
  const viteConfig = resolveString({
    flagValue: flags.viteConfig,
    flagName: 'vite-config',
    configValue: platformDefaults.viteConfig,
    configSource: platformDefaultsSource('viteConfig', appPlatformDefaults, appSource, configSource),
    builtin: undefined,
    sourceKey: 'viteConfig',
    sources,
  });
  const appId = resolveString({
    flagValue: flags.appId,
    flagName: 'app-id',
    configValue: platformDefaults.appId,
    configSource: platformDefaultsSource('appId', appPlatformDefaults, appSource, configSource),
    sourceKey: 'appId',
    sources,
  });

  const resolved: RunPlanResolved = {
    artwork: appPlatformDefaults.artwork ?? appContext.defaults?.artwork ?? globalPlatformDefaults.artwork ?? config.defaults?.artwork ?? null,
    displayName: appPlatformDefaults.displayName ?? appContext.defaults?.displayName ?? globalPlatformDefaults.displayName ?? config.defaults?.displayName ?? null,
    appKey: appContext.appKey,
    platform,
    buildConfigPlatform: buildConfigPlatformFor(platform),
    env: runEnv,
    target,
    profile,
    deviceSelector,
    appName,
    appConfig: appConfig ?? null,
    vitePort,
    webAppPort,
    deviceAppPort,
    extensionPort,
    managementPort,
    sourceRoot: sourceRoot ?? null,
    appPackage: appPackage ?? null,
    files,
    deployTimeoutMs,
    hsconfig,
    hscProject,
    noBuild: Boolean(flags.noBuild),
    buildOnly: Boolean(flags.buildOnly),
    noLogs: Boolean(flags.noLogs),
    logs: Boolean(flags.logs),
    replace: Boolean(flags.replace),
    nonInteractive: Boolean(flags.nonInteractive),
    passthroughArgs,
    appConfigCompiler,
    buildCommand,
    viteConfig: viteConfig ?? null,
    appId: appId ?? null,
    ...(isolation ? { isolation } : {}),
  };

  if (resolved.artwork && resolved.platform === 'roku' && resolved.target !== 'emulator' && resolved.appPackage) {
    throw new Error('App artwork selection cannot rewrite --app-package. Remove --app-package and rebuild from source to package the selected launcher artwork.');
  }
  const actions = createActions(cwd, resolved, Boolean(flags.allowProfileInProd));
  if (resolved.artwork) {
    actions.unshift({ type: 'artwork:prepare', options: { app: resolved.appKey, manifest: resolved.artwork, platform: resolved.target === 'emulator' ? 'browser' : resolved.platform } });
  }
  return {
    schemaVersion: 1,
    cwd,
    inputs: {
      argv: [...argv],
      ...(Object.keys(redactFlags(flags)).length > 0 ? { flags: redactFlags(flags) } : {}),
    },
    resolved,
    sources,
    actions,
    shellPreview: actions.map(formatActionPreview),
  };
}

export function createBuildPlan(input: CreateRunPlanInput): RunPlan {
  return createRunPlan({
    ...input,
    flags: {
      ...(input.flags ?? {}),
      buildOnly: true,
    },
  });
}

function resolvePlatform(options: {
  argv: string[];
  flags: RunPlanFlags;
  env: Env;
  sources: Record<string, string>;
}): RunPlatform {
  const flagPlatform = normalizePlatform(options.flags.platform);
  if (flagPlatform) {
    options.sources.platform = 'flag --platform';
    return flagPlatform;
  }
  const argvPlatform = normalizePlatform(options.argv[0]);
  if (argvPlatform) {
    options.sources.platform = 'argv[0]';
    return argvPlatform;
  }
  for (const key of ['HOSANNA_RUN_PLATFORM', 'HS_PLATFORM']) {
    const platform = normalizePlatform(envString(options.env, key));
    if (platform) {
      options.sources.platform = `env.${key}`;
      return platform;
    }
  }
  options.sources.platform = 'builtin';
  return 'browser';
}

function resolveAppContext(options: {
  flags: RunPlanFlags;
  env: Env;
  config: RunConfig;
  sources: Record<string, string>;
  configSource: string;
}): { appKey: string | null; defaults?: RunAppDefaults } {
  const flagApp = normalizeString(options.flags.app);
  if (flagApp) {
    options.sources.appKey = 'flag --app';
    return selectAppDefaults(flagApp, options.config);
  }
  const envApp = normalizeString(envString(options.env, 'HOSANNA_RUN_APP'));
  if (envApp) {
    options.sources.appKey = 'env.HOSANNA_RUN_APP';
    return selectAppDefaults(envApp, options.config);
  }
  const configApp = normalizeString(options.config.defaults?.app);
  if (configApp) {
    options.sources.appKey = options.configSource;
    return selectAppDefaults(configApp, options.config);
  }
  options.sources.appKey = 'builtin';
  return { appKey: null };
}

function selectAppDefaults(appKey: string, config: RunConfig): { appKey: string; defaults?: RunAppDefaults } {
  const defaults = config.apps?.[appKey];
  if (!defaults) {
    const available = Object.keys(config.apps ?? {}).sort();
    const suffix = available.length > 0 ? ` Available apps: ${available.join(', ')}` : ' No apps are configured.';
    throw new Error(`Unknown run app "${appKey}".${suffix}`);
  }
  return { appKey, defaults };
}

function resolveRunEnv(options: {
  argv: string[];
  flags: RunPlanFlags;
  env: Env;
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): string {
  const flagEnv = normalizeString(options.flags.env);
  if (flagEnv) {
    options.sources.env = 'flag --env';
    return flagEnv;
  }
  const argvEnv = positionalTargetShorthand(options.argv) ? undefined : normalizeString(options.argv[1]);
  if (argvEnv) {
    options.sources.env = 'argv[1]';
    return argvEnv;
  }
  for (const key of ['HOSANNA_RUN_ENV', 'HS_ENV', 'HOSANNA_BUILD_ENV']) {
    const value = normalizeString(envString(options.env, key));
    if (value) {
      options.sources.env = `env.${key}`;
      return value;
    }
  }
  if (options.appDefaults?.env) {
    options.sources.env = options.appSource;
    return options.appDefaults.env;
  }
  if (options.config.defaults?.env) {
    options.sources.env = options.configSource;
    return options.config.defaults.env;
  }
  options.sources.env = 'builtin';
  return 'dev';
}

function resolveTarget(options: {
  argv: string[];
  flags: RunPlanFlags;
  env: Env;
  platform: RunPlatform;
  platformDefaults: RunPlatformDefaults;
  platformDefaultsSource: string;
  sources: Record<string, string>;
}): PublicRunTargetKind {
  const flagTarget = normalizePublicTarget(options.flags.target);
  if (flagTarget) {
    options.sources.target = 'flag --target';
    return flagTarget;
  }
  const argvShorthandTarget = positionalTargetShorthand(options.argv);
  if (argvShorthandTarget) {
    options.sources.target = 'argv[1]';
    return argvShorthandTarget;
  }
  const argvTarget = normalizePublicTarget(options.argv[2]);
  if (argvTarget) {
    options.sources.target = 'argv[2]';
    return argvTarget;
  }
  const runTarget = normalizePublicTarget(envString(options.env, 'HOSANNA_RUN_TARGET'));
  if (runTarget) {
    options.sources.target = 'env.HOSANNA_RUN_TARGET';
    return runTarget;
  }
  const hsTarget = normalizePublicTarget(envString(options.env, 'HS_TARGET'));
  if (hsTarget) {
    options.sources.target = 'env.HS_TARGET';
    return hsTarget;
  }
  const configTarget = internalTargetToPublic(options.platformDefaults.target);
  if (configTarget) {
    options.sources.target = options.platformDefaultsSource;
    return configTarget;
  }
  options.sources.target = 'builtin';
  return defaultTargetFor(options.platform);
}

function resolveProfile(options: {
  flags: RunPlanFlags;
  env: Env;
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  globalPlatformDefaults: RunPlatformDefaults;
  appPlatformDefaults: RunPlatformDefaults;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): string | null {
  const flagProfile = normalizeString(options.flags.profile);
  if (flagProfile) {
    options.sources.profile = 'flag --profile';
    return flagProfile;
  }
  const envProfile = normalizeString(envString(options.env, 'HS_BUILD_PROFILE'));
  if (envProfile) {
    options.sources.profile = 'env.HS_BUILD_PROFILE';
    return envProfile;
  }
  const configProfile = selectScopedStringDefault({ ...options, key: 'profile', sourceKey: 'profile' });
  if (configProfile) return configProfile;
  options.sources.profile = 'builtin';
  return null;
}

function resolveAppConfig(options: {
  flags: RunPlanFlags;
  env: Env;
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  globalPlatformDefaults: RunPlatformDefaults;
  appPlatformDefaults: RunPlatformDefaults;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): string | null {
  const flagAppConfig = normalizeString(options.flags.appConfig);
  if (flagAppConfig) {
    options.sources.appConfig = 'flag --app-config';
    return flagAppConfig;
  }
  const envAppConfig = normalizeString(envString(options.env, 'HS_APP_CONFIG'));
  if (envAppConfig) {
    options.sources.appConfig = 'env.HS_APP_CONFIG';
    return envAppConfig;
  }
  return selectScopedStringDefault({ ...options, key: 'appConfig', sourceKey: 'appConfig' });
}

function selectScopedStringDefault(options: {
  key: 'profile' | 'appConfig';
  sourceKey: string;
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  globalPlatformDefaults: RunPlatformDefaults;
  appPlatformDefaults: RunPlatformDefaults;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): string | null {
  const appPlatformValue = normalizeString(options.appPlatformDefaults[options.key]);
  if (appPlatformValue) {
    options.sources[options.sourceKey] = options.appSource;
    return appPlatformValue;
  }
  const appValue = normalizeString(options.appDefaults?.[options.key]);
  if (appValue) {
    options.sources[options.sourceKey] = options.appSource;
    return appValue;
  }
  const globalPlatformValue = normalizeString(options.globalPlatformDefaults[options.key]);
  if (globalPlatformValue) {
    options.sources[options.sourceKey] = options.configSource;
    return globalPlatformValue;
  }
  const globalValue = normalizeString(options.config.defaults?.[options.key]);
  if (globalValue) {
    options.sources[options.sourceKey] = options.configSource;
    return globalValue;
  }
  return null;
}

function resolvePassthroughArgs(options: {
  flags: RunPlanFlags;
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  globalPlatformDefaults: RunPlatformDefaults;
  appPlatformDefaults: RunPlatformDefaults;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): string[] {
  const passthroughArgs: string[] = [];
  const sourceNames: string[] = [];
  appendPassthroughArgs(passthroughArgs, sourceNames, options.config.defaults?.passthroughArgs, options.configSource);
  appendPassthroughArgs(passthroughArgs, sourceNames, options.globalPlatformDefaults.passthroughArgs, options.configSource);
  appendPassthroughArgs(passthroughArgs, sourceNames, options.appDefaults?.passthroughArgs, options.appSource);
  appendPassthroughArgs(passthroughArgs, sourceNames, options.appPlatformDefaults.passthroughArgs, options.appSource);
  appendPassthroughArgs(passthroughArgs, sourceNames, options.flags.passthroughArgs, 'flag --');
  if (sourceNames.length > 0) {
    options.sources.passthroughArgs = [...new Set(sourceNames)].join(', ');
  }
  return passthroughArgs;
}

function appendPassthroughArgs(target: string[], sourceNames: string[], values: string[] | undefined, sourceName: string): void {
  if (!values || values.length === 0) return;
  target.push(...values);
  sourceNames.push(sourceName);
}

function resolveDeviceSelector(options: {
  argv: string[];
  flags: RunPlanFlags;
  env: Env;
  platform: RunPlatform;
  target: PublicRunTargetKind;
  platformDefaults: RunPlatformDefaults;
  platformDefaultsSource: string;
  sources: Record<string, string>;
}): string | null {
  const flagDevice = normalizeString(options.flags.device);
  if (flagDevice) {
    options.sources.deviceSelector = 'flag --device';
    return flagDevice;
  }
  const argvDeviceIndex = positionalTargetShorthand(options.argv) ? 2 : 3;
  const argvDevice = normalizeString(options.argv[argvDeviceIndex]);
  if (argvDevice) {
    options.sources.deviceSelector = `argv[${argvDeviceIndex}]`;
    return argvDevice;
  }
  const envDevice = envDeviceSelector(options.env, options.platform, options.target);
  if (envDevice) {
    options.sources.deviceSelector = envDevice.source;
    return envDevice.value;
  }
  const hsTarget = normalizeString(envString(options.env, 'HS_TARGET'));
  if (hsTarget && !normalizePublicTarget(hsTarget)) {
    options.sources.deviceSelector = 'env.HS_TARGET';
    return hsTarget;
  }
  const defaultTarget = normalizePublicTarget(options.platformDefaults.target)
    ?? (options.platform === 'roku' ? 'device' : 'emulator');
  if (options.platformDefaults.device && options.target === defaultTarget) {
    options.sources.deviceSelector = options.platformDefaultsSource;
    return options.platformDefaults.device;
  }
  options.sources.deviceSelector = 'builtin';
  return null;
}

function envDeviceSelector(env: Env, platform: RunPlatform, target: PublicRunTargetKind): { value: string; source: string } | undefined {
  const ip = target === 'device' && platform === 'roku' ? normalizeString(envString(env, 'ROKU_IP')) : undefined;
  return ip ? { value: ip, source: 'env.ROKU_IP' } : undefined;
}

function assertNonInteractiveSelector(options: {
  platform: RunPlatform;
  target: PublicRunTargetKind;
  deviceSelector: string | null;
  buildOnly: boolean;
  nonInteractive: boolean;
}): void {
  if (!options.nonInteractive || options.buildOnly || options.target === 'emulator' || options.deviceSelector) {
    return;
  }
  throw new Error(`hst run ${options.platform} ${options.target} requires --device or a .hosanna-tools/run.json/env default when --non-interactive is set.`);
}

function resolveAppName(options: {
  cwd: string;
  flags: RunPlanFlags;
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): string {
  const flagAppName = normalizeString(options.flags.appName);
  if (flagAppName) {
    options.sources.appName = 'flag --appName';
    return flagAppName;
  }
  if (options.appDefaults?.appName) {
    options.sources.appName = options.appSource;
    return options.appDefaults.appName;
  }
  if (options.config.defaults?.appName) {
    options.sources.appName = options.configSource;
    return options.config.defaults.appName;
  }
  options.sources.appName = 'project convention';
  return inferAppName(options.cwd);
}

function resolvePort(options: {
  flagValue?: number;
  flagName: string;
  env: Env;
  envNames: string[];
  configValue?: number;
  configSource?: string;
  builtin: number;
  sourceKey: string;
  sources: Record<string, string>;
}): number {
  if (typeof options.flagValue === 'number' && Number.isFinite(options.flagValue)) {
    options.sources[options.sourceKey] = `flag --${options.flagName}`;
    return options.flagValue;
  }
  for (const key of options.envNames) {
    const value = envNumber(options.env, key);
    if (value !== undefined) {
      options.sources[options.sourceKey] = `env.${key}`;
      return value;
    }
  }
  if (typeof options.configValue === 'number' && Number.isFinite(options.configValue)) {
    options.sources[options.sourceKey] = options.configSource ?? 'run config';
    return options.configValue;
  }
  options.sources[options.sourceKey] = 'builtin';
  return options.builtin;
}

function resolveOptionalNumberFlag(
  flagValue: number | undefined,
  flagName: string,
  sourceKey: string,
  sources: Record<string, string>
): number | null {
  if (flagValue === undefined) return null;
  if (!Number.isFinite(flagValue) || flagValue <= 0) {
    throw new Error(`--${flagName} must be a positive number.`);
  }
  sources[sourceKey] = `flag --${flagName}`;
  return flagValue;
}

function selectVitePortConfig(options: {
  config: RunConfig;
  appDefaults?: RunAppDefaults;
  globalPlatformDefaults: RunPlatformDefaults;
  appPlatformDefaults: RunPlatformDefaults;
  configSource: string;
  appSource: string;
}): { value?: number; source?: string } {
  if (typeof options.appPlatformDefaults.vitePort === 'number' && Number.isFinite(options.appPlatformDefaults.vitePort)) {
    return { value: options.appPlatformDefaults.vitePort, source: options.appSource };
  }
  if (typeof options.appDefaults?.vitePort === 'number' && Number.isFinite(options.appDefaults.vitePort)) {
    return { value: options.appDefaults.vitePort, source: options.appSource };
  }
  if (typeof options.globalPlatformDefaults.vitePort === 'number' && Number.isFinite(options.globalPlatformDefaults.vitePort)) {
    return { value: options.globalPlatformDefaults.vitePort, source: options.configSource };
  }
  if (typeof options.config.defaults?.vitePort === 'number' && Number.isFinite(options.config.defaults.vitePort)) {
    return { value: options.config.defaults.vitePort, source: options.configSource };
  }
  return {};
}

function platformDefaultsSource(
  key: keyof RunPlatformDefaults,
  appPlatformDefaults: RunPlatformDefaults,
  appSource: string,
  configSource: string
): string {
  const value = appPlatformDefaults[key];
  if (Array.isArray(value)) {
    return value.length > 0 ? appSource : configSource;
  }
  return value !== undefined ? appSource : configSource;
}

function platformDefaultsFor(
  platforms: Partial<Record<RunPlatform, RunPlatformDefaults>> | undefined,
  platform: RunPlatform,
): RunPlatformDefaults {
  if (!platforms) return {};
  if (platform === 'browser') {
    return platforms.browser ?? (platforms as Record<string, RunPlatformDefaults | undefined>).web ?? {};
  }
  return platforms[platform] ?? {};
}

function resolveBuildCommand(
  flagValue: string | undefined,
  configValue: string | undefined,
  sources: Record<string, string>,
): StructuredRunCommand | null {
  const value = normalizeString(flagValue) ?? normalizeString(configValue);
  if (!value) {
    sources.buildCommand = 'builtin';
    return null;
  }
  sources.buildCommand = flagValue ? 'flag --build-cmd' : 'run config';
  const tokens = splitCommandLine(value);
  if (tokens.length === 0) throw new Error('--build-cmd must contain an executable.');
  return { command: tokens[0]!, args: tokens.slice(1) };
}

function resolveBuildIsolation(options: {
  cwd: string;
  platform: RunPlatform;
  flagValue: string | undefined;
  configValue: string | undefined;
  configSource: string;
  buildOnly: boolean;
  sources: Record<string, string>;
}): RunPlanIsolation | undefined {
  const raw = normalizeString(options.flagValue) ?? normalizeString(options.configValue);
  if (!raw) return undefined;
  if (!options.buildOnly) {
    throw new Error('--output-root is only supported by hst build.');
  }
  if (options.platform !== 'browser' && options.platform !== 'roku') {
    throw new Error(`--output-root currently supports browser and roku builds, not ${options.platform}.`);
  }
  const normalizedInput = raw.replace(/\\/g, '/');
  if (path.isAbsolute(raw) || normalizedInput.split('/').includes('..')) {
    throw new Error(`--output-root must be a safe project-relative directory: ${raw}`);
  }
  const absolute = path.resolve(options.cwd, raw);
  const relative = path.relative(options.cwd, absolute);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`--output-root must be a safe project-relative directory: ${raw}`);
  }
  const outputRoot = relative.split(path.sep).join('/');
  options.sources.outputRoot = options.flagValue ? 'flag --output-root' : options.configSource;
  const base = {
    outputRoot,
    appConfigGeneratedDir: path.posix.join(outputRoot, 'app-config/generated'),
    appConfigBundleOutputDir: path.posix.join(outputRoot, 'asset-bundles'),
    appConfigStageLedgerDir: path.posix.join(outputRoot, 'app-config/staging'),
  };
  if (options.platform === 'browser') {
    const webAssetsRoot = path.posix.join(outputRoot, 'web-input/assets');
    return {
      ...base,
      buildConfig: path.posix.join(webAssetsRoot, 'meta/build-config.json'),
      webAssetsRoot,
      webOutDir: path.posix.join(outputRoot, 'web-dist'),
      webCacheDir: path.posix.join(outputRoot, 'vite-cache'),
    };
  }
  const sourceRoot = path.posix.join(outputRoot, 'roku/src');
  return {
    ...base,
    buildConfig: path.posix.join(outputRoot, 'build-config/assets/meta/build-config.json'),
    compilerOutDir: path.posix.join(sourceRoot, 'components'),
    sourceRoot,
  };
}

function isolateAppConfigCompiler(
  settings: AppConfigCompilerSettings | null,
  isolation: RunPlanIsolation | undefined,
): AppConfigCompilerSettings | null {
  if (!settings || !isolation) return settings;
  return {
    ...settings,
    out: undefined,
    generatedDir: isolation.appConfigGeneratedDir,
    bundleOutputDir: isolation.appConfigBundleOutputDir,
  };
}

export function splitCommandLine(value: string): string[] {
  const result: string[] = [];
  let token = '';
  let quote: 'single' | 'double' | undefined;
  let escaping = false;
  const commit = (): void => {
    if (!token) return;
    result.push(token);
    token = '';
  };
  for (const character of value.trim()) {
    if (escaping) {
      token += character;
      escaping = false;
      continue;
    }
    if (character === '\\' && quote !== 'single') {
      escaping = true;
      continue;
    }
    if (character === "'" && quote !== 'double') {
      quote = quote === 'single' ? undefined : 'single';
      continue;
    }
    if (character === '"' && quote !== 'single') {
      quote = quote === 'double' ? undefined : 'double';
      continue;
    }
    if (/\s/.test(character) && !quote) {
      commit();
      continue;
    }
    token += character;
  }
  if (escaping || quote) throw new Error(`Invalid --build-cmd quoting: ${value}`);
  commit();
  return result;
}

function resolveString(options: {
  flagValue?: string;
  flagName: string;
  configValue?: string;
  configSource?: string;
  builtin?: string;
  sourceKey: string;
  sources: Record<string, string>;
}): string | undefined {
  const flagValue = normalizeString(options.flagValue);
  if (flagValue) {
    options.sources[options.sourceKey] = `flag --${options.flagName}`;
    return flagValue;
  }
  if (options.configValue) {
    options.sources[options.sourceKey] = options.configSource ?? 'run config';
    return options.configValue;
  }
  if (options.builtin) {
    options.sources[options.sourceKey] = 'builtin';
    return options.builtin;
  }
  options.sources[options.sourceKey] = 'builtin';
  return undefined;
}

function resolveFiles(flags: RunPlanFlags, platformDefaults: RunPlatformDefaults, sources: Record<string, string>, configSource: string): string[] {
  if (flags.files && flags.files.length > 0) {
    sources.files = 'flag --files';
    return flags.files;
  }
  if (platformDefaults.files && platformDefaults.files.length > 0) {
    sources.files = configSource;
    return platformDefaults.files;
  }
  sources.files = 'builtin';
  return [];
}

function shouldResolveHsconfig(platform: RunPlatform, _target: PublicRunTargetKind): boolean { return platform === 'roku'; }

function resolveHsconfig(
  cwd: string,
  platform: RunPlatform,
  env: string,
  flags: RunPlanFlags,
  platformDefaults: RunPlatformDefaults,
  platformDefaultsSourceName: { hsconfig: string; hscProject: string },
  sources: Record<string, string>
): string | null {
  const explicitHsconfig = normalizeString(flags.hsconfig);
  if (explicitHsconfig) {
    sources.hsconfig = 'flag --hsconfig';
    if (platform === 'roku') sources.hscProject = 'flag --hsconfig';
    return explicitHsconfig;
  }
  const explicitHscProject = normalizeString(flags.hscProject);
  if (explicitHscProject) {
    sources.hsconfig = 'flag --hsc-project';
    sources.hscProject = 'flag --hsc-project';
    return explicitHscProject;
  }
  const explicitConfig = normalizeString(flags.config);
  if (explicitConfig) {
    sources.hsconfig = 'flag --config';
    sources.hscProject = 'flag --config';
    return explicitConfig;
  }
  if (platformDefaults.hsconfig) {
    sources.hsconfig = platformDefaultsSourceName.hsconfig;
    if (platform === 'roku') sources.hscProject = platformDefaultsSourceName.hsconfig;
    return platformDefaults.hsconfig;
  }
  if (platformDefaults.hscProject) {
    sources.hsconfig = platformDefaultsSourceName.hscProject;
    if (platform === 'roku') sources.hscProject = platformDefaultsSourceName.hscProject;
    return platformDefaults.hscProject;
  }

  for (const candidate of hsconfigConventionCandidates(platform, env)) {
    if (fs.existsSync(path.join(cwd, candidate))) {
      sources.hsconfig = 'project convention';
      if (platform === 'roku') sources.hscProject = 'project convention';
      return candidate;
    }
  }

  if (platform === 'roku') {
    const fallback = `platforms/hsconfig-roku.${env}.json`;
    sources.hsconfig = 'project convention';
    sources.hscProject = 'project convention';
    return fallback;
  }
  return null;
}

function hsconfigConventionCandidates(platform: RunPlatform, env: string): string[] {
  const candidates = [
    `platforms/hsconfig-${platform}.${env}.json`,
    `platforms/hsconfig-${platform}.json`,
  ];
  return candidates;
}

function resolveAppConfigCompilerSettings(options: {
  config: RunConfig;
  appDefaults: RunAppDefaults | undefined;
  globalPlatformDefaults: RunPlatformDefaults;
  appPlatformDefaults: RunPlatformDefaults;
  appConfig: string | undefined;
  runPlatform: RunPlatform;
  env: string;
  flags: RunPlanFlags;
  sources: Record<string, string>;
  configSource: string;
  appSource: string;
}): AppConfigCompilerSettings | null {
  const globalEnvironment = options.config.defaults?.environments?.[options.env];
  const appEnvironment = options.appDefaults?.environments?.[options.env];
  const cliOverrides: AppConfigCompilerSettings = {
    ...(options.flags.shapeDelivery !== undefined ? { shapeDelivery: options.flags.shapeDelivery } : {}),
    ...(options.flags.fontDelivery !== undefined ? { fontDelivery: options.flags.fontDelivery } : {}),
    ...(options.flags.bundleRevision !== undefined ? { bundleRevision: options.flags.bundleRevision } : {}),
    ...(options.flags.rebuildAppConfig !== undefined ? { rebuild: options.flags.rebuildAppConfig } : {}),
  };
  const layers = [
    options.config.defaults?.appConfigCompiler,
    options.appDefaults?.appConfigCompiler,
    globalEnvironment?.appConfigCompiler,
    appEnvironment?.appConfigCompiler,
    options.globalPlatformDefaults.appConfigCompiler,
    options.appPlatformDefaults.appConfigCompiler,
    globalEnvironment?.platforms?.[options.runPlatform]?.appConfigCompiler,
    appEnvironment?.platforms?.[options.runPlatform]?.appConfigCompiler,
    Object.keys(cliOverrides).length > 0 ? cliOverrides : undefined,
  ].filter((value): value is AppConfigCompilerSettings => value !== undefined);
  if (layers.length === 0) return null;
  const merged = Object.assign({}, ...layers) as AppConfigCompilerSettings;
  if (merged.enabled !== true) return null;
  const source = options.appPlatformDefaults.appConfigCompiler || options.appDefaults?.appConfigCompiler
    ? options.appSource
    : options.configSource;
  options.sources.appConfigCompiler = source;
  return {
    ...merged,
    platform: merged.platform ?? options.runPlatform,
    ...(!merged.input && !merged.expression && options.appConfig ? { input: options.appConfig } : {}),
  };
}

// A generated hosted screen can opt into HSC's await scheduler. Do not
// apply other options from the standalone anchor manifest to a Hosanna app.
function solidAwaitArgs(cwd: string): string[] {
  const file = path.join(cwd, 'src-generated/solid/solid-project.json');
  if (!fs.existsSync(file)) return [];
  try {
    const screen = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (screen?.generatedBy === 'hst generate:all' && screen.transpileOptions?.enableAsyncAwait === true) {
      return ['--transpileOptions', 'enableAsyncAwait:true'];
    }
  } catch {
    // An unrecognized file is not a generated screen manifest.
  }
  return [];
}

function createActions(cwd: string, resolved: RunPlanResolved, allowProfileInProd: boolean): RunPlanAction[] {
  if (resolved.isolation) {
    return createIsolatedBuildActions(cwd, resolved, allowProfileInProd);
  }
  const actions: RunPlanAction[] = [];
  if (!resolved.noBuild || resolved.target === 'emulator') {
    actions.push(buildConfigAction(resolved, allowProfileInProd));
    if (resolved.appConfigCompiler?.enabled === true) {
      actions.push(appConfigCompilerAction(resolved));
    }
  }

  if (resolved.target === 'emulator') {
    if (resolved.buildOnly) {
      return actions;
    }
    actions.push({
      type: 'dev:start',
      command: resolved.buildCommand?.command ?? 'hst',
      args: resolved.buildCommand?.args ?? [
        'dev:start',
        '--vitePort', String(resolved.vitePort),
        '--appName', resolved.appName,
        ...(resolved.viteConfig ? ['--vite-config', resolved.viteConfig] : []),
      ],
      options: {
        vitePort: resolved.vitePort,
        appName: resolved.appName,
        viteConfig: resolved.viteConfig,
        devCommand: resolved.buildCommand,
      },
    });
    if (!resolved.buildOnly) {
      actions.push({
        type: 'open-url',
        options: { url: createBrowserUrl(resolved) },
      });
    }
    return actions;
  }

  if (resolved.platform === 'roku' && resolved.target === 'device') {
    if (!resolved.noBuild) {
      actions.unshift({ type: 'clean-runtime', options: { paths: rokuRuntimeCleanPaths(resolved) } });
      actions.push({ type: 'compiler:install', command: 'hst', args: ['compiler:install'] });
      actions.push({
        type: 'hsc',
        command: resolveCompilerCommand(cwd),
        args: ['--project', resolved.hscProject ?? 'platforms/hsconfig-roku.json', ...solidAwaitArgs(cwd)],
      });
      if (resolved.appConfigCompiler?.enabled === true) {
        actions.push({
          type: 'app-config:stage-package',
          options: { destination: resolved.sourceRoot ?? DEFAULT_ROKU_SOURCE_ROOT },
        });
      }
      if (!resolved.appPackage) {
        actions.push(rokuBuildConfigStageAction(resolved));
      }
    }
    if (resolved.buildOnly) {
      return actions;
    }
    actions.push({ type: 'resolve-roku-device', options: { selector: resolved.deviceSelector } });
    actions.push({
      type: 'roku:run',
      command: 'hst',
      args: [
        'roku:run',
        ...(resolved.appPackage ? ['--app-package', resolved.appPackage] : ['--source-root', resolved.sourceRoot ?? 'platforms/roku/src']),
        ...(resolved.files.length > 0 ? ['--files', ...resolved.files] : []),
        ...(resolved.deployTimeoutMs !== null ? ['--deploy-timeout-ms', String(resolved.deployTimeoutMs)] : []),
        ...(resolved.noLogs ? [] : ['--log-output']),
      ],
      options: {
        sourceRoot: resolved.sourceRoot,
        appPackage: resolved.appPackage,
        files: resolved.files,
        deployTimeoutMs: resolved.deployTimeoutMs,
        logOutput: !resolved.noLogs,
      },
    });
    return actions;
  }

  throw new Error('Hosanna launches only Roku or Roku emulated in web.');
}

function createIsolatedBuildActions(
  cwd: string,
  resolved: RunPlanResolved,
  allowProfileInProd: boolean,
): RunPlanAction[] {
  const isolation = resolved.isolation;
  if (!isolation) return [];
  const actions: RunPlanAction[] = [{
    type: 'clean-output-root',
    options: { path: isolation.outputRoot },
  }];
  if (resolved.platform === 'browser') {
    actions.push({
      type: 'web:stage-assets',
      options: { source: 'assets', destination: isolation.webAssetsRoot },
    });
  }
  actions.push(buildConfigAction(resolved, allowProfileInProd));
  if (resolved.appConfigCompiler?.enabled === true) {
    actions.push(appConfigCompilerAction(resolved));
  }
  if (resolved.platform === 'browser') {
    actions.push({
      type: 'web:bundle',
      command: resolved.buildCommand?.command,
      args: resolved.buildCommand?.args,
      options: {
        assetsRoot: isolation.webAssetsRoot,
        outDir: isolation.webOutDir,
        cacheDir: isolation.webCacheDir,
        viteConfig: resolved.viteConfig,
        buildCommand: resolved.buildCommand,
      },
    });
    return actions;
  }
  actions.push({ type: 'compiler:install', command: 'hst', args: ['compiler:install'] });
  actions.push({
    type: 'roku:stage-shell',
    options: {
      source: DEFAULT_ROKU_SOURCE_ROOT,
      destination: isolation.sourceRoot,
    },
  });
  actions.push({
    type: 'hsc',
    command: resolveCompilerCommand(cwd),
    args: [
      '--project', resolved.hscProject ?? 'platforms/hsconfig-roku.json',
      '--outDir', isolation.compilerOutDir ?? '',
      ...solidAwaitArgs(cwd),
    ],
    options: { outDir: isolation.compilerOutDir },
  });
  if (resolved.appConfigCompiler?.enabled === true) {
    actions.push({
      type: 'app-config:stage-package',
      options: {
        destination: isolation.sourceRoot,
        ledgerDir: isolation.appConfigStageLedgerDir,
      },
    });
  }
  actions.push(rokuBuildConfigStageAction(resolved));
  return actions;
}

function appConfigCompilerAction(resolved: RunPlanResolved): RunPlanAction {
  const settings = resolved.appConfigCompiler ?? {};
  return {
    type: 'app-config:compile',
    command: 'hst',
    args: [
      'app-config:compile',
      ...(settings.input ? ['--input', settings.input] : []),
      ...(settings.expression ? ['--expression', settings.expression] : []),
      '--platform', settings.platform ?? resolved.buildConfigPlatform,
      ...(settings.out ? ['--out', settings.out] : []),
      ...(settings.generatedDir ? ['--generated-dir', settings.generatedDir] : []),
      '--shape-delivery', settings.shapeDelivery ?? 'runtime',
      '--font-delivery', settings.fontDelivery ?? 'embedded',
      ...(settings.bundleOutputFormat ? ['--bundle-output-format', settings.bundleOutputFormat] : []),
      ...(settings.bundleId ? ['--bundle-id', settings.bundleId] : []),
      ...(settings.bundleRevision ? ['--bundle-revision', settings.bundleRevision] : []),
      ...(settings.bundleConfigKey ? ['--bundle-config-key', settings.bundleConfigKey] : []),
      ...(settings.bundleOutputDir ? ['--bundle-output-dir', settings.bundleOutputDir] : []),
      ...(settings.assetUrlRoot ? ['--asset-url-root', settings.assetUrlRoot] : []),
      ...(settings.staticBundleManifest ? ['--static-bundle-manifest', settings.staticBundleManifest] : []),
      ...(settings.force ? ['--force'] : []),
      ...(settings.rebuild ? ['--rebuild'] : []),
    ],
    options: settings as Record<string, unknown>,
  };
}

function buildConfigAction(resolved: RunPlanResolved, allowProfileInProd: boolean): RunPlanAction {
  const output = resolved.isolation?.buildConfig ?? BUILD_CONFIG_OUT;
  return {
    type: 'build-config:resolve',
    command: 'hst',
    args: [
      'build-config:resolve',
      '--env', resolved.env,
      '--platform', resolved.buildConfigPlatform,
      ...(resolved.profile ? ['--profile', resolved.profile] : []),
      ...(allowProfileInProd ? ['--allow-profile-in-prod'] : []),
      '--out', output,
    ],
    options: {
      env: resolved.env,
      platform: resolved.buildConfigPlatform,
      profile: resolved.profile,
      out: output,
    },
  };
}

function rokuBuildConfigStageAction(resolved: RunPlanResolved): RunPlanAction {
  const sourceRoot = resolved.sourceRoot ?? DEFAULT_ROKU_SOURCE_ROOT;
  return {
    type: 'build-config:stage-runtime',
    options: {
      source: resolved.isolation?.buildConfig ?? BUILD_CONFIG_OUT,
      destination: path.posix.join(sourceRoot, ROKU_RUNTIME_BUILD_CONFIG_PATH),
    },
  };
}

function rokuRuntimeCleanPaths(resolved: RunPlanResolved): string[] {
  const paths = [...ROKU_RUNTIME_CLEAN_PATHS];
  const disposableSourceRoot = disposableRokuSourceRoot(resolved.sourceRoot);
  if (disposableSourceRoot) {
    paths.unshift(disposableSourceRoot);
  }
  return [...new Set(paths)];
}

function disposableRokuSourceRoot(sourceRoot: string | null): string | null {
  if (!sourceRoot) return null;
  const normalized = sourceRoot.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (!normalized || normalized === '.' || normalized.startsWith('../') || path.isAbsolute(normalized)) return null;
  return normalized === 'out' || normalized.startsWith('out/') ? normalized : null;
}

function formatActionPreview(action: RunPlanAction): string {
  if (action.type === 'clean-output-root') {
    return `clean isolated output ${String(action.options?.path ?? '')}`;
  }
  if (action.type === 'web:stage-assets') {
    return `stage web assets to ${String(action.options?.destination ?? '')}`;
  }
  if (action.type === 'web:bundle') {
    return `app-local vite build --config ${String(action.options?.viteConfig ?? 'vite.config.ts')} --outDir ${String(action.options?.outDir ?? '')}`;
  }
  if (action.type === 'roku:stage-shell') {
    return `stage Roku shell to ${String(action.options?.destination ?? '')}`;
  }
  if (action.type === 'open-url') {
    return `open-url ${String(action.options?.url ?? '')}`;
  }
  if (action.type === 'clean-runtime') {
    return 'clean runtime outputs from configured globs, if any';
  }
  if (action.type === 'build-config:stage-runtime') {
    return `stage build config to ${String(action.options?.destination ?? 'Roku source root')}`;
  }
  if (action.type === 'app-config:stage-package') {
    return `stage compiled AppConfig package to ${String(action.options?.destination ?? 'runtime source root')}`;
  }
  if (action.type === 'resolve-roku-device') {
    const selector = normalizeString(action.options?.selector);
    return selector ? `resolve Roku device ${selector}` : 'resolve Roku device';
  }
  if (!action.command) return action.type;
  return [action.command, ...(action.args ?? [])].join(' ');
}

function createBrowserUrl(resolved: RunPlanResolved): string {
  const url = new URL(`http://localhost:${resolved.vitePort}/`);
  const preset = resolveRokuWebPreset(resolved.deviceSelector);
  if (preset) url.searchParams.set('device', preset);
  if (resolved.appConfig) url.searchParams.set('appConfig', resolved.appConfig);
  return url.toString();
}

function buildConfigPlatformFor(platform: RunPlatform): BuildConfigPlatform { return platform === 'roku' ? 'roku' : 'web'; }

function defaultTargetFor(platform: RunPlatform): PublicRunTargetKind { return platform === 'roku' ? 'device' : 'emulator'; }

function normalizePlatform(value: unknown): RunPlatform | undefined {
  const input = normalizeString(value);
  if (!input) return undefined;
  const platform = canonicalizeRunPlatform(input);
  if (!platform) throw new Error('Hosanna launches only Roku or Roku emulated in web. Use roku, browser, or web.');
  return platform;
}

function normalizePublicTarget(value: unknown): PublicRunTargetKind | undefined {
  const stringValue = normalizeString(value);
  switch (stringValue) {
    case 'web':
    case 'browser':
    case 'emulator':
    case 'emulated':
      return 'emulator';
    case 'device':
      return 'device';
    case 'sim':
    case 'simulator':
    case 'simulated':
      return 'emulator';
    default:
      return undefined;
  }
}

function positionalTargetShorthand(argv: string[]): PublicRunTargetKind | undefined {
  const target = normalizePublicTarget(argv[1]);
  if (!target) return undefined;
  return normalizePublicTarget(argv[2]) ? undefined : target;
}

function internalTargetToPublic(value: RunPlatformDefaults['target']): PublicRunTargetKind | undefined {
  if (!value) return undefined;
  return normalizePublicTarget(value);
}

export function publicTargetToRunTargetInput(target: PublicRunTargetKind): RunTargetInput {
  return target === 'emulator' ? 'web' : target;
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

function envString(env: Env, key: string): string | undefined {
  const value = env[key];
  return typeof value === 'string' ? value : undefined;
}

function envNumber(env: Env, key: string): number | undefined {
  const value = envString(env, key);
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function redactFlags(flags: RunPlanFlags): Record<string, unknown> {
  const redacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flags) as Array<[keyof RunPlanFlags, unknown]>) {
    if (value === undefined || key === 'dryRun' || key === 'format') continue;
    redacted[key] = value;
  }
  return redacted;
}
