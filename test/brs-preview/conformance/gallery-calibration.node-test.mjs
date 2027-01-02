import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import {
  calibratedFrame,
  calibration,
  encodeCapture,
  measureRegion,
  predictCapture,
  validated,
} from './gallery-calibration.mjs';
import { checkCalibration } from './gallery-calibration-check.mjs';
import { classify } from './gallery-capture.mjs';
import { decodeStill } from './gallery-pixels.mjs';
import { cases, directory } from './gallery-replay.mjs';
import { assessCalibration, scoreGallery } from './gallery-score.mjs';
import { engineVersion, sceneGraphVersion } from './probes.mjs';

test('one fixed full-frame encode retains crop phase and rejects unknown tables, subsampling and formats', async () => {
  const width = 96,
    height = 80;
  const image = Buffer.alloc(width * height * 3);
  for (let i = 0; i < image.length; i++) image[i] = (i * 71 + 35) % 256;
  const source = () => sharp(image, { raw: { width, height, channels: 3 } });
  const jpeg = await encodeCapture(image, width, height);
  const device = await decodeStill(jpeg, width, height);
  const strict = { index: 0, whole: { rect: [0, 0, width, height] }, regions: [{ rect: [5, 7, 61, 43] }] };
  const frame = async (a, b) => calibratedFrame(strict, [a, b], [device, image], width, height);
  const png = await source().png().toBuffer();
  const clean = await frame(jpeg, png);
  assert.equal(clean.whole.changed, 0);
  assert.equal(clean.regions[0].tile.mean, 0);
  assert.ok(clean.regions[0].sameFrame > 0);
  assert.deepEqual(clean.regions[0].rect, strict.regions[0].rect);
  for (const invalid of [
    png,
    await source().jpeg({ quality: 85 }).toBuffer(),
    await source().jpeg({ quality: 75, chromaSubsampling: '4:4:4' }).toBuffer(),
  ])
    assert.equal(await predictCapture(invalid, image, width, height), undefined);
  assert.match((await frame(jpeg, jpeg)).gap, /PNG/);
  assert.match((await frame(jpeg.subarray(0, 6), png)).gap, /unavailable/);
});

test('local guard checks all channels including incomplete tiles and never dilutes a small error', () => {
  const base = Buffer.alloc(30 * 24 * 3, 40);
  const box = [3, 5, 17, 9];
  for (let channel = 0; channel < 3; channel++) {
    const copy = Buffer.from(base);
    const check = () => measureRegion(base, base, copy, 30, box);
    copy[3 * (30 * 13 + 20) + channel] += 50; // outside the mask
    const corner = 3 * (30 * 13 + 19) + channel;
    copy[corner] += 2;
    assert.equal(check().exceeds, false);
    copy[corner]++;
    assert.equal(check().changed, 0);
    assert.equal(check().exceeds, true);
    assert.deepEqual(check().tile, { mean: 3, channel, rect: [19, 13, 1, 1] });
  }
});

const row = { checks: {}, exclusions: {} };
const fhd = { model: '4850X', os: '16.0.4', displayResolution: '1920x1080', resolution: 'fhd', checkpoints: [{}] };
const clean = [{ index: 0, whole: { changed: 2, total: 100 }, regions: [{ over: false, exceeds: false }] }];
const checks = Object.fromEntries(
  'content geometry typography clipping motion focus navigation state selection events timing'
    .split(' ')
    .map(name => [name, { status: 'pass' }])
);

test('a pixel match cannot waive content, shape, motion or behavioral evidence', () => {
  assert.equal(assessCalibration(row, fhd, clean, checks).combined, 'pass');
  for (const key of Object.keys(checks)) {
    for (const status of ['unmeasured', 'mismatch']) {
      const result = assessCalibration(row, fhd, clean, { ...checks, [key]: { status } });
      assert.equal(result.pixels, 'pass');
      assert.equal(result.combined, status, key);
    }
  }
  for (const key of ['geometry', 'content', 'motion', 'timing', 'events']) {
    const result = assessCalibration(row, { ...fhd, resolution: 'hd' }, clean, {
      ...checks,
      [key]: { status: 'mismatch' },
    });
    assert.equal(result.pixels, 'unmeasured');
    assert.equal(result.combined, 'mismatch', key);
  }
  const missing = assessCalibration(row, fhd, [], { ...checks, content: { status: 'unsupported' } });
  assert.equal(missing.combined, 'unsupported');
  const spill = [{ ...clean[0], whole: { changed: 3, total: 100 } }];
  assert.equal(assessCalibration(row, fhd, spill, checks).visual, 'mismatch');
  assert.equal(assessCalibration({ ...row, exclusions: { clockDigits: true } }, fhd, spill, checks).pixels, 'pass');
  assert.equal(
    assessCalibration(row, fhd, [{ ...clean[0], regions: [{ over: false, exceeds: true }] }], checks).pixels,
    'mismatch'
  );
});

