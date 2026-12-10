#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SHA_PATTERN = /^[0-9a-f]{40}$/;
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(-next)?$/;
const MAINTENANCE_BRANCH_PATTERN = /^release\/[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function fail(message) {
  throw new Error(message);
}

export function calculateReleaseVersion(packageVersion, bump) {
  const match = VERSION_PATTERN.exec(String(packageVersion || ''));
  if (!match) fail(`Package version must be x.y.z or x.y.z-next; got "${packageVersion || ''}"`);

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (bump === 'current') {
    if (match[4]) fail('Current releases require a stable package version');
    return `${major}.${minor}.${patch}`;
  }
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  fail(`Unsupported release increment: ${bump}`);
}

export function validateReleaseSource(input) {
  const {
    mode,
    targetBranch,
    sourceSha,
    branchTipSha,
    packageVersion,
    bump,
    expectedVersion = '',
    priorTagExists,
    priorTagAncestor,
    nextTagExists,
    nextReleaseExists,
  } = input;

  if (mode !== 'main' && mode !== 'maintenance') fail(`Unsupported release mode: ${mode}`);
  if (!SHA_PATTERN.test(sourceSha)) fail(`Source SHA must be a full lowercase commit SHA; got "${sourceSha}"`);
  if (branchTipSha !== sourceSha) {
    fail(`Source SHA ${sourceSha} is not the current tip of ${targetBranch} (${branchTipSha})`);
  }

  if (mode === 'main') {
    if (targetBranch !== 'main') fail('Main releases must target the main branch');
  } else {
    if (!MAINTENANCE_BRANCH_PATTERN.test(targetBranch)) {
      fail(`Maintenance releases require a release/* target branch; got "${targetBranch}"`);
    }
    if (bump !== 'patch') fail('Maintenance releases support patch increments only');
    if (!expectedVersion) fail('Maintenance releases require an expected version');
  }

  const match = VERSION_PATTERN.exec(String(packageVersion || ''));
  if (!match) fail(`Package version must be x.y.z or x.y.z-next; got "${packageVersion || ''}"`);
  const baseVersion = `${match[1]}.${match[2]}.${match[3]}`;
  const priorTag = `v${baseVersion}`;
  const nextVersion = calculateReleaseVersion(packageVersion, bump);
  const nextTag = `v${nextVersion}`;

  if (expectedVersion && expectedVersion !== nextVersion) {
    fail(`Expected version ${expectedVersion} does not match calculated version ${nextVersion}`);
  }
  if (mode === 'maintenance') {
    if (!priorTagExists) fail(`Previous release tag ${priorTag} does not exist`);
    if (!priorTagAncestor) fail(`Previous release tag ${priorTag} is not an ancestor of ${sourceSha}`);
  }
  if (nextTagExists) fail(`Release tag ${nextTag} already exists`);
  if (nextReleaseExists) fail(`GitHub Release ${nextTag} already exists`);

  return { baseVersion, priorTag, nextVersion, nextTag };
}

function git(args, options = {}) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options }).trim();
}

function gitSucceeds(args) {
  return spawnSync('git', args, { encoding: 'utf8', stdio: 'ignore' }).status === 0;
}

function githubReleaseExists(repository, tag) {
  const result = spawnSync('gh', ['release', 'view', tag, '--repo', repository], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status === 0) return true;
  const error = `${result.stdout || ''}\n${result.stderr || ''}`;
  if (/release not found|not found \(http 404\)/i.test(error)) return false;
  fail(`Could not check GitHub Release ${tag}: ${error.trim() || `gh exited ${result.status}`}`);
}

export function npmDistributionTag(version, mode = 'main') {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!match) fail(`Expected a stable npm release version; got ${version}`);
  if (mode === 'main') return 'latest';
  if (mode === 'maintenance') return `maintenance-${match[1]}.${match[2]}`;
  fail(`Unsupported release mode: ${mode}`);
}

