#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runParallelCommands } from './parallel-supervisor.mjs';
import {
  parallelValidationHost,
  prepareParallelValidationHost,
  verifyParallelValidationHost,
} from './prepare-parallel-validation-host.mjs';

const frameworkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hstCli = path.join(frameworkRoot, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js');
const prepareOnly = process.argv.includes('--prepare-only');
const skipPreflight = process.argv.includes('--skip-preflight');
const buildsOnly = process.argv.includes('--builds-only');

if (!skipPreflight) await runPreflight();
if (prepareOnly) process.exit(0);
if (!fs.existsSync(parallelValidationHost)) {
  throw new Error('Parallel validation host is missing. Run npm run validate:parallel:prepare first.');
}

const buildLanes = [
  nodeLane('web', 'scripts/run-parallel-build-lane.mjs', ['web']),
  nodeLane('roku-dev', 'scripts/run-parallel-build-lane.mjs', ['roku-dev']),
  nodeLane('roku-prod', 'scripts/run-parallel-build-lane.mjs', ['roku-prod']),
];
await runParallelCommands(buildsOnly ? buildLanes : [
  npmLane('lint', ['run', 'lint']),
  nodeLane('tests', 'scripts/run-vitest-leaf.mjs'),
  ...buildLanes,
]);
await verifyParallelValidationHost();
console.info('Parallel validation passed with canonical inputs unchanged and disjoint lane artifacts verified.');

async function runPreflight() {
  await runSerial('consumer dependencies', 'npm', ['run', 'validate:consumer-dependencies'], frameworkRoot);
  await runSerial('source generation', 'npm', ['run', 'generate'], frameworkRoot);
  const startedAt = Date.now();
  await prepareParallelValidationHost();
  console.info(`[preflight] deterministic host prepared in ${secondsSince(startedAt)}`);
  await runSerial('compiler install', process.execPath, [hstCli, 'compiler:install'], parallelValidationHost);
}

function npmLane(name, args) {
  return { name, command: 'npm', args, cwd: frameworkRoot, env: {} };
}

function nodeLane(name, script, args = []) {
  return { name, command: process.execPath, args: [path.join(frameworkRoot, script), ...args], cwd: frameworkRoot, env: {} };
}

async function runSerial(label, command, args, cwd) {
  const startedAt = Date.now();
  console.info(`[preflight] ${label} started`);
  const code = await spawnAndWait(command, args, cwd);
  if (code !== 0) throw new Error(`Preflight ${label} failed with exit code ${code}.`);
  console.info(`[preflight] ${label} passed in ${secondsSince(startedAt)}`);
}

function spawnAndWait(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`${command} was terminated by ${signal}.`));
      else resolve(code ?? 1);
    });
  });
}

function secondsSince(startedAt) {
  return `${((Date.now() - startedAt) / 1000).toFixed(2)}s`;
}
