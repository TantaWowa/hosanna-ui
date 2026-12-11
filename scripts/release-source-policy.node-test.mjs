import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import yaml from 'js-yaml';
import { assertPublishedTagMatches, assertReleaseTagAbsent, calculateReleaseVersion, npmDistributionTag, validatePublishedVersions, validatePublicationSource, validateReleaseSource } from './release-source-policy.mjs';

const SHA = '3b7b8c850fee2a0aec01d1d4986b80d69c1edc3b';

function validMaintenance(overrides = {}) {
  return {
    mode: 'maintenance',
    targetBranch: 'release/1.42.x',
    sourceSha: SHA,
    branchTipSha: SHA,
    packageVersion: '1.42.1',
    bump: 'patch',
    expectedVersion: '1.42.2',
    priorTagExists: true,
    priorTagAncestor: true,
    nextTagExists: false,
    nextReleaseExists: false,
    ...overrides,
  };
}

describe('release source policy', () => {
  it('accepts an exact maintenance branch tip for the expected patch version', () => {
    assert.deepEqual(validateReleaseSource(validMaintenance()), {
      baseVersion: '1.42.1',
      priorTag: 'v1.42.1',
      nextVersion: '1.42.2',
      nextTag: 'v1.42.2',
    });
  });

  it('accepts a run-scoped patch branch', () => {
    assert.equal(
      validateReleaseSource(validMaintenance({ targetBranch: 'release/patch-123456' })).nextTag,
      'v1.42.2',
    );
  });

  it('releases the pre-bumped framework major with current and no prior matching tag', () => {
      assert.equal(validateReleaseSource(validMaintenance({
        mode: 'main', targetBranch: 'main', packageVersion: '2.0.0',
        bump: 'current', expectedVersion: '', priorTagExists: false, priorTagAncestor: false,
      })).nextVersion, '2.0.0');
      assert.throws(() => calculateReleaseVersion('2.0.0-next', 'current'), /stable package version/);
      assert.equal(calculateReleaseVersion('2.0.0', 'major'), '3.0.0');
  });

  it('keeps main patch and minor releases valid without an expected version', () => {
    const main = validMaintenance({
      mode: 'main',
      targetBranch: 'main',
      packageVersion: '1.43.0-next',
      expectedVersion: '',
    });
    assert.equal(validateReleaseSource(main).nextVersion, '1.43.1');
    assert.equal(validateReleaseSource({ ...main, bump: 'minor' }).nextVersion, '1.44.0');
  });

  const rejected = [
    ['a stale source SHA', { branchTipSha: 'ab5edfa8967821d3ea26bf1497f9e5b78a5801f7' }, 'not the current tip'],
    ['a non-release maintenance branch', { targetBranch: 'feature/fix' }, 'require a release/* target branch'],
    ['a maintenance minor release', { bump: 'minor', expectedVersion: '1.43.0' }, 'patch increments only'],
    ['a wrong expected version', { expectedVersion: '1.42.3' }, 'does not match calculated version'],
    ['a missing previous tag', { priorTagExists: false }, 'does not exist'],
    ['wrong ancestry', { priorTagAncestor: false }, 'is not an ancestor'],
    ['an existing next tag', { nextTagExists: true }, 'already exists'],
    ['an existing GitHub release', { nextReleaseExists: true }, 'already exists'],
  ];

  for (const [label, overrides, message] of rejected) {
    it(`rejects ${label}`, () => {
      assert.throws(() => validateReleaseSource(validMaintenance(overrides)), new RegExp(message.replace('*', '\\*')));
    });
  }
});

