const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { validateSnapshot } = require('./generate-code-snippets.js');

function fixture() {
  const snapshotText = JSON.stringify({ button: {
    title: 'Button', className: 'ButtonView', code: 'export class ButtonView {}',
    sourcePath: 'hosanna-samples/src/hosanna-ui-examples/button.ts',
  } });
  const mappingText = JSON.stringify({ button: { title: 'Button', className: 'ButtonView', source: 'button.ts' } });
  const hash = value => createHash('sha256').update(value).digest('hex');
  const sourceInput = { repository: 'TantaWowa/hosanna-samples', revision: 'a'.repeat(40) };
  return {
    snapshotText, mappingText, sourceInput, reviewedKeys: new Set(['button']),
    provenance: {
      schemaVersion: 1, sourceRepository: sourceInput.repository, sourceRevision: sourceInput.revision,
      snapshotSha256: hash(snapshotText), mappingSha256: hash(mappingText), reviewedKeys: ['button'],
      sourceFiles: [{ path: 'button.ts', sha256: 'b'.repeat(64) }],
    },
  };
}

test('committed published snippets validate without accessing any external repository', () => {
  assert.doesNotThrow(() => validateSnapshot(fixture()));
});

test('changed snippet bytes, mapping bytes, or referenced keys require a reviewed provenance update', () => {
  const snippets = fixture();
  snippets.snapshotText = snippets.snapshotText.replace('export class', 'export abstract class');
  assert.throws(() => validateSnapshot(snippets), /snapshot or mappings changed/);
  const mapping = fixture();
  mapping.mappingText = mapping.mappingText.replace('button.ts', 'other.ts');
  assert.throws(() => validateSnapshot(mapping), /snapshot or mappings changed/);
  const keys = fixture();
  keys.reviewedKeys.add('new-example');
  assert.throws(() => validateSnapshot(keys), /snapshot or mappings changed/);
});

test('source identity and source file coverage must match the reviewed input', () => {
  const source = fixture();
  source.sourceInput.revision = 'c'.repeat(40);
  assert.throws(() => validateSnapshot(source), /reviewed source identity/);
  const fingerprints = fixture();
  fingerprints.provenance.sourceFiles = [];
  assert.throws(() => validateSnapshot(fingerprints), /fingerprints do not cover/);
});
