import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readCatalog } from './catalog.mjs';
import { compareLines, prepareFocusProbe, prepareProbe } from './probes.mjs';
import { runSimulator } from './simulators.mjs';

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const catalog = checkout && readCatalog(checkout);
const options = { skip: !checkout || !process.env.BRS_ENGINE_MODULES, timeout: 100_000 };
async function run(t, probe, simulator = 'hosanna') {
  const output = mkdtempSync(join(tmpdir(), 'sg-focus-'));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  const { lines } = await runSimulator({ probe, simulator, modules: process.env.BRS_ENGINE_MODULES, output });
  return lines;
}

for (const [id, count, prepare] of [
  ['setfocus-return-probe', 13, prepareProbe],
  ['focus-flag-probe', 20, prepareProbe],
  ['nested-forward-focus-probe', 47, prepareFocusProbe],
  ['nested-forward-focus-probe-links', 10, prepareFocusProbe],
  ['detached-focus-adoption-probe', 141, prepareFocusProbe],
]) {
  test(id + ' matches every device event', options, async t => {
    const probe = prepare(checkout, id, catalog);
    const lines = await run(t, probe);
    assert.equal(lines.length, count);
    assert.deepEqual(compareLines(probe.references.device.lines, lines), undefined);
  });
}

test('panel handoff, rejection, reentrant forwarding and return', options, async t => {
  const normalize = line => line.replace(/@\d+\|/, '@|').replace(/\|model=[^|]+ os=/, '|model=_ os=');
  let count = 0;
  for (const mode of ['bounce', 'bounceDirect', 'noUnfocus', 'chainGate', 'forward']) {
    const probe = prepareFocusProbe(checkout, 'panelset-bounce-focus-probe-' + mode, catalog);
    const lines = await run(t, probe);
    const expected = probe.references.device.lines.filter(line => line.startsWith('PROBE|' + mode + '@'));
    assert.deepEqual(compareLines(expected.map(normalize), lines.map(normalize)), undefined);
    count += lines.length;
  }
  assert.equal(count, 194);
});

// Frame frequency differs. Compare every discrete action in order, and
// positions, bounds, arrows and retained children immediately before each
// step. Measure the status pulses separately, including the reversal.
function slides(lines) {
  const events = [],
    checkpoints = [],
    pulses = [];
  let frame, start, reversal, incoming;
  for (const line of lines) {
    const [, , time, kind, detail] = line.split('|');
    if (kind === 'frame') {
      frame = detail.replace(/^n=\d+ /, '').trim();
      incoming ??= / C@([^/]+)\//.exec(frame)?.[1];
      continue;
    }
    if (kind === 'step') {
      checkpoints.push(frame);
      if (detail.includes('key:Right_Left ')) reversal = pulses.length;
    }
    if (['focus', 'step', 'ps', 'pf', 'act', 'key'].includes(kind)) events.push(kind + '|' + detail.trim());
    if (detail === 'slidingStatus=true') start = Number(time);
    if (detail === 'slidingStatus=false') pulses.push(Number(time) - start);
  }
  return { events, checkpoints, pulses, reversal, incoming };
}

test('PanelSet timing, mid-slide keys, replacement and child retirement', options, async t => {
  const probe = prepareFocusProbe(checkout, 'panelset-slide-probe', catalog);
  const expected = slides(probe.references.device.lines);
  const [actual, engine] = await Promise.all(
    ['hosanna', 'engine'].map(async simulator => slides(await run(t, probe, simulator)))
  );
  // An identical destination can hide a different starting rectangle or extra
  // callbacks. Compare events at the same index and show the total delivered.
  for (const [source, result] of Object.entries({ device: expected, hosanna: actual, engine })) {
    const counts = ['events', 'checkpoints'].map(field => {
      const matched = expected[field].filter((row, i) => result[field][i] === row).length;
      return field + ' ' + matched + '/' + expected[field].length + ' of ' + result[field].length + ' delivered';
    });
    t.diagnostic(
      source + ': ' + counts.join(', ') + ', intervals ' + result.pulses.length + ', first C x=' + result.incoming
    );
    assert.ok(Number.isFinite(Number(result.incoming)), source + ' needs an incoming frame');
    assert.equal(result.checkpoints.length, expected.checkpoints.length);
  }
  assert.equal(actual.events.length, 221);
  assert.deepEqual(compareLines(expected.events, actual.events), undefined);
  assert.equal(actual.checkpoints.length, 22);
  assert.deepEqual(actual.checkpoints, expected.checkpoints);
  assert.equal(actual.pulses.length, 16);
  for (const [i, ms] of expected.pulses.entries()) {
    // The Roku ECP driver took ~220 ms to send the 150 ms reversal.
    const tolerance = i === expected.reversal ? 130 : 80;
    assert.ok(Math.abs(actual.pulses[i] - ms) <= tolerance, 'pulse ' + i + ': ' + actual.pulses[i] + ' vs ' + ms);
  }
});
