#!/usr/bin/env node
/* eslint-disable no-undef */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const releasedVersion = process.argv[2];
if (!releasedVersion) {
  console.error('Usage: release-bump-next.js <version>');
  process.exit(1);
}

const nextVersion = `${releasedVersion}-next`;
const packagePath = path.resolve(__dirname, '../package.json');
const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + '\n');

const packageLockPath = path.resolve(__dirname, '../package-lock.json');
if (fs.existsSync(packageLockPath)) {
  const lockfile = JSON.parse(fs.readFileSync(packageLockPath, 'utf8'));
  lockfile.version = nextVersion;
  if (lockfile.packages?.['']) {
    lockfile.packages[''].version = nextVersion;
  }
  fs.writeFileSync(packageLockPath, JSON.stringify(lockfile, null, 2) + '\n');
}

console.log(`==> Bumped to ${nextVersion} for next development cycle`);

// Only commit and push -next version when releasing from main.
const branch = execSync('git branch --show-current', { encoding: 'utf8' }).trim();
if (branch === 'main') {
  execSync('git add package.json package-lock.json', { stdio: 'inherit' });
  execSync(`git commit -m "chore: bump version to ${nextVersion}"`, { stdio: 'inherit' });
  execSync('git push origin main', { stdio: 'inherit' });
  console.log(`==> Main branch updated to ${nextVersion}`);
} else {
  console.log(`==> Skipping -next bump commit (not on main, current branch: ${branch})`);
}
