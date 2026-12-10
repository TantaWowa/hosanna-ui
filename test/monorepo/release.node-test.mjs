import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { executeRelease, parseReleaseArgs, releaseVersion } from '../../scripts/monorepo-release.mjs';

const sourceSha = '1'.repeat(40);
const releaseSha = '2'.repeat(40);
const otherSha = '3'.repeat(40);
const fixtureRoots = [];

afterEach(() => {
  for (const root of fixtureRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture(settings = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna release contract '));
  fixtureRoots.push(root);
  const kind = settings.kind ?? 'npm';
  const id = kind === 'npm' ? 'eslint-plugin' : kind;
  const entry = { id, path: `${kind === 'npm' ? 'packages' : 'extensions'}/${id}`, name: `fixture-${id}`, kind };
  const packageRoot = path.join(root, entry.path);
  fs.mkdirSync(packageRoot, { recursive: true });
  const initial = {
    'package.json': '{ "name": "' + entry.name + '", "version": "1.2.3-next" }\n',
    'package-lock.json': '{ "name": "' + entry.name + '", "version": "1.2.3-next", "packages": { "": { "version": "1.2.3-next" }, "node_modules/example": { "version": "9.8.7" } } }\n',
    ...(kind === 'browser' ? { 'manifest.json': '{ "version": "1.2.3", "version_name": "1.2.3-next", "manifest_version": 3 }\n' } : {}),
  };
  if (settings.version) for (const name of Object.keys(initial)) initial[name] = initial[name].replaceAll('1.2.3-next', settings.version);
  for (const [name, contents] of Object.entries(initial)) fs.writeFileSync(path.join(packageRoot, name), contents);
  const calls = [];
  const state = { head: sourceSha, remoteMain: sourceSha, localTag: undefined, remoteTag: settings.existingTag, remoteBranch: settings.existingBranch, ...settings.state };
  const read = (name = 'package.json') => JSON.parse(fs.readFileSync(path.join(packageRoot, name), 'utf8'));
  const changed = () => Object.entries(initial)
    .filter(([name, bytes]) => fs.readFileSync(path.join(packageRoot, name), 'utf8') !== bytes)
    .map(([name]) => `${entry.path}/${name}`);
  const env = {
    GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: 'fixture/hosanna-ui',
    RELEASE_SOURCE_SHA: sourceSha, GH_TOKEN: 'fixture-token',
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.invalid', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture-token',
    VSCE_PAT: 'fixture-token',
    CHROME_EXTENSION_ID: 'fixture', CHROME_PUBLISHER_ID: 'fixture', CHROME_CLIENT_ID: 'fixture', CHROME_CLIENT_SECRET: 'fixture', CHROME_REFRESH_TOKEN: 'fixture',
    ...settings.env,
  };
  const run = (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd });
    if (command === 'git') {
      if (args[0] === 'status') return settings.dirty ? '?? unrelated.txt\0' : changed().map((file) => ` M ${file}\0`).join('');
      if (args[0] === 'rev-parse') return args[1] === 'HEAD^' ? sourceSha : state.head;
      if (args[0] === 'remote') return settings.origin ?? 'https://github.com/fixture/hosanna-ui.git';
      if (args[0] === 'ls-remote') {
        const ref = args[2];
        const value = ref === 'refs/heads/main' ? state.remoteMain : ref.startsWith('refs/tags/') ? state.remoteTag : state.remoteBranch;
        return value ? `${value}\t${ref}` : '';
      }
      if (args[0] === 'tag' && args[1] === '--list') return state.localTag ?? '';
      if (args[0] === 'branch' && args[1] === '--list') return state.localBranch ?? '';
      if (args[0] === 'diff') return args.includes('--cached') ? '' : [...changed(), ...(settings.unrelatedBuildChange ? ['unrelated.txt'] : [])].join('\0');
      if (args[0] === 'ls-files' || args[0] === 'add') return '';
      if (args[0] === 'switch') { state.localBranch = args[2]; return ''; }
      if (args[0] === 'commit') { state.head = releaseSha; return ''; }
      if (args[0] === 'tag') { state.localTag = args[1]; return ''; }
      if (args[0] === 'push') {
        if (settings.raceOnPush === 'branch') state.remoteBranch = otherSha;
        if (settings.raceOnPush === 'tag') state.remoteTag = otherSha;
        if (settings.raceOnPush === 'main') state.remoteMain = otherSha;
        assert.ok(args.includes(`--force-with-lease=refs/heads/release/${id}/v${settings.version ?? '1.2.4'}:`));
        assert.ok(args.includes(`--force-with-lease=refs/tags/${id}/v${settings.version ?? '1.2.4'}:`));
        assert.equal(args.some((arg) => arg.includes('refs/heads/main')), false);
        if (state.remoteBranch || state.remoteTag) throw new Error('expected-empty release ref lease rejected');
        assert.ok(args.includes('--atomic'));
        state.remoteBranch = state.head;
        state.remoteTag = state.head;
        return '';
      }
    }
    if (command === 'gh') {
      assert.equal(state.remoteTag, settings.version ? sourceSha : releaseSha, 'GitHub artifacts must have a pushed source tag');
      if (args[0] === 'pr') {
        assert.deepEqual(args.slice(0, 2), ['pr', 'create']);
        state.prBody = fs.readFileSync(args[args.indexOf('--body-file') + 1], 'utf8');
        if (settings.failPr) throw new Error('Bookkeeping PR creation failed');
        return 'https://github.com/fixture/hosanna-ui/pull/123';
      }
      if (settings.failGithubRelease) throw new Error('GitHub release upload failed');
      return '';
    }
    if (command === 'npm') {
      if (args[0] === 'view') {
        state.registryQueries = (state.registryQueries ?? 0) + 1;
        const failure = state.registryQueries === 2 ? settings.registryFailureAfterValidation : settings.registryFailure;
        if (failure) throw new Error(failure);
        if (settings.registryOutput !== undefined) return settings.registryOutput;
        return JSON.stringify(state.registryQueries === 2 && settings.versionsAfterValidation !== undefined
          ? settings.versionsAfterValidation : settings.publishedVersions ?? ['1.2.3']);
      }
      assert.equal(state.remoteTag, settings.version ? sourceSha : releaseSha, 'publication must have a pushed source tag');
      if (settings.failPublish) throw new Error('registry response lost');
      return '';
    }
    throw new Error(`Unexpected command: ${command} ${args.join(' ')}`);
  };
  const phase = (name) => {
    calls.push({ command: name, args: [] });
    if (settings.fail === name) throw new Error(`${name} failed`);
    if (name === 'pack' && settings.refAppearsDuringValidation === 'branch') state.remoteBranch = otherSha;
    if (name === 'pack' && settings.refAppearsDuringValidation === 'tag') state.remoteTag = otherSha;
  };
  const operations = {
    root, repository: 'fixture/hosanna-ui', getPackage: (requested) => {
      assert.equal(requested, id);
      return entry;
    }, env, run, log: () => {},
    installPackage: () => phase('install'),
    checkPackage: () => phase('check'),
    buildPackage: () => phase('build'),
    packPackage: (_entry, outDir) => {
      phase('pack');
      fs.mkdirSync(outDir, { recursive: true });
      const artifact = path.join(outDir, 'fixture.tgz');
      fs.writeFileSync(artifact, JSON.stringify({ package: read(), lock: read('package-lock.json'), ...(kind === 'browser' ? { browser: read('manifest.json') } : {}) }));
      return artifact;
    },
  };
  return {
    root, entry, initial, packageRoot, state, calls, env, read, operations,
    release: (flags = []) => executeRelease([id, 'patch', ...flags], operations),
    assertRestored: () => {
      for (const [name, bytes] of Object.entries(initial)) assert.equal(fs.readFileSync(path.join(packageRoot, name), 'utf8'), bytes);
    },
    assertNoPublication: () => assert.equal(calls.some(({ command, args }) => command === 'gh' || (command === 'npm' && args[0] !== 'view')), false),
  };
}

test('defaults to a preview and rejects unknown or contradictory flags', () => {
  assert.equal(parseReleaseArgs(['tools', 'patch']).publish, false);
  assert.throws(() => parseReleaseArgs(['tools', 'patch', '--publish', '--dry-run']), /never both/);
  assert.throws(() => parseReleaseArgs(['tools', 'patch', '--skip-tests']), /Usage/);
});

test('advances independent stable versions and can finalize an explicit prerelease version', () => {
  assert.equal(releaseVersion('1.2.3-next', 'patch'), '1.2.4');
  assert.equal(releaseVersion('1.2.3-next', 'minor'), '1.3.0');
  assert.equal(releaseVersion('1.2.3-next', 'major'), '2.0.0');
  assert.equal(releaseVersion('1.2.3-next', '1.2.3'), '1.2.3');
  assert.throws(() => releaseVersion('1.2.3', '1.2.3'), /advance/);
  assert.throws(() => releaseVersion('1.2.3-next', '1.2.2'), /advance/);
  assert.throws(() => releaseVersion('1.2.3-next', '01.2.4'), /Invalid/);
  assert.equal(releaseVersion('2.0.0', 'current'), '2.0.0');
  assert.throws(() => releaseVersion('2.0.0-next', 'current'), /stable package version/);
});

test('preview validates and packs the target version, then restores exact manifest and lock bytes', () => {
  const f = fixture({ env: { GITHUB_ACTIONS: '', GH_TOKEN: '', ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' } });
  const result = f.release();
  assert.equal(result.published, false);
  assert.equal(result.tag, 'eslint-plugin/v1.2.4');
  const packed = JSON.parse(fs.readFileSync(result.artifact, 'utf8'));
  assert.equal(packed.package.version, '1.2.4');
  assert.equal(packed.lock.version, '1.2.4');
  assert.equal(packed.lock.packages[''].version, '1.2.4');
  assert.equal(packed.lock.packages['node_modules/example'].version, '9.8.7');
  assert.deepEqual(f.calls.map(({ command }) => command), ['install', 'check', 'build', 'pack']);
  f.assertRestored();
  f.assertNoPublication();
});

test('browser preview versions its manifest in the artifact and restores it afterward', () => {
  const f = fixture({ kind: 'browser' });
  const result = f.release(['--dry-run']);
  const packed = JSON.parse(fs.readFileSync(result.artifact, 'utf8'));
  assert.equal(packed.browser.version, '1.2.4');
  assert.equal(packed.browser.version_name, '1.2.4');
  f.assertRestored();
});

test('mismatched lockfile identity blocks a preview before install', () => {
  const f = fixture();
  const lockPath = path.join(f.packageRoot, 'package-lock.json');
  const lock = f.read('package-lock.json');
  lock.packages[''].version = '1.2.0';
  fs.writeFileSync(lockPath, JSON.stringify(lock));
  assert.throws(() => f.release(), /versions must match/);
  assert.equal(f.calls.length, 0);
});

for (const fail of ['install', 'check', 'build', 'pack']) {
  test(`preview restores files and never publishes when ${fail} fails`, () => {
    const f = fixture({ fail });
    assert.throws(() => f.release(), new RegExp(`${fail} failed`));
    f.assertRestored();
    f.assertNoPublication();
  });
}

for (const [label, settings, message] of [
  ['outside GitHub Actions', { env: { GITHUB_ACTIONS: 'false' } }, /trusted GitHub/],
  ['wrong repository', { env: { GITHUB_REPOSITORY: 'other/repo' } }, /trusted GitHub/],
  ['wrong ref', { env: { GITHUB_REF: 'refs/heads/feature' } }, /trusted GitHub/],
  ['missing exact source revision', { env: { RELEASE_SOURCE_SHA: '' } }, /exact RELEASE_SOURCE_SHA/],
  ['missing GitHub token', { env: { GH_TOKEN: '' } }, /GH_TOKEN/],
  ['missing OIDC', { env: { ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' } }, /ACTIONS_ID_TOKEN_REQUEST_TOKEN/],
  ['dirty checkout', { dirty: true }, /must be clean/],
  ['wrong HEAD', { state: { head: otherSha } }, /HEAD does not match/],
  ['moved main', { state: { remoteMain: otherSha } }, /Remote main has moved/],
  ['wrong remote', { origin: 'https://github.com/other/repo.git' }, /Origin does not match/],
  ['existing package tag', { existingTag: releaseSha }, /tag already exists/],
  ['existing release branch', { existingBranch: releaseSha }, /branch already exists/],
  ['missing VS Code credential', { kind: 'vscode', env: { VSCE_PAT: '' } }, /VSCE_PAT/],
  ['incomplete browser credentials', { kind: 'browser', env: { CHROME_REFRESH_TOKEN: '' } }, /CHROME_REFRESH_TOKEN/],
  ['missing Chrome V2 publisher identity', { kind: 'browser', env: { CHROME_PUBLISHER_ID: '' } }, /CHROME_PUBLISHER_ID/],
  ['partially configured second browser store', { kind: 'browser', env: { EDGE_PRODUCT_ID: 'fixture' } }, /EDGE_CLIENT_ID, EDGE_API_KEY/],
]) {
  test(`publication rejects ${label} before install or file mutation`, () => {
    const f = fixture(settings);
    assert.throws(() => f.release(['--publish']), message);
    assert.equal(f.calls.some(({ command }) => command === 'install'), false);
    f.assertRestored();
    f.assertNoPublication();
  });
}

test('publication validation failures restore the development version before any commit or push', () => {
  const f = fixture({ fail: 'build' });
  assert.throws(() => f.release(['--publish']), /build failed/);
  f.assertRestored();
  f.assertNoPublication();
  assert.equal(f.calls.some(({ args }) => ['commit', 'push'].includes(args[0])), false);
});

for (const [label, settings, message] of [
  ['an existing requested npm version', { publishedVersions: ['1.2.3', '1.2.4'] }, /already published/],
  ['a higher stable version', { publishedVersions: ['1.2.3', '2.0.0'] }, /as latest below published version 2.0.0/],
  ['a numerically higher patch version', { publishedVersions: ['1.2.10'] }, /below published version 1.2.10/],
  ['a higher prerelease version', { publishedVersions: ['2.0.0-beta.1'] }, /below published version 2.0.0-beta.1/],
  ['an authentication failure', { registryFailure: 'E401 authentication required' }, /preflight failed: E401/],
  ['a network failure', { registryFailure: 'ECONNRESET' }, /preflight failed: ECONNRESET/],
  ['an unavailable package', { registryFailure: 'E404' }, /preflight failed: E404/],
  ['malformed registry JSON', { registryOutput: '{broken' }, /invalid JSON/],
  ['a registry error object', { registryOutput: '{"error":{"code":"E401"}}' }, /nonempty version list/],
  ['an empty registry response', { publishedVersions: [] }, /nonempty version list/],
  ['an invalid published version', { publishedVersions: ['not-semver'] }, /invalid semantic version/],
  ['an invalid numeric prerelease', { publishedVersions: ['1.2.3-01'] }, /invalid semantic version/],
]) {
  test(`npm preflight rejects ${label} before installation or Git mutation`, () => {
    const f = fixture(settings);
    assert.throws(() => f.release(['--publish']), message);
    assert.equal(f.calls.some(({ command }) => command === 'install'), false);
    assert.equal(f.calls.some(({ command, args }) => command === 'git' && ['add', 'commit', 'push'].includes(args[0])), false);
    assert.equal(f.state.localTag, undefined);
    f.assertRestored();
    f.assertNoPublication();
  });
}

test('npm preflight accepts a single published version and rechecks with an empty cache before Git mutation', () => {
  const f = fixture({ publishedVersions: '1.2.4-beta.1' });
  f.release(['--publish']);
  const queries = f.calls.filter(({ command, args }) => command === 'npm' && args[0] === 'view');
  assert.equal(queries.length, 2);
  assert.notEqual(queries[0].args.at(-1), queries[1].args.at(-1));
  for (const query of queries) {
    assert.deepEqual(query.args.slice(0, 7), ['view', 'fixture-eslint-plugin', 'versions', '--json', '--registry=https://registry.npmjs.org', '--prefer-online', '--offline=false']);
  }
  const lastQuery = f.calls.indexOf(queries[1]);
  const pack = f.calls.findIndex(({ command }) => command === 'pack');
  const firstMutation = f.calls.findIndex(({ command, args }) => command === 'git' && args[0] === 'add');
  assert.ok(pack < lastQuery && lastQuery < firstMutation);
});

for (const [label, settings, message] of [
  ['the old repository publishes the requested version', { versionsAfterValidation: ['1.2.3', '1.2.4'] }, /already published/],
  ['the old repository publishes a higher version', { versionsAfterValidation: ['1.2.3', '2.0.0'] }, /as latest below/],
  ['the registry becomes unavailable', { registryFailureAfterValidation: 'ETIMEDOUT' }, /preflight failed: ETIMEDOUT/],
]) {
  test(`registry recheck aborts before Git mutation when ${label} during validation`, () => {
    const f = fixture(settings);
    assert.throws(() => f.release(['--publish']), message);
    assert.equal(f.state.registryQueries, 2);
    assert.equal(f.calls.some(({ command }) => command === 'pack'), true);
    assert.equal(f.calls.some(({ command, args }) => command === 'git' && ['add', 'commit', 'push'].includes(args[0])), false);
    assert.equal(f.state.localTag, undefined);
    f.assertRestored();
    f.assertNoPublication();
  });
}

test('publication rejects unrelated changes made during the target-version build', () => {
  const f = fixture({ unrelatedBuildChange: true });
  assert.throws(() => f.release(['--publish']), /unrelated files: unrelated.txt/);
  f.assertRestored();
  f.assertNoPublication();
});

test('publication pushes only the selected version files with a package tag before publishing its exact artifact', () => {
  const f = fixture();
  const result = f.release(['--publish']);
  assert.equal(result.published, true);
  assert.equal(f.read().version, '1.2.4');
  assert.equal(f.state.remoteTag, releaseSha);
  assert.equal(f.state.remoteBranch, releaseSha);
  assert.equal(f.state.remoteMain, sourceSha);
  assert.equal(result.releaseBranch, 'release/eslint-plugin/v1.2.4');
  assert.equal(result.pr, 'https://github.com/fixture/hosanna-ui/pull/123');
  const commit = f.calls.find(({ command, args }) => command === 'git' && args[0] === 'commit');
  assert.deepEqual(commit.args.slice(commit.args.indexOf('--') + 1), ['packages/eslint-plugin/package.json', 'packages/eslint-plugin/package-lock.json']);
  const pushIndex = f.calls.findIndex(({ command, args }) => command === 'git' && args[0] === 'push');
  const githubIndex = f.calls.findIndex(({ command }) => command === 'gh');
  assert.ok(f.calls[githubIndex].args.includes('--latest=false'), 'package releases must preserve the framework Latest release');
  const publishIndex = f.calls.findIndex(({ command, args }) => command === 'npm' && args[0] === 'publish');
  assert.ok(pushIndex < githubIndex && githubIndex < publishIndex);
  assert.deepEqual(f.calls[publishIndex].args, ['publish', result.artifact, '--access', 'public', '--ignore-scripts']);
  assert.equal(f.calls[publishIndex].args.includes('--provenance'), false);
  const prIndex = f.calls.findIndex(({ command, args }) => command === 'gh' && args[0] === 'pr');
  assert.ok(publishIndex < prIndex);
  const prArgs = f.calls[prIndex].args;
  assert.equal(prArgs[prArgs.indexOf('--base') + 1], 'main');
  assert.equal(prArgs[prArgs.indexOf('--head') + 1], result.releaseBranch);
  assert.match(f.state.prBody, /version in main\.\n\nThe release artifact/);
  assert.match(f.state.prBody, /Approve workflows to run/);
  assert.equal(f.state.prBody.includes('\\n'), false);
  assert.equal(fs.existsSync(prArgs[prArgs.indexOf('--body-file') + 1]), false);
  assert.equal(f.calls.some(({ command, args }) => command === 'gh' && args.includes('merge')), false);
});

test('extension publication passes the validated artifact to the package store adapter', () => {
  const f = fixture({ kind: 'vscode' });
  const result = f.release(['--publish']);
  const publication = f.calls.find(({ command }) => command === 'npm');
  assert.deepEqual(publication.args, ['run', 'publish:artifact', '--', result.artifact]);
  assert.equal(publication.cwd, f.packageRoot);
});

for (const ref of ['branch', 'tag']) {
  test(`an atomic ${ref} collision preserves main and existing refs and never publishes`, () => {
    const f = fixture({ raceOnPush: ref });
    assert.throws(() => f.release(['--publish']), /atomic push failed; verify whether the remote received/);
    assert.equal(f.state.remoteMain, sourceSha);
    assert.equal(f.state.remoteBranch, ref === 'branch' ? otherSha : undefined);
    assert.equal(f.state.remoteTag, ref === 'tag' ? otherSha : undefined);
    assert.equal(f.read().version, '1.2.4', 'retain the candidate after an ambiguous push failure');
    f.assertNoPublication();
  });

  test(`a release ${ref} created during validation blocks before any local Git mutation`, () => {
    const f = fixture({ refAppearsDuringValidation: ref });
    assert.throws(() => f.release(['--publish']), /appeared during validation/);
    assert.equal(f.calls.some(({ command, args }) => command === 'git' && ['switch', 'add', 'commit', 'push'].includes(args[0])), false);
    f.assertRestored();
    f.assertNoPublication();
  });
}

test('a main update after validation is preserved while release refs are created separately', () => {
  const f = fixture({ raceOnPush: 'main' });
  const result = f.release(['--publish']);
  assert.equal(result.published, true);
  assert.equal(f.state.remoteMain, otherSha);
  assert.equal(f.state.remoteBranch, releaseSha);
  assert.equal(f.state.remoteTag, releaseSha);
});

test('a failed GitHub upload retains tagged source and reports exact-artifact recovery without npm publication', () => {
  const f = fixture({ failGithubRelease: true });
  assert.throws(() => f.release(['--publish']), (error) => {
    assert.match(error.message, /do not bump or retag this version/);
    assert.match(error.message, /existing verified tag with --latest=false/);
    return true;
  });
  assert.equal(f.state.remoteTag, releaseSha);
  assert.equal(f.calls.some(({ command, args }) => command === 'npm' && args[0] !== 'view'), false);
});

test('a lost registry response preserves the source tag and warns against blindly publishing again', () => {
  const f = fixture({ failPublish: true });
  assert.throws(() => f.release(['--publish']), /failed request may already have published/);
  assert.equal(f.state.remoteTag, releaseSha);
  assert.equal(f.read().version, '1.2.4');
});

test('failed bookkeeping after publication reports the release branch and avoids a second publication', () => {
  const f = fixture({ failPr: true });
  assert.throws(() => f.release(['--publish']), (error) => {
    assert.match(error.message, /Artifact publication completed; do not publish it again/);
    assert.match(error.message, /branch release\/eslint-plugin\/v1.2.4/);
    assert.match(error.message, /bookkeeping PR from release\/eslint-plugin\/v1.2.4 to main/);
    return true;
  });
  assert.equal(f.state.remoteMain, sourceSha);
  assert.equal(f.calls.filter(({ command, args }) => command === 'npm' && args[0] === 'publish').length, 1);
  const pr = f.calls.find(({ command, args }) => command === 'gh' && args[0] === 'pr');
  assert.equal(fs.existsSync(pr.args[pr.args.indexOf('--body-file') + 1]), false);
});

for (const race of [undefined, 'branch', 'tag', 'main']) {
  test(`real local Git creates release refs without updating main, race=${race ?? 'none'}`, () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna release local git '));
    fixtureRoots.push(directory);
    const remote = path.join(directory, 'remote.git');
    const root = path.join(directory, 'checkout');
    const competitor = path.join(directory, 'competitor');
    const git = (cwd, args) => execFileSync('git', args, {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HUSKY: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    }).trim();
    fs.mkdirSync(root);
    git(directory, ['init', '--bare', remote]);
    git(root, ['init', '-b', 'main']);
    git(root, ['config', 'user.email', 'fixture@example.invalid']);
    git(root, ['config', 'user.name', 'Release fixture']);
    git(root, ['remote', 'add', 'origin', remote]);
    const entry = { id: 'supported-apis', name: 'fixture-metadata', path: 'packages/supported-apis', kind: 'npm' };
    const packageRoot = path.join(root, entry.path);
    fs.mkdirSync(packageRoot, { recursive: true });
    const manifest = { name: entry.name, version: '1.2.3-next' };
    fs.writeFileSync(path.join(packageRoot, 'package.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(packageRoot, 'package-lock.json'), JSON.stringify({ ...manifest, packages: { '': manifest } }));
    fs.writeFileSync(path.join(root, '.gitignore'), 'artifacts/\n');
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Fixture source']);
    git(root, ['push', '-u', 'origin', 'main']);
    const approvedSha = git(root, ['rev-parse', 'HEAD']);
    const branch = 'release/supported-apis/v1.2.4';
    const tag = 'supported-apis/v1.2.4';
    if (race) {
      git(directory, ['clone', '--branch', 'main', remote, competitor]);
      git(competitor, ['config', 'user.email', 'fixture@example.invalid']);
      git(competitor, ['config', 'user.name', 'Competing fixture']);
      fs.writeFileSync(path.join(competitor, 'unrelated.txt'), 'Concurrent update\n');
      git(competitor, ['add', '.']);
      git(competitor, ['commit', '-m', 'Competing release fixture']);
    }
    const publications = [];
    const operations = {
      root, repository: 'fixture/hosanna-ui', getPackage: () => entry,
      env: {
        GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: 'fixture/hosanna-ui',
        RELEASE_SOURCE_SHA: approvedSha, GH_TOKEN: 'fixture',
        ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.invalid', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture',
      },
      run: (command, args, options) => {
        if (command === 'npm' && args[0] === 'view') return JSON.stringify(['1.2.3']);
        if (command !== 'git') {
          publications.push({ command, args });
          return command === 'gh' && args[0] === 'pr' ? 'https://github.com/fixture/hosanna-ui/pull/456' : '';
        }
        // The transport stays entirely local; only its identity response is
        // substituted so the coordinator exercises its real Git commands.
        if (args[0] === 'remote' && args[1] === 'get-url') return 'https://github.com/fixture/hosanna-ui.git';
        if (args[0] === 'push') {
          assert.equal(args.some((arg) => arg.includes('refs/heads/main')), false);
          if (race === 'main') git(competitor, ['push', 'origin', 'main']);
          if (race === 'branch') git(competitor, ['push', 'origin', `HEAD:refs/heads/${branch}`]);
          if (race === 'tag') {
            git(competitor, ['tag', tag]);
            git(competitor, ['push', 'origin', `refs/tags/${tag}`]);
          }
        }
        return git(options.cwd, args);
      },
      installPackage: () => {}, checkPackage: () => {}, buildPackage: () => {}, log: () => {},
      packPackage: (_entry, outDir) => {
        fs.mkdirSync(outDir, { recursive: true });
        const artifact = path.join(outDir, 'metadata.tgz');
        fs.writeFileSync(artifact, fs.readFileSync(path.join(packageRoot, 'package.json')));
        return artifact;
      },
    };
    if (race === 'branch' || race === 'tag') {
      assert.throws(() => executeRelease([entry.id, 'patch', '--publish'], operations), /atomic push failed/);
      assert.equal(git(directory, ['--git-dir', remote, 'rev-parse', 'refs/heads/main']), approvedSha);
      const collisionRef = race === 'branch' ? `refs/heads/${branch}` : `refs/tags/${tag}`;
      const absentRef = race === 'branch' ? `refs/tags/${tag}` : `refs/heads/${branch}`;
      assert.equal(git(directory, ['--git-dir', remote, 'rev-parse', collisionRef]), git(competitor, ['rev-parse', 'HEAD']));
      assert.equal(git(root, ['ls-remote', 'origin', absentRef]), '');
      assert.deepEqual(publications, []);
    } else {
      const result = executeRelease([entry.id, 'patch', '--publish'], operations);
      assert.equal(git(directory, ['--git-dir', remote, 'rev-parse', 'refs/heads/main']), race === 'main' ? git(competitor, ['rev-parse', 'HEAD']) : approvedSha);
      assert.equal(git(directory, ['--git-dir', remote, 'rev-parse', `refs/heads/${result.releaseBranch}`]), result.sourceSha);
      assert.equal(git(directory, ['--git-dir', remote, 'rev-parse', `refs/tags/${result.tag}`]), result.sourceSha);
      assert.equal(git(root, ['rev-parse', 'refs/heads/main']), approvedSha);
      assert.equal(git(root, ['status', '--porcelain']), '');
      assert.deepEqual(publications.map(({ command }) => command), ['gh', 'npm', 'gh']);
      assert.equal(result.pr, 'https://github.com/fixture/hosanna-ui/pull/456');
    }
  });
}


test('a pre-bumped stable release publishes the approved revision without a redundant version commit or PR', () => {
  const f = fixture({ version: '2.0.0' });
  const result = executeRelease(['eslint-plugin', 'current', '--publish'], f.operations);
  assert.equal(result.version, '2.0.0');
  assert.equal(result.sourceSha, sourceSha);
  assert.equal(result.pr, undefined);
  assert.equal(f.calls.some(({ command, args }) => command === 'git' && ['add', 'commit'].includes(args[0])), false);
  assert.equal(f.calls.some(({ command, args }) => command === 'gh' && args[0] === 'pr'), false);
  assert.equal(f.calls.filter(({ command, args }) => command === 'npm' && args[0] === 'publish').length, 1);
  f.assertRestored();
});

test('a current-version release rejects a version already present on npm', () => {
  const f = fixture({ version: '2.0.0', publishedVersions: ['2.0.0'] });
  assert.throws(() => executeRelease(['eslint-plugin', 'current', '--publish'], f.operations), /already published/);
  f.assertNoPublication();
});
