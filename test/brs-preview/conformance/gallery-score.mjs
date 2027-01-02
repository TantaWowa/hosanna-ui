// Score a private replay in place. No app execution, device access or uploads.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { catalog, gallery, isBlankFrame, tolerances } from './gallery.mjs';
import { digest, dimensions, videoMetadata } from './gallery-capture.mjs';
import { cases, directory, launchTimingVersion, readCapture } from './gallery-replay.mjs';
import { calibratedFrame, calibration, calibrationGap, validated } from './gallery-calibration.mjs';
import { perceptualFrame, perceptualGap, perceptualMetric } from './gallery-perceptual.mjs';
import { compareStill, decodeStill } from './gallery-pixels.mjs';
import { measureClip, compareMotion } from './gallery-motion.mjs';
import { externalDirectory } from './probes.mjs';

const simulators = ['hosanna', 'engine'];
const categories = {
  visual: ['content', 'geometry', 'clipping', 'typography', 'motion'],
  behavior: ['state', 'focus', 'navigation', 'selection', 'events', 'timing'],
};
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));
const assessment = (status, detail) => ({ status, detail });
const unknown = detail => assessment('unmeasured', detail);
const failure = detail => assessment('mismatch', detail);
const pass = detail => assessment('pass', detail);

export function aggregate(values) {
  const required = values.filter(status => status !== 'inapplicable');
  if (!required.length) return 'inapplicable';
  if (required.includes('mismatch')) return 'mismatch';
  if (required.includes('unsupported')) return 'unsupported';
  return required.every(status => status === 'pass') ? 'pass' : 'unmeasured';
}

export function summarize(checks) {
  const result = map(Object.keys(categories), key => aggregate(categories[key].map(name => checks[name]?.status)));
  return { ...result, combined: aggregate([result.visual, result.behavior]) };
}

function checksFor(row, value) {
  return {
    ...map(Object.keys(row.checks), () => value),
    ...map(Object.keys(row.inapplicable), name => assessment('inapplicable', row.inapplicable[name])),
  };
}

