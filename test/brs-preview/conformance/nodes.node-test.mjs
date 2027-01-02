import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { readCatalog } from './catalog.mjs';
import { prepareCloneProbe, prepareIdentityProbe, prepareProbe } from './probes.mjs';
import { traceResult } from './replay.mjs';
import { runSimulator } from './simulators.mjs';

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const catalog = checkout && readCatalog(checkout);
const options = { skip: !checkout || !process.env.BRS_ENGINE_MODULES, timeout: 60_000 };
function run(t, probe) {
  const output = mkdtempSync(join(tmpdir(), 'sg-nodes-'));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  return runSimulator({ probe, simulator: 'hosanna', output });
}

for (const [id, count] of [
  ['float-field-read-paths-probe', 51],
  ['observer-dispatch-mutation-probe', 16],
  ['group-subtype-hierarchy-probe', 58],
  ['move-child-probe', 279],
]) {
  test(id + ' matches all ordered device cases', options, async t => {
    const probe = prepareProbe(checkout, id, catalog);
    const { lines } = await run(t, probe);
    const result = traceResult(id, probe.references.device.lines, lines);
    assert.deepEqual(result.first, undefined);
    assert.equal(result.matching, count);
  });
}

test('field conversion, write results, notifications and poster fallback', options, async t => {
  const probe = prepareProbe(checkout, 'field-coercion-probe', catalog);
  const { lines, screenshot } = await run(t, probe);
  const expected = probe.references.device.lines;
  assert.equal(expected.length, 2400);
  assert.equal(lines.length, expected.length);
  for (const [i, row] of expected.entries()) assert.equal(lines[i], row, 'field event ' + (i + 1));
  // Only the two posters with failedBitmapUri should paint the red swatch.
  const { data, info } = await sharp(screenshot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 1280);
  assert.equal(info.height, 720);
  const red = (x, y) => {
    const offset = (y * info.width + x) * 3;
    return data[offset] > 180 && data[offset + 1] < 90 && data[offset + 2] < 90;
  };
  for (const x of [20, 270, 520, 770, 1020]) {
    assert.equal(red(x + 100, 275), x === 520 || x === 770);
  }
  for (const x of [520, 770]) {
    assert.ok(red(x, 200) && red(x + 199, 349));
    assert.ok(!red(x - 1, 200) && !red(x + 200, 349));
  }
});

test('custom component clones reproduce D0–D6 from the pinned clone-basetype verdict', options, async t => {
  const { lines } = await run(t, prepareCloneProbe(checkout));
  const values = Object.fromEntries(
    lines.map(line => {
      const [, key, value] = line.match(/^\s*D(\d\.\d+)\s+.*=\s*(\S+)\s*$/);
      return [key, value];
    })
  );
  assert.equal(lines.length, 66);
  const block = (index, count) => Array.from({ length: count }, (_, i) => values[index + '.' + (i + 1)]);
  for (const [i, [type, count, baseCount]] of [
    ['NodeAgent', 6, 4],
    ['GroupAgent', 20, 18],
    ['LabelAgent', 40, 38],
    ['DataAgent', 6, 4],
    ['DerivedAgent', 21, 18],
  ].entries()) {
    const custom = i !== 0;
    assert.deepEqual(block(i, 11), [
      type,
      String(count),
      String(baseCount),
      custom ? type : 'Node',
      String(custom ? count : baseCount),
      'true',
      String(custom),
      String(custom),
      String(custom),
      'D' + i + '-id',
      custom ? 'UNSET' : 'invalid',
    ]);
  }
  assert.deepEqual(block(5, 5), ['D5-id', '11', '22', '0.5', 'false']);
  assert.deepEqual(block(6, 6), ['2', '3', '0', '3', 'GroupAgent', 'Rectangle']);
});

// Only device sections, never the engine examples preceding them. Compare both
// the observation number and value so a dropped or reordered row cannot pass.
function observations(lines) {
  return lines.flatMap(line => {
    const match = /^\s*([SC]\d+\.\d+)\s+.+?\s+=\s*(.*?)\s*$/.exec(line);
    return match ? [match[1] + ' ' + match[2]] : [];
  });
}

test('node-container-copy matches S1–S12 including alias identity and cycles', options, async t => {
  const probe = prepareIdentityProbe(checkout, 'node-container-copy-probe');
  const expected = observations(probe.verdict[0].split('\n'));
  assert.equal(expected.length, 108);
  const { lines } = await run(t, probe);
  assert.ok(!lines.some(line => line.includes('ABORTED')));
  assert.deepEqual(observations(lines), expected);
});

test('clone-and-setref matches C1–C7 independently in Main and render', options, async t => {
  const probe = prepareIdentityProbe(checkout, 'clone-and-setref-probe');
  const [first, second] = probe.verdict;
  const clone = observations(first.split('\n')).filter(line => /^C[123]\./.test(line));
  const render = observations(second.split('\n'));
  // The 3810X OS 15.3 second run describes the Main refusals in prose.
  // The 4850X OS 16.0.4 FHD rerun recorded these 21 Main results in full.
  const main = [
    ['true', 'false', 'invalid', 'invalid', 'false', 'invalid', 'false', 'n/a (getRef returned invalid)'],
    ['false', 'false', 'false'],
    ['false', 'false', 'false', 'false', 'false', 'false'],
    ['false', 'false', 'false', 'false'],
  ].flatMap((row, i) => row.map((value, j) => 'C' + (4 + i) + '.' + (1 + j) + ' ' + value));
  assert.equal(clone.length, 18);
  assert.equal(render.length, 21);
  const { lines } = await run(t, probe);
  assert.ok(!lines.some(line => line.includes('ABORTED')));
  const split = lines.findIndex(line => line.startsWith('--- C1 [render]'));
  assert.ok(lines[0].startsWith('--- C1 [main]') && split > 0);
  assert.deepEqual(observations(lines.slice(0, split)), [...clone, ...main]);
  assert.deepEqual(observations(lines.slice(split)), [...clone, ...render]);
});
