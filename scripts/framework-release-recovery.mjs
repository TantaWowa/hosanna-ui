#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { calculateReleaseVersion, npmDistributionTag, validatePublishedVersions } from './release-source-policy.mjs';

const repository = 'TantaWowa/hosanna-ui';
const packageName = '@tantawowa/hosanna-ui';
const workflowPath = '.github/workflows/release.yml';
const shaPattern = /^[0-9a-f]{40}$/;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fail = (message) => { throw new Error(message); };

function parseJson(text, label) {
  try { return JSON.parse(text); } catch { fail(`Invalid JSON from ${label}`); }
}

function validateInputs(env, publish) {
  if (!shaPattern.test(env.APPROVED_SHA || '')) fail('APPROVED_SHA must be a full lowercase commit SHA');
  if (!/^[0-9a-f]{64}$/.test(env.ARTIFACT_SHA256 || '')) fail('ARTIFACT_SHA256 must be a lowercase SHA256');
  if (!/^[1-9]\d*$/.test(env.RECOVERY_RUN_ID || '')) fail('RECOVERY_RUN_ID must identify the failed release run');
  if (env.RELEASE_MODE !== 'main' || env.TARGET_BRANCH !== 'main') fail('Recovery supports main releases targeting main only');
  if (!['current', 'patch', 'minor', 'major'].includes(env.BUMP)) fail('BUMP must match the original release increment');
  npmDistributionTag(env.EXPECTED_VERSION || '', 'main');
  if (Number(env.EXPECTED_VERSION.split('.')[0]) < 2) fail('Recovery requires framework npm version 2.x or later');
  if (!env.GH_TOKEN) fail('GH_TOKEN is required to read the original workflow artifact');
  if (env.GITHUB_REPOSITORY && env.GITHUB_REPOSITORY !== repository) fail('Recovery is restricted to the framework repository');
  if (publish && (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== repository
    || env.GITHUB_REF !== 'refs/heads/main'
    || env.GITHUB_WORKFLOW_REF !== `${repository}/${workflowPath}@refs/heads/main`
    || !env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)) {
    fail('Publication requires the framework release.yml workflow on main with id-token: write');
  }
}

function releaseRefs(output, branch, tag) {
  const refs = new Map();
  const allowed = [`refs/heads/${branch}`, `refs/tags/${tag}`, `refs/tags/${tag}^{}`];
  for (const line of output.split('\n').filter(Boolean)) {
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 2 || !shaPattern.test(fields[0]) || !allowed.includes(fields[1]) || refs.has(fields[1])) {
      fail('Unexpected remote release refs');
    }
    refs.set(fields[1], fields[0]);
  }
  const commit = refs.get(`refs/tags/${tag}^{}`) || refs.get(`refs/tags/${tag}`);
  if (!refs.has(`refs/tags/${tag}`) || !commit || refs.get(`refs/heads/${branch}`) !== commit) {
    fail('The existing remote tag and original release branch must name the same commit');
  }
  return commit;
}

function validateBookkeeping(command, source, commit, version, bump) {
  const git = (args) => command('git', args).trim();
  if (git(['show', '-s', '--format=%P', commit]) !== source) fail('Release commit must have the approved source as its only parent');
  if (git(['show', '-s', '--format=%s', commit]) !== `chore(release): v${version}`) fail('Existing tag does not name the expected release commit');
  const changed = git(['diff', '--name-only', source, commit, '--']).split('\n').filter(Boolean);
  if (!changed.includes('CHANGELOG.md') || changed.some((name) => !['CHANGELOG.md', 'package.json', 'package-lock.json'].includes(name))) {
    fail('Release commit may contain only changelog and package version bookkeeping');
  }
  for (const name of ['package.json', 'package-lock.json']) {
    const before = parseJson(git(['show', `${source}:${name}`]), `source ${name}`);
    const after = parseJson(git(['show', `${commit}:${name}`]), `release ${name}`);
    if (name === 'package.json') {
      if (before.name !== packageName || after.name !== packageName || calculateReleaseVersion(before.version, bump) !== version) {
        fail('Approved source package and original increment do not produce EXPECTED_VERSION');
      }
    } else {
      if (after.packages?.['']?.version !== version) fail('Release lockfile root version does not match EXPECTED_VERSION');
      delete before.packages?.['']?.version;
      delete after.packages?.['']?.version;
    }
    if (after.version !== version) fail(`Release ${name} version does not match EXPECTED_VERSION`);
    delete before.version;
    delete after.version;
    if (!isDeepStrictEqual(before, after)) fail(`Release ${name} contains changes beyond version bookkeeping`);
  }
}

