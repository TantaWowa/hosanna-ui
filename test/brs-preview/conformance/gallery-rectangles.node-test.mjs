import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { compareStill, decodeStill } from './gallery-pixels.mjs';
import { tableDigest } from './gallery-calibration.mjs';
import { defects, diagnose, differences, inspect } from './gallery-rectangles.mjs';
import { scoreGallery } from './gallery-score.mjs';

const width = 1280,
  height = 720;
const offset = (x, y) => (y * width + x) * 3;
const background = Buffer.alloc(width * height * 3, 48);
const row = { id: 'ZORectanglesExample' };
const rects = [
  [190, 195, 180, 60],
  [250, 225, 360, 120],
  [370, 285, 720, 240],
];
const paint = (rgb, [x, y, w, h], color) => {
  for (let j = y; j < y + h; j++) rgb.fill(Buffer.from(color), offset(x, j), offset(x + w, j));
};
const opaque = Buffer.from(background);
for (const [index, rect] of rects.entries())
  paint(
    opaque,
    rect,
    [0, 1, 2].map(c => (c === index ? 235 : 16))
  );
const jpeg = (rgb, quality = 75) =>
  sharp(rgb, { raw: { width, height, channels: 3 } })
    .jpeg({ quality, chromaSubsampling: '4:2:0' })
    .toBuffer();

test('the two-pixel band partitions the original counts, including overlapping masks and finite corners', () => {
  const changed = Buffer.from(opaque);
  for (const [x, y] of [
    [192, 205],
    [193, 205],
    [248, 223],
    [249, 221],
    [250, 225],
  ])
    changed[offset(x, y)] += changed[offset(x, y)] > 127 ? -25 : 25;
  changed[offset(200, 200)] -= 24;
  const strict = compareStill(row, width, height, opaque, changed).regions;
  const partition = differences(opaque, changed, rects);
  assert.deepEqual(
    partition.map(({ near, other, ...raw }) => raw),
    strict
  );
  assert.deepEqual(
    partition.map(r => [r.near, r.other]),
    [
      [3, 2],
      [1, 0],
      [0, 0],
    ]
  );
});

test('the JPEG control compares quantization tables independently of scene content', async () => {
  const original = await jpeg(opaque);
  assert.equal(tableDigest(original), tableDigest(await jpeg(background)));
  assert.notEqual(tableDigest(original), tableDigest(await jpeg(opaque, 85)));
  assert.throws(() => tableDigest(original.subarray(0, 100)), /JPEG/);
});

test('equal foreground areas do not hide a translated frame or a missing edge', () => {
  const shifted = Buffer.from(opaque);
  shifted.copyWithin(3, 0, -3);
  const scene = inspect(shifted, background, rects, false);
  assert.equal(scene.expected, 208800);
  assert.equal(scene.observed, scene.expected);
  assert.equal(scene.missing, 330);
  assert.equal(scene.spill, 330);
  assert.deepEqual(scene.edges, [
    [191, 195, 371, 255],
    [251, 225, 611, 345],
    [371, 285, 1091, 525],
  ]);
  paint(shifted, [191, 195, 5, 60], [48, 48, 48]);
  paint(shifted, [188, 195, 1, 60], [235, 16, 16]);
  assert.equal(inspect(shifted, background, rects, false).edges[0][0], 'unmeasured');
});

test('the nested overlap can have the wrong blend without a single strict pixel change', () => {
  const rgb = Buffer.from(opaque);
  const patch = [528, 312, 16, 16];
  paint(rgb, patch, [30, 126, 57]);
  const changed = Buffer.from(rgb);
  paint(changed, patch, [40, 116, 69]);
  assert.deepEqual(
    differences(rgb, changed, rects).map(r => r.changed),
    [0, 0, 0]
  );
  const first = inspect(rgb, background, rects, true).patches;
  const second = inspect(changed, background, rects, true).patches;
  assert.deepEqual(second.blueOnGreen.meanRgb, [40, 116, 69]);
  assert.ok(Math.abs(first.blueOnGreen.apparentAlpha - 0.125) < 0.003);
  assert.ok(second.blueOnGreen.apparentAlpha > 0.18);
  assert.deepEqual(first.blue, second.blue);
});

test('translation, crop, stacking and tint controls never overwrite the source', async () => {
  const original = Buffer.from(opaque);
  const encoded = await decodeStill(await jpeg(original), width, height);
  const d = await defects(original, encoded, background, rects);
  assert.deepEqual(original, opaque);
  assert.deepEqual(d.right1.raw, [90, 180, 240]);
  assert.deepEqual(d.clip1.raw, [0, 0, 240]);
  assert.deepEqual(d.redAboveGreen.raw, [3600, 3600, 0]);
  assert.deepEqual(d.tint18.raw, [0, 0, 0]);
  assert.deepEqual(d.tint48.raw, [0, 14400, 172800]);
  assert.ok(d.clip1.encoded[2] > 0 && d.clip1.encoded[2] < 172800 * 0.02);
  assert.ok(d.redAboveGreen.encoded[0] > 10800 * 0.02);
});

const { ROKU_RECTANGLE_REPLAY: out, ROKU_RECTANGLE_HEAD: head, ROKU_GALLERY_ZIPS: packages } = process.env;
test(
  'private rectangle replay retains both checkpoints, both simulators and the strict gallery measurements',
  { skip: !out },
  async () => {
    const report = await diagnose({ out, head, packages });
    const strict = await scoreGallery(out, head);
    assert.equal(report.gallerySize, 64);
    assert.equal(strict.rows.length, 64);
    assert.equal(report.samples.length, 2);
    for (const sample of report.samples) {
      const row = strict.rows.find(r => r.id === sample.id);
      assert.deepEqual(
        sample.checkpoints.map(c => c.atMs),
        [0, 2200]
      );
      for (const target of ['hosanna', 'engine']) {
        const frames = row.cases[0].results[target].measurements.frames;
        for (const point of sample.checkpoints) {
          assert.deepEqual(
            point[target].strict.map(({ near, other, ...raw }) => raw),
            frames[point.index].regions
          );
        }
      }
    }
    await assert.rejects(diagnose({ out, head: 'unrelated build', packages }), /Wrong simulator revision/);
  }
);
