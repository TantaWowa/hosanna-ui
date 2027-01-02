import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { gallery } from './gallery.mjs';
import { classify } from './gallery-capture.mjs';
import { cases, directory } from './gallery-replay.mjs';
import { pixelDelta } from './gallery-pixels.mjs';
import { compareMotion, trackPath } from './gallery-motion.mjs';
import {
  aggregate,
  applyReview,
  combine,
  compareEvents,
  firstMiss,
  freeRunning,
  scoreGallery,
  scoreMeasurements,
  summarize,
  validateRun,
} from './gallery-score.mjs';

const head = 'a'.repeat(40);
const id = 'ExtendingCustomComponents';
const row = gallery.find(s => s.id === id);
const [input] = cases([id]);

function scratch(t) {
  const out = mkdtempSync(join(tmpdir(), 'sg-score-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  return out;
}

// A synthetic rectangle and two application messages exercise the same
// manifest reader, image decoder and aggregation as a full private replay.
async function rectangle(
  out,
  target,
  { left = 860, blank = false, messages = ['Inside Init', 'Inside sub SetColor'] } = {}
) {
  const item = { ...input, target };
  const isRoku = target === 'device';
  const folder = join(out, directory(item));
  mkdirSync(folder);
  const run = {
    ...item,
    head,
    capturedAt: new Date().toISOString(),
    launch: {},
    firstCheckpointMs: 4950,
    events: [],
    frames: [],
    commands: [],
    errors: [],
    gaps: [],
    requests: { hits: [], missing: 0 },
  };
  Object.assign(run, { originMs: 4950, displayResolution: '1920x1080', sceneResolution: '1280x720' });
  if (isRoku) Object.assign(run, { homeAndRelease: true, installed: true, activeMs: 100, model: 'Test', os: '16' });
  else Object.assign(run, { browser: 'Edge', viewport: '1280x720' });
  run.events = messages.map((line, i) => ({ line, ms: 30 + i }));
  for (const { index, atMs } of run.checkpoints) {
    const file = 'frame-' + index + (isRoku ? '.jpg' : '.png');
    const image = sharp({ create: { width: 1280, height: 720, channels: 3, background: '#30303f' } });
    if (!blank)
      image.composite([
        { top: 440, left, input: { create: { width: 200, height: 200, channels: 3, background: '#ff0000' } } },
      ]);
    await (isRoku ? image.jpeg({ quality: 100, chromaSubsampling: '4:4:4' }) : image.png()).toFile(join(folder, file));
    run.frames.push({
      file,
      index,
      requested: 4950 + atMs,
      received: 5000 + atMs,
      skewMs: 0,
      events: run.events.length,
    });
  }
  run.status = await classify(run, folder);
  writeFileSync(join(folder, 'run.json'), JSON.stringify(run));
  return join(out, directory(item), 'run.json');
}

test('a small foreground change cannot disappear into a matching background', () => {
  const a = Buffer.alloc(30000);
  const b = Buffer.from(a);
  b[0] = 24;
  b[3] = b[6] = 25;
  const measure = () => pixelDelta(a, b, 100, [0, 0, 10, 10]);
  assert.equal(measure().changed, 2);
  assert.equal(measure().over, false);
  b[11] = 25;
  assert.equal(measure().over, true);
  assert.equal(pixelDelta(a, b, 100, [0, 0, 100, 100]).over, false);
});

test('every required check and resolution is necessary, even for an otherwise complete row', () => {
  assert.equal(aggregate(['pass', 'inapplicable']), 'pass');
  assert.equal(aggregate(['inapplicable']), 'inapplicable');
  assert.equal(aggregate(['pass', undefined]), 'unmeasured');
  assert.equal(aggregate(['unmeasured', 'mismatch']), 'mismatch');
  assert.equal(aggregate(['unsupported', 'pass']), 'unsupported');
  assert.equal(summarize({ content: { status: 'pass' } }).combined, 'unmeasured');
  const one = status => ({
    results: Object.fromEntries(
      ['hosanna', 'engine'].map(t => [t, { visual: status, behavior: 'pass', combined: status }])
    ),
  });
  const result = combine([one('pass'), one('unmeasured')]);
  assert.deepEqual(result.hosanna, { visual: 'unmeasured', behavior: 'pass', combined: 'unmeasured' });
});

test('a missing replay keeps all 64 originals and 15 controls in separate denominators', async t => {
  const report = await scoreGallery(scratch(t), head);
  assert.equal(report.rows.length, 64);
  assert.equal(
    report.rows.reduce((count, r) => count + r.cases.length, 0),
    65
  );
  assert.equal(report.counts.engine.visual.unmeasured, 64);
  assert.equal(report.counts.hosanna.combined.unmeasured, 64);
  assert.equal(report.controls.length, 15);
  assert.equal(report.controlCounts.engine.behavior.unmeasured, 15);
  assert.equal(report.counts.hosanna.combined.pass, 0);
});

test('the same statements must run in order and in the same input window', () => {
  const run = events => ({
    commands: [{ index: 1, key: 'Right', sent: 150 }],
    frames: [{}, { requested: 500 }],
    events,
  });
  const a = run([
    { ms: 25, line: 'first' },
    { ms: 180, line: 'second' },
  ]);
  const b = run([
    { ms: 25, line: 'second' },
    { ms: 180, line: 'first' },
  ]);
  assert.equal(compareEvents(a, b).firstDifference.index, 0);
  assert.equal(compareEvents(a, run(a.events.slice(0, 1))).firstDifference.index, 1);
  const result = compareEvents(
    a,
    run([
      { ms: 25, line: 'first' },
      { ms: 90, line: 'second' },
    ])
  );
  assert.deepEqual(result.perKey[0].timings, [[30], []]);
});

test('period and path use one crossing, never an alignment per frame', () => {
  const trace = Array.from({ length: 240 }, (_, i) => [
    [200 + Math.round((180 * Math.abs((i % 100) - 50)) / 50), 225],
    [],
  ]);
  const baseline = trackPath(trace, 20, false);
  assert.equal(baseline.samples.length, 9);
  assert.equal(compareMotion(baseline, baseline).maxPx, 0);
  const shifted = structuredClone(baseline);
  shifted.samples[3].points[0][1] += 7;
  assert.equal(compareMotion(baseline, shifted).maxPx, 7);
  assert.equal(compareMotion(trackPath([], 15, false), baseline).maxPx, undefined);
});

test('inspections cannot carry forward, turn unavailable callbacks into passes or override measured misses', () => {
  const review = {
    key: 'trip',
    binding: 'abc',
    reviewer: 'Test reader',
    checks: { state: { status: 'pass', detail: 'all stills' } },
  };
  const checks = { state: { status: 'unmeasured' }, events: { status: 'unmeasured' } };
  assert.equal(applyReview(row, checks, 'trip', 'abc', review).state.status, 'pass');
  assert.throws(() => applyReview(row, checks, 'trip', 'changed', review), /Stale/);
  assert.throws(
    () => applyReview(row, checks, 'trip', 'abc', { ...review, checks: { events: review.checks.state } }),
    /callback evidence/
  );
  assert.throws(() => applyReview(row, { state: { status: 'mismatch' } }, 'trip', 'abc', review), /measured/);
  assert.throws(() => applyReview(row, checks, 'trip', 'abc', { ...review, reviewer: '' }), /unsigned/);
});

async function measured(out) {
  const report = await scoreGallery(out, head);
  return report.rows.find(r => r.id === id).cases[0].results.hosanna;
}

test('matching all foreground edges and actual callbacks passes independently of absent reference data', async t => {
  const out = scratch(t);
  await rectangle(out, 'device');
  const file = await rectangle(out, 'hosanna');
  const result = await measured(out);
  assert.equal(result.combined, 'pass');
  assert.equal(result.checks.events.status, 'pass');
  assert.deepEqual(result.measurements.frames[0].edges, [0, 0, 0, 0]);
  const run = JSON.parse(readFileSync(file));
  assert.throws(() => validateRun({ ...run, head: 'd'.repeat(40) }, head), /revision/);
  assert.throws(() => validateRun({ ...run, frames: [run.frames[1], run.frames[0]] }, head), /Stale/);
  writeFileSync(file, JSON.stringify({ ...run, head: 'a'.repeat(39) + '0' }));
  const stale = await measured(out);
  assert.equal(stale.combined, 'unmeasured');
  assert.equal(stale.invalid, true);
  writeFileSync(file, JSON.stringify(run));
  writeFileSync(join(out, directory({ ...input, target: 'hosanna' }), 'frame-0.png'), 'tampered');
  assert.equal((await measured(out)).invalid, true);
});

test('empty event arrays and initialization messages alone are not evidence of the required SetColor callback', async t => {
  for (const messages of [[], ['Inside Init'], ['start', 'end']]) {
    const out = scratch(t);
    await rectangle(out, 'device', { messages });
    await rectangle(out, 'hosanna', { messages });
    const result = await measured(out);
    assert.equal(result.visual, 'pass');
    assert.equal(result.behavior, 'unmeasured');
    assert.equal(result.combined, 'unmeasured');
  }
});

test('moving a foreground rectangle and dropping a callback fails both categories', async t => {
  const out = scratch(t);
  await rectangle(out, 'device');
  await rectangle(out, 'hosanna', { left: 872, messages: ['Inside Init'] });
  const result = await measured(out);
  assert.equal(result.visual, 'mismatch');
  assert.equal(result.checks.geometry.status, 'mismatch');
  assert.equal(result.behavior, 'mismatch');
  assert.equal(result.combined, 'mismatch');
});

test('blank output cannot supply parity, even when the run claims it was captured', async t => {
  const out = scratch(t);
  await rectangle(out, 'device');
  const file = await rectangle(out, 'hosanna', { blank: true });
  const run = JSON.parse(readFileSync(file));
  run.status = 'captured';
  for (const f of run.frames) f.blank = false;
  writeFileSync(file, JSON.stringify(run));
  const scored = await scoreGallery(out, head, [], { perceptual: true });
  const result = scored.rows.find(r => r.id === id).cases[0].results.hosanna;
  assert.equal(result.perceptual.pixels, 'unmeasured');
  assert.equal(result.perceptual.combined, 'unmeasured');
  assert.equal(result.combined, 'unmeasured');
  assert.equal(result.binding, undefined);
  assert.match(result.checks.content.detail, /Blank/);
});

test('a wrong key, skew, callback cursor, clock or truncated clip cannot stand in for the scheduled journey', async t => {
  const file = await rectangle(scratch(t), 'hosanna');
  const run = JSON.parse(readFileSync(file));
  const sent = run.originMs + 1325;
  run.checkpoints[1] = { index: 1, type: 'press', key: 'Right', pressAtMs: 1325, atMs: 2200 };
  run.commands = [{ index: 1, key: 'Right', sent, ack: sent + 50, skewMs: 0 }];
  run.recordMotion = true;
  run.video = { file: 'screen.webm', width: 1280, height: 720, fps: 15, durationMs: 7300 };
  validateRun(run, head);
  for (const [change, expected] of [
    [{ commands: [] }, /Missing or unexpected key/],
    [{ commands: [{ ...run.commands[0], key: 'Left' }] }, /Wrong input/],
    [{ commands: [{ ...run.commands[0], sent: sent + 101, ack: sent + 120, skewMs: 101 }] }, /Late key/],
    [{ frames: [run.frames[0], { ...run.frames[1], events: 1 }] }, /cursor/],
    [{ originMs: 0 }, /clock/],
    [{ video: { ...run.video, width: 1920 } }, /dimensions/],
    [{ video: { ...run.video, durationMs: 6700 } }, /Short recording/],
  ]) {
    assert.throws(() => validateRun({ ...run, ...change }, head), expected);
  }
});

test('a review is bound to this exact replay including the ordered application trace', async t => {
  const out = scratch(t);
  await rectangle(out, 'device');
  const file = await rectangle(out, 'hosanna');
  const { key, binding } = await measured(out);
  const observation = { key, binding, reviewer: 'Verifier', checks: {} };
  assert.ok(binding);
  await assert.rejects(scoreGallery(out, head, [observation, observation]), /Duplicate/);
  const run = JSON.parse(readFileSync(file));
  run.events[1].line += ' again';
  writeFileSync(file, JSON.stringify(run));
  await assert.rejects(scoreGallery(out, head, [observation]), /Stale/);
});

test('quarter samples share a single visible anchor and cannot hide a missing transition', () => {
  const pulse = (index, at) => ({
    index,
    at,
    span: 200,
    distance: 120,
    offsets: [0, 50, 100, 150, 200].map(n => [at + n, n]),
  });
  const actual = compareMotion(
    { transitions: [pulse(1, 2000), pulse(2, 4000), pulse(3, 6000)] },
    { transitions: [pulse(1, 2200), pulse(2, 4350), { index: 3 }] }
  );
  assert.equal(actual.anchorIndex, 1);
  assert.deepEqual(
    actual.shifted[0].quarters.map(q => q.simulator),
    [50, 100, 150]
  );
  assert.equal(actual.shifted[1].startDeltaMs, 150);
  assert.equal(actual.shifted[1].quarters[0].simulator, undefined);
  assert.deepEqual(actual.shifted[2], { index: 3 });
});

test('equal per-key counts cannot conceal the wrong callback in that window', () => {
  const run = (first, second) => ({
    commands: [{ index: 1, sent: 100, key: 'Select' }],
    frames: [{}, { requested: 200 }],
    events: [
      { ms: first, line: 'A' },
      { ms: second, line: 'B' },
    ],
  });
  const difference = compareEvents(run(50, 150), run(150, 250));
  assert.deepEqual(difference.perKey[0].timings, [[50], [50]]);
  assert.equal(difference.wrongWindow, 1);
});

test('perceptual replays preserve the complete strict and calibrated reports, even with missing evidence', async t => {
  const out = scratch(t);
  await rectangle(out, 'device');
  const path = await rectangle(out, 'hosanna');
  const score = () => scoreGallery(out, head, [], { calibrated: true, perceptual: true });
  const before = await scoreGallery(out, head, [], { calibrated: true });
  const after = await score();
  assert.equal(
    JSON.stringify(after, (key, v) => (key === 'perceptual' ? undefined : v)),
    JSON.stringify(before)
  );
  const { counts, controlCounts } = after.perceptual;
  assert.equal(counts.hosanna.pixels.pass, 1);
  assert.equal(counts.hosanna.combined.unmeasured, 63);
  assert.equal(counts.engine.pixels.unmeasured, 64);
  assert.equal(controlCounts.hosanna.visual.unmeasured, 15);
  const result = report => report.rows.find(r => r.id === id).cases[0].results.hosanna;
  const { measurements, perceptual } = result(after);
  assert.equal(perceptual.combined, 'pass');
  for (const { index, regions, simulatorSha } of perceptual.frames) {
    assert.deepEqual(
      regions.map(r => r.rect),
      measurements.frames[index].regions.map(r => r.rect)
    );
    assert.equal(simulatorSha, JSON.parse(readFileSync(path)).frames[index].sha);
  }
  writeFileSync(join(out, directory({ ...input, target: 'hosanna' }), 'frame-1.png'), 'corrupt');
  const rejected = result(await score());
  assert.equal(rejected.invalid, true);
  assert.equal(rejected.perceptual.pixels, 'unmeasured');
  assert.equal(rejected.perceptual.combined, 'unmeasured');
});

function launchRun(row, originMs, firstMessageMs) {
  return {
    firstCheckpointMs: 4950,
    originMs,
    events: [{ line: 'in showChannelSGScreen', ms: firstMessageMs }],
    frames: row.checkpoints.map(point => ({ requested: originMs + point.atMs })),
    commands: row.checkpoints.filter(c => c.type === 'press').map(c => ({ sent: originMs + c.pressAtMs })),
  };
}

test('a late HDMI origin cannot convert a free-running comparison into a win or loss', () => {
  const poster = gallery.find(r => r.id === 'PosterAnimation');
  const device = { ...launchRun(poster, 5942, 1050), recordRequestedMs: 1506, recordReadyMs: 5942 };
  const simulator = launchRun(poster, 4950, 58);
  // Both schedules have zero local skew. Preserve the observed duration error.
  const raw = {
    frames: [{ regions: [{ over: true }], whole: { total: 100, changed: 50 } }],
    motion: { device: { periodMs: 10067 }, simulator: { periodMs: 5200 } },
  };
  const before = structuredClone([device, simulator, raw]);
  const legacy = scoreMeasurements(poster, device, simulator, raw);
  assert.equal(legacy.launchTiming, undefined);
  assert.equal(legacy.checks.timing.status, 'mismatch');
  assert.ok(legacy.binding);
  for (const result of [
    scoreMeasurements(poster, device, simulator, raw, true),
    scoreMeasurements(poster, { ...device, launchTimingVersion: 1 }, simulator, raw),
    scoreMeasurements(poster, device, { ...simulator, launchTimingVersion: 1 }, raw),
  ]) {
    assert.equal(result.launchTiming.status, 'unmeasured');
    assert.equal(result.launchTiming.maxRequestDeltaMs, 992);
    assert.equal(result.launchTiming.device.firstMessageMs, 1050);
    assert.equal(result.launchTiming.simulator.firstMessageMs, 58);
    assert.equal(result.launchTiming.device.recordReadyMs, 5942);
    assert.equal(result.launchTiming.device.requestsMs.at(-1), 19142);
    assert.equal(result.binding, undefined);
    for (const name of Object.keys(poster.checks)) assert.equal(result.checks[name].status, 'unmeasured');
    assert.equal(summarize(result.checks).combined, 'unmeasured');
  }
  assert.deepEqual([device, simulator, raw], before);
  const onTime = scoreMeasurements(poster, launchRun(poster, 4950, 1052), simulator, raw, true);
  assert.equal(onTime.launchTiming.status, 'matched');
  assert.equal(onTime.checks.timing.status, 'mismatch');
  assert.ok(onTime.binding);
  // Equal but late origins still miss the original launch schedule.
  for (const [delay, status] of [
    [134, 'matched'],
    [135, 'unmeasured'],
  ]) {
    const shifted = launchRun(poster, 4950 + delay, 1050);
    assert.equal(scoreMeasurements(poster, shifted, shifted, raw, true).launchTiming.status, status);
  }
});

test('launch timing checks actual requests and keys even when their individual local skews pass', () => {
  const sprite = gallery.find(r => r.id === 'SimpleAnimatedSprite');
  const device = launchRun(sprite, 4950, 1050);
  const simulator = launchRun(sprite, 4950, 1168);
  const raw = {
    frames: [{ regions: [], whole: { total: 100, changed: 0 } }],
    events: { counts: [1, 1] },
  };
  const score = () => scoreMeasurements(sprite, device, simulator, raw, true);
  device.frames.at(-1).requested += 67;
  simulator.frames.at(-1).requested -= 67;
  device.commands[1].sent += 50;
  simulator.commands[1].sent -= 50;
  assert.equal(score().launchTiming.status, 'matched');
  device.frames.at(-1).requested++;
  assert.equal(score().launchTiming.status, 'unmeasured');
  device.frames.at(-1).requested--;
  simulator.commands[1].sent--;
  assert.equal(score().launchTiming.maxInputDeltaMs, 101);
  assert.equal(score().launchTiming.status, 'unmeasured');
  assert.equal(score().binding, undefined);
});

test('the same delay preserves independent settled and input-relative comparisons', async t => {
  const out = scratch(t);
  const file = await rectangle(out, 'device');
  await rectangle(out, 'hosanna');
  const run = JSON.parse(readFileSync(file));
  run.originMs += 992;
  for (const frame of run.frames) {
    frame.requested += 992;
    frame.received += 992;
  }
  writeFileSync(file, JSON.stringify(run));
  const original = await measured(out);
  assert.equal(original.launchTiming, undefined);
  assert.equal(original.combined, 'pass');
  const refreshed = await scoreGallery(out, head, [], { launchTiming: true });
  const settled = refreshed.rows.find(r => r.id === id).cases[0].results.hosanna;
  assert.equal(settled.launchTiming.basis, 'settled');
  assert.equal(settled.combined, 'pass');
  assert.equal(settled.binding, original.binding);
  assert.deepEqual(settled.measurements, original.measurements);
  writeFileSync(file, JSON.stringify({ ...run, launchTimingVersion: 1 }));
  assert.equal((await measured(out)).launchTiming.maxRequestDeltaMs, 992);
  writeFileSync(file, JSON.stringify({ ...run, launchTimingVersion: 2 }));
  assert.equal((await measured(out)).invalid, true);

  const focus = gallery.find(r => r.id === 'FloatingFocusWrap');
  const raw = {
    frames: [{ regions: [{ over: true }], whole: { total: 100, changed: 50 } }],
    events: { counts: [1, 1] },
  };
  const keyed = scoreMeasurements(focus, launchRun(focus, 5942, 1050), launchRun(focus, 4950, 1060), raw, true);
  assert.equal(keyed.launchTiming.basis, 'input');
  assert.equal(keyed.launchTiming.maxInputDeltaMs, 992);
  assert.equal(keyed.checks.content.status, 'mismatch');
  assert.ok(keyed.binding);
});

test('the scorecard shares the same free-running scenes and strict foreground limit', () => {
  const poster = gallery.find(r => r.id === 'PosterAnimation');
  assert.ok(freeRunning(poster));
  assert.ok(freeRunning(gallery.find(r => r.id === 'SimpleAnimatedSprite')));
  assert.equal(freeRunning(gallery.find(r => r.id === 'FloatingFocusWrap')), false);
  const frame = { regions: [{ over: false }], whole: { total: 22000, changed: 440 } };
  assert.equal(firstMiss(poster, [frame]), -1);
  assert.equal(firstMiss(poster, [frame, { ...frame, whole: { total: 22000, changed: 441 } }]), 1);
  assert.equal(firstMiss(poster, [{ ...frame, regions: [{ over: true }] }]), 0);
});
