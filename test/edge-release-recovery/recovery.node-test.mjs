import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { parseEdgeRecoveryArgs, recoverEdgeRelease } from '../../scripts/edge-release-recovery.mjs';
import { createPlan, createRootValidationPlan, root } from '../../scripts/monorepo.mjs';
import { matchFiles } from '../../scripts/source-artifact-manifest.mjs';

const mainSha = '1'.repeat(40);
const releaseSha = '2'.repeat(40);
const otherSha = '3'.repeat(40);

function fixture(t, settings = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-recovery-contract-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const source = path.join(directory, 'source');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'manifest.json'), JSON.stringify({ manifest_version: 3, version: settings.version ?? '1.7.1' }));
  const zip = path.join(directory, 'original.zip');
  execFileSync('zip', ['-q', zip, 'manifest.json'], { cwd: source });
  const bytes = fs.readFileSync(zip);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const calls = [];
  const publications = [];
  const env = {
    GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main',
    GITHUB_REPOSITORY: 'fixture/hosanna-ui', GITHUB_SHA: mainSha,
    GH_TOKEN: 'fixture-token', EDGE_PRODUCT_ID: 'fixture-product', EDGE_CLIENT_ID: 'fixture-client', EDGE_API_KEY: 'fixture-secret',
    ...settings.env,
  };
  const seenRefs = new Map();
  const run = (command, args) => {
    calls.push({ command, args });
    if (command === 'unzip') return execFileSync(command, args, { encoding: 'utf8' }).trim();
    if (command === 'git') {
      if (args[0] === 'remote') return 'https://github.com/fixture/hosanna-ui.git';
      if (args[0] === 'rev-parse') return mainSha;
      if (args[0] === 'status') return settings.dirty ? ' M package.json\0' : '';
      if (args[0] === 'ls-remote') {
        const ref = args[2];
        seenRefs.set(ref, (seenRefs.get(ref) ?? 0) + 1);
        if (settings.missingRef === ref) return '';
        const changed = settings.wrongRef === ref || (settings.racingRef === ref && seenRefs.get(ref) > 1);
        return `${changed ? otherSha : ref === 'refs/heads/main' ? mainSha : releaseSha}\t${ref}`;
      }
    }
    if (command === 'gh') {
      if (args[1] === 'view') return JSON.stringify({
        tagName: 'browser/v1.7.1', isDraft: false,
        assets: [{ name: 'browser-1.7.1.zip', size: bytes.length, digest: `sha256:${sha256}` }],
        ...settings.release,
      });
      if (args[1] === 'download') {
        assert.deepEqual(args.slice(0, 7), ['release', 'download', 'browser/v1.7.1', '--repo', 'fixture/hosanna-ui', '--pattern', 'browser-1.7.1.zip']);
        fs.writeFileSync(path.join(args[args.indexOf('--dir') + 1], 'browser-1.7.1.zip'), settings.corrupt ? Buffer.from('corrupted') : bytes);
        return '';
      }
    }
    throw new Error(`Unexpected mutation or command: ${command} ${args.join(' ')}`);
  };
  const publisher = async (artifact, credentials) => {
    publications.push({ artifact, credentials });
    assert.deepEqual(fs.readFileSync(artifact), bytes, 'publisher receives the original GitHub ZIP');
    assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(artifact), 'receipt.json'))).status, 'edge-publication-started');
    if (settings.failPublisher) throw new Error(`response included ${env.EDGE_API_KEY}`);
    return { status: 'Succeeded' };
  };
  const receipts = () => {
    const out = path.join(directory, 'artifacts/edge-recovery/1.7.1');
    return fs.existsSync(out) ? fs.readdirSync(out).map((attempt) => JSON.parse(fs.readFileSync(path.join(out, attempt, 'receipt.json')))) : [];
  };
  return {
    calls, publications, receipts, bytes,
    recover: (publish = true) => recoverEdgeRelease(['browser/v1.7.1', releaseSha, settings.digest ?? sha256, ...(publish ? ['--publish'] : [])], {
      root: directory, repository: 'fixture/hosanna-ui', env, run, publishEdgeArtifact: publisher, log: () => {},
    }),
  };
}

test('recovery requires an exact browser tag, release commit and SHA256; validation is the default', () => {
  assert.equal(parseEdgeRecoveryArgs(['browser/v1.7.1', releaseSha, 'a'.repeat(64)]).publish, false);
  for (const args of [
    ['tools/v1.7.1', releaseSha, 'a'.repeat(64)], ['browser/v01.7.1', releaseSha, 'a'.repeat(64)],
    ['browser/v1.7.1', 'main', 'a'.repeat(64)], ['browser/v1.7.1', releaseSha, 'bad'],
    ['browser/v1.7.1', releaseSha, 'a'.repeat(64), '--chrome'],
  ]) assert.throws(() => parseEdgeRecoveryArgs(args), /Usage/);
});

test('verified ZIP reaches only Edge and leaves a confirmation receipt without Git mutations', async (t) => {
  const f = fixture(t);
  const result = await f.recover();
  assert.equal(result.published, true);
  assert.equal(f.publications.length, 1);
  assert.deepEqual(f.publications[0].credentials, { productId: 'fixture-product', clientId: 'fixture-client', apiKey: 'fixture-secret' });
  const [receipt] = f.receipts();
  assert.equal(receipt.status, 'edge-submission-confirmed');
  assert.equal(receipt.releaseCommit, releaseSha);
  assert.equal(receipt.size, f.bytes.length);
  assert.equal(f.calls.some(({ command }) => command === 'npm'), false);
  assert.equal(f.calls.some(({ args }) => args.some((arg) => /chrome|publish-stores|monorepo-release/.test(arg))), false);
  assert.deepEqual(new Set(f.calls.filter(({ command }) => command === 'git').map(({ args }) => args[0])), new Set(['remote', 'rev-parse', 'ls-remote', 'status']));
});

