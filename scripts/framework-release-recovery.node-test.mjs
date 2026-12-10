import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { recoverFrameworkRelease } from './framework-release-recovery.mjs';

const repository = 'TantaWowa/hosanna-ui';
const packageName = '@tantawowa/hosanna-ui';
const branch = 'release/main-current-123';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const result = (value, status = 0) => ({ status, stdout: JSON.stringify(value), stderr: '' });

function fixture(t, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'framework-recovery-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const cwd = path.join(directory, 'work');
  const remote = path.join(directory, 'remote.git');
  const version = options.version || '2.0.0';
  const sourceVersion = options.sourceVersion || '2.0.0';
  const bump = options.bump || 'current';
  const fixtureBranch = `release/main-${bump}-123`;
  fs.mkdirSync(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Recovery Test');
  git('config', 'user.email', 'test@example.com');
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: packageName, version: sourceVersion, private: true }));
  fs.writeFileSync(path.join(cwd, 'package-lock.json'), JSON.stringify({ name: packageName, version: sourceVersion, lockfileVersion: 3, packages: { '': { name: packageName, version: sourceVersion } } }));
  fs.writeFileSync(path.join(cwd, 'CHANGELOG.md'), '# Changelog\n');
  fs.writeFileSync(path.join(cwd, '.gitignore'), 'artifacts/\n');
  git('add', '.');
  git('commit', '-m', 'Approved framework source');
  const source = git('rev-parse', 'HEAD');
  git('checkout', '-b', fixtureBranch);
  fs.appendFileSync(path.join(cwd, 'CHANGELOG.md'), `\n## ${version}\n\nFramework npm release.\n`);
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: packageName, version, private: true }));
  fs.writeFileSync(path.join(cwd, 'package-lock.json'), JSON.stringify({ name: packageName, version, lockfileVersion: 3, packages: { '': { name: packageName, version } } }));
  options.editRelease?.(cwd);
  git('add', '.');
  git('commit', '-m', options.releaseMessage || `chore(release): v${version}`);
  const release = git('rev-parse', 'HEAD');
  git('tag', '-a', `v${version}`, '-m', `v${version}`);
  execFileSync('git', ['init', '--bare', remote], { stdio: 'ignore' });
  git('remote', 'add', 'origin', remote);
  git('push', 'origin', 'main', fixtureBranch, `v${version}`);
  git('checkout', 'main');
  const staging = path.join(directory, 'staging');
  fs.mkdirSync(path.join(staging, 'package'), { recursive: true });
  fs.writeFileSync(path.join(staging, 'package', 'package.json'), JSON.stringify({ name: packageName, version, ...options.pkg }));
  fs.writeFileSync(path.join(staging, 'package', 'dist-manifest.json'), JSON.stringify({
    schemaVersion: 2, artifact: 'npm-sdk', packageName, version, sourceCommit: source, ...options.manifest,
  }));
  const tgz = path.join(directory, `tantawowa-hosanna-ui-${version}.tgz`);
  execFileSync('tar', ['-czf', tgz, 'package'], { cwd: staging });
  const bytes = fs.readFileSync(tgz);
  const env = {
    ...process.env, APPROVED_SHA: source, BUMP: bump, RELEASE_MODE: 'main', TARGET_BRANCH: 'main',
    EXPECTED_VERSION: version, RECOVERY_RUN_ID: '123', ARTIFACT_SHA256: hash(bytes), GH_TOKEN: 'fixture-gh-token',
    GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: repository, GITHUB_REF: 'refs/heads/main',
    GITHUB_WORKFLOW_REF: `${repository}/.github/workflows/release.yml@refs/heads/main`,
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://fixture.actions.githubusercontent.com/token',
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture-oidc-token', GITHUB_OUTPUT: path.join(directory, 'output'),
    ...options.env,
  };
  const calls = [];
  const runInfo = {
    id: 123, status: 'completed', conclusion: 'failure', event: 'workflow_dispatch', head_branch: 'main',
    head_sha: source, path: '.github/workflows/release.yml', repository: { full_name: repository }, head_repository: { full_name: repository },
    ...options.runInfo,
  };
  let publishedBytes;
  const run = (program, args, settings) => {
    calls.push([program, ...args]);
    const intercepted = options.intercept?.(program, args, settings);
    if (intercepted) return intercepted;
    if (program === 'gh') {
      if (args[0] === 'api') {
        return result(args[1].includes('/artifacts?')
          ? { total_count: 1, artifacts: [{ name: 'framework-npm-sdk', expired: false }] } : runInfo);
      }
      assert.deepEqual(args.slice(0, 7), ['run', 'download', '123', '--repo', repository, '--name', 'framework-npm-sdk']);
      const download = args[args.indexOf('--dir') + 1];
      fs.mkdirSync(download, { recursive: true });
      fs.copyFileSync(tgz, path.join(download, path.basename(tgz)));
      return { status: 0, stdout: '' };
    }
    if (program === 'npm') {
      if (args[0] === 'view' && args[2] === 'versions') return options.registry || result({ error: { code: 'E404' } }, 1);
      if (args[0] === 'view' && args[2] === 'dist.tarball') return result(`https://registry.npmjs.org/${packageName}/-/hosanna-ui-${version}.tgz`);
      assert.equal(args[0], 'publish');
      publishedBytes = fs.readFileSync(args[1]);
      return options.publishResult || { status: 0, stdout: '+ @tantawowa/hosanna-ui@2.0.0\n' };
    }
    if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url') return { status: 0, stdout: `https://github.com/${repository}.git\n` };
    return spawnSync(program, args, settings);
  };
  const fetchImpl = async (url, init) => {
    calls.push(['fetch', String(url)]);
    assert.equal(init.redirect, 'error');
    return { ok: true, arrayBuffer: async () => options.publishedBytes || bytes };
  };
  return {
    cwd, source, release, env, calls, bytes, git,
    execute: (publish = false) => recoverFrameworkRelease({ env, cwd, publish, run, fetchImpl, log: () => {} }),
    mutations: () => calls.filter(([program, action]) => (program === 'npm' && action === 'publish') || (program === 'git' && ['checkout', 'tag', 'push', 'reset'].includes(action))),
    publishedBytes: () => publishedBytes,
  };
}

