import assert from 'node:assert/strict';
import {execFile as execFileCallback} from 'node:child_process';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {promisify} from 'node:util';

import {
  PinnedSourceVerificationError,
  parsePinnedSourceReference,
  resolvePinnedCheckout,
  readPinnedSources,
} from './diagram-source-revisions.mjs';

const execFile = promisify(execFileCallback);

async function git(repository, ...args) {
  return execFile('git', ['-C', repository, ...args]);
}

test('reads mixed old and new diagram pins from one newer checkout', async () => {
  const repository = await mkdtemp(path.join(tmpdir(), 'diagram-source-revisions-'));
  try {
    await git(repository, 'init');
    await git(repository, 'config', 'user.name', 'Diagram Test');
    await git(repository, 'config', 'user.email', 'diagram-test@example.invalid');
    await git(repository, 'config', 'commit.gpgSign', 'false');

    await writeFile(path.join(repository, 'shared.txt'), 'old source\n');
    await git(repository, 'add', 'shared.txt');
    await git(repository, 'commit', '-m', 'old source');
    const oldRevision = (await git(repository, 'rev-parse', 'HEAD')).stdout.trim();

    await writeFile(path.join(repository, 'shared.txt'), 'new source\n');
    await writeFile(path.join(repository, 'new-only.txt'), 'new only\n');
    await mkdir(path.join(repository, 'packages/tools/src'), {recursive: true});
    await writeFile(path.join(repository, 'packages/tools/src/shared.txt'), 'monorepo tools source\n');
    await mkdir(path.join(repository, 'extensions/browser/src'), {recursive: true});
    await writeFile(path.join(repository, 'extensions/browser/src/shared.txt'), 'monorepo extension source\n');
    await git(repository, 'add', 'shared.txt', 'new-only.txt', 'packages', 'extensions');
    await git(repository, 'commit', '-m', 'new source');
    const newRevision = (await git(repository, 'rev-parse', 'HEAD')).stdout.trim();

    const oldResult = await readPinnedSources({
      checkoutPath: repository,
      revision: oldRevision.slice(0, 12),
      sourcePaths: ['shared.txt'],
    });
    const newResult = await readPinnedSources({
      checkoutPath: repository,
      revision: newRevision,
      sourcePaths: ['shared.txt', 'new-only.txt'],
    });

    assert.equal(oldResult.commit, oldRevision);
    assert.equal(oldResult.sources.get('shared.txt'), 'old source\n');
    assert.equal(newResult.commit, newRevision);
    assert.equal(newResult.sources.get('shared.txt'), 'new source\n');
    assert.equal(newResult.sources.get('new-only.txt'), 'new only\n');

    for (const [owner, contents] of [['packages/tools', 'monorepo tools source\n'], ['extensions/browser', 'monorepo extension source\n']]) {
      const reference = parsePinnedSourceReference(`../hosanna-ui/${owner}/src/shared.txt`);
      assert.equal(reference.checkout, 'hosanna-ui');
      assert.equal(reference.sourceId, `hosanna-ui/${owner}`);
      const packageResult = await readPinnedSources({checkoutPath: repository, revision: newRevision, sourcePaths: [reference.sourcePath]});
      assert.equal(packageResult.sources.get(reference.sourcePath), contents);
      await assert.rejects(
        readPinnedSources({checkoutPath: repository, revision: oldRevision, sourcePaths: [reference.sourcePath]}),
        (error) => error instanceof PinnedSourceVerificationError && error.kind === 'source',
      );
    }

    await git(repository, 'replace', oldRevision, newRevision);
    const replacementSafeResult = await readPinnedSources({
      checkoutPath: repository,
      revision: oldRevision,
      sourcePaths: ['shared.txt'],
    });
    assert.equal(replacementSafeResult.sources.get('shared.txt'), 'old source\n');
    await git(repository, 'replace', '-d', oldRevision);

    const shadowedRevision = oldRevision.slice(0, 12);
    await git(repository, 'tag', shadowedRevision, newRevision);
    await assert.rejects(
      readPinnedSources({
        checkoutPath: repository,
        revision: shadowedRevision,
        sourcePaths: ['shared.txt'],
      }),
      (error) =>
        error instanceof PinnedSourceVerificationError &&
        error.kind === 'revision' &&
        error.details.resolvedRevision === newRevision,
    );

    await assert.rejects(
      readPinnedSources({
        checkoutPath: repository,
        revision: oldRevision,
        sourcePaths: ['new-only.txt'],
      }),
      (error) =>
        error instanceof PinnedSourceVerificationError &&
        error.kind === 'source' &&
        error.details.sourcePath === 'new-only.txt',
    );
  } finally {
    await rm(repository, {recursive: true, force: true});
  }
});

test('monorepo package pins preserve historical framework and game checkout identities', () => {
  assert.deepEqual(parsePinnedSourceReference('../hosanna-ui/src/Runtime.ts'), {
    sourceId: 'hosanna-ui', checkout: 'hosanna-ui', sourcePath: 'src/Runtime.ts',
  });
  assert.deepEqual(parsePinnedSourceReference('../games/hosanna-ui/src/Game.ts'), {
    sourceId: 'games/hosanna-ui', checkout: 'games/hosanna-ui', sourcePath: 'src/Game.ts',
  });
  assert.equal(parsePinnedSourceReference('docs/workflow-sdk-source-distribution.md'), undefined);
});

test('framework and package pins use the parent monorepo while historical external inputs remain separate', () => {
  const roots = {frameworkRoot: '/workspace/hosanna-ui', adjacentRoot: '/verification-sources'};
  for (const source of ['hosanna-ui', 'hosanna-ui/packages/tools', 'hosanna-ui/extensions/browser']) {
    assert.equal(resolvePinnedCheckout(roots, source), '/workspace/hosanna-ui');
  }
  assert.equal(resolvePinnedCheckout(roots, 'hosanna-ui-samples'), '/verification-sources/hosanna-ui-samples');
  assert.equal(resolvePinnedCheckout(roots, 'games/hosanna-ui'), '/verification-sources/games/hosanna-ui');
});
