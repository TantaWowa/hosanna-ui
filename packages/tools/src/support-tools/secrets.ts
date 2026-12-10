import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const DEFAULT_SECRETS = '.secrets';
const DEFAULT_TEMPLATE = '.secrets.example';

/**
 * True when argv contains a real `--template` / `--template=...` flag (not only yargs defaults).
 * Used by `secrets:list` because yargs always includes defined option keys on the parsed object.
 */
export function argvIncludesSecretsTemplateFlag(argv: string[]): boolean {
  return argv.some(a => a === '--template' || a.startsWith('--template='));
}

export function parseSecretsFile(filePath: string): Map<string, string> {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const map = new Map<string, string>();
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq === -1) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).replace(/^\s+/, '');
    if (key !== '') {
      map.set(key, value);
    }
  }
  return map;
}

function isGitRoot(dir: string): boolean {
  try {
    const gitPath = path.join(dir, '.git');
    const st = fs.statSync(gitPath);
    return st.isDirectory() || st.isFile();
  } catch {
    return false;
  }
}

function findGitRoot(startDir: string): string | null {
  let dir = path.resolve(startDir);
  const { root } = path.parse(dir);
  while (true) {
    if (isGitRoot(dir)) {
      return dir;
    }
    if (dir === root) {
      break;
    }
    dir = path.dirname(dir);
  }
  return null;
}

function fileExists(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve `.secrets` path: explicit `--file`, else `./.secrets` in cwd, then repo root.
 */
export function findSecretsFile(cwd: string, explicit?: string): string {
  if (explicit) {
    const resolved = path.resolve(cwd, explicit);
    if (!fileExists(resolved)) {
      throw new Error(`Secrets file not found: ${resolved}`);
    }
    return resolved;
  }
  const inCwd = path.join(cwd, DEFAULT_SECRETS);
  if (fileExists(inCwd)) {
    return inCwd;
  }
  const root = findGitRoot(cwd);
  if (root) {
    const inRoot = path.join(root, DEFAULT_SECRETS);
    if (fileExists(inRoot)) {
      return inRoot;
    }
  }
  throw new Error(`Could not find ${DEFAULT_SECRETS} in ${cwd}${root ? ` or git root ${root}` : ''}`);
}

/**
 * Resolve `.secrets.example` path: explicit `--template`, else cwd then git root.
 */
export function findTemplateFile(cwd: string, explicit?: string): string {
  if (explicit) {
    const resolved = path.resolve(cwd, explicit);
    if (!fileExists(resolved)) {
      throw new Error(`Template file not found: ${resolved}`);
    }
    return resolved;
  }
  const inCwd = path.join(cwd, DEFAULT_TEMPLATE);
  if (fileExists(inCwd)) {
    return inCwd;
  }
  const root = findGitRoot(cwd);
  if (root) {
    const inRoot = path.join(root, DEFAULT_TEMPLATE);
    if (fileExists(inRoot)) {
      return inRoot;
    }
  }
  throw new Error(`Could not find ${DEFAULT_TEMPLATE} in ${cwd}${root ? ` or git root ${root}` : ''}`);
}

export type SecretsFormat = 'text' | 'json';

export type SecretsListOptions = {
  cwd: string;
  file?: string;
  /** If set (including empty string from bare `--template`), list keys from the template file. */
  template?: string;
  format?: SecretsFormat;
};

export function secretsList(options: SecretsListOptions): string[] {
  const format = options.format ?? 'text';
  const filePath =
    options.template !== undefined
      ? findTemplateFile(options.cwd, options.template === '' ? undefined : options.template)
      : findSecretsFile(options.cwd, options.file);
  const map = parseSecretsFile(filePath);
  const keys = [...map.keys()].sort();
  if (format === 'json') {
    console.log(JSON.stringify(keys));
  } else {
    for (const k of keys) {
      console.log(k);
    }
  }
  return keys;
}

export type SecretsCheckOptions = {
  cwd: string;
  file?: string;
  template?: string;
  strict?: boolean;
  format?: SecretsFormat;
};

export type SecretsCheckResult = {
  missing: string[];
  empty: string[];
  extra: string[];
  ok: boolean;
};

export function secretsCheck(options: SecretsCheckOptions): SecretsCheckResult {
  const secretsPath = findSecretsFile(options.cwd, options.file);
  const templatePath = findTemplateFile(options.cwd, options.template);
  const secretsMap = parseSecretsFile(secretsPath);
  const templateMap = parseSecretsFile(templatePath);

  const templateKeys = new Set(templateMap.keys());
  const secretKeys = new Set(secretsMap.keys());

  const missing: string[] = [];
  for (const k of templateKeys) {
    if (!secretKeys.has(k)) {
      missing.push(k);
    }
  }
  const empty: string[] = [];
  for (const k of templateKeys) {
    if (secretKeys.has(k)) {
      const v = secretsMap.get(k) ?? '';
      if (v.trim() === '') {
        empty.push(k);
      }
    }
  }
  const extra: string[] = [];
  for (const k of secretKeys) {
    if (!templateKeys.has(k)) {
      extra.push(k);
    }
  }
  missing.sort();
  empty.sort();
  extra.sort();

  const strict = Boolean(options.strict);
  const ok = missing.length === 0 && empty.length === 0 && (!strict || extra.length === 0);
  const format = options.format ?? 'text';

  if (format === 'json') {
    console.log(JSON.stringify({ missing, empty, extra, ok }, null, 0));
  } else {
    if (missing.length) {
      console.log('Missing keys:');
      for (const k of missing) console.log(`  ${k}`);
    }
    if (empty.length) {
      console.log('Empty values:');
      for (const k of empty) console.log(`  ${k}`);
    }
    if (extra.length) {
      console.log('Extra keys (not in template):');
      for (const k of extra) console.log(`  ${k}`);
    }
    if (ok) {
      console.log('All template keys are present and non-empty.');
      if (!strict && extra.length) {
        console.log(`(Note: ${extra.length} extra key(s) ignored; use --strict to fail on extras.)`);
      }
    } else {
      console.log('Check failed.');
    }
  }

  return { missing, empty, extra, ok };
}

export type SecretsExecOptions = {
  cwd: string;
  file?: string;
  argv: string[];
};

export function secretsExec(options: SecretsExecOptions): number {
  const secretsPath = findSecretsFile(options.cwd, options.file);
  const map = parseSecretsFile(secretsPath);
  const env = { ...process.env } as NodeJS.ProcessEnv;
  for (const [k, v] of map) {
    env[k] = v;
  }
  const [cmd, ...args] = options.argv;
  if (!cmd) {
    throw new Error('No command specified after --');
  }
  const res = spawnSync(cmd, args, {
    cwd: options.cwd,
    env,
    stdio: 'inherit',
    shell: false,
  });
  if (res.error) {
    throw res.error;
  }
  return res.status ?? 1;
}

export type SecretsInitOptions = {
  cwd: string;
  template?: string;
};

export function secretsInit(options: SecretsInitOptions): string[] {
  const templatePath = findTemplateFile(options.cwd, options.template);
  const dest = path.join(options.cwd, DEFAULT_SECRETS);
  if (fileExists(dest)) {
    throw new Error(`${DEFAULT_SECRETS} already exists; refusing to overwrite.`);
  }
  fs.copyFileSync(templatePath, dest);
  const keys = [...parseSecretsFile(dest).keys()].sort();
  console.log(`Created ${DEFAULT_SECRETS} from template. Set values for keys:`);
  for (const k of keys) {
    console.log(`  ${k}`);
  }
  return keys;
}