export function validateRun(run, head) {
  assert.match(run.head, /^[a-f0-9]{40}$/);
  if (run.target !== 'device') assert.equal(run.head, head, 'Wrong simulator revision');
  if (run.status !== 'captured') return;
  const { width, height } = dimensions(run.resolution);
  assert.ok(Number.isFinite(Date.parse(run.capturedAt)), 'Missing capture date');
  if (run.target === 'device')
    assert.ok(
      run.homeAndRelease && run.installed && run.os && run.model && run.activeMs > 0 && run.activeMs <= run.originMs,
      'Missing hardware provenance'
    );
  else assert.ok(run.browser && run.viewport === run.sceneResolution, 'Wrong browser viewport');
  assert.ok(!run.errors.length && !run.gaps.length && !run.truncated && !run.failure, 'Incomplete capture');
  assert.ok(run.requests.missing === 0 && (!run.resourcesSha || run.requests.hits.length), 'Missing offline response');
  assert.ok(Number.isInteger(run.originMs) && run.originMs >= run.firstCheckpointMs, 'Invalid clock');
  assert.equal(run.frames.length, run.checkpoints.length);
  const keys = run.checkpoints.filter(c => c.type === 'press');
  assert.equal(run.commands.length, keys.length, 'Missing or unexpected key');
  for (const [i, c] of run.commands.entries()) {
    const point = keys[i];
    assert.ok(
      c.index === point.index &&
        c.key === point.key &&
        Number.isInteger(c.sent) &&
        Number.isInteger(c.ack) &&
        c.sent >= run.frames[c.index - 1].received &&
        c.ack >= c.sent &&
        c.ack <= run.frames[c.index].requested,
      'Wrong input sequence'
    );
    assert.equal(c.sent - run.originMs - point.pressAtMs, c.skewMs);
    assert.ok(Math.abs(c.skewMs) <= tolerances.maxKeySkewMs, 'Late key');
  }
  for (const [i, f] of run.frames.entries()) {
    const ext = run.target === 'device' ? 'jpg' : 'png';
    assert.equal(f.file, 'frame-' + i + '.' + ext, 'Stale checkpoint');
    assert.ok(
      Number.isInteger(f.requested) &&
        Number.isInteger(f.received) &&
        f.requested >= (run.frames[i - 1]?.received ?? 0),
      'Overlapping checkpoints'
    );
    assert.ok(f.index === i && f.width === width && f.height === height && f.received >= f.requested, 'Wrong frame');
    assert.equal(f.requested - run.originMs - run.checkpoints[i].atMs, f.skewMs);
    assert.ok(Math.abs(f.skewMs) <= tolerances.maxTimingDeltaMs, 'Late checkpoint');
    assert.ok(
      Number.isInteger(f.events) &&
        f.events <= run.events.length &&
        f.events >= (run.frames[i - 1]?.events ?? 0) &&
        (f.events === 0 || run.events[f.events - 1].ms <= f.requested) &&
        (f.events === run.events.length || run.events[f.events].ms >= f.requested),
      'Invalid event cursor'
    );
  }
  assert.ok(
    run.events.every((e, i) => e.line?.trim() && Number.isInteger(e.ms) && e.ms >= (run.events[i - 1]?.ms ?? 0)),
    'Invalid event order'
  );
  if (run.recordMotion) {
    assert.ok(run.video?.fps >= tolerances.minVideoFps, 'Missing or slow recording');
    // The Deck can encode an FHD scene as HD. Only the native-resolution
    // still is eligible for comparing FHD geometry.
    const hardware = run.target === 'device';
    assert.equal(run.video.file, hardware ? 'hdmi.mp4' : 'screen.webm', 'Wrong recording source');
    const size = run.video.width + 'x' + run.video.height;
    assert.ok(size === run.sceneResolution || (hardware && size === '1280x720'), 'Wrong recording dimensions');
    const end = run.frames.at(-1).requested;
    if (hardware)
      assert.ok(
        run.recordReadyMs >= 0 && run.recordReadyMs <= run.originMs && run.recordStopMs >= end,
        'Wrong recording clock'
      );
    const start = run.target === 'device' ? run.recordReadyMs : 0;
    assert.ok(start + run.video.durationMs + tolerances.maxTimingDeltaMs >= end, 'Short recording');
  }
}

function load(root, item, head) {
  const file = directory(item);
  const folder = join(root, file);
  try {
    const run = readCapture(root, item);
    if (!run) return { gap: 'Missing capture' };
    validateRun(run, head);
    const { status, os, model, sha, resourcesSha, browser, sceneResolution, displayResolution, capturedAt } = run;
    const source = {
      report: file + '/run.json',
      status,
      head: run.head,
      sha,
      resourcesSha,
      os,
      model,
      browser,
      sceneResolution,
      displayResolution,
      capturedAt,
      motionFailure: run.motionFailure?.reason,
    };
    if (status !== 'captured')
      return { source, gap: [status, ...run.gaps, ...run.errors].join(' · '), invalid: Boolean(run.motionFailure) };
    return { source, folder, run };
  } catch (error) {
    // Do not include arbitrary local paths, payloads or assertion diffs in results.
    return { gap: 'Rejected replay (' + (error.code ?? 'integrity check') + ')', invalid: true };
  }
}

