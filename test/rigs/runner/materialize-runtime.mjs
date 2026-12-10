#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = path.resolve(packageRoot, '../../rigs');
const excludedAppRoots = new Set([
  '.build-config',
  'artifacts',
  'bin',
  'dist',
  'hosanna-ui',
  'node_modules',
  'src-generated',
  'test-results',
]);

const excludedPreparedCloneRoots = new Set([
  'bin',
  'dist',
  'hosanna-ui',
  'node_modules',
  'test-results',
]);

function includeMaterializedAppPath(source) {
  const relativeSource = path.relative(appRoot, source);
  if (relativeSource === '') return true;
  const [rootName, secondName] = relativeSource.split(path.sep);
  if (excludedAppRoots.has(rootName) || rootName.startsWith('dist-')) return false;
  if (rootName === '.hosanna-tools' && secondName === 'build') return false;
  if (rootName === 'public' && secondName === 'asset-bundles') return false;
  if (rootName === 'assets' && secondName === 'meta') {
    const fileName = path.basename(relativeSource);
    if (fileName === 'build-config.json' || fileName === 'build-info.json') return false;
  }
  return true;
}

function defaultFrameworkRoot() {
  return path.resolve(packageRoot, '../..');
}

function includePreparedClonePath(sourceRuntimeRoot, source) {
  const relativeSource = path.relative(sourceRuntimeRoot, source);
  if (relativeSource === '') return true;
  const pathParts = relativeSource.split(path.sep);
  const [rootName, secondName, thirdName] = pathParts;
  if (excludedPreparedCloneRoots.has(rootName) || rootName.startsWith('dist-')) return false;
  if (rootName === '.hosanna-tools' && secondName === 'build' && thirdName === 'vite-cache') return false;
  return true;
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: 'inherit' });
    let interruptedSignal;
    const onSigint = () => {
      interruptedSignal = 'SIGINT';
      child.kill('SIGINT');
    };
    const onSigterm = () => {
      interruptedSignal = 'SIGTERM';
      child.kill('SIGTERM');
    };
    const finish = () => {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
    };
    process.once('SIGINT', onSigint);
    process.once('SIGTERM', onSigterm);
    child.once('error', (error) => {
      finish();
      reject(error);
    });
    child.once('exit', (code, signal) => {
      finish();
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${interruptedSignal ?? signal ?? code}`));
    });
  });
}

export function createMaterializationPlan(frameworkRoot, runtimeRoot = process.cwd()) {
  const resolvedFrameworkRoot = path.resolve(frameworkRoot);
  const monorepoScript = path.join(resolvedFrameworkRoot, 'scripts/monorepo.mjs');
  const hasCandidateToolchain = existsSync(path.join(resolvedFrameworkRoot, 'packages/tools/package.json'));
  const linkCandidate = hasCandidateToolchain
    ? [{ command: process.execPath, args: [monorepoScript, 'link-consumer', path.resolve(runtimeRoot)] }]
    : [];
  return [
    { command: 'npm', args: ['ci', '--ignore-scripts'] },
    {
      command: 'npm',
      args: ['install', '--save-dev', '--ignore-scripts', '--no-audit', '--no-fund', resolvedFrameworkRoot],
    },
    ...linkCandidate,
    {
      command: process.execPath,
      args: [
        'node_modules/@tantawowa/hosanna-tools/dist/cli.js',
        'sdk:install',
      ],
    },
    // SDK dependency reconciliation can replace links with registry packages.
    // Reapply them before subsequent fixture generation and host builds.
    ...linkCandidate,
    {
      command: process.execPath,
      args: ['scripts/sync-button-shadow-fixtures.mjs', '--fixture-root', '.button-shadow-fixtures'],
    },
  ];
}

export function createRuntimeEnvironment(runtimeRoot, environment = process.env) {
  const runtimeBin = path.join(runtimeRoot, 'node_modules', '.bin');
  return {
    ...environment,
    PATH: environment.PATH
      ? `${runtimeBin}${path.delimiter}${environment.PATH}`
      : runtimeBin,
  };
}

export async function materializeContractRigRuntime({
  frameworkRoot = defaultFrameworkRoot(),
  keep = false,
  execute = run,
} = {}) {
  const runtimeRoot = await mkdtemp(path.join(tmpdir(), 'hosanna-rigs-'));
  let cleaned = false;
  const cleanup = async () => {
    if (cleaned || keep) return;
    cleaned = true;
    await rm(runtimeRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };

  try {
    await cp(appRoot, runtimeRoot, {
      recursive: true,
      verbatimSymlinks: true,
      filter: includeMaterializedAppPath,
    });
    await cp(path.join(packageRoot, 'integration'), path.join(runtimeRoot, 'integration'), {
      recursive: true,
      verbatimSymlinks: true,
    });
    for (const filename of [
      'package.json',
      'package-lock.json',
      'tsconfig.integration.json',
      'vitest.integration.config.ts',
    ]) {
      await writeFile(
        path.join(runtimeRoot, filename),
        await readFile(path.join(packageRoot, filename)),
      );
    }
    // Each runtime owns its raster output, including parallel CI shards.
    const fixtureRoot = path.join(runtimeRoot, '.button-shadow-fixtures');
    for (const entry of ['generate-shadow-assets.mjs', 'shadow-effect-fixtures.mjs', 'shadow-source.json', 'assets']) {
      await cp(path.join(packageRoot, '../roku-effect-native', entry), path.join(fixtureRoot, entry), { recursive: true });
    }
    for (const step of createMaterializationPlan(frameworkRoot, runtimeRoot)) {
      await execute(step.command, step.args, { cwd: runtimeRoot, env: process.env });
    }
    return { runtimeRoot, cleanup };
  } catch (error) {
    await rm(runtimeRoot, { recursive: true, force: true });
    throw error;
  }
}

export async function clonePreparedContractRigRuntime({
  sourceRuntimeRoot,
  keep = false,
} = {}) {
  if (!sourceRuntimeRoot) throw new Error('sourceRuntimeRoot is required');
  const resolvedSourceRuntimeRoot = path.resolve(sourceRuntimeRoot);
  const runtimeRoot = await mkdtemp(path.join(tmpdir(), 'hosanna-rigs-shard-'));
  let cleaned = false;
  const cleanup = async () => {
    if (cleaned || keep) return;
    cleaned = true;
    await rm(runtimeRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };

  try {
    await cp(resolvedSourceRuntimeRoot, runtimeRoot, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (source) => includePreparedClonePath(resolvedSourceRuntimeRoot, source),
    });
    await symlink(path.join(resolvedSourceRuntimeRoot, 'node_modules'), path.join(runtimeRoot, 'node_modules'), 'dir');
    await symlink(path.join(resolvedSourceRuntimeRoot, 'hosanna-ui'), path.join(runtimeRoot, 'hosanna-ui'), 'dir');
    return { runtimeRoot, cleanup };
  } catch (error) {
    await rm(runtimeRoot, { recursive: true, force: true });
    throw error;
  }
}

export function parseMaterializeRuntimeArguments(argv, environment = process.env) {
  const keep = argv.includes('--keep');
  const githubEnv = argv.includes('--github-env');
  if (githubEnv && !keep) {
    throw new Error('--github-env requires --keep so the exported runtime remains available.');
  }
  if (githubEnv && !environment.GITHUB_ENV) {
    throw new Error('GITHUB_ENV is required with --github-env');
  }
  return { keep, githubEnv };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { keep, githubEnv } = parseMaterializeRuntimeArguments(process.argv.slice(2));
  const runtime = await materializeContractRigRuntime({ keep });
  console.info(runtime.runtimeRoot);
  if (githubEnv) {
    await appendFile(process.env.GITHUB_ENV, `HS_REGRESSION_RUNTIME_ROOT=${runtime.runtimeRoot}\n`);
  }
  if (!keep) await runtime.cleanup();
}
