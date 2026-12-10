import fs from 'fs';
import os from 'os';
import path from 'path';
import type { RunPlatform, RunTargetKind } from './types.js';

type ConfigPlatform = RunPlatform;
import { canonicalizeRunPlatform, canonicalizeRunTargetKind, isRunTargetInput } from './types.js';
import type { AppConfigCompilerSettings } from '../lib/app-config-compiler.js';

export interface RunPlatformDefaults {
  artwork?: string;
  displayName?: string;
  target?: RunTargetKind;
  device?: string;
  model?: string;
  vitePort?: number;
  profile?: string;
  appConfig?: string;
  passthroughArgs?: string[];
  sourceRoot?: string;
  outputRoot?: string;
  appPackage?: string;
  files?: string[];
  hsconfig?: string;
  hscProject?: string;
  buildCmd?: string;
  viteConfig?: string;
  appId?: string;
  appConfigCompiler?: AppConfigCompilerSettings;
}

export interface RunEnvironmentPlatformDefaults {
  appConfigCompiler?: AppConfigCompilerSettings;
}

export interface RunEnvironmentDefaults {
  appConfigCompiler?: AppConfigCompilerSettings;
  platforms?: Partial<Record<ConfigPlatform, RunEnvironmentPlatformDefaults>>;
}

export interface RunAppDefaults {
  /** Local app-artwork manifest; source paths are relative to that manifest. */
  artwork?: string;
  displayName?: string;
  appName?: string;
  env?: string;
  vitePort?: number;
  profile?: string;
  appConfig?: string;
  passthroughArgs?: string[];
  appConfigCompiler?: AppConfigCompilerSettings;
  environments?: Record<string, RunEnvironmentDefaults>;
  platforms?: Partial<Record<ConfigPlatform, RunPlatformDefaults>>;
}

export interface RunDestination {
  platform: RunPlatform;
  target: RunTargetKind;
  device?: string;
}

export interface RunConfig {
  schemaVersion: 1;
  lastRun?: RunDestination;
  defaults?: {
    artwork?: string;
    displayName?: string;
    app?: string;
    appName?: string;
    env?: string;
    vitePort?: number;
    profile?: string;
    appConfig?: string;
    passthroughArgs?: string[];
    appConfigCompiler?: AppConfigCompilerSettings;
    environments?: Record<string, RunEnvironmentDefaults>;
    platforms?: Partial<Record<ConfigPlatform, RunPlatformDefaults>>;
  };
  apps?: Record<string, RunAppDefaults>;
}

export interface LoadRunConfigOptions {
  cwd: string;
  homeDir?: string;
}

type RawRunConfig = Partial<RunConfig> & Record<string, unknown>;

export function loadRunConfig(options: LoadRunConfigOptions): RunConfig {
  const homeDir = options.homeDir ?? os.homedir();
  let merged: RunConfig = { schemaVersion: 1 };
  for (const filePath of [
    path.join(homeDir, '.hosanna-tools', 'run.json'),
    path.join(options.cwd, '.hosanna-tools', 'run.json'),
  ]) {
    if (!fs.existsSync(filePath)) continue;
    merged = mergeRunConfig(merged, normalizeRunConfig(JSON.parse(fs.readFileSync(filePath, 'utf8')) as RawRunConfig, filePath));
  }
  return merged;
}

