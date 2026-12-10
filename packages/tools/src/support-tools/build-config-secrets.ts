import fs from 'fs';
import path from 'path';

export type RestoreBuildConfigSecretsOptions = {
  cwd?: string;
  outDir?: string;
  env?: string;
  profile?: string;
  quiet?: boolean;
  processEnv?: NodeJS.ProcessEnv;
};

export type RestoredBuildConfigSecret = {
  kind: 'env' | 'profile';
  name: string;
  path: string;
};

export type RestoreBuildConfigSecretsResult = {
  restored: RestoredBuildConfigSecret[];
};

const ENV_PREFIX = 'BUILD_CONFIG_SECRETS_';
const PROFILE_PREFIX = 'BUILD_CONFIG_PROFILE_SECRETS_';
const SUFFIX = '_BASE64';
const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

export function restoreBuildConfigSecrets(options: RestoreBuildConfigSecretsOptions = {}): RestoreBuildConfigSecretsResult {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const outDir = options.outDir ?? 'secrets';
  const filterEnv = options.env ? validateSegment('env', options.env).toLowerCase() : undefined;
  const filterProfile = options.profile ? validateSegment('profile', options.profile).toLowerCase() : undefined;
  const env = options.processEnv ?? process.env;
  const restored: RestoredBuildConfigSecret[] = [];

  for (const key of Object.keys(env).sort()) {
    const parsed = parseSecretEnvKey(key);
    if (!parsed) {
      continue;
    }
    const name = validateSegment(parsed.kind, parsed.name).toLowerCase();
    if (parsed.kind === 'env' && filterEnv && name !== filterEnv) {
      continue;
    }
    if (parsed.kind === 'profile' && filterProfile && name !== filterProfile) {
      continue;
    }

    const value = env[key];
    if (!value || value.trim() === '') {
      logInfo(options.quiet, `Skipping empty ${key}`);
      continue;
    }

    const json = decodeSecretOverlay(key, value);
    const relativePath = parsed.kind === 'env'
      ? path.join(outDir, `${name}.json`)
      : path.join(outDir, 'profiles', `${name}.json`);
    const outPath = path.resolve(cwd, relativePath);
    assertInsideRoot(cwd, outPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
    restored.push({
      kind: parsed.kind,
      name,
      path: normalizePath(relativePath),
    });
  }

  if (restored.length > 0) {
    logInfo(options.quiet, `Restored build config secret overlays: ${restored.map(item => item.path).join(', ')}`);
  } else {
    logInfo(options.quiet, 'No BUILD_CONFIG_SECRETS_*_BASE64 or BUILD_CONFIG_PROFILE_SECRETS_*_BASE64 values found.');
  }

  return { restored };
}

function parseSecretEnvKey(key: string): { kind: 'env' | 'profile'; name: string } | undefined {
  if (key.startsWith(PROFILE_PREFIX) && key.endsWith(SUFFIX)) {
    return {
      kind: 'profile',
      name: key.slice(PROFILE_PREFIX.length, -SUFFIX.length),
    };
  }
  if (key.startsWith(ENV_PREFIX) && key.endsWith(SUFFIX)) {
    return {
      kind: 'env',
      name: key.slice(ENV_PREFIX.length, -SUFFIX.length),
    };
  }
  return undefined;
}

function decodeSecretOverlay(key: string, value: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value.trim())) {
    throw new Error(`${key} is not valid base64`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, 'base64').toString('utf8'));
  } catch (error) {
    throw new Error(`${key} must be base64-encoded JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`${key} must decode to a JSON object`);
  }
  return parsed;
}

function validateSegment(label: string, value: string): string {
  if (!value || !SAFE_SEGMENT.test(value)) {
    throw new Error(`Invalid build config secret ${label}: ${value}`);
  }
  return value;
}

function assertInsideRoot(root: string, candidate: string): void {
  const relative = path.relative(root, candidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Refusing to write build config secrets outside project root: ${candidate}`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePath(value: string): string {
  return value.split(path.sep).join('/');
}

function logInfo(quiet: boolean | undefined, message: string): void {
  if (!quiet) {
    console.info(message);
  }
}