/** Validate the failed run and its immutable artifact before resuming publication.
 * Without --publish, this downloads and checks evidence but never checks out or publishes.
 */
export async function recoverFrameworkRelease({
  env = process.env, cwd = root, publish = false, run = spawnSync,
  fetchImpl = globalThis.fetch, log = console.log,
} = {}) {
  validateInputs(env, publish);
  const version = env.EXPECTED_VERSION;
  const releaseBranch = `release/main-${env.BUMP}-${env.RECOVERY_RUN_ID}`;
  const tag = `v${version}`;
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-framework-recovery-'));
  const invoke = (program, args) => run(program, args, {
    cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
  });
  const command = (program, args) => {
    const result = invoke(program, args);
    if (result.error || result.status !== 0) fail(`${program} ${args[0]} failed during release recovery (exit ${result.status ?? 'unknown'})`);
    return result.stdout || '';
  };
  try {
    const runInfo = parseJson(command('gh', ['api', `repos/${repository}/actions/runs/${env.RECOVERY_RUN_ID}`]), 'workflow run');
    if (String(runInfo.id) !== env.RECOVERY_RUN_ID || runInfo.status !== 'completed' || runInfo.conclusion !== 'failure'
      || runInfo.event !== 'workflow_dispatch' || runInfo.head_branch !== 'main' || runInfo.head_sha !== env.APPROVED_SHA
      || runInfo.path !== workflowPath || runInfo.repository?.full_name !== repository || runInfo.head_repository?.full_name !== repository) {
      fail('Recovery run must be the failed framework release.yml dispatch on the approved main source');
    }
    const listing = parseJson(command('gh', ['api', `repos/${repository}/actions/runs/${env.RECOVERY_RUN_ID}/artifacts?per_page=100`]), 'workflow artifacts');
    if (!Array.isArray(listing.artifacts) || listing.total_count !== listing.artifacts.length) fail('Cannot inspect the complete workflow artifact list');
    const artifacts = listing.artifacts.filter((artifact) => artifact.name === 'framework-npm-sdk');
    if (artifacts.length !== 1 || artifacts[0].expired !== false) fail('The failed run must contain one unexpired framework-npm-sdk artifact');
    const download = path.join(temporary, 'artifact');
    command('gh', ['run', 'download', env.RECOVERY_RUN_ID, '--repo', repository, '--name', 'framework-npm-sdk', '--dir', download]);
    const filename = `tantawowa-hosanna-ui-${version}.tgz`;
    const entries = fs.readdirSync(download, { withFileTypes: true });
    if (entries.length !== 1 || entries[0].name !== filename || !entries[0].isFile()) fail('Workflow artifact must contain only the expected framework TGZ');
    const tarball = path.join(download, filename);
    if (digest(fs.readFileSync(tarball)) !== env.ARTIFACT_SHA256) fail('Workflow TGZ does not match ARTIFACT_SHA256');
    const members = command('tar', ['-tzf', tarball]).trim().split('\n');
    for (const name of ['package/package.json', 'package/dist-manifest.json']) {
      if (members.filter((member) => member === name).length !== 1) fail(`Workflow TGZ must contain exactly one ${name}`);
    }
    const pkg = parseJson(command('tar', ['-xOf', tarball, 'package/package.json']), 'artifact package metadata');
    const manifest = parseJson(command('tar', ['-xOf', tarball, 'package/dist-manifest.json']), 'artifact source manifest');
    if (pkg.name !== packageName || pkg.version !== version || manifest.schemaVersion !== 2 || manifest.artifact !== 'npm-sdk'
      || manifest.packageName !== packageName || manifest.version !== version || manifest.sourceCommit !== env.APPROVED_SHA) {
      fail('Workflow TGZ package identity, version or source commit does not match the approved release');
    }
    const origin = command('git', ['remote', 'get-url', 'origin']).trim();
    if (!['https://github.com/TantaWowa/hosanna-ui.git', 'https://github.com/TantaWowa/hosanna-ui', 'git@github.com:TantaWowa/hosanna-ui.git'].includes(origin)) {
      fail('Git origin must be the framework repository');
    }
    const refArgs = ['ls-remote', 'origin', `refs/heads/${releaseBranch}`, `refs/tags/${tag}`, `refs/tags/${tag}^{}`];
    const releaseCommit = releaseRefs(command('git', refArgs), releaseBranch, tag);
    validateBookkeeping(command, env.APPROVED_SHA, releaseCommit, version, env.BUMP);
    let localBranchExists = false;
    if (publish) {
      if (command('git', ['status', '--porcelain', '--untracked-files=no']).trim()) fail('Recovery publication requires a clean tracked checkout');
      const local = invoke('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${releaseBranch}`]);
      if (local.status !== 0 && local.status !== 1) fail('Cannot inspect the local release branch');
      localBranchExists = local.status === 0;
      if (localBranchExists && local.stdout.trim() !== releaseCommit) fail('Local release branch differs from the validated remote release commit');
    }
    const registryOptions = ['--json', '--registry=https://registry.npmjs.org', '--prefer-online', '--offline=false', `--cache=${path.join(temporary, 'npm-cache')}`];
    const registry = invoke('npm', ['view', packageName, 'versions', ...registryOptions]);
    const response = parseJson(registry.stdout, 'npm published versions');
    let versions;
    if (registry.error || registry.status !== 0) {
      if (registry.error || response?.error?.code !== 'E404') fail('Cannot inspect fresh npm versions; only E404 permits first publication');
      versions = [];
    } else {
      versions = typeof response === 'string' ? [response] : response;
      if (!Array.isArray(versions) || !versions.length) fail('npm returned an invalid published-version list');
    }
    const alreadyPublished = versions.includes(version);
    const otherVersions = versions.filter((published) => published !== version);
    if (otherVersions.length) validatePublishedVersions(version, otherVersions, 'latest');
    if (alreadyPublished) {
      const url = parseJson(command('npm', ['view', `${packageName}@${version}`, 'dist.tarball', ...registryOptions]), 'npm tarball URL');
      let parsed;
      try { parsed = new URL(url); } catch { fail('npm returned an invalid tarball URL'); }
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'registry.npmjs.org' || parsed.username || parsed.password || parsed.port || parsed.hash) {
        fail('npm tarball must come directly from the public npm registry');
      }
      let published;
      try { published = await fetchImpl(parsed, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60_000) }); }
      catch { fail('Could not download the published npm tarball'); }
      if (!published.ok || digest(Buffer.from(await published.arrayBuffer())) !== env.ARTIFACT_SHA256) {
        fail('Already-published npm tarball differs from the approved artifact');
      }
    }
    // Recheck mutable remote refs after registry/network reads, before any publication.
    if (releaseRefs(command('git', refArgs), releaseBranch, tag) !== releaseCommit) fail('Remote release refs changed during recovery validation');
    if (digest(fs.readFileSync(tarball)) !== env.ARTIFACT_SHA256) fail('Approved artifact changed during recovery validation');
    const receipt = {
      sourceCommit: env.APPROVED_SHA, recoveryRunId: env.RECOVERY_RUN_ID,
      release_branch: releaseBranch, releaseCommit, released_version: version, npm_dist_tag: 'latest',
      artifactSha256: env.ARTIFACT_SHA256, alreadyPublished, published: false,
    };
    const evidence = path.join(cwd, 'artifacts', 'framework-release-recovery');
    fs.mkdirSync(evidence, { recursive: true });
    fs.copyFileSync(tarball, path.join(evidence, filename));
    if (publish) {
      if (!alreadyPublished) {
        command('npm', ['publish', tarball, '--access', 'public', '--ignore-scripts', '--tag', 'latest', '--registry=https://registry.npmjs.org']);
        receipt.published = true;
      }
      command('git', localBranchExists ? ['checkout', releaseBranch] : ['checkout', '-b', releaseBranch, releaseCommit]);
      if (env.GITHUB_OUTPUT) {
        fs.appendFileSync(env.GITHUB_OUTPUT, `release_branch=${releaseBranch}\nreleased_version=${version}\nnpm_dist_tag=latest\n`);
      }
    }
    fs.writeFileSync(path.join(evidence, 'recovery.json'), `${JSON.stringify(receipt, undefined, 2)}\n`);
    log(JSON.stringify(receipt));
    return receipt;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== '--publish')) fail('Usage: framework-release-recovery.mjs [--publish]');
    await recoverFrameworkRelease({ publish: args[0] === '--publish' });
  } catch (error) {
    console.error(`Framework release recovery stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