function normalizeRunConfig(raw: RawRunConfig, filePath: string): RunConfig {
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 1) {
    throw new Error(`${filePath} must use schemaVersion 1.`);
  }
  const config: RunConfig = { schemaVersion: 1 };
  const lastRun = normalizeRunDestination(raw.lastRun);
  if (lastRun) config.lastRun = lastRun;
  const defaults = raw.defaults;
  if (defaults && typeof defaults === 'object') {
    config.defaults = {};
    const defaultsRecord = defaults as NonNullable<RunConfig['defaults']>;
    if (typeof defaultsRecord.app === 'string' && defaultsRecord.app.trim()) {
      config.defaults.app = defaultsRecord.app.trim();
    }
    if (typeof defaultsRecord.appName === 'string' && defaultsRecord.appName.trim()) {
      config.defaults.appName = defaultsRecord.appName.trim();
    }
    if (typeof defaultsRecord.env === 'string' && defaultsRecord.env.trim()) {
      config.defaults.env = defaultsRecord.env.trim();
    }
    if (typeof defaultsRecord.vitePort === 'number' && Number.isFinite(defaultsRecord.vitePort)) {
      config.defaults.vitePort = defaultsRecord.vitePort;
    }
    normalizeSharedDefaults(defaultsRecord, config.defaults);
    const defaultsPlatforms = normalizePlatformDefaults(defaultsRecord.platforms, filePath);
    if (defaultsPlatforms) {
      config.defaults.platforms = defaultsPlatforms;
    }
    const defaultsEnvironments = normalizeEnvironmentDefaults(defaultsRecord.environments, filePath);
    if (defaultsEnvironments) {
      config.defaults.environments = defaultsEnvironments;
    }
  }

  if (raw.apps && typeof raw.apps === 'object') {
    config.apps = {};
    for (const [appKey, rawAppDefaults] of Object.entries(raw.apps)) {
      if (!appKey.trim() || !rawAppDefaults || typeof rawAppDefaults !== 'object') continue;
      const normalized = normalizeRunAppDefaults(rawAppDefaults as RunAppDefaults, filePath, appKey);
      if (Object.keys(normalized).length > 0) {
        config.apps[appKey.trim()] = normalized;
      }
    }
  }
  return config;
}

function normalizeRunAppDefaults(raw: RunAppDefaults, filePath: string, appKey: string): RunAppDefaults {
  const normalized: RunAppDefaults = {};
  if (typeof raw.appName === 'string' && raw.appName.trim()) normalized.appName = raw.appName.trim();
  if (typeof raw.env === 'string' && raw.env.trim()) normalized.env = raw.env.trim();
  if (typeof raw.vitePort === 'number' && Number.isFinite(raw.vitePort)) normalized.vitePort = raw.vitePort;
  normalizeSharedDefaults(raw, normalized);
  const platforms = normalizePlatformDefaults(raw.platforms, `${filePath} apps.${appKey}`);
  if (platforms) normalized.platforms = platforms;
  const environments = normalizeEnvironmentDefaults(raw.environments, `${filePath} apps.${appKey}`);
  if (environments) normalized.environments = environments;
  return normalized;
}

function normalizeSharedDefaults(
  raw: Pick<RunAppDefaults, 'artwork' | 'displayName' | 'profile' | 'appConfig' | 'passthroughArgs' | 'appConfigCompiler'>,
  normalized: Pick<RunAppDefaults, 'artwork' | 'displayName' | 'profile' | 'appConfig' | 'passthroughArgs' | 'appConfigCompiler'>
): void {
  for (const key of ['artwork', 'displayName'] as const) {
    if (raw[key] !== undefined && (typeof raw[key] !== 'string' || !raw[key].trim())) {
      throw new Error(`Run configuration ${key} must be a non-empty string.`);
    }
    if (typeof raw[key] === 'string') normalized[key] = raw[key].trim();
  }
  if (typeof raw.profile === 'string' && raw.profile.trim()) normalized.profile = raw.profile.trim();
  if (typeof raw.appConfig === 'string' && raw.appConfig.trim()) normalized.appConfig = raw.appConfig.trim();
  if (Array.isArray(raw.passthroughArgs)) {
    const passthroughArgs = raw.passthroughArgs
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map(item => item.trim());
    if (passthroughArgs.length > 0) normalized.passthroughArgs = passthroughArgs;
  }
  const appConfigCompiler = normalizeAppConfigCompiler(raw.appConfigCompiler);
  if (appConfigCompiler) normalized.appConfigCompiler = appConfigCompiler;
}