test('preview verifies the artifact and release refs without publishing or changing checkout', async (t) => {
  const f = fixture(t);
  const receipt = await f.execute();
  assert.equal(receipt.releaseCommit, f.release);
  assert.equal(receipt.released_version, '2.0.0');
  assert.equal(receipt.published, false);
  assert.deepEqual(f.mutations(), []);
  assert.equal(f.git('branch', '--show-current'), 'main');
  assert.ok(!fs.existsSync(f.env.GITHUB_OUTPUT));
  assert.deepEqual(fs.readFileSync(path.join(f.cwd, 'artifacts/framework-release-recovery/tantawowa-hosanna-ui-2.0.0.tgz')), f.bytes);
});

test('publication uses the approved bytes once, keeps the existing tag and checks out the existing release', async (t) => {
  const f = fixture(t);
  const originalTag = f.git('rev-parse', 'refs/tags/v2.0.0');
  const receipt = await f.execute(true);
  assert.equal(receipt.published, true);
  assert.deepEqual(f.publishedBytes(), f.bytes);
  assert.deepEqual(f.mutations().map(([program, action]) => [program, action]), [['npm', 'publish'], ['git', 'checkout']]);
  assert.equal(f.git('rev-parse', 'HEAD'), f.release);
  assert.equal(f.git('rev-parse', 'refs/tags/v2.0.0'), originalTag);
  assert.equal(fs.readFileSync(f.env.GITHUB_OUTPUT, 'utf8'), `release_branch=${branch}\nreleased_version=2.0.0\nnpm_dist_tag=latest\n`);
  const publishArgs = f.calls.find(([program, action]) => program === 'npm' && action === 'publish');
  assert.ok(publishArgs.includes('--ignore-scripts'));
  assert.ok(publishArgs.includes('--registry=https://registry.npmjs.org'));
});

test('a matching already-published tarball skips duplicate publication and resumes bookkeeping', async (t) => {
  const f = fixture(t, { registry: result(['1.9.0', '2.0.0']) });
  const receipt = await f.execute(true);
  assert.equal(receipt.alreadyPublished, true);
  assert.equal(receipt.published, false);
  assert.deepEqual(f.mutations().map(([program, action]) => [program, action]), [['git', 'checkout']]);
  assert.equal(f.calls.filter(([program]) => program === 'fetch').length, 1);
});

test('a fresh Actions checkout with no local release branch recovers the verified remote commit', async (t) => {
  const f = fixture(t);
  f.git('branch', '-D', branch);
  await f.execute(true);
  assert.equal(f.git('branch', '--show-current'), branch);
  assert.equal(f.git('rev-parse', 'HEAD'), f.release);
  assert.deepEqual(f.mutations().at(-1), ['git', 'checkout', '-b', branch, f.release]);
});

test('patch, minor and major recovery accepts only the calculated package/lock version bookkeeping', async (t) => {
  for (const [bump, version] of [['patch', '2.0.1'], ['minor', '2.1.0'], ['major', '3.0.0']]) {
    await t.test(bump, async (st) => {
      const f = fixture(st, { sourceVersion: '2.0.0-next', bump, version });
      const receipt = await f.execute(true);
      assert.equal(receipt.released_version, version);
      assert.equal(f.git('branch', '--show-current'), `release/main-${bump}-123`);
    });
  }
});

test('an existing published version with different bytes fails before any mutation', async (t) => {
  const f = fixture(t, { registry: result(['2.0.0']), publishedBytes: Buffer.from('different archive') });
  await assert.rejects(f.execute(true), /differs from the approved artifact/);
  assert.deepEqual(f.mutations(), []);
});

