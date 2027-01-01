import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import {
  assertOriginalCapture,
  gallery,
  isBlankFrame,
  readGallery,
  resources,
  revision,
  validatePlan,
} from './gallery.mjs';

const byId = id => gallery.find(row => row.id === id);
const fixture = {
  checkout: process.env.ROKU_SAMPLES_CHECKOUT,
  packages: process.env.ROKU_GALLERY_ZIPS,
  resources: process.env.ROKU_GALLERY_RESOURCES,
};

function scratch(t) {
  const folder = mkdtempSync(join(tmpdir(), 'sg-gallery-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

test('the original gallery keeps 64 package identities, source paths, modes and design resolutions', () => {
  validatePlan(gallery);
  assert.equal(gallery.length, 64);
  const inputs = gallery.map(({ path, design, sha, mode }) => [path, design, sha, mode]);
  assert.equal(
    createHash('sha256').update(JSON.stringify(inputs)).digest('hex'),
    '867af4b9a5324fdee4415b1da1dd09b32b72a5690227f71a8afef205335a7b4b'
  );
  assert.equal(gallery.filter(row => row.mode === 'external').length, 15);
  assert.deepEqual(byId('RectangleExample').resolutions, ['hd', 'fhd']);
  assert.deepEqual(byId('InfoPaneExample').resolutions, ['fhd']);
  assert.equal(byId('SimpleAnimatedSprite').design, 'implicit');
  assert.throws(() => validatePlan(gallery.slice(1)), /64 gallery names/);
  assert.throws(() => validatePlan([...gallery, gallery[0]]), /Duplicate gallery sample/);
  const repeated = structuredClone(gallery);
  repeated[0].sha = repeated[1].sha;
  assert.throws(() => validatePlan(repeated), /Duplicate original ZIP/);
});

test('no missing foreground check, blank excuse, silent motion exemption or arbitrary exclusion', () => {
  for (const row of gallery) {
    for (const name of ['content', 'geometry', 'clipping', 'state']) assert.ok(row.checks[name]?.trim());
    if (row.keys.includes('Select')) assert.ok(row.checks.selection);
    if (row.keys.some(key => key !== 'Wait') || row.checks.motion) assert.ok(row.checks.timing);
  }
  const rows = structuredClone(gallery);
  const row = rows.find(sample => sample.id === 'MaskGroup');
  delete row.checks.content;
  assert.throws(() => validatePlan(rows), /MaskGroup content/);
  row.checks.content = byId('MaskGroup').checks.content;
  row.inapplicable.typography = ' ';
  assert.throws(() => validatePlan(rows), /MaskGroup typography/);
  row.inapplicable.typography = byId('MaskGroup').inapplicable.typography;
  row.inapplicable.motion = 'No movement';
  assert.throws(() => validatePlan(rows), /MaskGroup motion/);
  delete row.inapplicable.motion;
  row.exclusions = { foreground: 'Unmeasured' };
  assert.throws(() => validatePlan(rows), /Unexpected pixel exclusion/);
  delete row.exclusions.foreground;
  rows[0].exclusions.clockDigits = 'Hide the full title';
  assert.throws(() => validatePlan(rows), /Unexpected pixel exclusion/);
});

test('plans distinguish actual key presses from waiting, include mid-cycle sweeps and observable interaction', () => {
  for (const row of gallery) {
    assert.deepEqual(row.checkpoints[0], { index: 0, atMs: 0, type: 'initial' });
    for (const [i, key] of row.keys.entries()) {
      const point = row.checkpoints[i + 1];
      assert.equal(point.index, i + 1);
      assert.equal(point.atMs, (i + 1) * 2200);
      if (key === 'Wait') {
        assert.equal(point.type, 'wait');
        assert.ok(!('key' in point || 'pressAtMs' in point));
      } else {
        assert.equal(point.type, 'press');
        assert.equal(point.key, key);
        assert.equal(point.atMs - point.pressAtMs, 875);
      }
    }
  }
  for (const id of ['MaskGroup', 'MaskGroupExample']) {
    const row = byId(id);
    assert.deepEqual(row.keys, Array(5).fill('Wait'));
    assert.match(row.checks.motion, /3000 ms/);
    assert.match(row.checks.motion, /alpha/);
  }
  assert.deepEqual(byId('DialogExample').keys, ['Select', 'Info', 'Select']);
  assert.deepEqual(byId('PinDialogExample').keys, ['Select', 'Right', 'Down', 'Select', 'Back']);
  assert.deepEqual(byId('KeyboardExample').keys, byId('MiniKeyboardExample').keys);
  assert.match(byId('ButtonGroupExample').checks.events, /buttonSelected/);
  assert.deepEqual(byId('ScrollableTextExample').keys.slice(-2), ['Fwd', 'Rev']);
});

test('blank, transparent and single-pixel output cannot attest to a rendered app', async () => {
  const frame = background => sharp({ create: { width: 200, height: 100, channels: 4, background } });
  const png = image => image.png().toBuffer();
  assert.ok(await isBlankFrame(await png(frame('black'))));
  assert.ok(await isBlankFrame(await png(frame('white'))));
  assert.ok(await isBlankFrame(await png(frame('#11aa1100'))));
  const spot = width =>
    png(
      frame('black').composite([
        {
          input: { create: { width, height: width, channels: 4, background: '#ffffff' } },
          left: 0,
          top: 0,
        },
      ])
    );
  assert.ok(await isBlankFrame(await spot(1)));
  assert.equal(await isBlankFrame(await spot(10)), false);
  await assert.rejects(isBlankFrame(Buffer.from('no image')));
});

test('reject altered packages, control results, alternate inputs, stale revisions and timing drift', () => {
  const { id, sha, checkpoints } = byId('AdvancedRowList');
  const original = {
    id,
    variant: 'original',
    revision,
    sha,
    resourcesSha: resources.sha,
    resolution: 'hd',
    checkpoints,
  };
  assert.equal(assertOriginalCapture(original).id, id);
  for (const change of [
    { variant: 'offline-control' },
    { sha: 'changed' },
    { revision: 'previous' },
    { resourcesSha: undefined },
    { resolution: 'fhd' },
    { checkpoints: checkpoints.slice(0, -1) },
    { checkpoints: checkpoints.toReversed() },
    { checkpoints: checkpoints.with(1, { ...checkpoints[1], pressAtMs: 1 }) },
    { checkpoints: checkpoints.with(1, { ...checkpoints[1], key: 'Down' }) },
  ])
    assert.throws(() => assertOriginalCapture({ ...original, ...change }));
});

test('missing and changed inputs remain in the report even without an installed gallery', t => {
  const folder = scratch(t);
  const wrong = join(folder, gallery[0].id + '.zip');
  writeFileSync(wrong, 'not a ZIP');
  const result = readGallery({ checkout: folder, packages: folder, resources: wrong });
  assert.equal(result.rows.length, 64);
  assert.equal(result.counts.verified, 0);
  assert.equal(result.rows[0].original.reason, 'ZIP hash drift');
  assert.equal(result.rows[1].original.status, 'missing');
  assert.equal(result.responses.status, 'changed');
});

test(
  'verify every original file and isolate missing packages, mutations and response drift',
  { skip: !Object.values(fixture).every(Boolean) },
  t => {
    const baseline = readGallery(fixture);
    assert.deepEqual(baseline.counts, { total: 64, verified: 64, changed: 0, missing: 0 });
    assert.equal(
      baseline.rows.reduce((n, row) => n + row.original.files, 0),
      827
    );
    assert.equal(baseline.responses.files, 61);
    const folder = scratch(t);
    const zip = id => join(fixture.packages, id + '.zip');
    for (const { id } of gallery.slice(2)) symlinkSync(zip(id), join(folder, id + '.zip'));
    writeFileSync(join(folder, gallery[0].id + '.zip'), readFileSync(zip(gallery[1].id)));
    const altered = readGallery({ ...fixture, packages: folder });
    assert.deepEqual(altered.counts, { total: 64, verified: 62, changed: 1, missing: 1 });
    const source = join(folder, gallery[2].path);
    cpSync(join(fixture.checkout, gallery[2].path), source, { recursive: true });
    writeFileSync(join(source, 'manifest'), 'title=changed');
    const modified = readGallery({ ...fixture, checkout: folder });
    assert.equal(modified.rows[2].original.reason, 'Source drift in manifest');
    const responses = readGallery({ ...fixture, resources: zip(gallery[0].id) });
    assert.deepEqual(responses.counts, { total: 64, verified: 49, changed: 15, missing: 0 });
    for (const row of responses.rows) assert.equal(row.status === 'changed', row.mode === 'external');
  }
);