function normalizeAppConfigCompiler(value: unknown): AppConfigCompilerSettings | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const normalized: AppConfigCompilerSettings = {};
  if (typeof raw.enabled === 'boolean') normalized.enabled = raw.enabled;
  if (typeof raw.force === 'boolean') normalized.force = raw.force;
  if (typeof raw.rebuild === 'boolean') normalized.rebuild = raw.rebuild;
  for (const key of ['input', 'expression', 'platform', 'out', 'generatedDir', 'bundleId', 'bundleRevision', 'bundleConfigKey', 'bundleOutputDir', 'assetUrlRoot', 'staticBundleManifest'] as const) {
    const item = raw[key];
    if (typeof item === 'string' && item.trim()) normalized[key] = item.trim();
  }
  if (raw.shapeDelivery !== undefined) {
    if (raw.shapeDelivery !== 'runtime' && raw.shapeDelivery !== 'embedded' && raw.shapeDelivery !== 'bundled') {
      throw new Error(`appConfigCompiler.shapeDelivery must be runtime, embedded, or bundled.`);
    }
    normalized.shapeDelivery = raw.shapeDelivery;
  }
  if (raw.bundleOutputFormat !== undefined) {
    if (raw.bundleOutputFormat !== 'files' && raw.bundleOutputFormat !== 'compLib') throw new Error('appConfigCompiler.bundleOutputFormat must be files or compLib');
    normalized.bundleOutputFormat = raw.bundleOutputFormat;
  }
  if (raw.fontDelivery !== undefined) {
    if (raw.fontDelivery !== 'embedded' && raw.fontDelivery !== 'bundled') {
      throw new Error(`appConfigCompiler.fontDelivery must be embedded or bundled.`);
    }
    normalized.fontDelivery = raw.fontDelivery;
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function normalizeEnvironmentDefaults(
  environments: Record<string, RunEnvironmentDefaults> | undefined,
  filePath: string,
): Record<string, RunEnvironmentDefaults> | undefined {
  if (!environments || typeof environments !== 'object' || Array.isArray(environments)) return undefined;
  const normalizedEnvironments: Record<string, RunEnvironmentDefaults> = {};
  for (const [environment, rawDefaults] of Object.entries(environments)) {
    const environmentKey = environment.trim();
    if (!environmentKey || !rawDefaults || typeof rawDefaults !== 'object' || Array.isArray(rawDefaults)) continue;
    const normalized: RunEnvironmentDefaults = {};
    const appConfigCompiler = normalizeAppConfigCompiler(rawDefaults.appConfigCompiler);
    if (appConfigCompiler) normalized.appConfigCompiler = appConfigCompiler;
    if (rawDefaults.platforms && typeof rawDefaults.platforms === 'object') {
      const platforms: Partial<Record<ConfigPlatform, RunEnvironmentPlatformDefaults>> = {};
      for (const [platform, rawPlatform] of Object.entries(rawDefaults.platforms)) {
        const canonicalPlatform = configPlatform(platform);
        if (!canonicalPlatform || !rawPlatform || typeof rawPlatform !== 'object' || Array.isArray(rawPlatform)) continue;
        const platformCompiler = normalizeAppConfigCompiler(rawPlatform.appConfigCompiler);
        if (platformCompiler) platforms[canonicalPlatform] = { appConfigCompiler: platformCompiler };
      }
      if (Object.keys(platforms).length > 0) normalized.platforms = platforms;
    }
    if (Object.keys(normalized).length > 0) normalizedEnvironments[environmentKey] = normalized;
  }
  return Object.keys(normalizedEnvironments).length > 0 ? normalizedEnvironments : undefined;
}

function normalizePlatformDefaults(
  platforms: RunAppDefaults['platforms'] | undefined,
  filePath: string
): Partial<Record<ConfigPlatform, RunPlatformDefaults>> | undefined {
  if (!platforms || typeof platforms !== 'object') return undefined;
  const normalizedPlatforms: Partial<Record<ConfigPlatform, RunPlatformDefaults>> = {};
  for (const [platform, platformDefaults] of Object.entries(platforms)) {
    const canonicalPlatform = configPlatform(platform);
    if (!canonicalPlatform || !platformDefaults || typeof platformDefaults !== 'object') continue;
    const normalized: RunPlatformDefaults = {};
    const record = platformDefaults as RunPlatformDefaults;
    if (record.target !== undefined) {
      const target = normalizeConfigTarget(record.target);
      if (!target) {
        throw new Error(`${filePath} has invalid target "${String(record.target)}" for platform ${platform}.`);
      }
      normalized.target = target;
    }
    if (typeof record.device === 'string' && record.device.trim()) normalized.device = record.device.trim();
    if (typeof record.model === 'string' && record.model.trim()) normalized.model = record.model.trim();
    if (typeof record.vitePort === 'number' && Number.isFinite(record.vitePort)) normalized.vitePort = record.vitePort;
    normalizeSharedDefaults(record, normalized);
    if (typeof record.sourceRoot === 'string' && record.sourceRoot.trim()) normalized.sourceRoot = record.sourceRoot.trim();
    if (typeof record.outputRoot === 'string' && record.outputRoot.trim()) normalized.outputRoot = record.outputRoot.trim();
    if (typeof record.appPackage === 'string' && record.appPackage.trim()) normalized.appPackage = record.appPackage.trim();
    if (typeof record.hsconfig === 'string' && record.hsconfig.trim()) normalized.hsconfig = record.hsconfig.trim();
    if (typeof record.hscProject === 'string' && record.hscProject.trim()) normalized.hscProject = record.hscProject.trim();
    if (typeof record.buildCmd === 'string' && record.buildCmd.trim()) normalized.buildCmd = record.buildCmd.trim();
    if (typeof record.viteConfig === 'string' && record.viteConfig.trim()) normalized.viteConfig = record.viteConfig.trim();
    if (typeof record.appId === 'string' && record.appId.trim()) normalized.appId = record.appId.trim();
    if (Array.isArray(record.files)) {
      const files = record.files.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map(item => item.trim());
      if (files.length > 0) normalized.files = files;
    }
    normalizedPlatforms[canonicalPlatform] = {
      ...(normalizedPlatforms[canonicalPlatform] ?? {}),
      ...normalized,
    };
  }
  return Object.keys(normalizedPlatforms).length > 0 ? normalizedPlatforms : undefined;
}

function normalizeConfigTarget(value: unknown): RunTargetKind | undefined {
  if (isRunTargetInput(value)) return canonicalizeRunTargetKind(value);
  return undefined;
}

function normalizeRunDestination(value: unknown): RunDestination | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Partial<RunDestination>;
  const platform = canonicalizeRunPlatform(record.platform);
  if (!platform || !isRunTargetInput(record.target)) return undefined;
  const destination: RunDestination = {
    platform,
    target: canonicalizeRunTargetKind(record.target),
  };
  if (typeof record.device === 'string' && record.device.trim()) {
    destination.device = record.device.trim();
  }
  return destination;
}

