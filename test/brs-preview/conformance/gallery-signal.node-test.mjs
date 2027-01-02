import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { cadence, clockValue, concurrentStills, patchErrors, rampAndEdges, usbModes } from './gallery-signal.mjs';

test('a repeated clock, a source jump and an empty file slot describe different things', () => {
  const output = cadence([0, 100, 200, 400, 500, 600], [20, 40, 40, 40, 440, 458], 10);
  assert.equal(output.frames, 6);
  assert.equal(output.distinct, 4);
  assert.equal(output.repeats, 2);
  assert.equal(output.changesPerSecond, 5);
  assert.equal(output.missingSlots, 1);
  assert.deepEqual(output.longestHold, { startMs: 100, frames: 3, ms: 400 });
  assert.equal(output.clockSpanMs, 438);
  assert.equal(output.p95StepMs, 400);
  assert.equal(output.maxStepMs, 400);
  assert.equal(output.spanMs, 600);
});

test('full-length freezes remain visible and never turn into a source timing measurement', () => {
  const output = cadence([0, 66.667, 133.333], [10, 10, 10], 15);
  assert.equal(output.changesPerSecond, 0);
  assert.equal(output.p95StepMs, undefined);
  assert.equal(output.longestHold.ms, 200);
  assert.equal(output.missingSlots, 0);
  assert.throws(() => cadence([0, 0], [10, 16], 15), /timestamps/);
  assert.throws(() => cadence([0, 10], [18, 16], 15), /clock/);
  assert.throws(() => cadence([0, 10], [30], 15), /count/);
});

test('the pilot bit, both intensity bands and bit significance matter', () => {
  const bits = [241, 242, 20, 245, ...Array(11).fill(21), 240];
  assert.equal(clockValue(bits), 32778);
  assert.throws(() => clockValue([21, ...bits.slice(1)]), /clock/);
  assert.throws(() => clockValue(bits.with(5, 126)), /clock/);
  assert.throws(() => clockValue(bits.slice(1)), /clock/);
});

test('errors compare independent channel medians and retain temporal variation', () => {
  const result = patchErrors(
    [[127, 128, 129]],
    [[[126, 128, 129]]],
    [[[128, 130, 132]], [[110, 135, 129]], [[127, 133, 126]]]
  );
  assert.deepEqual(result.rows[0], {
    source: [127, 128, 129],
    still: [126, 128, 129],
    hdmi: [127, 133, 129],
    sourceToStill: 1,
    stillToHdmi: 5,
    sourceToHdmi: 5,
    variation: 17,
  });
  assert.equal(result.meanStillError, 1);
  assert.equal(result.meanHdmiDelta, 5);
  assert.throws(() => patchErrors([[1, 2, 3]], [], [[[1, 2, 3]]]), /empty/);
});

test('a low-contrast line and a reversed ramp cannot count as intact detail', () => {
  const ramp = Array.from({ length: 256 }, (_, i) => i);
  const patterns = [
    [0, 255, 0, 255],
    [112, 118, 110, 122],
  ];
  const measured = rampAndEdges(ramp.with(5, 2), patterns);
  assert.equal(measured.ramp.distinct, 255);
  assert.equal(measured.ramp.reversals, 1);
  assert.equal(measured.ramp.maxError, 3);
  assert.deepEqual(measured.crossings, [2, 0]);
});

test('compressed dimensions cannot establish uncompressed transport or sustained rate', () => {
  const size = { width: 1920, height: 1080 };
  const info = usbModes({
    linkBitsPerSecond: 480000000,
    entries: [
      { ...size, pixel: 'MJPG', bitsPerPixel: 0, intervals: [166666, 333333] },
      { ...size, pixel: 'YUY2', bitsPerPixel: 16, intervals: [1000000, 2000000] },
    ],
  });
  assert.deepEqual(info.advertised[0].fps, [60, 30]);
  assert.deepEqual(info.advertised[1].fps, [10, 5]);
  assert.equal(info.yuy2Fhd60BitsPerSecond, 1990656000);
  assert.equal(info.fitsLink, false);
  assert.throws(
    () => usbModes({ linkBitsPerSecond: 480000000, entries: [{ ...size, pixel: 'MJPG', intervals: [0] }] }),
    /interval/
  );
});

test('screenshot requests straddling the recording count as concurrent', () => {
  const run = {
    ready: 100,
    stopped: 200,
    shots: [
      { ms: 0, until: 100 },
      { ms: 90, until: 110 },
      { ms: 120, until: 132 },
      { ms: 185, until: 220 },
      { ms: 200, until: 240 },
    ],
  };
  assert.equal(concurrentStills(run), 3);
  assert.throws(() => concurrentStills({ ...run, ready: undefined }), /timing/);
  assert.throws(() => concurrentStills({ ...run, shots: [{ ms: 100 }] }), /timing/);
});

const kit = process.env.ROKU_SIGNAL_REFERENCE;

test('the January Ultra recordings reproduce the published capture limits', { skip: !kit }, () => {
  const args = [
    join(import.meta.dirname, 'gallery-signal.mjs'),
    '--usb',
    join(kit, 'uvc.json'),
    kit,
    ...[1, 2, 3].map(i => join(kit, 'trial-' + i)),
  ];
  const { usb, runs } = JSON.parse(execFileSync(process.execPath, args, { timeout: 60_000 }));
  assert.equal(usb.linkBitsPerSecond, 480000000);
  assert.equal(usb.advertised.length, 22);
  assert.deepEqual(
    runs.map(r => r.videoSha),
    [
      '28106de991e54fb2fc84c45251b17aa662852243ea0b1719572a4ed2809ee1b6',
      'c970cb05f75dc08dc347dc8acb9971245376813de6986b19da06cd250d8a9744',
      '9a3de7e28b99608ba9d13444e5b40bce72fc5edc4cfdd847ca4d6812792a7de2',
    ]
  );
  assert.deepEqual(
    runs.map(({ timing: t, concurrentStills }) => [
      concurrentStills,
      t.frames,
      t.distinct,
      t.repeats,
      t.changesPerSecond,
      t.longestHold.frames,
      t.p95StepMs,
      t.maxStepMs,
    ]),
    [
      [5, 382, 295, 87, 11.57, 8, 134, 900],
      [0, 364, 265, 99, 10.91, 12, 166, 984],
      [0, 362, 158, 204, 6.52, 43, 232, 2336],
    ]
  );
  assert.deepEqual(runs[0].matches[3], { shot: 3, clock: 17706, frame: 208, deltaMs: 0 });
  for (const { timing, colors, detail, stream, stillSampling } of runs) {
    assert.equal(stream.r_frame_rate, '15/1');
    assert.equal(stream.color_range, 'pc');
    assert.ok(stillSampling.every(s => s === '4:2:0'));
    assert.equal(timing.missingSlots, 0);
    assert.equal(colors.rows.length, 36);
    assert.deepEqual(
      [colors.meanStillError, colors.maxStillError, colors.meanHdmiDelta, colors.maxHdmiDelta],
      [0.22, 1, 16.94, 82]
    );
    assert.deepEqual(detail.native.crossings, [120, 60, 40, 30, 20, 10]);
    assert.deepEqual(detail.recorded.crossings, [1, 60, 40, 30, 20, 10]);
    assert.deepEqual(detail.recorded.ramp.references, [4, 145, 255]);
    assert.equal(detail.matrix.bt601.sameAsTagged, true);
    assert.equal(detail.matrix.bt709.sameAsTagged, false);
  }
});
