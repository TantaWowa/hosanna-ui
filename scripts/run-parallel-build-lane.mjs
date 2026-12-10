#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parallelValidationHost } from './prepare-parallel-validation-host.mjs';

const frameworkRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hstCli = path.join(frameworkRoot, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js');
const lane = process.argv[2];
const definitions = {
  web: ['browser', 'dev', 'emulator', '--output-root', '.hosanna-tools/build/parallel/web'],
  'roku-dev': ['roku', 'dev', 'device', '--hsc-project', 'platforms/hsconfig-roku.dev.json', '--output-root', '.hosanna-tools/build/parallel/roku-dev'],
  'roku-prod': ['roku', 'prod', 'device', '--hsc-project', 'platforms/hsconfig-roku.prod.json', '--output-root', '.hosanna-tools/build/parallel/roku-prod'],
};

if (!definitions[lane]) {
  throw new Error(`Unknown parallel build lane: ${lane ?? '<missing>'}`);
}

const exitCode = await run(process.execPath, [
  hstCli,
  'build',
  ...definitions[lane],
  '--non-interactive',
], parallelValidationHost);
process.exitCode = exitCode;

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`${lane} build was terminated by ${signal}.`));
      else resolve(code ?? 1);
    });
  });
}
