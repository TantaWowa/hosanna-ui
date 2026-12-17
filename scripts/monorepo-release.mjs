#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  root, config, getPackage, run, installPackage, checkPackage, buildPackage, packPackage,
} from './monorepo.mjs';

const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const sourceVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/;
const commitSha = /^[0-9a-f]{40}$/;
const publishedVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function parseReleaseArgs(args) {
  const [id, increment, ...flags] = args;
  if (!id || !increment || flags.some((flag) => !['--dry-run', '--publish'].includes(flag)) || new Set(flags).size !== flags.length) {
    throw new Error('Usage: monorepo-release.mjs <package> <current|patch|minor|major|X.Y.Z> [--dry-run|--publish]');
  }
  if (flags.includes('--dry-run') && flags.includes('--publish')) throw new Error('Choose --dry-run or --publish, never both.');
  return { id, increment, publish: flags.includes('--publish') };
}

export function releaseVersion(current, increment) {
  const match = sourceVersion.exec(current);
  if (!match) throw new Error(`Unsupported current package version: ${current}`);
  const original = match.slice(1, 4).map(Number);
  if (original.some((part) => !Number.isSafeInteger(part))) throw new Error('Current package version exceeds safe numeric limits.');
  if (increment === 'current') {
    if (!stableVersion.test(current)) throw new Error('Current releases require a stable package version.');
    return current;
  }
  let next;
  if (increment === 'major') next = [original[0] + 1, 0, 0];
  else if (increment === 'minor') next = [original[0], original[1] + 1, 0];
  else if (increment === 'patch') next = [original[0], original[1], original[2] + 1];
  else if (stableVersion.test(increment)) next = increment.split('.').map(Number);
  else throw new Error(`Invalid release version or increment: ${increment}`);
  if (next.some((part) => !Number.isSafeInteger(part))) throw new Error('Release version exceeds safe numeric limits.');
  const comparison = next.reduce((result, part, index) => result || Math.sign(part - original[index]), 0);
  if (comparison < 0 || (comparison === 0 && current === next.join('.'))) throw new Error('Release version must advance the current version.');
  return next.join('.');
}

function requireValues(env, names) {
  const missing = names.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`Release credentials missing: ${missing.join(', ')}`);
}

