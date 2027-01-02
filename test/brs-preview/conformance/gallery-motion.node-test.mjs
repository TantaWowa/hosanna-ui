import assert from 'node:assert/strict';
import test from 'node:test';
import { gallery } from './gallery.mjs';
import { compareMotion, trackRamp } from './gallery-motion.mjs';
import { scoreMeasurements } from './gallery-score.mjs';

// Reproduce the first midpoint of a recorded ten-second poster fade at frame 63.
// The source duration stays fixed even when the observed speed changes.
function ramp(period = 250, count = 456) {
  return Array.from({ length: count }, (_, i) => 56 + Math.floor(84 * (1 - Math.abs((2 * (i % period)) / period - 1))));
}

const clip = levels => trackRamp(levels, 25, 10000);
const reference = clip(ramp());

test('a one-level rebound on the falling leg cannot shorten the fade to 5200 ms', () => {
  const values = ramp();
  values.splice(190, 5, 97, 97, 97, 98, 97);
  const trace = clip(values);
  const raw = structuredClone(trace);
  assert.deepEqual(trace.crossings.rising, [63, 193, 313]);
  const { simulator } = compareMotion(reference, trace);
  assert.equal(simulator.periodMs, 10000);
  assert.equal(simulator.direction, 'rising');
  assert.deepEqual(simulator.confirmed.rising, [63, 313]);
  assert.equal(simulator.confirmed.falling.length, 2);
  assert.deepEqual(simulator.crossings, trace.crossings);
  assert.deepEqual(simulator.values, values);
  assert.deepEqual(trace, raw);
  const legacy = compareMotion(reference, trace, { rampCycles: false });
  assert.equal(legacy.simulator.periodMs, 5200);
  assert.deepEqual(Object.keys(legacy.simulator), ['direction', 'min', 'max', 'periodMs', 'points']);
});

test('held frames and skipped levels keep their clock, including a falling-only common cycle', () => {
  const levels = ramp(250, 483).slice(83);
  levels.splice(100, 6, 101, 101, 101, 97, 96, 96);
  const result = compareMotion(reference, clip(levels));
  assert.equal(result.simulator.direction, 'falling');
  assert.equal(result.device.direction, 'falling');
  assert.deepEqual(result.simulator.confirmed.falling, [103, 354]);
  assert.equal(result.simulator.periodMs, 10040);
  assert.equal(result.simulator.points.length, 9);
});

function verdict(motion, originMs = 4950) {
  const poster = gallery.find(row => row.id === 'PosterAnimation');
  const run = { originMs: 4950, firstCheckpointMs: 4950, events: [], commands: [], frames: [{ requested: 4950 }] };
  const device = { ...run, originMs, frames: [{ requested: originMs }] };
  return scoreMeasurements(poster, device, run, { frames: [{ regions: [], whole: { changed: 0, total: 1 } }], motion });
}

test('real reversals remain visible, including two five-second cycles inside a ten-second clock', () => {
  const fast = clip(ramp(125));
  const result = compareMotion(reference, fast);
  assert.equal(result.simulator.periodMs, 5000);
  assert.equal(result.simulator.points[4].at, 5000);
  assert.equal(result.simulator.points[4].level, result.simulator.points[0].level);
  assert.ok(result.simulator.confirmed.rising.length >= 2);
  assert.equal(verdict(result).checks.timing.status, 'mismatch');
  const short = compareMotion(reference, clip(ramp(246)));
  assert.equal(short.simulator.periodMs, 9840);
  assert.equal(verdict(short).checks.timing.status, 'mismatch');
});

test('a partial fade, midpoint dithering or clips with only opposite cycle directions stay unmeasured', () => {
  const partial = ramp(250, 256);
  partial.splice(190, 5, 97, 97, 97, 98, 97);
  const dither = ramp(250, 130).concat(Array.from({ length: 180 }, (_, i) => 98 + (i % 3) - 1));
  for (const [a, b] of [
    [reference, clip(partial)],
    [reference, clip(dither)],
    [reference, clip(Array(450).fill(100))],
    [clip(ramp(250, 348)), clip(ramp(250, 482).slice(90))],
  ]) {
    const motion = compareMotion(a, b);
    assert.equal(motion.simulator.periodMs, undefined);
    assert.deepEqual(motion.device.points, []);
    const score = verdict(motion);
    assert.equal(score.checks.timing.status, 'unmeasured');
    assert.equal(score.checks.motion.status, 'unmeasured');
    assert.equal(score.binding, undefined);
  }
});

test('a sustained partial reversal near the midpoint is not a complete trip to both endpoints', () => {
  const partial = ramp(250, 191).concat([94, 94, 96, 98, 101, 101, 99, 97, 95, 93, 86, 77, 68, 56]);
  const motion = compareMotion(reference, clip(partial));
  assert.equal(motion.simulator.periodMs, undefined);
  assert.equal(verdict(motion).checks.timing.status, 'unmeasured');
});

test('one dropped or repeated frame changes the observed period by its own frame time', () => {
  const dropped = ramp();
  dropped.splice(130, 1);
  const repeated = ramp();
  repeated.splice(130, 0, repeated[130]);
  assert.equal(compareMotion(reference, clip(dropped)).simulator.periodMs, 9960);
  assert.equal(compareMotion(reference, clip(repeated)).simulator.periodMs, 10040);
});

test('refreshing older ramps also checks the launch schedule and keeps genuine timing failures', () => {
  const fast = clip(ramp(125));
  const legacy = compareMotion(reference, fast, { rampCycles: false });
  assert.equal(verdict(legacy, 5942).checks.timing.status, 'mismatch');
  const motion = compareMotion(reference, fast);
  assert.equal(motion.rampCycleVersion, 1);
  const late = verdict(motion, 5942);
  assert.equal(late.launchTiming.status, 'unmeasured');
  assert.equal(late.checks.timing.status, 'unmeasured');
  assert.equal(late.binding, undefined);
  assert.equal(verdict(motion).checks.timing.status, 'mismatch');
});
