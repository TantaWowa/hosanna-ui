import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

import { describe, expect, it, onTestFinished } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');

function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-ui-release-bump-'));
  onTestFinished(() => fs.rmSync(root, { recursive: true, force: true }));
  const scriptsDir = path.join(root, 'scripts');
  const binDir = path.join(root, 'bin');

  fs.mkdirSync(scriptsDir);
  fs.mkdirSync(binDir);
  fs.copyFileSync(
    path.join(repoRoot, 'scripts', 'release-bump-next.js'),
    path.join(scriptsDir, 'release-bump-next.js'),
  );
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'fixture', version: '1.25.1' }, null, 2) + '\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(root, 'package-lock.json'),
    JSON.stringify(
      {
        name: 'fixture',
        version: '1.25.1',
        lockfileVersion: 3,
        packages: {
          '': {
            name: 'fixture',
            version: '1.25.1',
          },
        },
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  fs.writeFileSync(path.join(binDir, 'git'), '#!/usr/bin/env bash\necho feature/release-test\n', 'utf8');
  fs.chmodSync(path.join(binDir, 'git'), 0o755);

  return { root, binDir };
}

describe('release-bump-next', () => {
  it('updates package and lockfile versions for the next development cycle', () => {
    const { root, binDir } = createFixture();
    const result = spawnSync('node', ['scripts/release-bump-next.js', '1.25.1'], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binDir}${path.delimiter}${process.env.PATH || ''}`,
      },
    });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version).toBe(
      '1.25.1-next',
    );

    const lockfile = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    expect(lockfile.version).toBe('1.25.1-next');
    expect(lockfile.packages[''].version).toBe('1.25.1-next');
  });
});
