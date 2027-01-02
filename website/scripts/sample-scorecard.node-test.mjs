import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  compareRuns,
  firstDifference,
  formatReading,
  imageChange,
  regionStatus,
} from '../src/components/SampleScorecard/outcomes.mjs';
import { verifyCoverage, verifyHistory, verifyResults } from './sample-images.mjs';

const data = JSON.parse(readFileSync(new URL('../src/components/SampleScorecard/measurements.json', import.meta.url)));
const previous = JSON.parse(readFileSync(new URL('../src/components/SampleScorecard/baseline.json', import.meta.url)));

test('compare the same package and metric without counting new evidence as a fix', () => {
  const row = (id, status) => ({ id, perceptual: { hosanna: { pixels: status } } });
  const before = [row('gain', 'mismatch'), row('loss', 'pass'), row('gap', 'unmeasured'), row('same', 'mismatch')];
  const after = [row('gap', 'pass'), row('loss', 'mismatch'), row('same', 'mismatch'), row('gain', 'pass')];
  assert.deepEqual(compareRuns(before, after, 'perceptual', 'hosanna', 'pixels'), {
    from: 1,
    to: 2,
    gain: 1,
    loss: 1,
    tie: 1,
    unavailable: 1,
  });
});

test('keep the same 64 original inputs, checks and image thresholds across builds', () => {
  verifyHistory(previous, data);
  for (const mutate of [
    next => {
      next.head = previous.head;
    },
    next => {
      next.rows[0].sha = '0'.repeat(64);
    },
    next => {
      next.rows[0].keys.reverse();
    },
    next => {
      next.tolerances.maxChangedFractionPerRegion = 0.04;
    },
    next => {
      next.perceptual.minWindow = 0.2;
    },
    next => {
      next.controls[0].sha = next.rows[0].sha;
    },
  ]) {
    const next = structuredClone(data);
    mutate(next);
    assert.throws(() => verifyHistory(previous, next), assert.AssertionError);
  }
  for (const group of ['rows', 'controls']) {
    for (const method of ['strict', 'calibrated', 'perceptual']) {
      for (const target of ['hosanna', 'engine']) {
        for (const check of ['pixels', 'visual', 'behavior', 'combined']) {
          const { gain, loss, tie, unavailable } = compareRuns(previous[group], data[group], method, target, check);
          assert.equal(gain + loss + tie + unavailable, group === 'rows' ? 64 : 15);
        }
      }
    }
  }
});

const perfect = {
  rect: [10, 10, 100, 100],
  changed: 0,
  calibrated: { changed: 0, tile: 0 },
  perceptual: { mean: 1, worst: 1, window: [10, 10, 8, 8] },
};

test('count only measured gains, ties and regressions', () => {
  assert.equal(imageChange('pass', 'pass'), 'tie');
  assert.equal(imageChange('mismatch', 'mismatch'), 'tie');
  assert.equal(imageChange('mismatch', 'pass'), 'gain');
  assert.equal(imageChange('pass', 'mismatch'), 'loss');
  for (const status of ['unmeasured', 'unsupported', 'inapplicable', undefined]) {
    assert.equal(imageChange(status, 'pass'), 'unavailable');
    assert.equal(imageChange('pass', status), 'unavailable');
  }
});

test('identical inputs and exact limits pass, a single excess fails', () => {
  for (const method of ['strict', 'calibrated', 'perceptual']) {
    assert.equal(regionStatus(perfect, method, data), 'pass');
    assert.equal(regionStatus(undefined, method, data), 'unmeasured');
    assert.equal(firstDifference([[perfect]], method, data), undefined);
  }
  const score = (change, method) => regionStatus({ ...perfect, ...change }, method, data);
  assert.equal(score({ changed: 200 }, 'strict'), 'pass');
  assert.equal(score({ changed: 201 }, 'strict'), 'mismatch');
  assert.equal(score({ calibrated: undefined }, 'calibrated'), 'unmeasured');
  assert.equal(score({ calibrated: { changed: 200, tile: 2 } }, 'calibrated'), 'pass');
  assert.equal(score({ calibrated: { changed: 200, tile: 2.01 } }, 'calibrated'), 'mismatch');
  assert.equal(score({ calibrated: { changed: 201, tile: 0 } }, 'calibrated'), 'mismatch');
  assert.equal(score({ perceptual: { mean: 0.985, worst: 0.75 } }, 'perceptual'), 'pass');
  assert.equal(score({ perceptual: { mean: 0.985, worst: 0.7499 } }, 'perceptual'), 'mismatch');
  assert.equal(score({ perceptual: { mean: 0.9849, worst: 0.8 } }, 'perceptual'), 'mismatch');
});

