#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clonePreparedContractRigRuntime,
  createRuntimeEnvironment,
  materializeContractRigRuntime,
} from './materialize-runtime.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HST_CLI = 'node_modules/@tantawowa/hosanna-tools/dist/cli.js';
const TYPESCRIPT_CLI = 'node_modules/typescript/bin/tsc';
const PLAYWRIGHT_CLI = 'node_modules/playwright/cli.js';
const VITEST_CLI = 'node_modules/vitest/vitest.mjs';
const SHARD_PORT_STRIDE = 100;
const TEST_PORT_DEFAULTS = {
  HS_TEST_MANAGEMENT_PORT: 59650,
  HS_TEST_WEB_APP_PORT: 59660,
  HS_TEST_DEVICE_APP_PORT: 59680,
  HS_TEST_EXTENSION_PORT: 59700,
  HS_TEST_VITE_PORT: 6174,
  HS_TEST_BROWSER_PORT: 60300,
  HS_TEST_ASSET_PORT: 6184,
};
// File durations from hosted regression job 149907074947. Balance wall time across VMs.
export const JOURNEY_DURATION_ESTIMATES_SECONDS = {
  'certification/platform-certification.test.ts': 224,
  'collection/audio-guide-initial-focus.test.ts': 169,
  'collection/epg-data-refresh.test.ts': 27,
  'collection/essential-collection.test.ts': 91,
  'collection/focus-percent.test.ts': 453,
  'collection/focus-transitions.test.ts': 753,
  'collection/leading-edge-rail-focus.test.ts': 127,
  'collection/repeat-focus-handover.test.ts': 39,
  'collection/selection.test.ts': 22,
  'collection/supplementary-header-long-press.test.ts': 36,
  'component-libraries/component-library-assets.test.ts': 57,
  'component-libraries/component-library.test.ts': 53,
  'controls/essential-controls.test.ts': 92,
  'controls/pill-shape-sizing.test.ts': 23,
  'controls/shape-focus-transitions.test.ts': 22,
  'controls/shape-layout-bounds.test.ts': 30,
  'dialogs/dialogs.test.ts': 74,
  'fragments/fragments.test.ts': 85,
  'fragments/layout-cache-bound-geometry.test.ts': 47,
  'fragments/shape-focus-geometry.test.ts': 50,
  'images/animated-image.test.ts': 23,
  'images/images.test.ts': 67,
  'images/video-thumbnails.test.ts': 27,
  'input/input-methods.test.ts': 187,
  'labels/labels.test.ts': 57,
  'layout/essential-layouts.test.ts': 79,
  'navigation/history.test.ts': 23,
  'scenegraph/button-shadows.test.ts': 38,
  'scenegraph/field-contract.test.ts': 53,
  'scenegraph/poster-effect.test.ts': 183,
  'scenegraph/task-initialization.test.ts': 73,
  'scenegraph/video-task.test.ts': 28,
  'smoke/launch.test.ts': 20,
  'video/live-timeline.test.ts': 20,
  'viewmodel/view-model-binding.test.ts': 41,
};

export function createSpawnOptions(options, platform = process.platform) {
  return {
    ...options,
    stdio: 'inherit',
    detached: platform !== 'win32',
  };
}

export function terminateProcessTree(
  child,
  signal,
  { platform = process.platform, kill = process.kill } = {},
) {
  if (!child.pid) return;
  try {
    if (platform === 'win32') child.kill(signal);
    else kill(-child.pid, signal);
  } catch (error) {
    if (error?.code !== 'ESRCH' && error?.code !== 'EPERM') throw error;
  }
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, createSpawnOptions(options));
    let interruptedSignal;
    let killTimeout;
    const interrupt = (signal) => {
      if (interruptedSignal) return;
      interruptedSignal = signal;
      terminateProcessTree(child, signal);
      killTimeout = setTimeout(() => terminateProcessTree(child, 'SIGKILL'), 5_000);
    };
    const onSigint = () => {
      interrupt('SIGINT');
    };
    const onSigterm = () => {
      interrupt('SIGTERM');
    };
    const finish = () => {
      clearTimeout(killTimeout);
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
    };
    process.on('SIGINT', onSigint);
    process.on('SIGTERM', onSigterm);
    child.once('error', (error) => {
      finish();
      reject(error);
    });
    child.once('exit', (code, signal) => {
      finish();
      terminateProcessTree(child, 'SIGTERM');
      if (code === 0 && !interruptedSignal) resolve();
      else reject(new Error(`${command} exited with ${interruptedSignal ?? signal ?? code}`));
    });
  });
}