test('HD, other hardware, unmatched phases and missing predictions stay unmeasured', () => {
  for (const profile of [
    { resolution: 'hd' },
    { model: 'another' },
    { os: '16.0.5' },
    { displayResolution: '3840x2160' },
    { checkpoints: [{}, {}] },
  ])
    assert.equal(assessCalibration(row, { ...fhd, ...profile }, clean, checks).pixels, 'unmeasured');
  const animation = { ...row, checks: { motion: 'cycle' }, checkpoints: [{ type: 'wait' }] };
  assert.equal(assessCalibration(animation, fhd, clean, checks).combined, 'unmeasured');
  assert.equal(assessCalibration(row, fhd, [{ gap: 'encoding' }], checks).pixels, 'unmeasured');
  assert.equal(assessCalibration(row, fhd, [], checks).visual, 'unmeasured');
});

// Synthetic media uses an actual FHD plan and capture contracts. No private kit,
// device connection or installed preview is necessary for this replay.
test('the optional score keeps both denominators, masks, review bindings and all strict values', async t => {
  const root = mkdtempSync(join(tmpdir(), 'gallery-calibration-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [item] = cases(['InfoPaneExample']);
  const head = 'b'.repeat(40);
  const width = 1920,
    height = 1080;
  const source = Buffer.alloc(width * height * 3, 48);
  for (let y = 220; y < 400; y++)
    source.fill(Buffer.from([44, 225, 146]), (y * width + 320) * 3, (y * width + 820) * 3);
  for (const target of ['device', 'hosanna', 'engine']) {
    const run = {
      ...item,
      target,
      head,
      capturedAt: new Date().toISOString(),
      firstCheckpointMs: 4950,
      originMs: 4950,
      displayResolution: calibration.display,
      sceneResolution: calibration.display,
      launch: {},
      commands: [],
      events: [],
      frames: [],
      gaps: [],
      errors: [],
      requests: { hits: [], missing: 0 },
    };
    const device = target === 'device';
    if (device)
      Object.assign(run, { model: fhd.model, os: fhd.os, installed: true, homeAndRelease: true, activeMs: 500 });
    else Object.assign(run, { browser: 'Edge', viewport: calibration.display });
    if (target === 'engine')
      Object.assign(run, {
        engineVersion,
        sceneGraphVersion,
        displayMode: '1080p',
        canvasResolution: calibration.display,
      });
    const folder = join(root, directory(run));
    mkdirSync(folder);
    for (const { index, atMs } of item.checkpoints) {
      const rgb = Buffer.from(source);
      if (target === 'engine' && index) rgb.fill(54, 3 * (width * 320 + 420), 3 * (width * 320 + 520));
      const file = 'frame-' + index + (device ? '.jpg' : '.png');
      const bytes = device
        ? await encodeCapture(rgb, width, height)
        : await sharp(rgb, { raw: { width, height, channels: 3 } })
            .png()
            .toBuffer();
      writeFileSync(join(folder, file), bytes);
      run.frames.push({ file, index, events: 0, requested: 4950 + atMs, received: 5000 + atMs, skewMs: 0 });
    }
    run.status = await classify(run, folder);
    writeFileSync(join(folder, 'run.json'), JSON.stringify(run));
  }
  const strict = await scoreGallery(root, head);
  const scored = await scoreGallery(root, head, [], { calibrated: true });
  const strip = (key, value) => (['calibration', 'calibrated'].includes(key) ? undefined : value);
  assert.equal(JSON.stringify(scored, strip), JSON.stringify(strict));
  assert.deepEqual(scored.rejected, []);
  assert.equal(scored.calibration.counts.hosanna.pixels.pass, 1);
  assert.equal(scored.calibration.counts.engine.pixels.mismatch, 1);
  assert.equal(scored.calibration.counts.engine.pixels.unmeasured, 63);
  assert.equal(scored.calibration.controlCounts.engine.pixels.unmeasured, 15);
  const { hosanna, engine } = scored.rows.find(r => r.id === item.id).cases[0].results;
  assert.equal(hosanna.calibrated.combined, 'unmeasured');
  assert.equal(engine.calibrated.frames[0].regions[0].exceeds, false);
  assert.equal(engine.calibrated.frames[1].regions[0].exceeds, true);
  for (const { measurements, calibrated } of [hosanna, engine])
    for (const { index, regions } of calibrated.frames)
      assert.deepEqual(
        regions.map(r => r.rect),
        measurements.frames[index].regions.map(r => r.rect)
      );
});

const kit = process.env.ROKU_CALIBRATION_REFERENCE;
test(
  'private Ultra control replay reproduces validation by resolution on both simulators',
  { skip: !kit },
  async () => {
    const { profiles } = await checkCalibration(kit, '5991059ebf1b89eedb9da46bece6eb7b4a906696');
    for (const [resolution, result] of Object.entries(profiles)) {
      assert.equal(result.validated, validated[resolution]);
      for (const { clean, defects, falseFailures, falsePasses, uncertain } of Object.values(result.results)) {
        assert.equal(clean.length, 24);
        assert.equal(defects.length, 8);
        const hd = resolution === 'hd';
        assert.deepEqual([falseFailures, falsePasses, uncertain], hd ? [24, 0, 8] : [0, 0, 0]);
        assert.equal(
          clean.reduce((sum, r) => sum + r.strict, 0),
          hd ? 84288 : 59442
        );
        assert.equal(
          clean.reduce((sum, r) => sum + r.changed, 0),
          hd ? 55906 : 0
        );
      }
    }
  }
);