export function validatePublishedVersions(version, publishedVersions, npmTag = 'latest') {
  const versions = typeof publishedVersions === 'string' ? [publishedVersions] : publishedVersions;
  if (!Array.isArray(versions) || !versions.length) fail('npm returned an invalid published-version list');
  const target = version.split('.').map(Number);
  if (npmTag !== 'latest' && npmTag !== npmDistributionTag(version, 'maintenance')) fail(`Invalid npm dist-tag for ${version}: ${npmTag}`);
  for (const published of versions) {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(published);
    if (!match) fail(`npm returned an invalid published version: ${published}`);
    const comparison = match.slice(1, 4).map(Number).reduce((value, part, index) => value || Math.sign(part - target[index]), 0);
    if (comparison === 0 && !match[4]) fail(`@tantawowa/hosanna-ui@${version} is already published`);
    const sameLine = Number(match[1]) === target[0] && Number(match[2]) === target[1];
    if (comparison > 0 && (npmTag === 'latest' || sameLine)) fail(`Cannot publish ${version} as ${npmTag} below published version ${published}`);
  }
}

function checkNpmReleaseVersion(version, npmTag = process.env.HOSANNA_NPM_DIST_TAG || 'latest') {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-framework-registry-'));
  let result;
  try {
    result = spawnSync('npm', [
      'view', '@tantawowa/hosanna-ui', 'versions', '--json',
      '--registry=https://registry.npmjs.org', '--prefer-online', '--offline=false', `--cache=${cache}`,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } finally {
    fs.rmSync(cache, { recursive: true, force: true });
  }
  let response;
  try { response = JSON.parse(result.stdout); }
  catch { fail(`Cannot inspect framework npm versions: ${result.stderr || 'invalid registry response'}`); }
  // A genuinely absent public package is the first-publication case. Network,
  // authentication and all other failures must stop before release mutations.
  if (result.status !== 0) {
    if (response?.error?.code === 'E404') return;
    fail(`Cannot inspect framework npm versions: ${response?.error?.code || result.stderr}`);
  }
  validatePublishedVersions(version, response, npmTag);
}

function stableTag(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) fail(`Expected a stable npm release version; got ${version}`);
  return `v${version}`;
}

function remoteTagCommit(output, tag) {
  const refs = new Map();
  for (const line of output.split('\n').filter(Boolean)) {
    const fields = line.trim().split(/\s+/);
    const [sha, ref] = fields;
    if (fields.length !== 2 || !SHA_PATTERN.test(sha) || ![`refs/tags/${tag}`, `refs/tags/${tag}^{}`].includes(ref) || refs.has(ref)) {
      fail(`Unexpected remote tag response for ${tag}`);
    }
    refs.set(ref, sha);
  }
  if (refs.has(`refs/tags/${tag}^{}`) && !refs.has(`refs/tags/${tag}`)) fail(`Remote tag ${tag} is missing its tag object`);
  return refs.get(`refs/tags/${tag}^{}`) || refs.get(`refs/tags/${tag}`);
}

/** Runs after release-it has fetched tags and validated the artifact. */
export function assertReleaseTagAbsent(version, overrides = {}) {
  const operations = { git, checkNpmReleaseVersion, ...overrides };
  const tag = stableTag(version);
  if (operations.git(['tag', '--list', tag])) fail(`Release tag ${tag} already exists locally; refusing to reuse it`);
  const remote = operations.git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`]);
  if (remoteTagCommit(remote, tag)) fail(`Release tag ${tag} already exists remotely; refusing to reuse it`);
  operations.checkNpmReleaseVersion(version);
}

/** Follow-tags can omit a tag already on origin, so verify before npm publish. */
export function assertPublishedTagMatches(version, overrides = {}) {
  const operations = { git, checkNpmReleaseVersion, ...overrides };
  const tag = stableTag(version);
  const releaseCommit = operations.git(['rev-parse', 'HEAD']);
  if (!SHA_PATTERN.test(releaseCommit)) fail('Cannot resolve the release commit');
  const localCommit = operations.git(['rev-parse', `refs/tags/${tag}^{}`]);
  if (localCommit !== releaseCommit) fail(`Local tag ${tag} does not name the release commit ${releaseCommit}`);
  const remote = operations.git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`]);
  if (remoteTagCommit(remote, tag) !== releaseCommit) fail(`Remote tag ${tag} does not name the release commit ${releaseCommit}; npm publication stopped`);
  operations.checkNpmReleaseVersion(version);
}