describe('release workflow wiring', () => {
  const shared = fs.readFileSync('.github/workflows/release.yml', 'utf8');
  const maintenance = fs.readFileSync('.github/workflows/release-maintenance.yml', 'utf8');
  const dispatch = fs.readFileSync('.github/workflows/release-dispatch.yml', 'utf8');

  it('runs trusted tooling before checking out the approved source', () => {
    assert.match(shared, /ref: \$\{\{ github\.sha \}\}/);
    assert.match(shared, /node scripts\/release-source-policy\.mjs/);
    assert.match(shared, /git checkout -B "\$\{RELEASE_BRANCH\}" "\$\{APPROVED_SHA\}"/);
  });

  it('checks out the framework release without submodules', () => {
    assert.doesNotMatch(shared, /git submodule/);
  });

  it('returns bookkeeping to the selected release line', () => {
    assert.match(shared, /--base "\$\{TARGET_BRANCH\}"/);
  });

  it('dispatches maintenance releases through the shared implementation', () => {
    assert.match(maintenance, /-f release_mode=maintenance/);
    assert.match(maintenance, /-f target_branch="\$\{TARGET_BRANCH\}"/);
    assert.match(maintenance, /-f expected_version="\$\{EXPECTED_VERSION\}"/);
  });

  it('keeps the main release adapter pinned to main mode', () => {
    assert.match(dispatch, /-f release_mode=main/);
    assert.match(dispatch, /-f target_branch=main/);
    assert.match(dispatch, /gh api "repos\/\$\{GITHUB_REPOSITORY\}\/commits\/main" --jq \.sha/);
    assert.match(dispatch, /-f source_sha="\$\{SOURCE_SHA\}"/);
  });

  it('limits the main release adapter to patch, minor, or major through a validated environment value', () => {
    assert.match(dispatch, /type: choice\n\s+options:\n\s+- patch\n\s+- minor\n\s+- major\n\s+default: patch/);
    assert.match(dispatch, /RELEASE_TYPE: \$\{\{ inputs\.release_type \}\}/);
    assert.match(dispatch, /case "\$\{RELEASE_TYPE\}" in\n\s+patch\|minor\|major\) ;;/);
    assert.match(dispatch, /-f bump="\$\{RELEASE_TYPE\}"/);
    const script = dispatch.slice(dispatch.indexOf('run: |'));
    assert.doesNotMatch(script, /\$\{\{/);
  });
});


describe('npm source publication boundary', () => {
  it('limits a preflight-only dispatch to the protected token exchange on the approved main revision', () => {
    const workflow = yaml.load(fs.readFileSync('.github/workflows/release.yml', 'utf8'));
    const input = workflow.on.workflow_dispatch.inputs.preflight_only;
    assert.equal(input.type, 'boolean');
    assert.equal(input.default, false);
    const {preflight, release, recover} = workflow.jobs;
    assert.equal(preflight.if, "${{ github.ref == 'refs/heads/main' && inputs.preflight_only }}");
    assert.equal(preflight.environment, 'monorepo-release');
    assert.deepEqual(preflight.permissions, {contents: 'read', 'id-token': 'write'});
    assert.deepEqual(preflight.steps.map(step => step.run ?? step.uses.split('@')[0]), [
      'test "$GITHUB_SHA" = "$APPROVED_SHA"',
      'actions/checkout',
      'actions/setup-node',
      'node scripts/npm-oidc-preflight.mjs',
    ]);
    assert.equal(preflight.steps[0].env.APPROVED_SHA, '${{ inputs.source_sha }}');
    assert.deepEqual(preflight.steps[1].with, {ref: '${{ github.sha }}', 'persist-credentials': false});
    for (const job of [release, recover]) {
      assert.match(job.if, / && !inputs\.preflight_only \}\}$/);
    }
  });

  it('checks publisher authentication before normal release mutations and isolates exact-artifact recovery', () => {
    const workflow = fs.readFileSync('.github/workflows/release.yml', 'utf8');
    assert.match(workflow.slice(workflow.indexOf('\npermissions:'), workflow.indexOf('\njobs:')), /actions: read/);
    const release = workflow.slice(workflow.indexOf('  release:'), workflow.indexOf('  recover:'));
    const recovery = workflow.slice(workflow.indexOf('  recover:'));
    assert.match(release, /github\.ref == 'refs\/heads\/main' && inputs\.recovery_run_id == ''/);
    assert.match(recovery, /github\.ref == 'refs\/heads\/main' && inputs\.recovery_run_id != ''/);
    assert.ok(release.indexOf('node scripts/npm-oidc-preflight.mjs') < release.indexOf('git checkout -B'));
    assert.ok(recovery.indexOf('node scripts/npm-oidc-preflight.mjs') < recovery.indexOf('node scripts/framework-release-recovery.mjs --publish'));
    assert.match(recovery, /ARTIFACT_SHA256: \$\{\{ inputs\.artifact_sha256 \}\}/);
    assert.match(recovery, /RECOVERY_RUN_ID: \$\{\{ inputs\.recovery_run_id \}\}/);
    assert.doesNotMatch(recovery, /npm run release|package-source\.mjs|git tag|--force/);
  });

  it('publishes the checked source artifact with OIDC and no Keygen workflow', () => {
    const workflow = fs.readFileSync('.github/workflows/release.yml', 'utf8');
    const hooks = JSON.parse(fs.readFileSync('.release-it.json', 'utf8')).hooks;
    assert.match(workflow, /id-token: write/);
    assert.match(workflow, /environment: monorepo-release/);
    assert.match(workflow, /registry-url: https:\/\/registry.npmjs.org/);
    assert.match(hooks['after:bump'], /test:strict-sdk-consumer -- --artifact dist\/source\/tantawowa-hosanna-ui-\$\{version\}\.tgz/);
    assert.match(hooks['before:git:release'], /--assert-tag-absent \$\{version\}/);
    assert.match(hooks['after:release'], /^node scripts\/release-source-policy\.mjs --verify-published-tag \$\{version\} && npm publish dist\/source\/tantawowa-hosanna-ui-\$\{version\}\.tgz --access public --ignore-scripts/);
    assert.doesNotMatch(workflow + JSON.stringify(hooks), /KEYGEN|publish-keygen|keygen-source/);
    assert.equal(fs.existsSync('.github/workflows/keygen-source-nightly.yml'), false);
    assert.doesNotMatch(workflow, /gh pr merge/);
  });
});


