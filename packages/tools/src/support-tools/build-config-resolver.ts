import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os, { type NetworkInterfaceInfo } from 'os';

export type BuildConfigResolveOptions = {
  cwd?: string;
  env: string;
  platform: string;
  /** Optional platform overlay used only when the exact platform overlay is absent. */
  fallbackPlatform?: string;
  profile?: string;
  allowProfileInProd?: boolean;
  processEnv?: EnvLike;
  networkInterfaces?: () => NetworkInterfaces;
  /** Named, in-memory overlays supplied by an orchestrator. Values are never written to provenance. */
  overlays?: readonly BuildConfigOverlayInput[];
};

export type BuildConfigOverlayInput = {
  name: string;
  config: Record<string, unknown>;
};

export type BuildConfigOverlayProvenance = {
  name: string;
  sha256: string;
};

export type BuildConfigWriteOptions = BuildConfigResolveOptions & {
  out: string;
  manifestOut?: string;
};

export type BuildConfigCommandArgs = {
  env?: string;
  platform?: string;
  profile?: string;
  allowProfileInProd?: boolean;
};

export type BuildConfigSource = {
  path: string;
  absolutePath: string;
  isSecret: boolean;
  sha256: string;
  bytes: number;
};

export type BuildConfigResolveResult = {
  config: Record<string, unknown>;
  sources: BuildConfigSource[];
  missingSources: string[];
};

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;
type EnvLike = NodeJS.ProcessEnv | Record<string, string | undefined>;
type NetworkInterfaces = Record<string, NetworkInterfaceInfo[] | undefined>;

export const HOSANNA_TEST_BUILD_CONFIG_OVERLAY_ENV = 'HS_TEST_BUILD_CONFIG_OVERLAY_BASE64';

export function resolveBuildConfigCommandArgs(
  args: BuildConfigCommandArgs,
  env: NodeJS.ProcessEnv = process.env,
): Omit<BuildConfigResolveOptions, 'cwd'> {
  const resolvedEnv = args.env ?? env.HS_ENV ?? env.HOSANNA_BUILD_ENV;
  const platform = args.platform ?? env.HS_PLATFORM ?? env.HOSANNA_BUILD_PLATFORM;
  const profile = args.profile ?? env.HS_BUILD_PROFILE;
  const allowProfileInProd = Boolean(args.allowProfileInProd) || env.HS_ALLOW_PROFILE_IN_PROD === 'true';

  if (!resolvedEnv) {
    throw new Error('Missing build config env. Provide --env or HS_ENV.');
  }
  if (!platform) {
    throw new Error('Missing build config platform. Provide --platform or HS_PLATFORM.');
  }

  return {
    env: resolvedEnv,
    platform,
    profile,
    allowProfileInProd,
  };
}

export function resolveBuildConfig(options: BuildConfigResolveOptions): BuildConfigResolveResult {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const env = validateSegment('env', options.env);
  const platform = validateSegment('platform', options.platform);
  if (platform !== 'roku' && platform !== 'web') throw new Error('Build configuration supports only roku or web.');
  const fallbackPlatform = options.fallbackPlatform
    ? validateSegment('platform', options.fallbackPlatform)
    : undefined;
  if (fallbackPlatform && fallbackPlatform !== 'roku' && fallbackPlatform !== 'web') throw new Error('Build configuration supports only roku or web.');
  const profile = options.profile ? validateSegment('profile', options.profile) : undefined;

  if (env === 'prod' && profile && !options.allowProfileInProd) {
    throw new Error(`Refusing to apply profile "${profile}" to prod without --allow-profile-in-prod`);
  }

  const exactPlatformPath = `build-config/${env}.${platform}.json`;
  const fallbackPlatformPath = fallbackPlatform ? `build-config/${env}.${fallbackPlatform}.json` : undefined;
  const useFallbackPlatform = Boolean(
    fallbackPlatformPath &&
    !fs.existsSync(path.resolve(cwd, exactPlatformPath)) &&
    fs.existsSync(path.resolve(cwd, fallbackPlatformPath)),
  );
  const candidatePaths = getCandidatePaths(
    env,
    useFallbackPlatform ? fallbackPlatform! : platform,
    profile,
  );
  let config: Record<string, unknown> = {};
  const sources: BuildConfigSource[] = [];
  const missingSources: string[] = [];
  if (useFallbackPlatform) missingSources.push(exactPlatformPath);

  for (const relativePath of candidatePaths) {
    const absolutePath = path.resolve(cwd, relativePath);
    if (!isInsideRoot(cwd, absolutePath)) {
      throw new Error(`Refusing to read build config outside project root: ${relativePath}`);
    }
    if (!fs.existsSync(absolutePath)) {
      missingSources.push(relativePath);
      continue;
    }

    const raw = fs.readFileSync(absolutePath, 'utf8');
    const parsed = parseJsonObject(raw, relativePath);
    config = deepMerge(config, parsed);
    sources.push({
      path: relativePath,
      absolutePath,
      isSecret: relativePath.startsWith('secrets/'),
      sha256: crypto.createHash('sha256').update(raw).digest('hex'),
      bytes: Buffer.byteLength(raw, 'utf8'),
    });
  }

  const overlays = (options.overlays ?? []).map(overlay => {
    const name = validateOverlayName(overlay.name);
    if (!isPlainObject(overlay.config)) {
      throw new Error(`Build config overlay must be a JSON object: ${name}`);
    }
    config = deepMerge(config, overlay.config);
    return {
      name,
      sha256: crypto.createHash('sha256').update(canonicalJson(overlay.config)).digest('hex'),
    } satisfies BuildConfigOverlayProvenance;
  });

  const testOverlay = resolveTestBuildConfigOverlay(env, options.processEnv ?? process.env);
  if (testOverlay) {
    config = deepMerge(config, testOverlay);
  }

  config = applyRuntimeBuildConfigDefaults(config, {
    env,
    platform,
    processEnv: options.processEnv ?? process.env,
    networkInterfaces: options.networkInterfaces ?? os.networkInterfaces,
  });

  config.$buildConfig = {
    env,
    platform,
    ...(useFallbackPlatform ? { fallbackPlatform } : {}),
    ...(profile ? { profile } : {}),
    ...(overlays.length > 0 ? { overlays } : {}),
    ...(testOverlay ? { testOverlay: true } : {}),
    sources: sources.map(source => source.path),
  };

  return { config, sources, missingSources };
}