export function validatePublicationSource({ publication, mode, targetBranch, packageVersion }) {
  if (publication === 'legacy-1.42') {
    if (mode !== 'maintenance' || targetBranch !== 'release/1.42.x' || !/^1\.42\.\d+(-next)?$/.test(packageVersion)) {
      fail('Legacy publication requires maintenance source from release/1.42.x at version 1.42.x');
    }
  } else if (publication !== 'npm' || Number(String(packageVersion).split('.')[0]) < 2) {
    fail('Framework npm publication requires the 2.x or later package layout');
  }
}

export function validateCurrentCheckout(env = process.env, publication = 'npm') {
  const mode = env.RELEASE_MODE || '';
  const targetBranch = env.TARGET_BRANCH || '';
  const sourceSha = env.APPROVED_SHA || '';
  const bump = env.BUMP || '';
  const expectedVersion = env.EXPECTED_VERSION || '';
  const repository = env.GITHUB_REPOSITORY || 'TantaWowa/hosanna-ui';
  if (!SHA_PATTERN.test(sourceSha)) fail(`Source SHA must be a full lowercase commit SHA; got "${sourceSha}"`);
  const packageVersion = JSON.parse(git(['show', `${sourceSha}:package.json`])).version;
  validatePublicationSource({ publication, mode, targetBranch, packageVersion });
  const branchTipSha = git(['rev-parse', `refs/remotes/origin/${targetBranch}`]);

  const baseVersion = String(packageVersion).replace(/-next$/, '');
  const priorTag = `v${baseVersion}`;
  const nextVersion = calculateReleaseVersion(packageVersion, bump);
  const nextTag = `v${nextVersion}`;
  const plan = validateReleaseSource({
    mode,
    targetBranch,
    sourceSha,
    branchTipSha,
    packageVersion,
    bump,
    expectedVersion,
    priorTagExists: gitSucceeds(['rev-parse', '--verify', '--quiet', `refs/tags/${priorTag}^{}`]),
    priorTagAncestor: gitSucceeds(['merge-base', '--is-ancestor', priorTag, sourceSha]),
    nextTagExists: gitSucceeds(['rev-parse', '--verify', '--quiet', `refs/tags/${nextTag}^{}`]),
    nextReleaseExists: githubReleaseExists(repository, nextTag),
  });
  if (publication === 'legacy-1.42') return plan;
  const npmDistTag = npmDistributionTag(plan.nextVersion, mode);
  checkNpmReleaseVersion(plan.nextVersion, npmDistTag);
  return { ...plan, npmDistTag };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 1 && args[0] === '--legacy-maintenance') {
      const plan = validateCurrentCheckout(process.env, 'legacy-1.42');
      console.log(`Validated legacy maintenance release ${plan.nextTag} from ${process.env.APPROVED_SHA}`);
    } else if (args.length) {
      if (args.length !== 2) fail('Expected --assert-tag-absent <version> or --verify-published-tag <version>');
      if (args[0] === '--assert-tag-absent') assertReleaseTagAbsent(args[1]);
      else if (args[0] === '--verify-published-tag') assertPublishedTagMatches(args[1]);
      else fail(`Unsupported release policy mode: ${args[0]}`);
    } else {
      const plan = validateCurrentCheckout();
      console.log(`Validated ${process.env.RELEASE_MODE} release ${plan.nextTag} from ${process.env.APPROVED_SHA}`);
      if (process.env.GITHUB_OUTPUT) {
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `next_version=${plan.nextVersion}\nnext_tag=${plan.nextTag}\nnpm_dist_tag=${plan.npmDistTag}\n`);
      }
    }
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  }
}
