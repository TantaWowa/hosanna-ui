#!/usr/bin/env node

import { spawn } from 'child_process';

const FILTERED_ERRORS = ['TS5097', 'TS2578'];

function shouldFilterLine(line: string): boolean {
  return FILTERED_ERRORS.some(code => line.includes(`error ${code}:`));
}

function processChunk(
  data: Buffer | string,
  state: { buffer: string },
  stream: NodeJS.WriteStream,
): void {
  state.buffer += data.toString();
  const lines = state.buffer.split('\n');
  state.buffer = lines.pop() ?? '';
  for (const line of lines) {
    if (!shouldFilterLine(line)) {
      stream.write(`${line}\n`);
    }
  }
}

function flush(state: { buffer: string }, stream: NodeJS.WriteStream): void {
  if (!state.buffer) return;
  for (const line of state.buffer.split('\n')) {
    if (!shouldFilterLine(line)) {
      stream.write(`${line}\n`);
    }
  }
  state.buffer = '';
}

export function runTscFilter(argv = process.argv.slice(2)): void {
  const configIndex = argv.findIndex(arg => arg.endsWith('.json'));
  const configFile = configIndex >= 0 ? argv[configIndex] : undefined;
  const otherArgs = argv.filter((_arg, index) => index !== configIndex);

  if (!configFile) {
    console.error('Usage: node tsc-filter.js <tsconfig.json> [tsc-args...]');
    process.exit(1);
  }

  const npxCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const tsc = spawn(npxCommand, ['tsc', '-p', configFile, ...otherArgs], {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: false,
    cwd: process.env.HS_APP_ROOT || process.cwd(),
  });

  const stdout = { buffer: '' };
  const stderr = { buffer: '' };

  tsc.stdout.on('data', data => processChunk(data, stdout, process.stdout));
  tsc.stderr.on('data', data => processChunk(data, stderr, process.stderr));

  tsc.on('close', code => {
    flush(stdout, process.stdout);
    flush(stderr, process.stderr);
    process.exit(code ?? 0);
  });

  tsc.on('error', error => {
    console.error('Failed to spawn tsc:', error);
    process.exit(1);
  });
}

if (require.main === module) {
  runTscFilter();
}
