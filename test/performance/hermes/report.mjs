// Input: the frozen workload followed by directories from device.mjs. Preserve raw
// key edges, per-event observations and logical focus alongside summary statistics.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const [workload, ...dirs] = process.argv.slice(2);
assert(dirs.length > 0, 'Supply a workload and at least one run');
const content = await readFile(workload, 'utf8');
const { plan, changes } = JSON.parse(content);
const result = { sha256: createHash('sha256').update(content).digest('hex'), runs: [], summary: {} };
const group = {};
// Independently derive call counts from runs of setters. The OK observer
// sees text before color, so neither field is eligible for a setFields bag.
function calls(ops, combine) {
  let singles = 0;
  let groups = 0;
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].kind !== 'set') continue;
    const start = i;
    while (combine && ops[i + 1]?.kind === 'set' && ops[i + 1].uid === ops[start].uid) i++;
    if (i === start) singles++;
    else groups++;
  }
  return { singles, groups };
}
let target;
for (const dir of dirs) {
  const hardware = JSON.parse(await readFile(path.join(dir, 'hardware.json'), 'utf8'));
  const { mode, ...device } = hardware;
  assert(['replay', 'media'].includes(mode) && device.id && device['model-number'] && device['build-number']);
  target ??= device;
  assert.deepEqual(device, target, 'Compare launches on the same physical device and firmware');
  const log = await readFile(path.join(dir, 'device.log'), 'utf8');
  const name = path.basename(dir);
  const build = log.match(/Running dev 'Hosanna (\w+) replay'/)?.[1];
  assert(['HSC', 'Hermes', 'Batched'].includes(build), name);
  const batched = build === 'Batched';
  assert.doesNotMatch(log, /SPIKE_TX_ERROR|runtime error|Return type mismatch|BrightScript Debugger>|syntax error/i);
  const reports = [...log.matchAll(/^SPIKE_RESULT (.+)$/gm)];
  assert.equal(reports.length, 1, name);
  const run = JSON.parse(reports[0][1]);
  assert.equal(run.samples.length, plan.length, name);
  assert.deepEqual(run.checks, [{ phase: 'clear', children: 0 }, { phase: 'dispose', children: 0 }]);
  assert.deepEqual(run.probes[0], { text: 'Press OK', children: 2 });
  assert.equal(run.probes.length, 4);
  assert(run.probes[1].us >= run.samples[1].dispatch && run.probes[1].us <= run.samples[1].applied);
  assert.equal(run.probes[1].text, 'OK received');
  assert.deepEqual(run.probes[2], { same: true, text: 'OK received' });
  assert.deepEqual(run.probes.at(-1), { children: 1, detached: true });
  const expected = plan.flatMap(({ checkpoint: c }, i) =>
    c ? [{ seq: i + 1, text: c.text, y: c.y, same: true }] : []);
  assert.deepEqual(run.labels, expected, name);
  assert.deepEqual(run.memory.map(m => m.phase),
    ['before', 'mounted', 'idle', 'vertical', 'clear', 'horizontal', 'dispose', 'after']);
  const [, mounted, idle] = run.memory;
  assert(mounted.fires === 0 && mounted.applied === 1);
  assert(idle.us - mounted.us >= 2900000 && idle.fires === mounted.fires && idle.applied === mounted.applied);
  assert.equal(run.memory.at(-1).applied, plan.length, 'Unexpected callback count');
  const media = mode === 'media';
  const controls = ['OK', 'play', ...(media ? ['down'] : []), 'down', 'OK', 'OK', 'right', 'right', 'right', 'right', 'play'];
  assert.deepEqual(run.keys.filter(k => k.press).map(k => k.key), [...controls, 'options']);
  assert.equal(run.keys.length, 2 * controls.length + 1, 'Report runs on the final options press');
  for (let i = 0; i < controls.length; i++) {
    const [press, release] = run.keys.slice(i * 2, i * 2 + 2);
    assert(press.press && !release.press && press.key === release.key && release.cursor > press.cursor && release.us > press.us);
  }
  let completed = 0;
  const samples = run.samples.map((sample, i) => {
    const { seq, ordinal, dispatch, applied, writes, transactions, work } = sample;
    assert([dispatch, applied, work].every(Number.isFinite), 'Missing timing');
    assert(seq === i + 1 && ordinal === seq && applied >= dispatch && work >= 0, name + ' step ' + seq);
    if (i > 0) {
      assert(dispatch >= run.samples[i - 1].dispatch && applied >= run.samples[i - 1].applied);
    }
    assert.equal(plan[i].operations, changes[i].length);
    assert.equal(writes, changes[i].filter(op => op.kind === 'set').length);
    assert.equal(transactions, build === 'HSC' ? 0 : 1);
    const { singles, groups } = calls(changes[i], batched && plan[i].phase !== 'change');
    assert.equal(sample.singles, singles, name + ' singles ' + seq);
    assert.equal(sample.groups, groups, name + ' groups ' + seq);
    if (batched) assert(sample.decodeapply >= 0 && sample.payloadchars > 0);
    while (completed < i && run.samples[completed].applied <= dispatch) completed++;
    assert.equal(sample.pending, seq - completed, name + ' in flight ' + seq);
    return { ...sample, focus: plan[i].focus, phase: plan[i].phase, operations: plan[i].operations, latency: applied - dispatch };
  });
  const peakPending = Math.max(...samples.map(s => s.pending));
  result.runs.push({ name, build, hardware, ...run, samples, peakPending });
  if (!media && !log.includes('SPIKE_FIELDS ')) (group[build] ??= []).push(...samples);
}
const stats = values => {
  const sorted = values.toSorted((a, b) => a - b);
  const q = p => sorted[Math.ceil(p * sorted.length) - 1];
  return { p50: q(.5), p95: q(.95), max: sorted.at(-1) };
};
for (const [build, samples] of Object.entries(group)) {
  result.summary[build] = {};
  for (const phase of ['vertical', 'horizontal', 'mount', 'switch', 'dispose', 'change', 'remove', 'clear']) {
    const steps = samples.filter(s => s.phase === phase);
    const active = steps.filter(s => s.operations > 0);
    result.summary[build][phase] = {
      total: steps.length, nonempty: active.length,
      workUs: stats(active.map(s => s.work)), dispatchToObserverUs: stats(active.map(s => s.latency)),
      decodeApplyUs: build === 'Batched' ? stats(active.map(s => s.decodeapply)) : undefined,
      payloadChars: build === 'Batched' ? steps.reduce((n, s) => n + s.payloadchars, 0) : undefined,
      writes: steps.reduce((n, s) => n + s.writes, 0),
      singles: steps.reduce((n, s) => n + s.singles, 0),
      groups: steps.reduce((n, s) => n + s.groups, 0),
      transactions: steps.reduce((n, s) => n + s.transactions, 0),
    };
  }
}
console.log(JSON.stringify(result, undefined, 2));
