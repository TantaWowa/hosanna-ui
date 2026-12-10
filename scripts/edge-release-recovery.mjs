#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config, root, run } from './monorepo.mjs';
import { publishEdgeArtifact } from '../extensions/browser/scripts/publish-edge.mjs';

const commitPattern = /^[0-9a-f]{40}$/;
const digestPattern = /^[0-9a-f]{64}$/;

export function parseEdgeRecoveryArgs(args) {
  const [tag, releaseCommit, sha256, ...flags] = args;
  const match = /^browser\/v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(tag ?? '');
  if (!match || !commitPattern.test(releaseCommit ?? '') || !digestPattern.test(sha256 ?? '') ||
      flags.length > 1 || flags.some((flag) => flag !== '--publish')) {
    throw new Error('Usage: edge-release-recovery.mjs browser/vX.Y.Z <release-commit> <artifact-sha256> [--publish]');
  }
  return { tag, version: match[1], releaseCommit, sha256, publish: flags.includes('--publish') };
}

/** Recover only the Edge publication of an existing, reviewed browser artifact. */
export async function recoverEdgeRelease(args, overrides = {}) {
  const options = parseEdgeRecoveryArgs(args);
  const operations = { root, repository: config.repository, run, publishEdgeArtifact, env: process.env, log: console.log, ...overrides };
  const { env, repository } = operations;
  const command = (name, commandArgs) => operations.run(name, commandArgs, { cwd: operations.root, env, capture: true });
  const git = (...gitArgs) => command('git', gitArgs);
  const remoteRef = (ref) => {
    const rows = git('ls-remote', 'origin', ref).split('\n').filter(Boolean).map((row) => row.trim().split(/\s+/));
    if (rows.length !== 1 || rows[0][1] !== ref || !commitPattern.test(rows[0][0])) throw new Error(`Missing or invalid remote ref: ${ref}`);
    return rows[0][0];
  };
  const checkReleaseRefs = () => {
    for (const ref of [`refs/tags/${options.tag}`, `refs/heads/release/${options.tag}`]) {
      if (remoteRef(ref) !== options.releaseCommit) throw new Error(`Release ref does not match approved commit: ${ref}`);
    }
  };
  const checkImplementation = () => {
    if (git('rev-parse', 'HEAD') !== env.GITHUB_SHA || remoteRef('refs/heads/main') !== env.GITHUB_SHA) {
      throw new Error('Recovery implementation must be the current main commit.');
    }
    if (git('status', '--porcelain=v1', '-z', '--untracked-files=all')) throw new Error('Recovery checkout must be clean.');
  };
  if (options.publish) {
    if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
        env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_REPOSITORY !== repository || !commitPattern.test(env.GITHUB_SHA ?? '')) {
      throw new Error('Edge recovery publication requires trusted workflow_dispatch on repository main.');
    }
    for (const name of ['EDGE_PRODUCT_ID', 'EDGE_CLIENT_ID', 'EDGE_API_KEY']) {
      if (!env[name]?.trim()) throw new Error(`Missing Edge recovery credential: ${name}`);
    }
  }
  if (options.publish && !env.GH_TOKEN?.trim() && !env.GITHUB_TOKEN?.trim()) throw new Error('GitHub release download requires GH_TOKEN or GITHUB_TOKEN.');
  const origin = git('remote', 'get-url', 'origin');
  if (![ `https://github.com/${repository}.git`, `https://github.com/${repository}`, `git@github.com:${repository}.git` ].includes(origin)) {
    throw new Error('Recovery origin does not match the configured repository.');
  }
  if (options.publish) checkImplementation();

  const outRoot = path.join(operations.root, 'artifacts/edge-recovery', options.version);
  fs.mkdirSync(outRoot, { recursive: true });
  const directory = fs.mkdtempSync(path.join(outRoot, 'attempt-'));
  const artifactName = `browser-${options.version}.zip`;
  const artifact = path.join(directory, artifactName);
  const receiptPath = path.join(directory, 'receipt.json');
  const receipt = {
    schemaVersion: 1, repository, tag: options.tag, releaseCommit: options.releaseCommit,
    version: options.version, artifactName, sha256: options.sha256, status: 'validating',
  };
  const save = () => fs.writeFileSync(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  save();
  let stage = 'release validation';
  let publishing = false;
  try {
    checkReleaseRefs();
    stage = 'GitHub release metadata validation';
    const release = JSON.parse(command('gh', ['release', 'view', options.tag, '--repo', repository, '--json', 'tagName,isDraft,assets']));
    const assets = release.assets?.filter(({ name }) => name === artifactName) ?? [];
    if (release.tagName !== options.tag || release.isDraft !== false || assets.length !== 1 ||
        !Number.isSafeInteger(assets[0].size) || assets[0].size <= 0) throw new Error('Expected one published browser release ZIP.');
    if (assets[0].digest && assets[0].digest !== `sha256:${options.sha256}`) throw new Error('GitHub artifact digest does not match approval.');
    stage = 'artifact download';
    command('gh', ['release', 'download', options.tag, '--repo', repository, '--pattern', artifactName, '--dir', directory]);
    stage = 'artifact integrity validation';
    const bytes = fs.readFileSync(artifact);
    if (bytes.length !== assets[0].size || createHash('sha256').update(bytes).digest('hex') !== options.sha256) {
      throw new Error('Downloaded artifact size or SHA256 does not match approval.');
    }
    stage = 'ZIP manifest validation';
    const entries = command('unzip', ['-Z1', artifact]).split('\n');
    if (entries.filter((name) => name === 'manifest.json').length !== 1) throw new Error('ZIP must contain one root manifest.json.');
    const manifest = JSON.parse(command('unzip', ['-p', artifact, 'manifest.json']));
    if (manifest.version !== options.version || (manifest.version_name && manifest.version_name !== options.version) || manifest.manifest_version !== 3) {
      throw new Error('ZIP manifest does not match the approved browser version.');
    }
    receipt.size = bytes.length;
    receipt.status = 'validated';
    save();
    if (!options.publish) {
      operations.log(`Validated Edge recovery artifact; no publication requested. Receipt: ${receiptPath}`);
      return { artifact, receiptPath, published: false };
    }
    stage = 'pre-publication validation';
    checkImplementation();
    checkReleaseRefs();
    // The artifact and operation receipt remain available even when the store
    // response is lost. Never infer that a submission failed from a timeout.
    stage = 'Edge publication';
    receipt.status = 'edge-publication-started';
    save();
    publishing = true;
    await operations.publishEdgeArtifact(artifact, {
      productId: env.EDGE_PRODUCT_ID, clientId: env.EDGE_CLIENT_ID, apiKey: env.EDGE_API_KEY,
    });
    receipt.status = 'edge-submission-confirmed';
    save();
    operations.log(`Edge submission confirmed; store certification may still be pending. Receipt: ${receiptPath}`);
    return { artifact, receiptPath, published: true };
  } catch {
    receipt.status = publishing ? 'edge-result-unconfirmed' : 'validation-failed';
    receipt.failedStage = stage;
    save();
    // Store responses and command stderr can contain credentials or other
    // sensitive data. Preserve only stage and immutable artifact identity.
    throw new Error(publishing
      ? `Edge result is unconfirmed; a submission may have been accepted. Inspect Edge before retrying. Receipt: ${receiptPath}`
      : `Edge recovery stopped during ${stage}; no publisher was called. Receipt: ${receiptPath}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  recoverEdgeRelease(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
