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
  ['callfunc-result-type-probe', 152],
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
