import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

const packageRoot = resolve(__dirname, '..');
const fixtureRoots: string[] = [];

function runRelease(args: string[], exitCode = 0, includeCoordinator = true) {
  const root = mkdtempSync(join(tmpdir(), 'hosanna monorepo release '));
  fixtureRoots.push(root);
  const packageScripts = join(root, 'packages', 'supported-apis', 'scripts');
  const caller = join(root, 'unrelated caller');
  mkdirSync(packageScripts, { recursive: true });
  mkdirSync(join(root, 'scripts'));
  mkdirSync(caller);
  const wrapper = join(packageScripts, 'release.sh');
  copyFileSync(join(packageRoot, 'scripts/release.sh'), wrapper);
  const trace = join(root, 'release-call.json');
  if (includeCoordinator) {
    writeFileSync(join(root, 'scripts', 'monorepo-release.mjs'), `
      import { writeFileSync } from 'node:fs';
      writeFileSync(process.env.RELEASE_TEST_TRACE, JSON.stringify(process.argv.slice(2)));
      process.exit(Number(process.env.RELEASE_TEST_EXIT_CODE));
    `);
  }
  const result = spawnSync('bash', [wrapper, ...args], {
    cwd: caller,
    encoding: 'utf8',
    timeout: 10_000,
    env: {
      PATH: [dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter),
      RELEASE_TEST_TRACE: trace,
      RELEASE_TEST_EXIT_CODE: String(exitCode),
    },
  });
  return { result, trace };
}

afterEach(() => {
  for (const root of fixtureRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

// Authorization, validation failures, versioning, and publication are covered
// by the root release coordinator's contracts. This package owns only delegation.
describe('monorepo release entry point', () => {
  it('selects this package and preserves arguments from an unrelated working directory', () => {
    const args = ['patch', '--dry-run', 'argument with spaces'];
    const { result, trace } = runRelease(args);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(trace, 'utf8'))).toEqual(['supported-apis', ...args]);
  });

  it('propagates a rejected release without masking the coordinator exit status', () => {
    const { result } = runRelease(['minor', '--publish'], 23);
    expect(result.status).toBe(23);
  });

  it('fails when the monorepo coordinator is unavailable', () => {
    const { result } = runRelease(['patch', '--publish'], 0, false);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('monorepo-release.mjs');
  });
});
