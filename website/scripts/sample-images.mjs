// Export only numerical comparisons and verdicts. Trace text, paths, full
// capture records and reviewer identities stay with the private replay.
import assert from 'node:assert/strict';
import { regionStatus } from '../src/components/SampleScorecard/outcomes.mjs';

const measured = status => status === 'pass' || status === 'mismatch';
const inRange = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
const integer = (value, max) => Number.isInteger(value) && inRange(value, max);

function verifyCount(region, rect, limit) {
  assert.deepEqual(region.rect, rect);
  const area = rect[2] * rect[3];
  assert.ok(integer(region.changed, area) && region.total === area);
  assert.equal(region.over, region.changed > area * limit);
  return region.changed;
}

function within(rect, [left, top, width, height]) {
  const [x, y, w, h] = rect;
  return (
    rect.length === 4 &&
    rect.every(Number.isInteger) &&
    x >= left &&
    y >= top &&
    w > 0 &&
    h > 0 &&
    x + w <= left + width &&
    y + h <= top + height
  );
}

function foreground(region, calibrated, perceptual, rules) {
  const { rect } = region;
  const limit = rules.tolerances.maxChangedFractionPerRegion;
  const output = { rect, changed: verifyCount(region, rect, limit) };
  if (calibrated) {
    const { tile } = calibrated;
    assert.ok(inRange(tile.mean, 255));
    assert.equal(calibrated.exceeds, calibrated.over || tile.mean > rules.calibration.maxTileMean);
    output.calibrated = { changed: verifyCount(calibrated, rect, limit), tile: tile.mean };
  }
  if (perceptual) {
    const { mean, worst, windows } = perceptual;
    assert.deepEqual(perceptual.rect, rect);
    assert.ok(inRange(mean, 1) && inRange(worst.score, mean) && Number.isSafeInteger(windows) && windows > 0);
    assert.ok(within(worst.rect, rect));
    assert.equal(perceptual.exceeds, mean < rules.perceptual.minMean || worst.score < rules.perceptual.minWindow);
    output.perceptual = { mean, worst: worst.score, window: worst.rect };
  }
  return output;
}

export function projectImages(result, plan, device, resolution, rules, scorer) {
  const { checks, calibrated, perceptual, measurements, launchTiming } = result;
  const frames = measurements?.frames ?? [];
  const source = { ...device, resolution, checkpoints: plan.checkpoints };
  assert.deepEqual(calibrated, scorer.assessCalibration(plan, source, calibrated.frames, checks), result.key);
  assert.deepEqual(perceptual, scorer.assessPerceptual(plan, perceptual.frames, checks), result.key);
  const output = {
    strict: 'unmeasured',
    calibrated: calibrated.pixels,
    perceptual: perceptual.pixels,
    frames: [],
  };
  if (launchTiming) {
    assert.equal(launchTiming.version, 1);
    assert.ok(['settled', 'input', 'launch'].includes(launchTiming.basis));
    assert.ok(['matched', 'unmeasured'].includes(launchTiming.status));
    output.launchTiming = { basis: launchTiming.basis, status: launchTiming.status };
  }
  if (result.visual === 'unsupported') output.strict = 'unsupported';
  for (const metric of [calibrated, perceptual]) assert.equal(metric.frames.length, frames.length, result.key);
  if (!frames.length) {
    assert.ok(!measured(output.calibrated) && !measured(output.perceptual) && result.visual !== 'pass', result.key);
    return output;
  }
  assert.equal(frames.length, plan.checkpoints.length, result.key);
  if (scorer.freeRunning(plan)) {
    // A frame from an unrelated phase cannot establish a pass or a failure.
    assert.equal(calibrated.pixels, 'unmeasured');
    assert.equal(perceptual.pixels, 'unmeasured');
    output.unmatched = true;
    return output;
  }
  assert.match(result.binding, /^[a-f0-9]{64}$/, result.key);
  const screen = resolution === 'hd' ? [0, 0, 1280, 720] : [0, 0, 1920, 1080];
  output.frames = frames.map((frame, i) => {
    assert.equal(frame.index, i, result.key);
    verifyCount(frame.whole, screen, rules.tolerances.maxChangedFractionPerRegion);
    assert.ok(frame.regions.length, result.key);
    for (const metric of [calibrated, perceptual].filter(m => measured(m.pixels))) {
      assert.equal(metric.frames[i].index, i, result.key);
      assert.equal(metric.frames[i].regions.length, frame.regions.length, result.key);
    }
    if (measured(calibrated.pixels))
      verifyCount(calibrated.frames[i].whole, screen, rules.tolerances.maxChangedFractionPerRegion);
    return frame.regions.map((region, n) => {
      assert.ok(within(region.rect, screen));
      assert.deepEqual(region.rect, frames[0].regions[n].rect);
      return foreground(
        region,
        measured(calibrated.pixels) && calibrated.frames[i].regions[n],
        measured(perceptual.pixels) && perceptual.frames[i].regions[n],
        rules
      );
    });
  });
  output.strict = scorer.firstMiss(plan, frames) < 0 ? 'pass' : 'mismatch';
  if (output.strict === 'mismatch') assert.equal(checks.content.status, 'mismatch', result.key);
  return output;
}

