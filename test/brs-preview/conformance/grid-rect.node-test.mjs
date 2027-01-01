import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { REVISION } from './catalog.mjs';
import { gridInput, gridRect } from './grid-rect.mjs';
import { engineVersion, prepareProbe, readOverrides, sceneGraphVersion, validateOverride } from './probes.mjs';
import { refresh } from './refresh.mjs';
import { replay } from './replay.mjs';

function temporary(t) {
  const directory = mkdtempSync(join(tmpdir(), 'sg-grid-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

// Synthetic dimensions and identities. Original recordings stay outside Git.
function fixture(resolution) {
  const rect = '{-1,2.5,3,4}';
  const lines = [
    'PROBE|boot|res=' + resolution.toUpperCase(),
    'PROBE|sample|s0|g|tr|-0,2',
    'PROBE|sample|s0|g|anc:scene|' + rect,
    ...Array.from({ length: 857 }, (_, i) => 'PROBE|sample|s0|g|item' + i + '|p=' + rect + ' l=' + rect + ' s=' + rect),
    'PROBE|done',
  ];
  const zip = Buffer.from(resolution);
  const probe = {
    id: 'grid-rect-probe-' + resolution,
    resolution,
    revision: REVISION,
    keys: [],
    zip,
    input: gridInput(gridRect(resolution), zip),
    references: { device: { lines }, engine: { lines } },
  };
  const device = { lines, model: '1234X', os: '1.2.3', displayResolution: '1920x1080' };
  const engine = {
    lines,
    engineVersion,
    sceneGraphVersion,
    displayResolution: resolution === 'hd' ? '1280x720' : '1920x1080',
  };
  return { probe, device, engine };
}

test('grid refresh binds the reviewed package, waits, scene and source to all ordered measurements', async t => {
  const references = temporary(t);
  const { probe, device, engine } = fixture('fhd');
  const options = { references, probe, source: 'device', action: 'capture' };
  const swapped = { ...probe, zip: fixture('hd').probe.zip };
  await assert.rejects(refresh({ ...options, probe: swapped }, assert.fail), /provenance/);
  const candidate = await refresh(options, () => device);
  assert.equal(candidate.records, 861);
  assert.equal(candidate.manifest, 'manifest');
  assert.equal(candidate.settleMs, 1200);
  assert.equal(candidate.os, device.os);
  await refresh({ ...options, action: 'accept', confirm: candidate.review });
  const accepted = readOverrides(probe, references).device;
  for (const bad of [
    { id: 'grid-rect-probe-hd' },
    { manifest: 'manifest-hd' },
    { packageSha256: 'different' },
    { displayResolution: '1280x720' },
    { resolution: 'hd' },
    { keys: ['Right'] },
    { settleMs: 1 },
  ]) {
    assert.throws(() => validateOverride(probe, 'device', { ...accepted, ...bad }), /provenance/);
  }
  assert.throws(() => readOverrides({ ...probe, zip: Buffer.from('changed') }, references), /provenance/);
  const lines = device.lines;
  for (const bad of [
    lines.with(0, 'PROBE|boot|res=HD'),
    lines.with(1, lines[1].replace('-0', 'NaN')),
    lines.with(2, lines[2].replace(',4', '')),
    lines.with(3, lines[3].replace(' l=', ' p=')),
    lines.with(4, lines[5]),
    lines.with(4, lines[5]).with(5, lines[4]),
    lines.toSpliced(263, 1),
    lines.slice(0, 264),
    lines.with(-1, lines[1]),
  ]) {
    assert.throws(() => validateOverride(probe, 'device', { ...accepted, lines: bad }), /trace/);
  }
  await assert.rejects(
    refresh({ ...options, source: 'engine' }, () => ({ ...engine, displayResolution: '1280x720' })),
    /provenance/
  );
});

test('accepting one grid variant and rejecting a changed candidate leaves other sources intact', async t => {
  const references = temporary(t);
  const hd = fixture('hd');
  const fhd = fixture('fhd');
  const first = { references, probe: hd.probe, source: 'device' };
  const second = { references, probe: fhd.probe, source: 'engine' };
  const a = await refresh({ ...first, action: 'capture' }, () => hd.device);
  const b = await refresh({ ...second, action: 'capture' }, () => fhd.engine);
  assert.equal(a.manifest, 'manifest-hd');
  assert.notEqual(a.packageSha256, b.packageSha256);
  await assert.rejects(refresh({ ...second, action: 'accept', confirm: a.review }), /Review/);
  await refresh({ ...first, action: 'accept', confirm: a.review });
  assert.deepEqual(readOverrides(fhd.probe, references), {});
  const other = join(references, hd.probe.id, 'device.json');
  const before = readFileSync(other);
  const pending = join(references, fhd.probe.id, 'engine.pending.json');
  const value = JSON.parse(readFileSync(pending));
  value.lines[263] = value.lines[263].replace('-1', '6');
  writeFileSync(pending, JSON.stringify(value));
  await assert.rejects(refresh({ ...second, action: 'accept', confirm: b.review }), /Review/);
  const changed = await refresh({ ...second, action: 'review' });
  assert.equal(changed.firstDeviceDifference.line, 264);
  await refresh({ ...second, action: 'reject', confirm: changed.review });
  assert.deepEqual(readOverrides(fhd.probe, references), {});
  assert.deepEqual(readFileSync(other), before);
});

const checkout = process.env.BRS_ENGINE_CHECKOUT;
test(
  'original HD and FHD manifests select matching complete grid traces and only reviewed files',
  { skip: !checkout },
  async t => {
    const out = temporary(t);
    const ids = ['grid-rect-probe-hd', 'grid-rect-probe-fhd'];
    assert.throws(() => prepareProbe(checkout, 'grid-rect-probe'), /Inventory only/);
    for (const id of ids) {
      const probe = prepareProbe(checkout, id);
      const resolution = id.endsWith('-hd') ? 'hd' : 'fhd';
      const files = unzipSync(probe.zip);
      assert.deepEqual(Object.keys(files), [
        'manifest',
        'source/main.brs',
        'components/GridRectScene.xml',
        'components/GridRectScene.brs',
        'components/ProbeItem.xml',
        'images/poster_grey.png',
      ]);
      for (const [path, bytes] of Object.entries(files)) {
        const file = resolution === 'hd' && path === 'manifest' ? 'manifest-hd' : path;
        const expected = execFileSync('git', [
          '--no-replace-objects',
          '--no-lazy-fetch',
          '-C',
          checkout,
          'cat-file',
          'blob',
          REVISION + ':test/simulator/probes/grid-rect-probe/' + file,
        ]);
        assert.deepEqual(Buffer.from(bytes), expected);
      }
      for (const source of ['device', 'engine']) {
        const trace = probe.references[source];
        assert.equal(trace.variant, resolution);
        assert.equal(trace.source, source);
        const details = fixture(resolution)[source];
        const candidate = await refresh({ action: 'capture', source, probe, references: out }, () => ({
          ...details,
          lines: trace.lines,
        }));
        assert.equal(candidate.records, 861);
        assert.match(trace.lines[263], /^PROBE\|x_float\|s2\|g\|item5_9\|/);
      }
    }
    const report = await replay({ checkout, out, references: out }, ids);
    assert.equal(report.skipped.includes('grid-rect-probe'), false);
    for (const entry of report.cases) assert.equal(entry.results[0].status, 'missing');
  }
);
