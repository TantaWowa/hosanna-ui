#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const frameworkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveVitestWorkerCount(env = process.env, platform = process.platform) {
  const defaultCount = platform === 'darwin' ? '4' : '2';
  const value = env.HOSANNA_TEST_WORKERS?.trim() || defaultCount;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 16) {
    throw new Error('HOSANNA_TEST_WORKERS must be an integer between 1 and 16.');
  }
  return count;
}

export function vitestLeafArgs(env = process.env, platform = process.platform) {
  return [
    '--run',
    "--testNamePattern=^(?!.*not-ci:)",
    '--fileParallelism',
    '--maxWorkers', String(resolveVitestWorkerCount(env, platform)),
    '--reporter=dot',
    '--silent',
  ];
}

export async function runVitestLeaf(env = process.env) {
  const executable = path.join(frameworkRoot, 'node_modules/vitest/vitest.mjs');
  const exitCode = await spawnAndWait(process.execPath, [executable, ...vitestLeafArgs(env)], {
    cwd: frameworkRoot,
    env: {
      ...env,
      NODE_OPTIONS: mergeNodeOptions(env.NODE_OPTIONS, '--max-old-space-size=8000'),
    },
  });
  if (exitCode !== 0) process.exitCode = exitCode;
}

function mergeNodeOptions(current, required) {
  return current?.includes('--max-old-space-size') ? current : [current, required].filter(Boolean).join(' ');
}

function spawnAndWait(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`Vitest leaf was terminated by ${signal}.`));
      else resolve(code ?? 1);
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runVitestLeaf();
}