function resolveTestBuildConfigOverlay(
  env: string,
  processEnv: EnvLike,
): Record<string, unknown> | undefined {
  const encodedOverlay = nonEmptyEnvString(processEnv[HOSANNA_TEST_BUILD_CONFIG_OVERLAY_ENV]);
  if (!encodedOverlay) return undefined;
  if (processEnv.HS_TEST_MODE !== 'true') {
    throw new Error(`${HOSANNA_TEST_BUILD_CONFIG_OVERLAY_ENV} is only accepted when HS_TEST_MODE=true.`);
  }
  if (env === 'prod') {
    throw new Error('Test build-config overlays are forbidden for prod builds.');
  }

  let raw: string;
  try {
    raw = Buffer.from(encodedOverlay, 'base64').toString('utf8');
  } catch (error) {
    throw new Error(`Invalid ${HOSANNA_TEST_BUILD_CONFIG_OVERLAY_ENV}: ${String(error)}`);
  }
  return parseJsonObject(raw, '<test-build-config-overlay>');
}

export function writeResolvedBuildConfig(options: BuildConfigWriteOptions): BuildConfigResolveResult {
  const result = resolveBuildConfig(options);
  const outPath = path.resolve(options.cwd ?? process.cwd(), options.out);
  writeFileIfChanged(outPath, renderJson(result.config));

  if (options.manifestOut) {
    const manifestPath = path.resolve(options.cwd ?? process.cwd(), options.manifestOut);
    writeFileIfChanged(manifestPath, renderJson(createManifest(result)));
  }

  return result;
}

function renderJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function writeFileIfChanged(filePath: string, contents: string): boolean {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === contents) {
    return false;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf8');
  return true;
}

export function explainBuildConfig(result: BuildConfigResolveResult): string {
  const meta = result.config.$buildConfig as { env?: string; platform?: string; profile?: string } | undefined;
  const lines = [
    `Build config: env=${meta?.env ?? 'unknown'} platform=${meta?.platform ?? 'unknown'} profile=${meta?.profile ?? '(none)'}`,
    'Applied sources:',
  ];
  for (const source of result.sources) {
    lines.push(`  - ${source.path}${source.isSecret ? ' (secret)' : ''}`);
  }
  if (result.missingSources.length > 0) {
    lines.push('Missing optional sources:');
    for (const missing of result.missingSources) {
      lines.push(`  - ${missing}`);
    }
  }
  return lines.join('\n');
}

function getCandidatePaths(env: string, platform: string, profile: string | undefined): string[] {
  const paths = [
    'build-config/base.json',
    `build-config/${env}.json`,
    `build-config/${env}.${platform}.json`,
    `secrets/${env}.json`,
  ];
  if (profile) {
    paths.push(`build-config/profiles/${profile}.json`);
    paths.push(`secrets/profiles/${profile}.json`);
  }
  return paths;
}