describe('npm release version and lifecycle', () => {
  it('blocks duplicate and backwards latest publication before tagging', () => {
    assert.throws(() => validatePublishedVersions('2.0.0', ['2.0.0']), /already published/);
    assert.throws(() => validatePublishedVersions('2.0.0', ['3.0.0-beta.1']), /below published version/);
    assert.throws(() => validatePublishedVersions('2.0.0', { error: 'offline' }), /invalid published-version list/);
    validatePublishedVersions('2.0.0', ['1.42.0', '2.0.0-beta.1']);
  });

  it('runs the artifact hook for a current stable version without rewriting the manifest', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-current-release-'));
    try {
      const manifest = JSON.stringify({ name: '@tantawowa/hosanna-ui', version: '2.0.0', private: true });
      fs.writeFileSync(path.join(directory, 'package.json'), manifest);
      fs.writeFileSync(path.join(directory, 'hook.cjs'), "require('node:fs').writeFileSync('hook-result', process.argv[2]);");
      fs.writeFileSync(path.join(directory, '.release-it.json'), JSON.stringify({
        git: false, github: false, npm: { publish: false },
        hooks: { 'after:bump': 'node hook.cjs ${version}' },
      }));
      execFileSync(process.execPath, [path.resolve('node_modules/release-it/bin/release-it.js'), '--no-increment', '--ci'], {
        cwd: directory, stdio: 'pipe', env: { ...process.env, CI: 'true' },
      });
      assert.equal(fs.readFileSync(path.join(directory, 'hook-result'), 'utf8'), '2.0.0');
      assert.equal(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'), manifest);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});


describe('framework tag publication races', () => {
  const releaseCommit = '2'.repeat(40);
  const competingCommit = '3'.repeat(40);
  const tagObject = '4'.repeat(40);
  const tag = 'v2.0.0';
  const remote = (commit) => `${tagObject}\trefs/tags/${tag}\n${commit}\trefs/tags/${tag}^{}\n`;

  function operations({ local = '', remoteOutput = '', head = releaseCommit, localCommit = releaseCommit } = {}) {
    const queried = [];
    return {
      queried,
      checkNpmReleaseVersion: (version) => queried.push(version),
      git: (args) => {
        if (args[0] === 'tag') return local;
        if (args[0] === 'ls-remote') return remoteOutput;
        if (args[0] === 'rev-parse') return args[1] === 'HEAD' ? head : localCommit;
        throw new Error(`Unexpected git command: ${args.join(' ')}`);
      },
    };
  }

  it('rejects a tag fetched by release-it after initial source approval', () => {
    const ops = operations({ local: tag, remoteOutput: remote(competingCommit) });
    assert.throws(() => assertReleaseTagAbsent('2.0.0', ops), /already exists locally/);
    assert.deepEqual(ops.queried, []);
  });

  it('rejects a remote tag created during package validation', () => {
    const ops = operations({ remoteOutput: remote(competingCommit) });
    assert.throws(() => assertReleaseTagAbsent('2.0.0', ops), /already exists remotely/);
  });

  it('rechecks npm immediately before the first Git release mutation', () => {
    const ops = operations();
    assertReleaseTagAbsent('2.0.0', ops);
    assert.deepEqual(ops.queried, ['2.0.0']);
  });

  it('rejects a conflicting remote tag omitted by git push --follow-tags', () => {
    const ops = operations({ remoteOutput: remote(competingCommit) });
    assert.throws(() => assertPublishedTagMatches('2.0.0', ops), /npm publication stopped/);
    assert.deepEqual(ops.queried, []);
  });

  it('accepts only the exact remote release commit, then checks registry immutability again', () => {
    const ops = operations({ remoteOutput: remote(releaseCommit) });
    assertPublishedTagMatches('2.0.0', ops);
    assert.deepEqual(ops.queried, ['2.0.0']);
    assert.throws(() => assertPublishedTagMatches('2.0.0', operations()), /npm publication stopped/);
    assert.throws(() => assertPublishedTagMatches('2.0.0', operations({ localCommit: competingCommit })), /Local tag/);
  });
});

describe('real Git follow-tags collision', () => {
  it('stops npm publication when a concurrent remote tag is silently omitted from the push', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-framework-tag-race-'));
    const checkout = path.join(directory, 'checkout');
    const remote = path.join(directory, 'remote.git');
    const execute = (cwd, args) => execFileSync('git', args, {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HUSKY: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
    }).trim();
    try {
      fs.mkdirSync(checkout);
      execute(directory, ['init', '--bare', remote]);
      execute(checkout, ['init', '-b', 'main']);
      execute(checkout, ['config', 'user.name', 'Release fixture']);
      execute(checkout, ['config', 'user.email', 'release@example.invalid']);
      execute(checkout, ['remote', 'add', 'origin', remote]);
      fs.writeFileSync(path.join(checkout, 'source.txt'), 'Approved source\n');
      execute(checkout, ['add', 'source.txt']);
      execute(checkout, ['commit', '-m', 'Approved source']);
      execute(checkout, ['push', 'origin', 'main']);
      const competingCommit = execute(checkout, ['rev-parse', 'HEAD']);
      let registryChecks = 0;
      const operations = {
        git: (args) => execute(checkout, args),
        checkNpmReleaseVersion: () => registryChecks++,
      };
      assertReleaseTagAbsent('2.0.0', operations);
      fs.writeFileSync(path.join(checkout, 'release.txt'), 'Release bookkeeping\n');
      execute(checkout, ['add', 'release.txt']);
      execute(checkout, ['commit', '-m', 'Release bookkeeping']);
      execute(checkout, ['tag', '-a', 'v2.0.0', '-m', 'Framework 2.0.0']);
      // Another publisher creates this tag after the final absence check.
      execute(directory, ['--git-dir', remote, 'tag', 'v2.0.0', competingCommit]);
      execute(checkout, ['push', '--follow-tags', 'origin', 'main']);
      assert.equal(execute(directory, ['--git-dir', remote, 'rev-parse', 'refs/tags/v2.0.0']), competingCommit);
      assert.throws(() => assertPublishedTagMatches('2.0.0', operations), /npm publication stopped/);
      assert.equal(registryChecks, 1, 'no registry publication check follows a mismatched tag');
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});


describe('npm maintenance releases', () => {
  it('publishes maintenance patches under their release line without moving latest backwards', () => {
    const tag = npmDistributionTag('2.0.1', 'maintenance');
    assert.equal(tag, 'maintenance-2.0');
    validatePublishedVersions('2.0.1', ['2.0.0', '2.1.0'], tag);
    assert.throws(() => validatePublishedVersions('2.0.1', ['2.0.1', '2.1.0'], tag), /already published/);
    assert.throws(() => validatePublishedVersions('2.0.1', ['2.0.2', '2.1.0'], tag), /below published version 2.0.2/);
    assert.throws(() => validatePublishedVersions('2.0.1', ['2.1.0'], 'latest'), /as latest below/);
    assert.throws(() => validatePublishedVersions('2.0.1', ['2.0.0'], 'maintenance-2.1'), /Invalid npm dist-tag/);
    assert.equal(npmDistributionTag('2.1.0', 'main'), 'latest');
  });

  it('passes the validated distribution tag to every npm publication hook', () => {
    const workflow = fs.readFileSync('.github/workflows/release.yml', 'utf8');
    const hooks = JSON.parse(fs.readFileSync('.release-it.json', 'utf8')).hooks;
    assert.match(workflow, /HOSANNA_NPM_DIST_TAG: \$\{\{ steps.source.outputs.npm_dist_tag \}\}/);
    assert.match(hooks['after:release'], /npm publish[^&]+--tag "\$HOSANNA_NPM_DIST_TAG"/);
    assert.match(fs.readFileSync('scripts/release.sh', 'utf8'), /export HOSANNA_NPM_DIST_TAG=/);
  });
});


describe('maintenance publication command', () => {
  it('executes npm publish with the selected maintenance tag', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-maintenance-hook-'));
    try {
      const bin = path.join(directory, 'bin');
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, 'node'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$HOSANNA_HOOK_ARGS"\n', { mode: 0o755 });
      const recorded = path.join(directory, 'npm-arguments');
      const hook = JSON.parse(fs.readFileSync('.release-it.json', 'utf8')).hooks['after:release'];
      execFileSync('/bin/sh', ['-c', hook.replaceAll('${version}', '2.0.1')], {
        cwd: directory,
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOSANNA_NPM_DIST_TAG: 'maintenance-2.0', HOSANNA_HOOK_ARGS: recorded },
        stdio: 'pipe',
      });
      assert.deepEqual(fs.readFileSync(recorded, 'utf8').trim().split('\n'), [
        'publish', 'dist/source/tantawowa-hosanna-ui-2.0.1.tgz', '--access', 'public', '--ignore-scripts', '--tag', 'maintenance-2.0',
      ]);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});


describe('legacy 1.42 publication boundary', () => {
  const valid = { publication: 'legacy-1.42', mode: 'maintenance', targetBranch: 'release/1.42.x', packageVersion: '1.42.13-next' };

  it('accepts only the legacy maintenance line and preserves the npm version guard', () => {
    assert.doesNotThrow(() => validatePublicationSource(valid));
    for (const overrides of [
      { mode: 'main' }, { targetBranch: 'main' }, { targetBranch: 'release/2.0.x' },
      { packageVersion: '2.0.4' }, { packageVersion: '1.43.0' },
    ]) assert.throws(() => validatePublicationSource({ ...valid, ...overrides }), /Legacy publication requires/);
    assert.throws(() => validatePublicationSource({ ...valid, publication: 'npm' }), /2.x or later/);
    assert.doesNotThrow(() => validatePublicationSource({ ...valid, publication: 'npm', packageVersion: '2.0.4' }));
  });

  it('validates a real legacy Git checkout without npm access and still rejects version and tag conflicts', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-legacy-policy-'));
    const policy = path.resolve('scripts/release-source-policy.mjs');
    const git = (...args) => execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim();
    try {
      git('init', '--quiet');
      git('config', 'user.name', 'Release fixture');
      git('config', 'user.email', 'fixture@example.invalid');
      fs.writeFileSync(path.join(directory, 'package.json'), '{"version":"1.42.13-next"}');
      git('add', 'package.json');
      git('commit', '--quiet', '-m', 'fixture');
      git('tag', 'v1.42.13');
      const sha = git('rev-parse', 'HEAD');
      git('update-ref', 'refs/remotes/origin/release/1.42.x', sha);
      const bin = path.join(directory, 'bin');
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho "release not found" >&2\nexit 1\n', { mode: 0o755 });
      fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\ntouch "$NPM_CALLED"\nexit 99\n', { mode: 0o755 });
      const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        RELEASE_MODE: 'maintenance', TARGET_BRANCH: 'release/1.42.x', APPROVED_SHA: sha,
        BUMP: 'patch', EXPECTED_VERSION: '1.42.14', NPM_CALLED: path.join(directory, 'npm-called') };
      const run = (args, overrides = {}) => spawnSync(process.execPath, [policy, ...args], {
        cwd: directory, encoding: 'utf8', env: { ...env, ...overrides },
      });
      const legacy = run(['--legacy-maintenance']);
      assert.equal(legacy.status, 0, legacy.stderr);
      assert.match(legacy.stdout, /Validated legacy maintenance release v1.42.14/);
      assert.equal(fs.existsSync(env.NPM_CALLED), false);
      assert.match(run([]).stderr, /2.x or later/);
      assert.match(run(['--legacy-maintenance'], { EXPECTED_VERSION: '1.42.15' }).stderr, /does not match/);
      assert.match(run(['--legacy-maintenance'], { BUMP: 'minor' }).stderr, /patch increments only/);
      git('tag', 'v1.42.14');
      assert.match(run(['--legacy-maintenance']).stderr, /already exists/);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });

  it('rejects 1.x before dispatch and sends 2.x patches to the npm release workflow', () => {
    assert.equal(fs.existsSync('.github/workflows/release-legacy-maintenance.yml'), false);
    const wrapper = fs.readFileSync('.github/workflows/release-maintenance.yml', 'utf8');
    const script = wrapper.split('        run: |\n')[1];
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-release-routing-'));
    try {
      fs.writeFileSync(path.join(directory, 'gh'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
      const dispatch = (version, branch) => spawnSync('bash', ['-e', '-c', script], { encoding: 'utf8', env: {
        ...process.env, PATH: `${directory}${path.delimiter}${process.env.PATH}`, EXPECTED_VERSION: version,
        GITHUB_REPOSITORY: 'TantaWowa/hosanna-ui', SOURCE_SHA: SHA, TARGET_BRANCH: branch,
      } });
      const legacy = dispatch('1.42.14', 'release/1.42.x');
      assert.equal(legacy.status, 1);
      assert.match(legacy.stdout, /private maintenance repository/);
      assert.doesNotMatch(legacy.stdout, /workflow\nrun/);
      const current = dispatch('2.0.5', 'release/2.0.x');
      assert.equal(current.status, 0, current.stderr);
      assert.match(current.stdout, /workflow\nrun\nrelease\.yml\n/);
      assert.match(current.stdout, /release_mode=maintenance/);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });
});
