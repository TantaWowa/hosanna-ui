import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { checkPerceptual } from './gallery-perceptual-check.mjs';
import { perceptualFrame, perceptualMetric, perceptualRegion } from './gallery-perceptual.mjs';
import { assessPerceptual, combine } from './gallery-score.mjs';

const box = [0, 0, 8, 8];
const gray = n => Buffer.alloc(8 * 8 * 3, n);
const compare = (a, b) => perceptualRegion(a, b, 8, box);

test('foreground-v1 is symmetric, normalized and sensitive to structure and isoluminant colors', () => {
  assert.equal(perceptualMetric.version, 'foreground-v1');
  const a = gray(120);
  assert.equal(compare(a, a).mean, 1);
  assert.equal(compare(a, gray(160)).mean, 0.5);
  assert.equal(compare(a, gray(124)).exceeds, false);
  assert.equal(compare(a, gray(125)).exceeds, true);
  const lines = gray(30).fill(210, 96);
  assert.equal(compare(lines, gray(210).fill(30, 96)).mean, 0);
  assert.ok(Math.abs(compare(lines, a).mean - 225 / (8100 + 225)) < Number.EPSILON);
  const red = gray(0).fill(Buffer.from([150, 0, 0]));
  const green = gray(0).fill(Buffer.from([0, 77, 0]));
  assert.ok(compare(red, green).mean < 0.2);
  assert.deepEqual(compare(red, green), compare(green, red));
});

test('a missing edge inside an odd mask trips the local limit without padding or pooling', () => {
  const a = Buffer.alloc(150 * 130 * 3, 220);
  const b = Buffer.from(a);
  const measure = () => perceptualRegion(a, b, 150, [5, 9, 139, 111]);
  b.fill(0, 3 * (119 * 150 + 144)); // beyond the last included column and row
  assert.equal(measure().mean, 1);
  b.fill(0, 3 * (119 * 150 + 143));
  const { windows, mean, worst, exceeds } = measure();
  assert.equal(windows, 34 * 27);
  assert.ok(mean > perceptualMetric.minMean);
  assert.ok(worst.score < perceptualMetric.minWindow);
  assert.deepEqual(worst.rect, [136, 112, 8, 8]);
  assert.equal(exceeds, true);
  for (const rect of [
    [4, 4, 0, 8],
    [1, -1, 8, 8],
    [5.5, 1, 8, 8],
    [4, 4, 150, 1],
    [0, 0, 1, 131],
  ])
    assert.throws(() => perceptualRegion(a, b, 150, rect), /Invalid/);
  assert.throws(() => compare(a, b.subarray(3)), /Invalid/);
});

const checks = Object.fromEntries(
  'content geometry clipping typography motion state focus navigation selection events timing'
    .split(' ')
    .map(name => [name, { status: 'pass' }])
);
const row = { checks: {}, checkpoints: [{ type: 'initial' }] };
const pixels = gray(40);
const frame = { index: 0, deviceSha: 'a'.repeat(64), simulatorSha: 'b'.repeat(64), regions: [compare(pixels, pixels)] };
const assess = f => assessPerceptual(row, [f], checks);

test('small regions stay diagnostic and missing or wrongly encoded evidence cannot earn a pass', async () => {
  const source = () => sharp(pixels, { raw: { width: 8, height: 8, channels: 3 } });
  const jpeg = await source().jpeg().toBuffer();
  const png = await source().png().toBuffer();
  const measure = (a, b, rect = box) => perceptualFrame({ index: 0, regions: [{ rect }] }, [a, b], [pixels, pixels], 8);
  const tiny = await measure(jpeg, png, [1, 2, 1, 6]);
  assert.equal(tiny.regions[0].mean, 1);
  assert.deepEqual(tiny.regions[0].worst.rect, [1, 2, 1, 6]);
  for (const f of [
    tiny,
    await measure(png, png),
    await measure(jpeg, jpeg),
    await measure(jpeg, Buffer.alloc(0)),
    { ...frame, regions: [] },
    { ...frame, regions: [{ exceeds: false }] },
    { ...frame, simulatorSha: undefined },
    { ...frame, index: 1 },
  ])
    assert.equal(assess(f).pixels, 'unmeasured');
  assert.equal(assessPerceptual({ ...row, checks: { motion: 'cycle' } }, [frame], checks).pixels, 'unmeasured');
  assert.equal(assess(await measure(jpeg, png)).combined, 'pass');
});

test('all regions, inspections and resolutions remain binding on each simulator', () => {
  const clean = assess(frame);
  const failed = assess({ ...frame, regions: [...frame.regions, compare(gray(20), pixels)] });
  assert.equal(failed.pixels, 'mismatch');
  for (const name of Object.keys(checks)) {
    for (const status of ['unmeasured', 'mismatch']) {
      const result = assessPerceptual(row, [frame], { ...checks, [name]: { status } });
      assert.equal(result.pixels, 'pass');
      assert.equal(result.combined, status);
    }
  }
  const results = (hosanna, engine) => ({
    results: { hosanna: { perceptual: hosanna }, engine: { perceptual: engine } },
  });
  const pair = combine([results(clean, clean), results(failed, assess({ ...frame, gap: 'missing' }))], 'perceptual');
  assert.equal(pair.hosanna.combined, 'mismatch');
  assert.equal(pair.engine.combined, 'unmeasured');
});

const { ROKU_PERCEPTUAL_REFERENCE: reference, ROKU_PERCEPTUAL_REPEAT: repeat } = process.env;
test(
  'private paired Ultra runs reproduce repeatability and the missed tint',
  { skip: !reference && !repeat },
  async () => {
    assert.ok(reference && repeat);
    await assert.rejects(checkPerceptual(reference, reference), /independent/);
    const { results } = await checkPerceptual(reference, repeat);
    const clean = results.flatMap(r => r.clean);
    assert.equal(clean.length, 16);
    assert.ok(clean.every(r => r.mean === 1 && r.worst.score === 1 && !r.gap));
    const trials = results.flatMap(r => r.trials);
    assert.equal(trials.length, 9);
    for (const trial of trials) assert.equal(trial.outcome, trial.name === 'subtle tint' ? 'missed' : 'detected');
    const { clean: middle, frozen } = results.find(r => r.id === 'CheckListExample').motion;
    assert.equal(middle.mean, 1);
    assert.equal(frozen.exceeds, true);
  }
);
