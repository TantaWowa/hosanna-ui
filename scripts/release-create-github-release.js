#!/usr/bin/env node
/* eslint-disable no-undef */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const version = process.argv[2];
if (!version) {
  console.error('Usage: release-create-github-release.js <version>');
  process.exit(1);
}

const repo = process.env.GITHUB_REPOSITORY || 'TantaWowa/hosanna-ui';
const tagName = `v${version}`;
const releaseName = `Release v${version}`;
const changelogPath = path.resolve(__dirname, '../CHANGELOG.md');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function runGh(args, options = {}) {
  return spawnSync('gh', args, {
    encoding: 'utf8',
    ...options,
  });
}

function getReleaseNotes() {
  const changelog = fs.readFileSync(changelogPath, 'utf8');
  const lines = changelog.split(/\r?\n/);
  const startPattern = new RegExp(`^#{1,6} \\[${escapeRegExp(version)}\\]`);

  const startIndex = lines.findIndex((line) => startPattern.test(line));
  if (startIndex === -1) {
    throw new Error(`Could not find changelog section for ${version}`);
  }

  let endIndex = lines.length;
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    if (/^#{1,6} \[\d+\.\d+\.\d+/.test(lines[i])) {
      endIndex = i;
      break;
    }
  }

  return lines.slice(startIndex, endIndex).join('\n').trim() + '\n';
}

const existingRelease = runGh(['release', 'view', tagName, '--repo', repo]);
if (existingRelease.status === 0) {
  console.log(`==> GitHub Release ${tagName} already exists; skipping create`);
  process.exit(0);
}

const notes = getReleaseNotes();
console.log(`==> Creating GitHub Release ${tagName}`);

const createRelease = runGh(
  [
    'release',
    'create',
    tagName,
    '--repo',
    repo,
    '--title',
    releaseName,
    '--notes-file',
    '-',
    '--verify-tag',
  ],
  { input: notes, stdio: ['pipe', 'inherit', 'inherit'] }
);

if (createRelease.status !== 0) {
  process.exit(createRelease.status || 1);
}