function validateSegment(label: 'env' | 'platform' | 'profile', value: string): string {
  if (!value || !SAFE_SEGMENT.test(value)) {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return value;
}

function validateOverlayName(value: string): string {
  if (!value || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) {
    throw new Error(`Invalid build config overlay name: ${value}`);
  }
  return value;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function parseJsonObject(raw: string, label: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${label}: ${error}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Build config source must be a JSON object: ${label}`);
  }
  return parsed as Record<string, unknown>;
}

function deepMerge(left: unknown, right: unknown): Record<string, unknown> {
  if (!isPlainObject(left) || !isPlainObject(right)) {
    return right as Record<string, unknown>;
  }

  const result: Record<string, unknown> = { ...(left as Record<string, unknown>) };
  const rightRecord = right as Record<string, unknown>;
  for (const key of Object.keys(rightRecord)) {
    const leftValue = result[key];
    const rightValue = rightRecord[key];
    result[key] = isPlainObject(leftValue) && isPlainObject(rightValue)
      ? deepMerge(leftValue, rightValue)
      : rightValue;
  }
  return result;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInsideRoot(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

type RuntimeBuildConfigDefaultsOptions = {
  env: string;
  platform: string;
  processEnv: EnvLike;
  networkInterfaces: () => NetworkInterfaces;
};

function applyRuntimeBuildConfigDefaults(
  config: Record<string, unknown>,
  options: RuntimeBuildConfigDefaultsOptions,
): Record<string, unknown> {
  const configuredBuild = isPlainObject(config.build) ? config.build : {};
  let resolvedConfig: Record<string, unknown> = {
    ...config,
    build: {
      stripLogs: options.env === 'prod',
      ...configuredBuild,
    },
  };

  if (options.platform !== 'roku') return resolvedConfig;

  const assetServerConfig = isPlainObject(resolvedConfig.assetServer) ? resolvedConfig.assetServer : {};
  if (typeof assetServerConfig.baseUrl !== 'string') {
    const baseUrl = resolveAssetServerBaseUrl(options);
    if (baseUrl) {
      resolvedConfig = {
        ...resolvedConfig,
        assetServer: {
          ...assetServerConfig,
          baseUrl,
        },
      };
    }
  }

  if (options.platform !== 'roku') return resolvedConfig;

  const gameConfig = isPlainObject(resolvedConfig.game) ? resolvedConfig.game : {};
  if (typeof gameConfig.assetBaseUrl === 'string') return resolvedConfig;

  resolvedConfig = {
    ...resolvedConfig,
    game: {
      ...gameConfig,
      assetBaseUrl: resolveRokuGameAssetBaseUrl(options),
    },
  };
  return resolvedConfig;
}

function resolveAssetServerBaseUrl(options: RuntimeBuildConfigDefaultsOptions): string | undefined {
  if (options.platform === 'roku') {
    const explicitBaseUrl = nonEmptyEnvString(options.processEnv.HS_ASSET_SERVER_BASE_URL) ||
      nonEmptyEnvString(options.processEnv.HOSANNA_ASSET_SERVER_BASE_URL);
    return explicitBaseUrl ? trimTrailingSlash(explicitBaseUrl) : resolveRokuAssetServerBaseUrl(options);
  }

  return undefined;
}

function resolveRokuAssetServerBaseUrl(options: RuntimeBuildConfigDefaultsOptions): string {
  const host = nonEmptyEnvString(options.processEnv.HS_ASSET_SERVER_HOST) ||
    nonEmptyEnvString(options.processEnv.HOSANNA_ASSET_SERVER_HOST) ||
    findLanAddress(options.networkInterfaces()) ||
    '127.0.0.1';
  const port = resolveRokuAssetServerPort(options.processEnv);
  return `http://${host}:${port}`;
}

function resolveRokuAssetServerPort(env: EnvLike): number {
  return parsePort(env.HS_ASSET_SERVER_PORT) ??
    parsePort(env.HOSANNA_ASSET_SERVER_PORT) ??
    parsePort(env.HS_VITE_PORT) ??
    parsePort(env.HOSANNA_VITE_PORT) ??
    5173;
}

function resolveRokuGameAssetBaseUrl(options: RuntimeBuildConfigDefaultsOptions): string {
  const explicitBaseUrl = nonEmptyEnvString(options.processEnv.HS_GAME_ASSET_BASE_URL);
  if (explicitBaseUrl) return trimTrailingSlash(explicitBaseUrl);

  const host = nonEmptyEnvString(options.processEnv.HS_GAME_ASSET_HOST) ||
    findLanAddress(options.networkInterfaces()) ||
    '127.0.0.1';
  const port = resolveRokuGameAssetPort(options.processEnv);
  return `http://${host}:${port}`;
}

function resolveRokuGameAssetPort(env: EnvLike): number {
  return parsePort(env.HS_GAME_ASSET_PORT) ?? parsePort(env.HS_VITE_PORT) ?? 5171;
}

function parsePort(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function nonEmptyEnvString(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function findLanAddress(interfaces: NetworkInterfaces): string {
  const preferredNames = ['en0', 'en1', 'bridge100'];
  for (const name of preferredNames) {
    const address = findAddressInInterface(interfaces[name]);
    if (address) return address;
  }
  for (const entries of Object.values(interfaces)) {
    const address = findAddressInInterface(entries);
    if (address) return address;
  }
  return '';
}

function findAddressInInterface(entries: NetworkInterfaceInfo[] | undefined): string {
  for (const entry of entries || []) {
    if (entry.family === 'IPv4' && !entry.internal) {
      return entry.address;
    }
  }
  return '';
}

function createManifest(result: BuildConfigResolveResult): Record<string, unknown> {
  const buildConfig = result.config.$buildConfig as Record<string, unknown>;
  return {
    buildConfig,
    sources: result.sources.map(source => ({
      path: source.path,
      isSecret: source.isSecret,
      sha256: source.sha256,
      bytes: source.bytes,
    })),
    missingSources: result.missingSources,
  };
}