export function createSemanticJourneyPreparationPlan(environment = process.env) {
  return [
    {
      label: 'source generation',
      command: process.execPath,
      args: [HST_CLI, 'generate:all', '--rootFolder', './src'],
    },
    {
      label: 'generated import postprocessing',
      command: process.execPath,
      args: ['scripts/postprocess-core-imports.mjs'],
    },
    {
      label: 'semantic journey typecheck',
      command: process.execPath,
      args: [TYPESCRIPT_CLI, '--project', 'tsconfig.integration.json'],
    },
    ...[{
      label: 'Playwright Chromium installation',
      command: process.execPath,
      args: [
        PLAYWRIGHT_CLI,
        'install',
        ...(environment.HS_TEST_HEADED === '1' ? [] : ['--only-shell']),
        'chromium',
      ],
    }],
  ];
}

export function createSemanticJourneyExecutionPlan(extraArgs = [], environment = process.env) {
  return [{
    label: 'Browser semantic journeys',
    command: process.execPath,
    args: [VITEST_CLI, 'run', '--config', 'vitest.integration.config.ts', ...extraArgs],
  }];
}

export function createSemanticJourneyPlan(extraArgs = [], environment = process.env) {
  return [
    ...createSemanticJourneyPreparationPlan(environment),
    ...createSemanticJourneyExecutionPlan(extraArgs, environment),
  ];
}

export async function runSemanticJourneysInRuntime({
  runtimeRoot,
  execute = run,
  extraArgs = [],
  artifactDirectory,
  environment = process.env,
  prepared = false,
} = {}) {
  if (!runtimeRoot) throw new Error('runtimeRoot is required');
  const resolvedArtifactDirectory = artifactDirectory ?? environment.HS_RIG_ARTIFACT_DIR ??
    path.join(packageRoot, 'test-results', 'semantic-journeys');
  const env = {
    ...createRuntimeEnvironment(runtimeRoot, environment),
    HS_RIG_ARTIFACT_DIR: path.resolve(resolvedArtifactDirectory),
  };
  const plan = prepared
    ? createSemanticJourneyExecutionPlan(extraArgs, env)
    : createSemanticJourneyPlan(extraArgs, env);
  for (const step of plan) {
    console.info(`\nRunning ${step.label} in ${runtimeRoot}`);
    await execute(step.command, step.args, { cwd: runtimeRoot, env });
  }
}

export async function prepareSemanticJourneyRuntime({
  runtimeRoot,
  execute = run,
  environment = process.env,
} = {}) {
  if (!runtimeRoot) throw new Error('runtimeRoot is required');
  const env = createRuntimeEnvironment(runtimeRoot, environment);
  for (const step of createSemanticJourneyPreparationPlan(env)) {
    console.info(`\nRunning ${step.label} in ${runtimeRoot}`);
    await execute(step.command, step.args, { cwd: runtimeRoot, env });
  }
}

export async function runDisposableSemanticJourneys({
  frameworkRoot,
  materialize = materializeContractRigRuntime,
  execute = run,
  extraArgs = [],
  artifactDirectory,
  environment = process.env,
  runtimeRoot = environment.HS_REGRESSION_RUNTIME_ROOT,
} = {}) {
  if (runtimeRoot) {
    await runSemanticJourneysInRuntime({
      runtimeRoot,
      execute,
      extraArgs,
      artifactDirectory,
      environment,
    });
    return;
  }
  const runtime = await materialize({ frameworkRoot });
  try {
    await runSemanticJourneysInRuntime({
      runtimeRoot: runtime.runtimeRoot,
      execute,
      extraArgs,
      artifactDirectory,
      environment,
    });
  } finally {
    await runtime.cleanup();
  }
}

export function createShardEnvironment(environment, shardNumber) {
  if (!Number.isInteger(shardNumber) || shardNumber < 1) {
    throw new Error(`Expected a positive shard number; received "${shardNumber}"`);
  }
  const result = { ...environment };
  const offset = (shardNumber - 1) * SHARD_PORT_STRIDE;
  for (const [name, fallback] of Object.entries(TEST_PORT_DEFAULTS)) {
    const port = Number(environment[name] ?? fallback) + offset;
    if (!Number.isInteger(port) || port < 1 || port > 65_535) {
      throw new Error(`${name} shard ${shardNumber} port exceeds 65535: ${port}`);
    }
    result[name] = String(port);
  }
  return result;
}