export function compareEvents(device, simulator) {
  const logs = [device, simulator].map(r => r.events.map(e => e.line));
  const counts = logs.map(v => v.length);
  let index = 0;
  while (index < Math.max(...counts) && logs[0][index] === logs[1][index]) index++;
  const firstDifference =
    index < Math.max(...counts) ? { index, device: logs[0][index], simulator: logs[1][index] } : undefined;
  // Identical global log lines and equal counts can hide a callback that
  // moved across an input boundary. Compare the actual slices as well.
  let wrongWindow;
  const perKey = device.commands.map((c, i) => {
    const windows = [device, simulator].map(r => {
      const sent = r.commands[i].sent;
      return r.events.filter(e => e.ms >= sent && e.ms <= r.frames[c.index].requested);
    });
    if (!firstDifference && windows[0].some((e, j) => e.line !== windows[1][j]?.line)) wrongWindow ??= c.index;
    const timings = windows.map((items, j) => items.map(e => e.ms - (j ? simulator : device).commands[i].sent));
    return { index: c.index, key: c.key, timings };
  });
  return { counts, firstDifference, perKey, wrongWindow };
}

// Only compare a console contract when the physical run contains all
// channels it is meant to exercise. Two copies of the same partial log
// cannot establish that an observer fired.
const messages = {
  ExtendingCustomComponents: [
    [/^Inside Init$/, 1],
    [/^Inside sub SetColor$/, 1],
  ],
  MultiStyleLabelExample: [
    [/^mslb1\.isTextEllipsized = /, 2],
    [/^mslb2\.isTextEllipsized = /, 2],
  ],
  AdvancedRowList: [
    [/^gotContent/, 1],
    [/^rowListContentChanged/, 1],
    [/was focused$/, 5],
    [/was selected$/, 1],
  ],
  SimpleMarkupList: [
    [/^Focus on item:/, 10],
    [/ lost$/, 5],
  ],
  SimpleRowList: [
    [/^Inside init$/, 6],
    [/^Row Focused:/, 5],
    [/^Col Focused:/, 5],
  ],
  variableWidthRowList: [
    [/^rowListContentChanged/, 1],
    [/ children$/, 5],
    [/^UPDATING CONTENT ROW/, 5],
  ],
  boundingRecttest: [
    [/^Got Up!$/, 2],
    [/^(height|width|x|y): /, 4],
  ],
};
function eventAssessment(row, events, lines) {
  const { counts, firstDifference, perKey } = events;
  if (!counts[0]) return unknown('No recorded Roku callback');
  if (firstDifference)
    return failure('First different log entry ' + (firstDifference.index + 1) + ' of ' + counts.join(' / '));
  if (counts[0] === 1) return unknown('Only startup was recorded');
  if (events.wrongWindow || perKey.some(({ timings: [a, b] }) => a.length !== b.length))
    return failure('Callbacks differ by input');
  const complete = messages[row.id]?.every(
    ([pattern, count]) => lines.filter(line => pattern.test(line)).length === count
  );
  return complete
    ? pass(counts[0] + ' application messages in order')
    : unknown('Confirm applicable callbacks separately');
}

export function freeRunning(row) {
  return Boolean(
    row.checks.motion && (!row.checkpoints.some(c => c.type === 'press') || row.id === 'SimpleAnimatedSprite')
  );
}

export function firstMiss(row, frames) {
  // A clock can change a few glyphs in the header. The raw whole-frame
  // count remains in the report. Only automatically fail it when even the
  // entire possible clock box cannot account for the excess. Review the
  // actual clock placement and surrounding artwork separately.
  const clockBudget = row.exclusions.clockDigits ? 140 * 64 : 0;
  return frames.findIndex(
    f =>
      f.regions.some(r => r.over || r.exceeds) ||
      f.whole.changed - clockBudget > f.whole.total * tolerances.maxChangedFractionPerRegion
  );
}