test('a local match cannot mask a later checkpoint or another region', () => {
  const frames = [
    [perfect, perfect],
    [perfect, { ...perfect, changed: 201 }],
  ];
  assert.deepEqual(firstDifference(frames, 'strict', data), { step: 1, region: 2 });
  assert.equal(firstDifference(frames, 'perceptual', data), undefined);
});

test('validate originals and controls independently, keeping the inspected visual and behavior gates', () => {
  verifyResults(data);
  const damage = edit => {
    const copy = structuredClone(data);
    edit(copy);
    assert.throws(() => verifyResults(copy), assert.AssertionError);
  };
  damage(copy => copy.controls.pop());
  damage(copy => {
    copy.controls[0].sha = copy.rows.find(r => r.id === copy.controls[0].id).sha;
  });
  damage(copy => {
    copy.rows.find(r => r.mode === 'external').scores.hosanna.combined = 'pass';
  });
  damage(copy => {
    copy.rows.find(r => r.scores.engine.visual !== 'pass').perceptual.engine.visual = 'pass';
  });
  damage(copy => {
    copy.rows.find(r => r.scores.engine.behavior !== 'pass').calibrated.engine.behavior = 'pass';
  });
  damage(copy => {
    const hd = copy.rows.flatMap(r => r.cases).find(c => c.resolution === 'hd' && c.images.engine.frames.length);
    hd.images.engine.calibrated = 'pass';
  });
  damage(copy => {
    const pair = copy.rows.flatMap(r => r.cases).find(c => c.images.engine.frames.length);
    pair.images.engine.frames.pop();
  });
});

test('reject a launch-relative timing gap or missing region data hidden by a pass', () => {
  for (const corrupt of [
    image => {
      image.launchTiming = { basis: 'launch', status: 'unmeasured' };
    },
    image => {
      delete image.frames[0][0].changed;
    },
    image => {
      delete image.frames[0][0].perceptual.mean;
    },
  ]) {
    const snapshot = structuredClone(data);
    const pair = snapshot.rows
      .flatMap(r => r.cases)
      .find(c => c.images.engine.strict === 'pass' && c.images.engine.perceptual === 'pass');
    corrupt(pair.images.engine);
    assert.throws(() => verifyResults(snapshot), assert.AssertionError);
  }
});

test('do not round a measured failure onto the published limit', () => {
  assert.equal(formatReading((100 * 866) / 43200, 2, 2), '2.0046');
  assert.equal(formatReading((100 * 864) / 43200, 2, 2), '2.00');
  assert.equal(formatReading(0.98498, 0.985, 4), '0.984980');
  assert.equal(formatReading(0.74999999, 0.75, 4), '<0.7500');
  assert.equal(formatReading(2.000001, 2, 2), '>2.00');
});

test('require both full runs even when the explorer has a separate focused replay', () => {
  const gallery = JSON.parse(readFileSync(new URL('../src/components/SampleExplorer/gallery.json', import.meta.url)));
  const check = entries => verifyCoverage(entries, [data, previous]);
  check(gallery);
  for (const snapshot of [data, previous]) {
    const index = gallery.findIndex(e => e.id === 'AdvancedRowList' && e.head === snapshot.head);
    const entry = gallery[index];
    assert.throws(() => check(gallery.filter(e => e !== entry)), assert.AssertionError);
    assert.throws(() => check(gallery.with(index, { ...entry, sha: '0'.repeat(64) })), /Wrong control ZIP/);
    assert.throws(() => check(gallery.with(index, { ...entry, video: undefined })), /Missing video/);
  }
  assert.throws(() => check(gallery.toReversed()), /current recording first/);
});