export function createBalancedJourneyShards(
  files,
  shardCount,
  durationEstimates = JOURNEY_DURATION_ESTIMATES_SECONDS,
) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`Expected shardCount to be a positive integer; received "${shardCount}"`);
  }
  const uniqueFiles = [...new Set(files)].sort();
  if (uniqueFiles.length === 0) return [];
  const shards = Array.from(
    { length: Math.min(shardCount, uniqueFiles.length) },
    () => ({ files: [], estimatedSeconds: 0 }),
  );
  const weightedFiles = uniqueFiles
    .map((file) => ({ file, estimatedSeconds: durationEstimates[file] ?? 30 }))
    .sort((left, right) => right.estimatedSeconds - left.estimatedSeconds || left.file.localeCompare(right.file));
  for (const weightedFile of weightedFiles) {
    const shard = shards.reduce((lightest, candidate) =>
      candidate.estimatedSeconds < lightest.estimatedSeconds ? candidate : lightest);
    shard.files.push(weightedFile.file);
    shard.estimatedSeconds += weightedFile.estimatedSeconds;
  }
  return shards;
}

export async function listSemanticJourneyFiles() {
  const integrationRoot = path.join(packageRoot, 'integration');
  const entries = await readdir(integrationRoot, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts'))
    .map((entry) => path.relative(integrationRoot, path.join(entry.parentPath, entry.name)))
    .sort();
}

export async function runSemanticJourneyShards({
  shards = 1,
  frameworkRoot,
  extraArgs = [],
  journeyFiles,
  artifactDirectory,
  environment = process.env,
  runShard = runDisposableSemanticJourneys,
  prepareSharedRuntime = prepareSemanticJourneyRuntime,
  cloneSharedRuntime = clonePreparedContractRigRuntime,
  runPreparedShard = runSemanticJourneysInRuntime,
} = {}) {
  if (!Number.isInteger(shards) || shards < 1) {
    throw new Error(`Expected shards to be a positive integer; received "${shards}"`);
  }
  const selectedFiles = journeyFiles ?? await listSemanticJourneyFiles();
  const resolvedArtifactDirectory = artifactDirectory ?? environment.HS_RIG_ARTIFACT_DIR ??
    path.join(packageRoot, 'test-results', 'semantic-journeys');
  const shardPlans = createBalancedJourneyShards(selectedFiles, shards);
  if (environment.HS_REGRESSION_RUNTIME_ROOT && shardPlans.length > 1) {
    const sourceRuntimeRoot = environment.HS_REGRESSION_RUNTIME_ROOT;
    await prepareSharedRuntime({ runtimeRoot: sourceRuntimeRoot, environment });
    const results = await Promise.allSettled(shardPlans.map(async (shard, index) => {
      const shardNumber = index + 1;
      const runtime = await cloneSharedRuntime({ sourceRuntimeRoot });
      try {
        await runPreparedShard({
          runtimeRoot: runtime.runtimeRoot,
          extraArgs: [...extraArgs, ...shard.files],
          artifactDirectory: path.join(resolvedArtifactDirectory, `shard-${shardNumber}`),
          environment: createShardEnvironment(environment, shardNumber),
          prepared: true,
        });
      } finally {
        await runtime.cleanup();
      }
    }));
    const failures = results
      .filter((result) => result.status === 'rejected')
      .map((result) => result.reason);
    if (failures.length > 0) {
      throw new AggregateError(failures, `${failures.length} semantic journey shard(s) failed`);
    }
    return;
  }

  const results = await Promise.allSettled(shardPlans.map((shard, index) => {
    const shardNumber = index + 1;
    return runShard({
      frameworkRoot,
      extraArgs: [...extraArgs, ...shard.files],
      artifactDirectory: path.join(resolvedArtifactDirectory, `shard-${shardNumber}`),
      environment: createShardEnvironment(environment, shardNumber),
    });
  }));
  const failures = results
    .filter((result) => result.status === 'rejected')
    .map((result) => result.reason);
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} semantic journey shard(s) failed`);
  }
}

export function parseSemanticJourneyArguments(arguments_, environment = process.env) {
  const shardArgument = arguments_.find(argument => argument.startsWith('--shards='));
  const platformArgument = arguments_.find(argument => argument.startsWith('--platform='));
  const platform = platformArgument?.slice('--platform='.length) ?? environment.HS_TEST_PLATFORM ?? 'browser';
  if (!['roku', 'browser', 'web'].includes(platform)) throw new Error('Hosanna UI launches only Roku or Roku emulated in web.');
  if (arguments_.some(argument => argument.startsWith('--mode='))) throw new Error('Native journey modes have been removed.');
  const journeyFiles = arguments_.filter(argument => argument !== shardArgument && argument !== platformArgument);
  return {
    shards: shardArgument ? Number(shardArgument.slice('--shards='.length)) : 1,
    journeyFiles: journeyFiles.length ? journeyFiles : undefined,
    environment: { ...environment, HS_TEST_PLATFORM: platform, HS_TEST_TARGET: 'web' },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const options = parseSemanticJourneyArguments(process.argv.slice(2));
  await runSemanticJourneyShards({
    ...options,
  });
}
