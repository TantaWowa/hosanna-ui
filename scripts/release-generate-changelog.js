#!/usr/bin/env node
/* eslint-disable no-console */
/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require('child_process');

const version = process.argv[2];
if (!version) {
  console.error('Usage: node scripts/release-generate-changelog.js <version>');
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: options.stdio || 'pipe',
    maxBuffer: 20 * 1024 * 1024,
    ...options,
  });

  if (result.status !== 0) {
    const stderr = result.stderr ? `\n${result.stderr.trim()}` : '';
    throw new Error(`${command} ${args.join(' ')} failed${stderr}`);
  }

  return result.stdout ? result.stdout.trim() : '';
}

function previousTag() {
  const result = spawnSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*'], {
    encoding: 'utf8',
  });

  return result.status === 0 ? result.stdout.trim() : '';
}

const args = [
  'ai-changelog',
  '--version',
  version,
  '--to',
  'HEAD',
  '--write',
];

const tag = previousTag();
if (tag) {
  args.push('--from', tag);
}

console.log(`==> Generating AI changelog for ${version}${tag ? ` from ${tag}` : ''}`);
run('npx', args, { stdio: 'inherit' });
