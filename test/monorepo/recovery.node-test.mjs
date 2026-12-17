import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { getPackage } from '../../scripts/monorepo.mjs';
import { recoverPackage } from '../../scripts/monorepo-release-recovery.mjs';

const repo = 'TantaWowa/hosanna-ui';
const workflow = '.github/workflows/monorepo-release.yml';
const source = 'a'.repeat(40), release = 'b'.repeat(40), main = 'c'.repeat(40);
const bytes = 'original workflow tarball';
const digest = createHash('sha256').update(bytes).digest('hex');

function fixture(t, changes = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'monorepo release recovery '));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const env = {
    PACKAGE: 'supported-apis', BUMP: 'minor', RECOVERY_RUN_ID: '321', ARTIFACT_SHA256: digest,
    RELEASE_SOURCE_SHA: main, GITHUB_SHA: main, GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: repo,
    GITHUB_WORKFLOW_REF: `${repo}/${workflow}@refs/heads/main`, GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GH_TOKEN: 'fixture', ACTIONS_ID_TOKEN_REQUEST_URL: 'fixture', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture', ...changes.env,
  };
  const { id, name, path: pkg } = getPackage(env.PACKAGE);
  const tag = `${id}/v2.1.0`;
  const filename = `${name.slice(1).replace('/', '-')}-2.1.0.tgz`;
  const refs = { 'heads/main': main, [`tags/${tag}`]: release, [`heads/release/${tag}`]: changes.branch ?? release };
  const published = [];
  let tagChecks = 0;
  function exec(cmd, args) {
    const [action, arg] = args;
    if (cmd === 'gh' && action === 'api') {
      const endpoint = arg.slice(`repos/${repo}/`.length);
      if (endpoint === 'actions/runs/321') return JSON.stringify({
        id: 321, status: 'completed', conclusion: 'failure', event: 'workflow_dispatch', path: workflow,
        head_branch: 'main', head_sha: source, repository: { full_name: repo }, head_repository: { full_name: repo }, ...changes.run,
      });
      if (endpoint.startsWith('git/ref/')) {
        if (endpoint.includes('/tags/') && ++tagChecks === 2 && changes.moved) refs[`tags/${tag}`] = main;
        return JSON.stringify({ object: { type: 'commit', sha: refs[endpoint.slice('git/ref/'.length)] } });
      }
      if (endpoint === `releases/tags/${tag}`) return JSON.stringify({
        tag_name: tag, assets: [{ name: filename, state: 'uploaded', digest: `sha256:${changes.asset ?? digest}` }],
      });
    }
    if (cmd === 'git') {
      if (action === 'rev-parse') return main;
      if (action === 'merge-base') { assert.deepEqual(args, ['merge-base', '--is-ancestor', source, 'HEAD']); return ''; }
      if (action === 'diff') return `${pkg}/package-lock.json\n${pkg}/package.json` + (changes.extraFile ? '\nother' : '');
      if (action === 'show' && arg === '-s') return args[2] === '--format=%P' ? changes.parent ?? source : `chore(release): ${tag}`;
      if (action === 'show') {
        const version = arg.startsWith(source) ? '2.0.0' : '2.1.0';
        return JSON.stringify({ name, version, packages: arg.endsWith('package-lock.json') ? { '': { version } } : undefined, modified: changes.modified && version === '2.1.0' });
      }
    }
    if (cmd === 'gh' && action === 'run') {
      assert.deepEqual(args.slice(0, 7), ['run', 'download', '321', '--repo', repo, '--name', `release-${id}`]);
      const dir = path.join(args.at(-1), '2.1.0');
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, filename), changes.bytes ?? bytes);
      return '';
    }
    if (cmd === 'tar') return JSON.stringify({ name: changes.name ?? name, version: '2.1.0' });
    if (cmd === 'npm' && action === 'view') return JSON.stringify(changes.versions ?? ['2.0.0']);
    if (cmd === 'npm' && action === 'publish') {
      assert.equal(fs.readFileSync(arg, 'utf8'), bytes);
      assert.ok(args.includes('--ignore-scripts'));
      published.push(path.basename(arg));
      return '';
    }
    assert.fail(`Unexpected operation: ${cmd} ${action}`);
  }
  return { recover: (publish = true) => recoverPackage({ env, cwd, exec, publish }), published, filename };
}

