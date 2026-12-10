#!/usr/bin/env node

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createRuntimeEnvironment,
  materializeContractRigRuntime,
} from './materialize-runtime.mjs';

const HST_CLI = 'node_modules/@tantawowa/hosanna-tools/dist/cli.js';
const VITE_CLI = 'node_modules/vite/bin/vite.js';
const SUPPORTED_TARGETS = new Set(['web', 'roku', 'all']);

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

export function createBuildVerificationPlan(target) {
  if (!SUPPORTED_TARGETS.has(target)) {
    throw new Error(`Expected web, roku, or all; received "${target}"`);
  }

  const steps = [];
  if (target === 'web' || target === 'all') {
    steps.push(
      {
        label: 'Web source generation',
        command: process.execPath,
        args: [HST_CLI, 'generate:all', '--rootFolder', './src'],
      },
      {
        label: 'Web production build',
        command: process.execPath,
        args: [VITE_CLI, 'build', '--config', 'vite.config.ts'],
      },
    );
  }
  if (target === 'roku' || target === 'all') {
    steps.push(
      {
        label: 'Roku source generation',
        command: process.execPath,
        args: [HST_CLI, 'generate:all', '--rootFolder', './src'],
      },
      {
        label: 'Roku production build',
        command: process.execPath,
        args: [
          HST_CLI,
          'build',
          'roku',
          'prod',
          'device',
          '--hsconfig',
          'platforms/hsconfig-roku.prod.json',
          '--non-interactive',
        ],
      },
    );
  }
  return steps;
}

export async function verifyBuildsInRuntime({
  runtimeRoot,
  target = 'all',
  execute = run,
} = {}) {
  if (!runtimeRoot) throw new Error('runtimeRoot is required');
  const env = createRuntimeEnvironment(runtimeRoot);
  for (const step of createBuildVerificationPlan(target)) {
    console.info(`\nVerifying ${step.label} in ${runtimeRoot}`);
    await execute(step.command, step.args, { cwd: runtimeRoot, env });
  }
}

export async function verifyDisposableBuilds({
  target = 'all',
  frameworkRoot,
  materialize = materializeContractRigRuntime,
  execute = run,
} = {}) {
  const runtime = await materialize({ frameworkRoot });
  try {
    await verifyBuildsInRuntime({ runtimeRoot: runtime.runtimeRoot, target, execute });
  } finally {
    await runtime.cleanup();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.argv[2] ?? 'all';
  await verifyDisposableBuilds({ target });
}