function assess(row, frames, events, motion, lines) {
  const checks = checksFor(row, unknown('Needs inspection of the named subject'));
  const pixelMiss = firstMiss(row, frames);
  // A launch-relative still from a free-running animation is a diagnostic,
  // never a comparison at a matched phase.
  if (pixelMiss >= 0 && !freeRunning(row))
    checks.content = failure('Foreground pixel limit exceeded at checkpoint ' + pixelMiss);
  if (frames.every(f => f.ink === 'shape')) {
    const exact = frames.every(f => {
      const [x, y, w, h] = f.regions[0].rect;
      const rect = [x, y, x + w, y + h];
      return f.bounds.every(b => b.count === w * h && b.bounds.every((v, i) => v === rect[i]));
    });
    if (frames.some(f => f.edges?.some(d => Math.abs(d) > tolerances.maxEdgePx)))
      checks.geometry = failure('Shape edge outside tolerance');
    if (exact && pixelMiss < 0) {
      checks.content = pass('Full shape and fill within tolerance at every checkpoint');
      checks.geometry = pass('All four shape edges coincide');
      checks.clipping = pass('Complete rectangle at both checkpoints');
      checks.state = pass('Same shape, area and fill persist');
    }
  }
  if (row.checks.events) checks.events = eventAssessment(row, events, lines);
  if (row.id === 'MultiStyleLabelExample' && checks.events.status === 'pass') {
    const times = events.perKey.map(k => k.timings);
    if (times.every(([a, b]) => a.length === 2 && b.length === 2)) {
      const max = Math.max(...times.flatMap(([a, b]) => a.map((ms, i) => Math.abs(ms - b[i]))));
      checks.timing = assessment(
        max <= tolerances.maxTimingDeltaMs ? 'pass' : 'mismatch',
        'Largest per-key callback delta ' + max + ' ms'
      );
    }
  }
  if (motion?.maxPx > tolerances.maxMotionPx)
    checks.motion = failure('Peak tracked displacement ' + motion.maxPx + ' px');
  if (motion?.device.periodMs && motion.simulator.periodMs) {
    const delta = Math.abs(motion.device.periodMs - motion.simulator.periodMs);
    if (delta > tolerances.maxTimingDeltaMs) checks.timing = failure('Period differs by ' + delta + ' ms');
  }
  return checks;
}

export function applyReview(row, checks, key, binding, review) {
  if (!review) return checks;
  assert.ok(
    review.key === key && review.binding === binding && review.reviewer?.trim(),
    'Stale or unsigned observation'
  );
  const result = { ...checks };
  for (const [name, value] of Object.entries(review.checks)) {
    assert.ok(Object.hasOwn(row.checks, name), 'Review outside the plan');
    assert.ok(
      ['pass', 'mismatch', 'unmeasured'].includes(value.status) && value.detail?.trim(),
      'Incomplete observation'
    );
    const current = checks[name];
    assert.equal(current.status, 'unmeasured', 'A review cannot replace a measured result');
    if (name === 'events' && value.status === 'pass') {
      // These tasks expose visible ordered state transitions, not callback
      // logs. Never grant a missing console callback based on appearance.
      assert.ok(
        [
          'KeyEventsExample',
          'ContentNodeExample',
          'DialogExample',
          'KeyboardDialogExample',
          'PinDialogExample',
          'EventObserverExample',
          'ProgressDialogExample',
          'SimpleTask',
          'TimerExample',
          'SimpleAnimatedSprite',
          'TaskExample',
        ].includes(row.id),
        'Missing callback evidence'
      );
    }
    result[name] = { ...value, reviewer: review.reviewer };
  }
  return result;
}

// An additional image check can never clear a failed inspection. A gap
// prevents a pass without turning missing evidence into a measured miss.
function imageAssessment(checks, frames, gap, miss, matchText, missText) {
  const summary = summarize(checks);
  if (summary.visual === 'unsupported')
    return { pixels: 'unsupported', detail: 'Unsupported preview', ...summary, frames };
  const pixels = gap ? 'unmeasured' : miss >= 0 ? 'mismatch' : 'pass';
  const visual = aggregate([pixels, summary.visual]);
  const combined = aggregate([visual, summary.behavior]);
  const detail = gap ?? (miss >= 0 ? missText + ' at checkpoint ' + miss : matchText);
  return { pixels, detail, visual, behavior: summary.behavior, combined, frames };
}