export function saveLastRunDestination(options: LoadRunConfigOptions & { destination: RunDestination }): void {
  const homeDir = options.homeDir ?? os.homedir();
  const filePath = path.join(homeDir, '.hosanna-tools', 'run.json');
  let raw: Record<string, unknown> = {};
  if (fs.existsSync(filePath)) {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${filePath} must contain a JSON object.`);
    }
    raw = parsed as Record<string, unknown>;
  }
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 1) {
    throw new Error(`${filePath} must use schemaVersion 1.`);
  }
  const next = {
    ...raw,
    schemaVersion: 1,
    lastRun: options.destination,
  };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  fs.renameSync(temporaryPath, filePath);
}

function mergeRunConfig(base: RunConfig, overlay: RunConfig): RunConfig {
  return {
    schemaVersion: 1,
    ...((overlay.lastRun ?? base.lastRun) ? { lastRun: overlay.lastRun ?? base.lastRun } : {}),
    ...(base.defaults || overlay.defaults
      ? {
          defaults: {
            ...base.defaults,
            ...overlay.defaults,
            appConfigCompiler: mergeAppConfigCompiler(base.defaults?.appConfigCompiler, overlay.defaults?.appConfigCompiler),
            environments: mergeEnvironmentDefaults(base.defaults?.environments, overlay.defaults?.environments),
            platforms: mergePlatformDefaults(base.defaults?.platforms, overlay.defaults?.platforms),
          },
        }
      : {}),
    apps: mergeRunApps(base.apps, overlay.apps),
  };
}

function mergeRunApps(base: RunConfig['apps'], overlay: RunConfig['apps']): RunConfig['apps'] {
  if (!base && !overlay) return undefined;
  const merged: NonNullable<RunConfig['apps']> = {};
  for (const [appKey, appDefaults] of Object.entries(base ?? {})) {
    merged[appKey] = {
      ...appDefaults,
      appConfigCompiler: mergeAppConfigCompiler(undefined, appDefaults.appConfigCompiler),
      environments: mergeEnvironmentDefaults(undefined, appDefaults.environments),
      platforms: mergePlatformDefaults(undefined, appDefaults.platforms),
    };
  }
  for (const [appKey, appDefaults] of Object.entries(overlay ?? {})) {
    const existing = merged[appKey];
    merged[appKey] = {
      ...existing,
      ...appDefaults,
      appConfigCompiler: mergeAppConfigCompiler(existing?.appConfigCompiler, appDefaults.appConfigCompiler),
      environments: mergeEnvironmentDefaults(existing?.environments, appDefaults.environments),
      platforms: mergePlatformDefaults(existing?.platforms, appDefaults.platforms),
    };
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function mergeEnvironmentDefaults(
  base: Record<string, RunEnvironmentDefaults> | undefined,
  overlay: Record<string, RunEnvironmentDefaults> | undefined,
): Record<string, RunEnvironmentDefaults> | undefined {
  if (!base && !overlay) return undefined;
  const merged: Record<string, RunEnvironmentDefaults> = {};
  for (const [environment, defaults] of Object.entries(base ?? {})) {
    merged[environment] = {
      appConfigCompiler: mergeAppConfigCompiler(undefined, defaults.appConfigCompiler),
      platforms: mergeEnvironmentPlatformDefaults(undefined, defaults.platforms),
    };
  }
  for (const [environment, defaults] of Object.entries(overlay ?? {})) {
    const existing = merged[environment];
    merged[environment] = {
      appConfigCompiler: mergeAppConfigCompiler(existing?.appConfigCompiler, defaults.appConfigCompiler),
      platforms: mergeEnvironmentPlatformDefaults(existing?.platforms, defaults.platforms),
    };
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function mergeEnvironmentPlatformDefaults(
  base: RunEnvironmentDefaults['platforms'],
  overlay: RunEnvironmentDefaults['platforms'],
): RunEnvironmentDefaults['platforms'] {
  if (!base && !overlay) return undefined;
  const merged: Partial<Record<ConfigPlatform, RunEnvironmentPlatformDefaults>> = {};
  for (const platform of Object.keys(base ?? {}) as ConfigPlatform[]) {
    merged[platform] = {
      appConfigCompiler: mergeAppConfigCompiler(undefined, base?.[platform]?.appConfigCompiler),
    };
  }
  for (const platform of Object.keys(overlay ?? {}) as ConfigPlatform[]) {
    merged[platform] = {
      appConfigCompiler: mergeAppConfigCompiler(
        merged[platform]?.appConfigCompiler,
        overlay?.[platform]?.appConfigCompiler,
      ),
    };
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function mergePlatformDefaults(
  base: RunAppDefaults['platforms'],
  overlay: RunAppDefaults['platforms']
): RunAppDefaults['platforms'] {
  if (!base && !overlay) return undefined;
  const merged: Partial<Record<ConfigPlatform, RunPlatformDefaults>> = {};
  for (const platform of Object.keys(base ?? {}) as ConfigPlatform[]) {
    merged[platform] = { ...(base?.[platform] ?? {}) };
  }
  for (const platform of Object.keys(overlay ?? {}) as ConfigPlatform[]) {
    merged[platform] = {
      ...(merged[platform] ?? {}),
      ...(overlay?.[platform] ?? {}),
      appConfigCompiler: mergeAppConfigCompiler(merged[platform]?.appConfigCompiler, overlay?.[platform]?.appConfigCompiler),
    };
  }
  return merged;
}

function mergeAppConfigCompiler(
  base: AppConfigCompilerSettings | undefined,
  overlay: AppConfigCompilerSettings | undefined,
): AppConfigCompilerSettings | undefined {
  if (!base && !overlay) return undefined;
  return { ...(base ?? {}), ...(overlay ?? {}) };
}

function configPlatform(value: string): ConfigPlatform | undefined {
  return canonicalizeRunPlatform(value);
}
