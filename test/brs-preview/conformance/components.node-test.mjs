import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readCatalog } from './catalog.mjs';
import { prepareProbe } from './probes.mjs';
import { traceResult } from './replay.mjs';
import { runSimulator } from './simulators.mjs';

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const catalog = checkout && readCatalog(checkout);
const options = { skip: !checkout, timeout: 40_000 };

async function run(t, id) {
  const output = mkdtempSync(join(tmpdir(), 'sg-components-'));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  const probe = prepareProbe(checkout, id, catalog);
  const { lines } = await runSimulator({ probe, simulator: 'hosanna', output });
  return { lines, expected: probe.references.device.lines };
}

for (const [id, count] of [
  ['alias-component-scope-probe', 24],
  ['component-m-probe', 18],
]) {
  test(id + ' matches the device including nested component scope', options, async t => {
    const { expected, lines } = await run(t, id);
    const result = traceResult(id, expected, lines);
    assert.equal(result.first, undefined);
    assert.equal(result.matching, count);
    if (id === 'component-m-probe') {
      assert.equal(lines.filter(line => line === 'PROBE|await|Right').length, 4);
      assert.equal(lines.at(-1), 'PROBE|done');
    }
  });
}

test('callFunc returns have the same direct types on render and Task', options, async t => {
  const { expected, lines } = await run(t, 'callfunc-result-type-probe');
  assert.equal(expected.length, 152);
  assert.equal(lines.length, expected.length);
  // Check all 31 immediate/assigned result types and the returned array
  // members in each scope. The CLI compares the subsequent uses as well.
  for (const scope of ['render', 'task']) {
    const selected = rows =>
      rows.filter(row => row.startsWith('PROBE|' + scope + '|') && /\|(?:f\w+\|[^|]+\|var=|arrMembers\|)/.test(row));
    const device = selected(expected);
    assert.equal(device.length, 32);
    assert.deepEqual(selected(lines), device);
  }
  assert.equal(lines.at(-1), 'PROBE|done');
});