test('run identity, artifact identity and release bookkeeping failures precede all mutation', async (t) => {
  const cases = [
    ['another repository', { runInfo: { repository: { full_name: 'someone/else' } } }, /failed framework release/],
    ['another source', { runInfo: { head_sha: 'a'.repeat(40) } }, /failed framework release/],
    ['another workflow', { runInfo: { path: '.github/workflows/other.yml' } }, /failed framework release/],
    ['not a failed run', { runInfo: { conclusion: 'success' } }, /failed framework release/],
    ['not a dispatch', { runInfo: { event: 'push' } }, /failed framework release/],
    ['wrong artifact hash', { env: { ARTIFACT_SHA256: '0'.repeat(64) } }, /does not match ARTIFACT_SHA256/],
    ['wrong package', { pkg: { name: '@someone/else' } }, /package identity/],
    ['wrong package version', { pkg: { version: '2.1.0' } }, /package identity/],
    ['wrong artifact source', { manifest: { sourceCommit: 'a'.repeat(40) } }, /package identity/],
    ['runtime code changed', { editRelease: (cwd) => fs.writeFileSync(path.join(cwd, 'runtime.ts'), 'export const changed = true;') }, /only changelog/],
    ['package dependency changed', { editRelease: (cwd) => {
      const location = path.join(cwd, 'package.json');
      fs.writeFileSync(location, JSON.stringify({ ...JSON.parse(fs.readFileSync(location)), dependencies: { unsafe: '1.0.0' } }));
    } }, /beyond version bookkeeping/],
    ['not release commit', { releaseMessage: 'Unrelated commit' }, /expected release commit/],
    ['missing publish identity', { env: { GITHUB_ACTIONS: 'false' } }, /Publication requires/],
    ['unsupported maintenance recovery', { env: { RELEASE_MODE: 'maintenance' } }, /main releases/],
  ];
  for (const [name, options, pattern] of cases) {
    await t.test(name, async (st) => {
      const f = fixture(st, options);
      await assert.rejects(f.execute(true), pattern);
      assert.deepEqual(f.mutations(), []);
      assert.equal(f.git('branch', '--show-current'), 'main');
    });
  }
});

test('tag/branch mismatch, changed refs, wrong parent and incorrect bump fail closed', async (t) => {
  for (const mode of ['mismatch', 'changed', 'parent', 'bump']) {
    await t.test(mode, async (st) => {
      let remoteReads = 0;
      const f = fixture(st, { intercept: (program, args, settings) => {
        if (program === 'git' && args[0] === 'ls-remote') {
          remoteReads++;
          const real = spawnSync(program, args, settings);
          if (mode === 'mismatch' || (mode === 'changed' && remoteReads === 2)) {
            return { ...real, stdout: real.stdout.replace(/^[0-9a-f]{40}(\s+refs\/heads\/)/m, `${'a'.repeat(40)}$1`) };
          }
        }
        if (program === 'git' && args.includes('--format=%P') && mode === 'parent') return { status: 0, stdout: 'a'.repeat(40) };
        if (program === 'git' && args[0] === 'show' && args[1]?.endsWith(':package.json') && mode === 'bump') {
          const real = spawnSync(program, args, settings);
          return { ...real, stdout: real.stdout.replace('2.0.0', '2.0.0-next') };
        }
        return undefined;
      } });
      await assert.rejects(f.execute(true), /same commit|only parent|stable package version/);
      assert.deepEqual(f.mutations(), []);
    });
  }
});

test('fresh registry errors and backwards versions cannot become first publication', async (t) => {
  for (const registry of [result({ error: { code: 'E401' } }, 1), result({ error: { code: 'ECONNRESET' } }, 1),
    { status: 1, stdout: 'not json', stderr: 'network error' }, result([]), result(['2.1.0']), result(['2.0.0', '3.0.0-next'])]) {
    await t.test(JSON.stringify(registry), async (st) => {
      const f = fixture(st, { registry });
      await assert.rejects(f.execute(true), /npm|published version/);
      assert.deepEqual(f.mutations(), []);
      const query = f.calls.find(([program, action]) => program === 'npm' && action === 'view');
      assert.ok(query.includes('--prefer-online'));
      assert.ok(query.includes('--offline=false'));
      assert.ok(query.some((arg) => arg.startsWith('--cache=')));
    });
  }
});

test('failed publication does not checkout or emit completion outputs', async (t) => {
  const f = fixture(t, { publishResult: { status: 1, stdout: '', stderr: 'publish refused' } });
  await assert.rejects(f.execute(true), /npm publish failed/);
  assert.deepEqual(f.mutations().map(([program, action]) => [program, action]), [['npm', 'publish']]);
  assert.equal(f.git('branch', '--show-current'), 'main');
  assert.ok(!fs.existsSync(f.env.GITHUB_OUTPUT));
});