test('preview validates the actual ZIP but never calls the publisher', async (t) => {
  const f = fixture(t, { env: { GITHUB_ACTIONS: '', EDGE_API_KEY: '' } });
  const result = await f.recover(false);
  assert.equal(result.published, false);
  assert.equal(f.publications.length, 0);
  assert.equal(f.receipts()[0].status, 'validated');
});

for (const [label, settings] of [
  ['wrong tag commit', { wrongRef: 'refs/tags/browser/v1.7.1' }],
  ['wrong release branch commit', { wrongRef: 'refs/heads/release/browser/v1.7.1' }],
  ['missing release branch', { missingRef: 'refs/heads/release/browser/v1.7.1' }],
  ['wrong approved hash', { digest: 'a'.repeat(64) }],
  ['corrupted download', { corrupt: true }],
  ['wrong manifest version', { version: '1.7.0' }],
  ['draft GitHub release', { release: { isDraft: true } }],
  ['release tag changed after validation', { racingRef: 'refs/tags/browser/v1.7.1' }],
  ['release branch changed after validation', { racingRef: 'refs/heads/release/browser/v1.7.1' }],
  ['main changed after validation', { racingRef: 'refs/heads/main' }],
]) test(`${label} prevents every publisher call`, async (t) => {
  const f = fixture(t, settings);
  await assert.rejects(f.recover(), /no publisher was called/);
  assert.equal(f.publications.length, 0);
  assert.equal(f.receipts()[0].status, 'validation-failed');
});

for (const [label, settings] of [
  ['non-main workflow', { env: { GITHUB_REF: 'refs/heads/feature' } }],
  ['pull request event', { env: { GITHUB_EVENT_NAME: 'pull_request' } }],
  ['wrong repository', { env: { GITHUB_REPOSITORY: 'other/repo' } }],
  ['missing Edge credentials', { env: { EDGE_API_KEY: '' } }],
  ['dirty implementation', { dirty: true }],
]) test(`${label} is refused before download or publication`, async (t) => {
  const f = fixture(t, settings);
  await assert.rejects(f.recover());
  assert.equal(f.publications.length, 0);
  assert.equal(f.calls.some(({ command }) => command === 'gh'), false);
});

test('ambiguous store result retains identity and ZIP, redacts errors, and warns against blind retry', async (t) => {
  const f = fixture(t, { failPublisher: true });
  await assert.rejects(f.recover(), (error) => {
    assert.match(error.message, /submission may have been accepted.*Inspect Edge before retrying/);
    assert.doesNotMatch(error.message, /fixture-secret/);
    return true;
  });
  assert.equal(f.receipts()[0].status, 'edge-result-unconfirmed');
  assert.doesNotMatch(JSON.stringify(f.receipts()), /fixture-secret/);
  assert.deepEqual(fs.readFileSync(f.publications[0].artifact), f.bytes);
});

test('recovery inputs select browser only and unrelated changes skip recovery checks and framework work', async () => {
  for (const file of [
    'scripts/edge-release-recovery.mjs', '.github/workflows/edge-release-recovery.yml',
    'test/edge-release-recovery/recovery.node-test.mjs', 'extensions/browser/scripts/publish-edge.mjs',
    'extensions/browser/src/utils/edgePublishing.test.mjs',
  ]) {
    const plan = createPlan([file]);
    assert.deepEqual(plan.matrix.include.map(({ id }) => id), ['browser']);
    assert.equal(plan.edge_recovery, true);
    assert.equal(plan.release_preview, false);
    assert.deepEqual(await createRootValidationPlan([file]), { framework_build: false, framework_regressions: false, web_performance: false });
  }
  for (const file of ['README.md', 'src/hosanna-ui/lib/BaseApp.ts', 'packages/tools/src/cli.ts', 'extensions/vscode/src/extension.ts']) {
    assert.equal(createPlan([file]).edge_recovery, false, file);
  }
});

test('workflow uses current main, shared publication lock, Edge-only secrets and persistent receipts', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/edge-release-recovery.yml'), 'utf8');
  assert.match(workflow, /if: github.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /ref: \$\{\{ github.sha \}\}/);
  assert.match(workflow, /group: hosanna-monorepo-release\n  cancel-in-progress: false/);
  assert.match(workflow, /environment: monorepo-release/);
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.doesNotMatch(workflow, /CHROME_|contents: write|pull-requests: write|npm (?:ci|install|run)|monorepo-release\.mjs/);
  assert.match(workflow, /if: always\(\)[\s\S]*artifacts\/edge-recovery\//);
  const ci = fs.readFileSync(path.join(root, '.github/workflows/monorepo-ci.yml'), 'utf8');
  assert.match(ci, /name: Check Edge recovery contracts\n        if: steps.plan.outputs.edge_recovery == 'true'\n        run: node --test test\/edge-release-recovery\/\*\.node-test\.mjs/);
});

test('SDK archives exclude recovery orchestration, tests and generated receipts', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'distribution/manifest.json'))).fullSource;
  assert.deepEqual(matchFiles([
    'scripts/edge-release-recovery.mjs', 'test/edge-release-recovery/recovery.node-test.mjs',
    'artifacts/edge-recovery/1.7.1/attempt-test/receipt.json', 'src/hosanna-ui/index.ts',
  ], manifest.include, manifest.exclude, manifest.forceInclude), ['src/hosanna-ui/index.ts']);
});