function authorizePublication(entry, env, repository) {
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_REPOSITORY !== repository) {
    throw new Error(`Publication requires trusted GitHub Actions on ${repository} main.`);
  }
  if (!commitSha.test(env.RELEASE_SOURCE_SHA ?? '')) throw new Error('Publication requires an exact RELEASE_SOURCE_SHA.');
  if (!env.GH_TOKEN?.trim() && !env.GITHUB_TOKEN?.trim()) throw new Error('Publication requires GH_TOKEN or GITHUB_TOKEN.');
  if (entry.kind === 'npm') requireValues(env, ['ACTIONS_ID_TOKEN_REQUEST_URL', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN']);
  else if (entry.kind === 'vscode') requireValues(env, ['VSCE_PAT']);
  else if (entry.kind === 'browser') {
    const stores = [
      ['CHROME_EXTENSION_ID', 'CHROME_PUBLISHER_ID', 'CHROME_CLIENT_ID', 'CHROME_CLIENT_SECRET', 'CHROME_REFRESH_TOKEN'],
      ['EDGE_PRODUCT_ID', 'EDGE_CLIENT_ID', 'EDGE_API_KEY'],
    ];
    const selected = stores.filter((names) => names.some((name) => env[name]?.trim()));
    if (!selected.length) throw new Error('Publication requires credentials for at least one browser store.');
    for (const names of selected) requireValues(env, names);
  } else throw new Error(`Unsupported publication kind: ${entry.kind}`);
}

function writeVersion(files, version, browser) {
  for (const [file, bytes] of files) {
    const data = JSON.parse(bytes.toString('utf8'));
    data.version = version;
    if (path.basename(file) === 'package-lock.json' && data.packages?.['']) data.packages[''].version = version;
    if (browser && path.basename(file) === 'manifest.json' && 'version_name' in data) data.version_name = version;
    fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  }
}

export function assertNpmVersionAvailable(name, version, output) {
  let versions;
  try { versions = JSON.parse(output); }
  catch { throw new Error(`Cannot establish published npm versions for ${name}: invalid JSON.`); }
  if (typeof versions === 'string') versions = [versions];
  if (!Array.isArray(versions) || versions.length === 0) throw new Error(`Cannot establish published npm versions for ${name}: expected a nonempty version list.`);
  const target = version.split('.').map(Number);
  for (const published of versions) {
    const match = typeof published === 'string' ? publishedVersion.exec(published) : undefined;
    const parts = match?.slice(1, 4).map(Number);
    const invalidPrerelease = match?.[4]?.split('.').some((part) => /^\d+$/.test(part) && part.length > 1 && part.startsWith('0'));
    if (!parts || parts.some((part) => !Number.isSafeInteger(part)) || invalidPrerelease) {
      throw new Error(`Cannot establish published npm versions for ${name}: invalid semantic version.`);
    }
    const comparison = parts.reduce((result, part, index) => result || Math.sign(part - target[index]), 0);
    if (comparison === 0 && !match[4]) throw new Error(`${name}@${version} is already published to npm.`);
    if (comparison > 0) throw new Error(`Refusing to publish ${name}@${version} as latest below published version ${published}.`);
  }
}

/** The injected operations let release safety run against disposable fixtures. */
export function executeRelease(args, overrides = {}) {
  const options = parseReleaseArgs(args);
  const operations = {
    root, repository: config.repository, getPackage, run, installPackage,
    checkPackage, buildPackage, packPackage, env: process.env, log: console.log,
    ...overrides,
  };
  const entry = operations.getPackage(options.id);
  if (!['npm', 'vscode', 'browser'].includes(entry.kind)) throw new Error(`Unsupported publication kind: ${entry.kind}`);
  const packageRoot = path.join(operations.root, entry.path);
  const manifestFile = path.join(packageRoot, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (manifest.name !== entry.name) throw new Error(`Package identity mismatch for ${entry.id}.`);
  const version = releaseVersion(manifest.version, options.increment);
  const current = options.increment === 'current';
  const tag = `${entry.id}/v${version}`;
  const releaseBranch = `release/${tag}`;
  const files = new Map(['package.json', 'package-lock.json', ...(entry.kind === 'browser' ? ['manifest.json'] : [])]
    .map((name) => { const file = path.join(packageRoot, name); return [file, fs.readFileSync(file)]; }));
  const lock = JSON.parse(files.get(path.join(packageRoot, 'package-lock.json')).toString('utf8'));
  if (lock.version !== manifest.version || (lock.packages?.[''] && lock.packages[''].version !== manifest.version)) {
    throw new Error('Package manifest and lockfile versions must match before release.');
  }
  const relativeFiles = [...files.keys()].map((file) => path.relative(operations.root, file).split(path.sep).join('/'));
  const command = (name, commandArgs, extra = {}) => operations.run(name, commandArgs, {
    cwd: operations.root, env: operations.env, ...extra,
  });
  const git = (...gitArgs) => command('git', gitArgs, { capture: true });
  const remoteRef = (ref) => {
    const output = git('ls-remote', 'origin', ref);
    const rows = output.split('\n').filter(Boolean).map((row) => row.trim().split(/\s+/));
    if (rows.length > 1 || (rows[0] && (rows[0][1] !== ref || !commitSha.test(rows[0][0])))) throw new Error(`Unexpected remote ref response for ${ref}.`);
    return rows[0]?.[0];
  };
  const cleanTree = () => {
    if (git('status', '--porcelain=v1', '-z', '--untracked-files=all')) throw new Error('Release checkout must be clean, including untracked files.');
  };
  const checkRegistry = () => {
    if (entry.kind !== 'npm') return;
    // A fresh cache prevents a network failure from falling back to an old
    // registry response while the original repository can still publish.
    const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-npm-preflight-'));
    try {
      const output = command('npm', ['view', entry.name, 'versions', '--json', '--registry=https://registry.npmjs.org', '--prefer-online', '--offline=false', `--cache=${cache}`], { cwd: packageRoot, capture: true });
      assertNpmVersionAvailable(entry.name, version, output);
    } catch (error) {
      throw new Error(`npm publication preflight failed: ${error.message}`, { cause: error });
    } finally {
      fs.rmSync(cache, { recursive: true, force: true });
    }
  };

  let sourceSha;
  if (options.publish) {
    authorizePublication(entry, operations.env, operations.repository);
    cleanTree();
    sourceSha = git('rev-parse', 'HEAD');
    if (sourceSha !== operations.env.RELEASE_SOURCE_SHA) throw new Error('HEAD does not match the approved RELEASE_SOURCE_SHA.');
    const origin = git('remote', 'get-url', 'origin').replace(/\.git\/?$/, '').replace(/\/$/, '').toLowerCase();
    const repository = operations.repository.toLowerCase();
    if (![ `https://github.com/${repository}`, `git@github.com:${repository}`, `ssh://git@github.com/${repository}` ].includes(origin)) {
      throw new Error('Origin does not match the approved GitHub repository.');
    }
    if (remoteRef('refs/heads/main') !== sourceSha) throw new Error('Remote main has moved from the approved source revision.');
    if (git('tag', '--list', tag) || remoteRef(`refs/tags/${tag}`)) throw new Error(`Release tag already exists: ${tag}`);
    if (git('branch', '--list', releaseBranch) || remoteRef(`refs/heads/${releaseBranch}`)) throw new Error(`Release branch already exists: ${releaseBranch}`);
    checkRegistry();
  }

  const outDir = path.join(operations.root, 'artifacts/monorepo-releases', entry.id, version);
  let artifact;
  let releaseSha;
  let pushAttempted = false;
  let pushed = false;
  let artifactPublished = false;
  try {
    operations.installPackage(entry);
    operations.checkPackage(entry);
    if (options.publish) cleanTree();
    if (!current) writeVersion(files, version, entry.kind === 'browser');
    operations.buildPackage(entry);
    artifact = operations.packPackage(entry, outDir);
    if (!fs.existsSync(artifact)) throw new Error(`Release artifact was not created: ${artifact}`);
    operations.log(`${options.publish ? 'Release' : 'Preview'} ${entry.name}@${version}: ${artifact}`);
    if (!options.publish) return { id: entry.id, version, tag, artifact, published: false };

    const changed = [
      ...git('diff', '--name-only', '--no-renames', '-z').split('\0'),
      ...git('diff', '--cached', '--name-only', '--no-renames', '-z').split('\0'),
      ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
    ].filter(Boolean);
    const unexpected = changed.filter((file) => !relativeFiles.includes(file));
    if (current && changed.length) throw new Error('A current-version release must not change tracked version files.');
    if (unexpected.length) throw new Error(`Release validation changed unrelated files: ${unexpected.join(', ')}`);
    if (git('rev-parse', 'HEAD') !== sourceSha || remoteRef('refs/heads/main') !== sourceSha) throw new Error('Source or remote main changed during validation.');
    if (remoteRef(`refs/tags/${tag}`)) throw new Error(`Release tag appeared during validation: ${tag}`);
    if (remoteRef(`refs/heads/${releaseBranch}`)) throw new Error(`Release branch appeared during validation: ${releaseBranch}`);
    // Another publisher can release during validation. Recheck immediately
    // before the first Git mutation, then make the atomic source/tag push.
    checkRegistry();

    command('git', ['switch', '-c', releaseBranch]);
    if (!current) {
      command('git', ['add', '--', ...relativeFiles]);
      command('git', ['commit', '--only', '-m', `chore(release): ${tag}`, '--', ...relativeFiles]);
    }
    releaseSha = git('rev-parse', 'HEAD');
    if (!commitSha.test(releaseSha) || (current ? releaseSha !== sourceSha : git('rev-parse', 'HEAD^') !== sourceSha)) {
      throw new Error('Release commit does not match the approved source and version change.');
    }
    command('git', ['tag', tag, releaseSha]);
    pushAttempted = true;
    command('git', ['push', '--atomic', `--force-with-lease=refs/heads/${releaseBranch}:`, `--force-with-lease=refs/tags/${tag}:`, 'origin', `HEAD:refs/heads/${releaseBranch}`, `refs/tags/${tag}:refs/tags/${tag}`]);
    pushed = true;
    command('gh', ['release', 'create', tag, artifact, '--repo', operations.repository, '--verify-tag', '--latest=false', '--title', `${entry.name} ${version}`, '--notes', `Package: ${entry.name}\nVersion: ${version}\nSource: ${releaseSha}\nValidated artifact: ${path.basename(artifact)}`]);
    if (entry.kind === 'npm') command('npm', ['publish', artifact, '--access', 'public', '--ignore-scripts'], { cwd: packageRoot });
    else command('npm', ['run', 'publish:artifact', '--', artifact], { cwd: packageRoot });
    artifactPublished = true;
    if (current) return { id: entry.id, version, tag, releaseBranch, artifact, sourceSha: releaseSha, published: true };
    const prDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-release-pr-'));
    let pr;
    try {
      const bodyFile = path.join(prDirectory, 'body.md');
      fs.writeFileSync(bodyFile, `Record the published ${entry.name}@${version} version in main.\n\nThe release artifact ${path.basename(artifact)} passed package validation before publication. Its source is commit ${releaseSha}, tagged ${tag}.\n\nThis PR updates only the selected package's version files. Review and merge it through the normal main-branch protections. If GitHub shows "Approve workflows to run", approve the pending CI before review and merge.\n`);
      pr = command('gh', ['pr', 'create', '--repo', operations.repository, '--base', 'main', '--head', releaseBranch, '--title', `chore(release): ${tag}`, '--body-file', bodyFile], { capture: true }).trim();
      const url = new URL(pr);
      if (url.origin !== 'https://github.com' || !url.pathname.startsWith(`/${operations.repository}/pull/`) || !/\/pull\/[1-9]\d*$/.test(url.pathname) || url.search || url.hash || url.username || url.password) {
        throw new Error('Bookkeeping PR creation did not return the expected GitHub pull request URL.');
      }
    } finally {
      fs.rmSync(prDirectory, { recursive: true, force: true });
    }
    operations.log(`Version bookkeeping pull request: ${pr}`);
    return { id: entry.id, version, tag, releaseBranch, artifact, sourceSha: releaseSha, published: true, pr };
  } catch (error) {
    if (pushAttempted) {
      const state = pushed ? 'The release branch and tag were pushed; main was not changed.' : 'The atomic push failed; verify whether the remote received the release branch and tag.';
      const upload = `gh release view '${tag}' --repo '${operations.repository}'`;
      const publication = artifactPublished
        ? 'Artifact publication completed; do not publish it again. Version bookkeeping still needs a pull request.'
        : 'Check the registry or selected stores before retrying publication of that exact artifact; a failed request may already have published.';
      throw new Error(`${error.message}\n${state}\nRecovery: keep branch ${releaseBranch}, tag ${tag}, and commit ${releaseSha}; do not bump or retag this version. Inspect remote refs with git ls-remote origin refs/heads/${releaseBranch} refs/tags/${tag}. Check ${upload}. The validated artifact is ${artifact}. If its GitHub release is missing, create it for the existing verified tag with --latest=false and upload this artifact. ${publication} Once publication is confirmed, inspect gh pr list --repo '${operations.repository}' --base main --head '${releaseBranch}' --state all; create a bookkeeping PR from ${releaseBranch} to main if none exists, and use normal review and merge protections. If both remote refs are absent, retry from a fresh checkout with an approved current-main source revision after resolving the push failure.`, { cause: error });
    }
    const localCommit = releaseSha ? `\nNo remote mutation was attempted. A local release commit ${releaseSha} may exist; discard the disposable CI checkout and retry from approved source ${sourceSha}.` : '';
    throw new Error(`${error.message}${localCommit}`, { cause: error });
  } finally {
    // After an attempted push retain the candidate, because the server may have
    // accepted the atomic update even if the connection failed before its reply.
    if (!pushAttempted) for (const [file, bytes] of files) fs.writeFileSync(file, bytes);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { executeRelease(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
