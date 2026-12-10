import {execFile as execFileCallback} from 'node:child_process';
import path from 'node:path';
import {promisify} from 'node:util';

const execFile = promisify(execFileCallback);
const sourceReadMaxBuffer = 16 * 1024 * 1024;

/** Package pins share the monorepo checkout while retaining independent revisions. */
export function parsePinnedSourceReference(relativePath) {
  const parts = relativePath.replaceAll('\\', '/').split('/');
  if (parts[0] !== '..' || !parts[1]) return undefined;
  const checkoutEnd = parts[1] === 'games' && parts[2] ? 3 : 2;
  const monorepoPackage = parts[1] === 'hosanna-ui'
    && ((parts[2] === 'packages' && parts[3] === 'tools')
      || (parts[2] === 'extensions' && parts[3] === 'browser'));
  return {
    sourceId: parts.slice(1, monorepoPackage ? 4 : checkoutEnd).join('/'),
    checkout: parts.slice(1, checkoutEnd).join('/'),
    sourcePath: parts.slice(checkoutEnd).join('/'),
  };
}

export function resolvePinnedCheckout({frameworkRoot, adjacentRoot}, sourceId) {
  const reference = parsePinnedSourceReference(`../${sourceId}`);
  if (!reference) throw new Error(`Invalid diagram source identity: ${sourceId}`);
  return reference.checkout === 'hosanna-ui'
    ? path.resolve(frameworkRoot)
    : path.resolve(adjacentRoot, reference.checkout);
}

export class PinnedSourceVerificationError extends Error {
  constructor(kind, message, details, cause) {
    super(message, cause ? {cause} : undefined);
    this.name = 'PinnedSourceVerificationError';
    this.kind = kind;
    this.details = details;
  }
}

export async function readPinnedSources({checkoutPath, revision, sourcePaths}) {
  if (typeof revision !== 'string' || !/^[0-9a-f]{7,40}$/i.test(revision)) {
    throw new PinnedSourceVerificationError(
      'revision',
      `invalid hexadecimal revision: ${revision}`,
      {checkoutPath, revision},
    );
  }

  const requestedRevision = revision.toLowerCase();
  let commit;
  try {
    const {stdout} = await execFile('git', [
      '--no-replace-objects',
      '-C',
      checkoutPath,
      'rev-parse',
      '--verify',
      `${revision}^{commit}`,
    ]);
    commit = stdout.trim().toLowerCase();
  } catch (error) {
    throw new PinnedSourceVerificationError(
      'revision',
      `revision ${revision} is not available in ${checkoutPath}`,
      {checkoutPath, revision},
      error,
    );
  }
  if (!commit.startsWith(requestedRevision)) {
    throw new PinnedSourceVerificationError(
      'revision',
      `revision ${revision} resolved outside its hexadecimal object prefix in ${checkoutPath}`,
      {checkoutPath, revision, resolvedRevision: commit},
    );
  }

  const sources = new Map();
  for (const sourcePath of sourcePaths) {
    if (
      typeof sourcePath !== 'string' ||
      sourcePath.length === 0 ||
      sourcePath.startsWith('/') ||
      sourcePath.split('/').includes('..')
    ) {
      throw new PinnedSourceVerificationError(
        'source',
        `invalid repository-relative source path: ${sourcePath}`,
        {checkoutPath, revision: commit, sourcePath},
      );
    }

    try {
      const {stdout} = await execFile(
        'git',
        [
          '--no-replace-objects',
          '-C',
          checkoutPath,
          'show',
          '--no-ext-diff',
          '--no-textconv',
          `${commit}:${sourcePath}`,
        ],
        {maxBuffer: sourceReadMaxBuffer},
      );
      sources.set(sourcePath, stdout);
    } catch (error) {
      throw new PinnedSourceVerificationError(
        'source',
        `cannot read ${sourcePath} at ${commit}`,
        {checkoutPath, revision: commit, sourcePath},
        error,
      );
    }
  }

  return {commit, sources};
}
