import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

import { describe, expect, it, onTestFinished } from 'vitest';

const repoRoot = path.resolve(__dirname, '..');

function createFakeGhBin() {
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-ui-gh-'));
  onTestFinished(() => fs.rmSync(binDir, { recursive: true, force: true }));
  const ghPath = path.join(binDir, 'gh');

  fs.writeFileSync(
    ghPath,
    `#!/usr/bin/env bash
if [ "$1" = "release" ] && [ "$2" = "view" ]; then
  exit 1
fi
if [ "$1" = "release" ] && [ "$2" = "create" ]; then
  cat
  exit 0
fi
exit 2
`,
    'utf8',
  );
  fs.chmodSync(ghPath, 0o755);

  return binDir;
}

describe('release-create-github-release', () => {
  it('extracts release notes from level-two changelog headings', () => {
    const fakeGhBin = createFakeGhBin();
    const script = 'scripts/release-create-github-release.js';
    fs.mkdirSync(path.join(fakeGhBin, 'scripts'));
    fs.copyFileSync(path.join(repoRoot, script), path.join(fakeGhBin, script));
    fs.writeFileSync(path.join(fakeGhBin, 'CHANGELOG.md'), '# Changelog\n\n## [1.2.0]\n\nNew notes.\n\n## [1.1.0]\n\nOld notes.\n');
    const result = spawnSync('node', [script, '1.2.0'], {
      cwd: fakeGhBin,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${fakeGhBin}${path.delimiter}${process.env.PATH || ''}`,
      },
    });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('==> Creating GitHub Release v1.2.0');
    expect(result.stdout).toContain('## [1.2.0]\n\nNew notes.');
    expect(result.stdout).not.toContain('Old notes.');
  });
});