export function assessCalibration(row, run, frames, checks) {
  const gap = calibrationGap(run, frames) ?? (freeRunning(row) ? 'Unmatched animation phase' : undefined);
  const miss = gap ? -1 : firstMiss(row, frames);
  return imageAssessment(checks, frames, gap, miss, 'Within capture limits', 'Capture prediction differs');
}

export function assessPerceptual(row, frames, checks) {
  const gap = perceptualGap(row, frames) ?? (freeRunning(row) ? 'Unmatched animation phase' : undefined);
  const miss = gap ? -1 : frames.findIndex(frame => frame.regions.some(region => region.exceeds));
  return imageAssessment(checks, frames, gap, miss, 'Within foreground limits', 'Foreground differs');
}

async function measure(row, device, simulator, predictions, similarities, rampCycles) {
  const { width, height } = dimensions(device.run.resolution);
  const frames = [];
  let previous;
  for (const [index, frame] of device.run.frames.entries()) {
    const images = [device, simulator].map(({ run, folder }) => readFileSync(join(folder, run.frames[index].file)));
    const pair = await Promise.all(
      images.map(async image => {
        assert.equal(await isBlankFrame(image), false, 'Blank checkpoint');
        return decodeStill(image, width, height);
      })
    );
    frames.push({ index: frame.index, ...compareStill(row, width, height, ...pair, previous) });
    if (predictions) predictions.push(await calibratedFrame(frames.at(-1), images, pair, width, height));
    if (similarities) similarities.push(await perceptualFrame(frames.at(-1), images, pair, width));
    previous = pair;
  }
  const events = compareEvents(device.run, simulator.run);
  const motion = compareMotion(device.clip, simulator.clip, {
    rampCycles: rampCycles || Boolean(device.run.rampCycleVersion || simulator.run.rampCycleVersion),
  });
  return { frames, events, motion };
}

// Capture starts can slip while waiting for HDMI. Local skew then looks
// perfect even though all requests moved relative to the channel launch.
function compareLaunchTiming(row, device, simulator) {
  const clock = run => ({
    originMs: run.originMs,
    firstMessageMs: run.events[0]?.ms,
    activeMs: run.activeMs,
    loadedMs: run.loadedMs,
    recordRequestedMs: run.recordRequestedMs,
    recordReadyMs: run.recordReadyMs,
    recordStopMs: run.recordStopMs,
    videoDurationMs: run.video?.durationMs,
    requestsMs: run.frames.map(frame => frame.requested),
    inputsMs: run.commands.map(key => key.sent),
  });
  const a = clock(device);
  const b = clock(simulator);
  const delta = (left, right) => Math.max(0, ...left.map((ms, i) => Math.abs(ms - right[i])));
  const maxRequestDeltaMs = delta(a.requestsMs, b.requestsMs);
  const maxInputDeltaMs = delta(a.inputsMs, b.inputsMs);
  const maxOriginDelayMs = Math.max(a.originMs, b.originMs) - device.firstCheckpointMs;
  const matched =
    maxOriginDelayMs <= tolerances.maxTimingDeltaMs &&
    maxRequestDeltaMs <= tolerances.maxTimingDeltaMs &&
    maxInputDeltaMs <= tolerances.maxKeySkewMs;
  return {
    version: launchTimingVersion,
    basis: freeRunning(row) ? 'launch' : device.commands.length ? 'input' : 'settled',
    status: matched ? 'matched' : 'unmeasured',
    maxOriginDelayMs,
    maxRequestDeltaMs,
    maxInputDeltaMs,
    device: a,
    simulator: b,
  };
}