// Run without framework dependencies in normal website CI. A published
// pass must account for every applicable inspection and every resolution.
export function verifyResults(snapshot) {
  const { rows, controls, calibration } = snapshot;
  const external = rows.filter(row => row.mode === 'external');
  assert.equal(controls.length, 15);
  assert.deepEqual(
    controls.map(c => c.id),
    external.map(c => c.id)
  );
  for (const [i, row] of controls.entries()) {
    assert.match(row.sha, /^[a-f0-9]{64}$/);
    assert.notEqual(row.sha, external[i].sha, row.id);
    assert.deepEqual(row.keys, external[i].keys);
    assert.deepEqual(
      row.cases.map(item => item.resolution),
      external[i].cases.map(item => item.resolution)
    );
  }
  const visual = ['content', 'geometry', 'clipping', 'typography', 'motion'];
  const behavior = ['state', 'focus', 'navigation', 'selection', 'events', 'timing'];
  function verdict(checks) {
    assert.ok(checks.some(status => status !== 'inapplicable'));
    if (checks.includes('mismatch')) return 'mismatch';
    if (checks.includes('unsupported')) return 'unsupported';
    if (checks.includes('unmeasured')) return 'unmeasured';
    return 'pass';
  }
  for (const row of [...rows, ...controls]) {
    for (const target of ['hosanna', 'engine']) {
      for (const item of row.cases) {
        const { launchTiming } = item.images[target];
        if (launchTiming?.basis === 'launch' && launchTiming.status === 'unmeasured') {
          assert.ok(
            Object.values(item[target]).every(status => ['inapplicable', 'unmeasured'].includes(status)),
            row.id
          );
          assert.equal(item.images[target].frames.length, 0, row.id);
        }
      }
      const checks = names => row.cases.flatMap(item => names.map(name => item[target][name]));
      assert.ok(
        checks([...visual, ...behavior]).every(s =>
          ['pass', 'mismatch', 'unmeasured', 'inapplicable', 'unsupported'].includes(s)
        ),
        row.id
      );
      for (const method of ['strict', 'calibrated', 'perceptual']) {
        const values = row.cases.map(item => {
          const image = item.images[target];
          const result = image[method];
          assert.ok(['pass', 'mismatch', 'unmeasured', 'unsupported'].includes(result), row.id);
          if (measured(result)) {
            assert.equal(image.frames.length, row.keys.length + 1, row.id);
            assert.ok(!image.unmatched);
            if (method === 'calibrated') assert.equal(calibration.validated[item.resolution], true, row.id);
            for (const regions of image.frames) {
              assert.ok(regions.length, row.id);
              for (const region of regions) {
                const [, , width, height] = region.rect;
                const total = width * height;
                assert.ok(integer(region.changed, total), row.id);
                if (method === 'perceptual') {
                  assert.ok(inRange(region.perceptual?.mean, 1) && inRange(region.perceptual?.worst, 1), row.id);
                }
                if (method === 'calibrated') {
                  assert.ok(
                    integer(region.calibrated?.changed, total) && inRange(region.calibrated?.tile, 255),
                    row.id
                  );
                }
                const local = regionStatus(region, method, snapshot);
                assert.ok(measured(local), row.id);
                if (result === 'pass') assert.equal(local, 'pass', row.id);
              }
            }
          }
          return result;
        });
        const scores = row[method === 'strict' ? 'scores' : method][target];
        const pixels = verdict(values);
        const expectedVisual = verdict([...checks(visual), pixels]);
        const expectedBehavior = verdict(checks(behavior));
        assert.deepEqual(
          scores,
          {
            pixels,
            visual: expectedVisual,
            behavior: expectedBehavior,
            combined: verdict([expectedVisual, expectedBehavior]),
          },
          row.id + ' ' + target + ' ' + method
        );
      }
    }
  }
}

// A change is comparable only under the same plan. External originals and
// mapped controls may share names but never share a measured package.
export function verifyHistory(previous, current) {
  assert.notEqual(previous.head, current.head, 'Distinct benchmark builds required');
  for (const key of ['revision', 'tolerances', 'calibration', 'perceptual'])
    assert.deepEqual(previous[key], current[key], 'Comparison rule changed: ' + key);
  function plan({ id, mode, keys, path, sha, cases }) {
    return { id, mode, keys, path, sha, resolutions: cases.map(c => c.resolution) };
  }
  assert.deepEqual(previous.rows.map(plan), current.rows.map(plan), 'Unmatched original plan');
  for (const snapshot of [previous, current]) {
    assert.match(snapshot.head, /^[a-f0-9]{40}$/);
    assert.match(snapshot.digest, /^[a-f0-9]{64}$/);
    assert.match(snapshot.strictDigest, /^[a-f0-9]{64}$/);
    verifyResults(snapshot);
  }
}

// An older or targeted replay cannot stand in for a missing full-run recording.
export function verifyCoverage(entries, snapshots) {
  const [current] = snapshots;
  for (const row of current.rows) {
    for (const { resolution, hosanna } of row.cases) {
      const matches = entries.filter(e => e.id === row.id && e.resolution === resolution);
      // The rotated rectangle failed to launch. The FHD request returned HD.
      if (row.id === 'RectangleRotatedExample' || (row.id === 'RectangleExample' && resolution === 'fhd')) {
        assert.ok(!matches.some(entry => snapshots.some(build => build.head === entry.head)), row.id);
        continue;
      }
      assert.equal(matches[0]?.head, current.head, 'Expected the current recording first for ' + row.id);
      for (const build of snapshots) {
        const entry = matches.find(e => e.head === build.head);
        const key = [row.id, resolution, build.head].join('/');
        assert.ok(entry, 'Missing recording ' + key);
        if (row.mode === 'external')
          assert.equal(entry.sha, build.controls.find(c => c.id === row.id)?.sha, 'Wrong control ZIP ' + key);
        if (hosanna.motion !== 'inapplicable' || hosanna.timing !== 'inapplicable') {
          assert.ok(entry.video, 'Missing video ' + key);
          if (build === current) assert.equal(entry.frameClock, 'edge-frame-swap', key);
        }
        if (row.id === 'GridPanelExample' || row.id === 'RowListExample') assert.ok(entry.at, 'Missing cues ' + key);
      }
    }
  }
}
