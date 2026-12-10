#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { materializeContractRigRuntime } from './materialize-runtime.mjs';

const vitePort = Number(process.env.HS_VITE_PORT ?? 5170);
if (!Number.isInteger(vitePort) || vitePort < 1 || vitePort > 65535) {
  throw new Error(`HS_VITE_PORT must be an integer from 1 to 65535; received "${process.env.HS_VITE_PORT}"`);
}

const runtime = await materializeContractRigRuntime();
const child = spawn('npx', [
  'hst',
  'run',
  'web',
  'dev',
  'browser',
  '--no-open',
  `--vitePort=${vitePort}`,
], {
  cwd: runtime.runtimeRoot,
  env: process.env,
  stdio: 'inherit',
});

const stop = (signal) => {
  child.kill(signal);
};
process.once('SIGINT', () => stop('SIGINT'));
process.once('SIGTERM', () => stop('SIGTERM'));

const exitCode = await new Promise((resolve, reject) => {
  child.once('error', reject);
  child.once('exit', (code) => resolve(code ?? 1));
});
await runtime.cleanup();
process.exitCode = exitCode;