export function scoreMeasurements(row, device, simulator, measurements, refreshTiming = false) {
  const launchTiming =
    refreshTiming ||
    device.launchTimingVersion ||
    simulator.launchTimingVersion ||
    measurements.motion?.rampCycleVersion
      ? compareLaunchTiming(row, device, simulator)
      : undefined;
  // Leave all recorded pixels, callbacks and relative durations available
  // for diagnosis. An unmatched phase cannot receive a signed verdict.
  if (launchTiming?.basis === 'launch' && launchTiming.status === 'unmeasured')
    return { launchTiming, checks: checksFor(row, unknown('Launch-relative timing outside tolerance')) };
  const { frames, events, motion } = measurements;
  const checks = assess(
    row,
    frames,
    events,
    motion,
    device.events.map(e => e.line)
  );
  if (motion?.rampCycleVersion && !motion.device.periodMs) {
    checks.motion = checks.timing = unknown('No complete cycle in a common direction');
    return { launchTiming, checks };
  }
  const binding = digest(JSON.stringify([catalog, row, device, simulator, measurements]));
  return { launchTiming, checks, binding };
}

function skew(device, simulator) {
  return Math.max(0, ...device.commands.map((key, i) => Math.abs(key.skewMs - simulator.commands[i].skewMs)));
}

async function scoreCase(root, row, item, head, reviews, { calibrated, perceptual, launchTiming, rampCycles }) {
  const runs = map(['device', ...simulators], target => load(root, { ...item, target }, head));
  for (const entry of Object.values(runs)) {
    if (!entry.run?.video || !runs.device.run) continue;
    try {
      const { folder, run } = entry;
      assert.deepEqual(videoMetadata(folder, run.video.file), run.video);
      entry.clip = await measureClip(folder, run);
    } catch {
      entry.gap = 'Rejected recording';
      entry.invalid = true;
    }
  }
  const results = {};
  const device = runs.device;
  for (const target of simulators) {
    const key = directory({ ...item, target });
    const simulator = runs[target];
    const pair = [device, simulator];
    let checks;
    let measurements;
    const predictions = calibrated ? [] : undefined;
    const similarities = perceptual ? [] : undefined;
    let binding;
    let timing;
    let maxKeySkewMs;
    let invalid = pair.some(r => r.invalid);
    if (device.gap) checks = checksFor(row, unknown('Roku · ' + device.gap));
    else if (simulator.gap) {
      const status = simulator.source?.status === 'unsupported' ? 'unsupported' : 'unmeasured';
      checks = checksFor(row, assessment(status, simulator.gap));
    } else if ((maxKeySkewMs = skew(device.run, simulator.run)) > tolerances.maxKeySkewMs) {
      checks = checksFor(row, unknown('Paired key skew exceeds tolerance'));
    } else {
      try {
        measurements = await measure(row, device, simulator, predictions, similarities, rampCycles);
        ({
          checks,
          binding,
          launchTiming: timing,
        } = scoreMeasurements(row, device.run, simulator.run, measurements, launchTiming));
      } catch (error) {
        const blank = error.message.startsWith('Blank checkpoint');
        invalid = !blank;
        checks = checksFor(
          row,
          unknown(blank ? 'Blank checkpoint needs matched visible phases' : 'Rejected checkpoint')
        );
      }
    }
    // A missing Roku run or an unsupported app can coexist with a rejected clock.
    if (simulator.source?.motionFailure) {
      for (const name of ['motion', 'timing']) {
        if (row.checks[name]) checks[name] = unknown(simulator.source.motionFailure);
      }
    }
    const review = reviews.get(key);
    if (review) {
      assert.ok(binding, 'Review has no verified replay');
      checks = applyReview(row, checks, key, binding, review);
      reviews.delete(key);
    }
    results[target] = { key, binding, maxKeySkewMs, invalid, ...summarize(checks), checks, measurements };
    if (timing) results[target].launchTiming = timing;
    if (calibrated)
      results[target].calibrated = assessCalibration(row, device.run, measurements ? predictions : [], checks);
    if (perceptual) results[target].perceptual = assessPerceptual(row, measurements ? similarities : [], checks);
  }
  return { resolution: item.resolution, sources: map(Object.keys(runs), key => runs[key].source), results };
}

