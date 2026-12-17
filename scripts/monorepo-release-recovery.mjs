#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { config, getPackage, root, run } from './monorepo.mjs';
import { assertNpmVersionAvailable, releaseVersion } from './monorepo-release.mjs';

const repository = config.repository;
const workflow = '.github/workflows/monorepo-release.yml';
const sha = /^[a-f0-9]{40}$/;

function verify(condition, message) {
  if (!condition) throw new Error(message);
}

// Never rebuild from a newer checkout, move release refs or run code from the archive.
export function recoverPackage({ env = process.env, publish = false, exec = run, cwd = root } = {}) {
  const { PACKAGE: id, BUMP: bump, RECOVERY_RUN_ID: runId, ARTIFACT_SHA256: digest, RELEASE_SOURCE_SHA: approved } = env;
  verify(['eslint-plugin', 'supported-apis'].includes(id) && ['patch', 'minor'].includes(bump), 'Expected an incremental ESLint or supported APIs release.');
  verify(/^[1-9]\d*$/.test(runId) && /^[a-f0-9]{64}$/.test(digest), 'Recovery requires a failed run ID and the original tarball SHA256.');
  const entry = getPackage(id);
  const command = (name, args) => exec(name, args, { cwd, capture: true }).trim();
  const git = (...args) => command('git', args);
  const api = (suffix) => JSON.parse(command('gh', ['api', `repos/${repository}/${suffix}`]));
  if (publish) {
    verify(env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === repository && env.GITHUB_REF === 'refs/heads/main'
      && env.GITHUB_WORKFLOW_REF === `${repository}/${workflow}@refs/heads/main` && env.GITHUB_EVENT_NAME === 'workflow_dispatch'
      && env.ACTIONS_ID_TOKEN_REQUEST_TOKEN && env.ACTIONS_ID_TOKEN_REQUEST_URL && env.GH_TOKEN
      && sha.test(approved) && env.GITHUB_SHA === approved && git('rev-parse', 'HEAD') === approved,
    'Publication requires the approved main revision and protected monorepo release workflow.');
  }

  const failed = api(`actions/runs/${runId}`);
  const source = failed.head_sha;
  verify(String(failed.id) === runId && failed.status === 'completed' && failed.conclusion === 'failure'
    && failed.event === 'workflow_dispatch' && failed.path === workflow && failed.head_branch === 'main' && sha.test(source)
    && failed.repository?.full_name === repository && failed.head_repository?.full_name === repository,
  'Expected the failed monorepo release dispatch on main.');
  git('merge-base', '--is-ancestor', source, 'HEAD');
  const read = (commit, file) => JSON.parse(git('show', `${commit}:${entry.path}/${file}`));
  const manifest = read(source, 'package.json');
  verify(manifest.name === entry.name, 'Wrong source package.');
  const version = releaseVersion(manifest.version, bump);
  const tag = `${id}/v${version}`;
  const branch = `release/${tag}`;
  const resolveRefs = () => {
    const ref = (name) => api(`git/ref/${name}`).object;
    const tagged = ref(`tags/${tag}`);
    const head = ref(`heads/${branch}`);
    verify(tagged.type === 'commit' && sha.test(tagged.sha) && head.type === 'commit' && head.sha === tagged.sha,
      'The release branch and original tag must name the same commit.');
    if (publish) verify(ref('heads/main').sha === approved, 'Approved main has moved.');
    return tagged.sha;
  };
  const commit = resolveRefs();
  verify(git('show', '-s', '--format=%P', commit) === source && git('show', '-s', '--format=%s', commit) === `chore(release): ${tag}`,
    'The release must be a direct version commit on the failed source.');
  const files = ['package-lock.json', 'package.json'];
  verify(git('diff', '--name-only', source, commit, '--') === files.map(file => `${entry.path}/${file}`).join('\n'),
    'Unexpected release files.');
  for (const file of files) {
    const expected = read(source, file);
    expected.version = version;
    if (file === 'package-lock.json') expected.packages[''].version = version;
    verify(isDeepStrictEqual(read(commit, file), expected), 'Release changes more than package versions.');
  }
  const filename = `${entry.name.slice(1).replace('/', '-')}-${version}.tgz`;
  const release = api(`releases/tags/${tag}`);
  verify(release.tag_name === tag && !release.draft && !release.prerelease
    && release.assets?.some(asset => asset.name === filename && asset.state === 'uploaded' && asset.digest === `sha256:${digest}`),
  'The GitHub release must contain the reviewed tarball digest.');

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-npm-recovery-'));
  try {
    command('gh', ['run', 'download', runId, '--repo', repository, '--name', `release-${id}`, '--dir', temp]);
    const tarball = path.join(temp, version, filename);
    verify(fs.lstatSync(path.dirname(tarball)).isDirectory() && fs.lstatSync(tarball).isFile()
      && createHash('sha256').update(fs.readFileSync(tarball)).digest('hex') === digest, 'Retained artifact SHA256 mismatch.');
    const packed = JSON.parse(command('tar', ['-xOf', tarball, 'package/package.json']));
    verify(packed.name === entry.name && packed.version === version, 'Retained package identity mismatch.');
    const registry = '--registry=https://registry.npmjs.org';
    const versions = command('npm', ['view', entry.name, 'versions', '--json', registry, '--prefer-online', '--offline=false', `--cache=${path.join(temp, 'cache')}`]);
    assertNpmVersionAvailable(entry.name, version, versions);
    const output = path.join(cwd, 'artifacts/monorepo-releases', id, version);
    fs.mkdirSync(output, { recursive: true });
    fs.copyFileSync(tarball, path.join(output, filename));
    if (publish) {
      verify(resolveRefs() === commit, 'Release refs changed during recovery.');
      exec('npm', ['publish', tarball, '--access', 'public', '--ignore-scripts', '--tag', 'latest', registry], { cwd });
    }
    return { package: entry.name, version, source, commit, branch, runId, digest, published: publish };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    verify(process.argv.length === 3 && ['--dry-run', '--publish'].includes(process.argv[2]), 'Choose --dry-run or --publish.');
    console.log(JSON.stringify(recoverPackage({ publish: process.argv[2] === '--publish' })));
  } catch (error) {
    console.error(`Package recovery stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