for (const id of ['supported-apis', 'eslint-plugin']) {
  test(`recovery previews ${id} and publishes only the retained artifact without rebuilding, tagging or pushing`, t => {
    const f = fixture(t, { env: { PACKAGE: id } });
    assert.equal(f.recover(false).published, false);
    assert.deepEqual(f.published, []);
    assert.equal(f.recover().commit, release);
    assert.deepEqual(f.published, [f.filename]);
  });
}

for (const [reason, changes, expected] of [
  ['missing digest', { env: { ARTIFACT_SHA256: '' } }, /SHA256/],
  ['missing run ID', { env: { RECOVERY_RUN_ID: '' } }, /run ID/],
  ['unsupported target', { env: { PACKAGE: 'browser' } }, /incremental/],
  ['wrong workflow', { env: { GITHUB_WORKFLOW_REF: 'other' } }, /protected/],
  ['unapproved main', { env: { RELEASE_SOURCE_SHA: source } }, /approved main/],
  ['wrong source workflow', { run: { path: 'other' } }, /failed monorepo/],
  ['successful run', { run: { conclusion: 'success' } }, /failed monorepo/],
  ['fork run', { run: { head_repository: { full_name: 'fork/hosanna-ui' } } }, /failed monorepo/],
  ['wrong parent', { parent: main }, /direct version/],
  ['different tag and branch', { branch: main }, /same commit/],
  ['extra file', { extraFile: true }, /Unexpected release files/],
  ['unrelated manifest change', { modified: true }, /more than package versions/],
  ['wrong release asset', { asset: '0'.repeat(64) }, /reviewed tarball/],
  ['modified artifact', { bytes: 'other' }, /SHA256 mismatch/],
  ['different package', { name: 'other' }, /identity mismatch/],
  ['published version', { versions: ['2.1.0'] }, /already published/],
  ['newer version', { versions: ['2.2.0'] }, /below published/],
  ['moved tag', { moved: true }, /same commit/],
]) {
  test(`rejects ${reason} without publishing`, t => {
    const f = fixture(t, changes);
    assert.throws(() => f.recover(), expected);
    assert.deepEqual(f.published, []);
  });
}

test('the protected workflow separates normal packaging and recovery and checks publisher access first', () => {
  const yaml = fs.readFileSync(new URL('../../.github/workflows/monorepo-release.yml', import.meta.url), 'utf8');
  const publish = yaml.slice(yaml.indexOf('\n  publish:\n'));
  assert.match(publish, /inputs.publish == true && github.ref == 'refs\/heads\/main'/);
  assert.match(publish, /environment: monorepo-release/);
  assert.match(publish, /actions: read/);
  assert.match(publish, /id-token: write/);
  const check = publish.indexOf('node scripts/npm-oidc-preflight.mjs');
  assert.ok(check > 0 && check < publish.indexOf('node scripts/monorepo-release.mjs'));
  for (const section of [yaml.slice(0, yaml.indexOf('\n  publish:\n')), publish]) {
    assert.match(section, /if: inputs.recovery_run_id == '' && inputs.artifact_sha256 == ''/);
    assert.match(section, /if: inputs.recovery_run_id != '' \|\| inputs.artifact_sha256 != ''/);
    assert.match(section, /RECOVERY_RUN_ID: \$\{\{ inputs\.recovery_run_id \}\}/);
    assert.match(section, /ARTIFACT_SHA256: \$\{\{ inputs\.artifact_sha256 \}\}/);
    assert.ok(section.includes(`node scripts/monorepo-release-recovery.mjs ${section === publish ? '--publish' : '--dry-run'}`));
  }
});