const summaryColumns = ['visual', 'behavior', 'combined'];
const imageColumns = ['pixels', ...summaryColumns];

export function categoryTotals(rows, metric = 'scores') {
  const columns = metric === 'scores' ? summaryColumns : imageColumns;
  return map(simulators, target =>
    map(columns, name => {
      const counts = { pass: 0, mismatch: 0, unsupported: 0, unmeasured: 0, inapplicable: 0 };
      for (const row of rows) counts[row[metric][target][name]]++;
      return counts;
    })
  );
}

export function combine(cases, metric = 'scores') {
  const columns = metric === 'scores' ? summaryColumns : imageColumns;
  return map(simulators, target => {
    const entries = cases.map(c => c.results[target]);
    const values = metric === 'scores' ? entries : entries.map(entry => entry[metric]);
    return map(columns, name => aggregate(values.map(value => value[name])));
  });
}

export async function scoreGallery(
  root,
  head,
  observations = [],
  { calibrated = false, perceptual = false, launchTiming = false, rampCycles = false } = {}
) {
  assert.match(head, /^[0-9a-f]{40}$/, 'Specify the complete simulator commit');
  const reviews = new Map(observations.map(r => [r.key, r]));
  assert.equal(reviews.size, observations.length, 'Duplicate observation');
  const totals = cases => ({
    scores: combine(cases),
    ...(calibrated && { calibrated: combine(cases, 'calibrated') }),
    ...(perceptual && { perceptual: combine(cases, 'perceptual') }),
  });
  const rows = [];
  const controls = [];
  const rejected = [];
  for (const row of gallery) {
    const original = [];
    for (const control of row.mode === 'external' ? [false, true] : [false]) {
      const group = control ? [] : original;
      for (const item of cases([row.id], control)) {
        const result = await scoreCase(root, row, item, head, reviews, {
          calibrated,
          perceptual,
          launchTiming,
          rampCycles,
        });
        group.push(result);
        for (const target of simulators) if (result.results[target].invalid) rejected.push(result.results[target].key);
      }
      if (control) controls.push({ id: row.id, originalSha: row.sha, cases: group, ...totals(group) });
    }
    rows.push({
      id: row.id,
      sha: row.sha,
      checks: row.checks,
      keys: row.keys,
      cases: original,
      ...totals(original),
    });
  }
  assert.equal(reviews.size, 0, 'Unknown review case');
  return {
    ...catalog,
    head,
    rejected,
    counts: categoryTotals(rows),
    rows,
    controls,
    controlCounts: categoryTotals(controls),
    ...(calibrated && {
      calibration: {
        ...calibration,
        validated,
        counts: categoryTotals(rows, 'calibrated'),
        controlCounts: categoryTotals(controls, 'calibrated'),
      },
    }),
    ...(perceptual && {
      perceptual: {
        ...perceptualMetric,
        counts: categoryTotals(rows, 'perceptual'),
        controlCounts: categoryTotals(controls, 'perceptual'),
      },
    }),
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      out: { type: 'string' },
      head: { type: 'string' },
      review: { type: 'string' },
      calibrated: { type: 'boolean' },
      perceptual: { type: 'boolean' },
      'launch-timing': { type: 'boolean' },
      'ramp-cycles': { type: 'boolean' },
    },
  });
  const reviews = values.review ? JSON.parse(readFileSync(values.review)) : [];
  const result = await scoreGallery(externalDirectory(values.out), values.head, reviews, {
    calibrated: values.calibrated,
    perceptual: values.perceptual,
    launchTiming: values['launch-timing'],
    rampCycles: values['ramp-cycles'],
  });
  console.log(JSON.stringify(result, undefined, 2));
  if (result.rejected.length) process.exitCode = 1;
}
