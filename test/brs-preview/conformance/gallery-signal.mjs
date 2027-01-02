// Read a private, offline signal-chart capture. No device access or gallery scoring.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { digest } from './gallery-capture.mjs';
import { decodeFrames } from './gallery-motion.mjs';
import { externalDirectory } from './probes.mjs';

const round = x => Math.round(x * 100) / 100;
const mean = xs => round(xs.reduce((a, b) => a + b, 0) / xs.length);
const quantile = (xs, q) => xs.toSorted((a, b) => a - b)[Math.ceil(q * xs.length) - 1];
const peak = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

export function usbModes({ linkBitsPerSecond, entries }) {
  assert.ok(
    Number.isSafeInteger(linkBitsPerSecond) && linkBitsPerSecond > 0 && entries.length,
    'Missing USB inventory'
  );
  const advertised = entries.map(({ width, height, pixel, bitsPerPixel, intervals }) => {
    assert.ok(intervals.length && intervals.every(i => Number.isInteger(i) && i > 0), 'Invalid UVC frame interval');
    assert.ok(['MJPG', 'YUY2'].includes(pixel), 'Unreviewed transport');
    assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0, 'Invalid dimensions');
    if (pixel === 'YUY2') assert.equal(bitsPerPixel, 16, 'Unexpected YUY2 depth');
    return { width, height, pixel, fps: intervals.map(i => round(10_000_000 / i)) };
  });
  const yuy2Fhd60BitsPerSecond = 1920 * 1080 * 60 * 16;
  return {
    linkBitsPerSecond,
    advertised,
    yuy2Fhd60BitsPerSecond,
    fitsLink: yuy2Fhd60BitsPerSecond <= linkBitsPerSecond,
  };
}

// First cell is the white pilot. The other 15 hold a little-endian counter.
// Refuse a mixed frame instead of bridging the gap with an inferred reading.
export function clockValue(values) {
  assert.ok(values.length === 16 && values[0] > 190 && values.every(v => v < 60 || v > 190), 'Unreadable chart clock');
  return values.slice(1).reduce((time, v, i) => time + (v > 190 ? 2 << i : 0), 0);
}

export function cadence(pts, clocks, fps) {
  assert.ok(pts.length >= 2 && pts.length === clocks.length, 'Frame count mismatch');
  assert.ok(Number.isFinite(fps) && fps > 0, 'Invalid nominal frame rate');
  const period = 1000 / fps;
  const steps = [];
  let start = 0,
    missingSlots = 0,
    longestHold = { ms: 0 };
  for (let i = 1; i <= pts.length; i++) {
    if (i < pts.length) {
      const dt = pts[i] - pts[i - 1];
      assert.ok(Number.isFinite(dt) && dt > 0, 'Non-increasing file timestamps');
      missingSlots += Math.max(0, Math.round(dt / period) - 1);
      const step = clocks[i] - clocks[i - 1];
      assert.ok(step >= 0, 'Chart clock reversed or wrapped');
      if (!step) continue;
      steps.push(step);
    }
    // Every PTS owns its display interval. Only the last has no next PTS.
    const end = pts[i] ?? pts.at(-1) + period;
    const ms = end - pts[start];
    if (ms > longestHold.ms) longestHold = { startMs: round(pts[start]), frames: i - start, ms };
    start = i;
  }
  const span = pts.at(-1) - pts[0];
  return {
    frames: pts.length,
    distinct: steps.length + 1,
    repeats: pts.length - steps.length - 1,
    spanMs: round(span),
    changesPerSecond: round((1000 * steps.length) / span),
    missingSlots,
    longestHold: { ...longestHold, ms: round(longestHold.ms) },
    clockSpanMs: clocks.at(-1) - clocks[0],
    p95StepMs: quantile(steps, 0.95),
    maxStepMs: quantile(steps, 1),
  };
}

export function patchErrors(reference, screenshots, frames) {
  assert.ok(reference.length && screenshots.length && frames.length, 'Cannot compare empty samples');
  const rows = reference.map((source, i) => {
    const median = samples =>
      [0, 1, 2].map(c =>
        quantile(
          samples.map(s => s[i][c]),
          0.5
        )
      );
    const still = median(screenshots),
      hdmi = median(frames);
    return {
      source,
      still,
      hdmi,
      sourceToStill: peak(source, still),
      stillToHdmi: peak(still, hdmi),
      sourceToHdmi: peak(source, hdmi),
      variation: Math.max(...frames.map(sample => peak(sample[i], hdmi))),
    };
  });
  return {
    rows,
    meanStillError: mean(rows.map(r => r.sourceToStill)),
    meanHdmiDelta: mean(rows.map(r => r.stillToHdmi)),
    maxStillError: Math.max(...rows.map(r => r.sourceToStill)),
    maxHdmiDelta: Math.max(...rows.map(r => r.stillToHdmi)),
  };
}

export function rampAndEdges(levels, stripes) {
  return {
    ramp: {
      references: [levels[0], levels[128], levels[255]],
      distinct: new Set(levels).size,
      reversals: levels.filter((v, i) => v < levels[i - 1]).length,
      maxError: Math.max(...levels.map((v, i) => Math.abs(i - v))),
    },
    crossings: stripes.map(row => row.filter((v, i) => row[i - 1] < 128 && v >= 128).length),
  };
}

// Sample the central 36 x 30 scene pixels, far from JPEG and scaling boundaries.
function readFrame(data, w, h, { patches, bits }) {
  const center = ([x, y, width, height]) => {
    const left = Math.round(((x + width / 2 - 18) * w) / 1920),
      right = Math.round(((x + width / 2 + 18) * w) / 1920);
    const top = Math.round(((y + height / 2 - 15) * h) / 1080),
      bottom = Math.round(((y + height / 2 + 15) * h) / 1080);
    const totals = [0, 0, 0];
    for (let j = top; j < bottom; j++)
      for (let i = left; i < right; i++) {
        const pos = 3 * (j * w + i);
        for (let c = 0; c < 3; c++) totals[c] += data[pos + c];
      }
    return totals.map(v => Math.round(v / ((bottom - top) * (right - left))));
  };
  const clock = clockValue(bits.map(rect => center(rect)[1]));
  const marker = [];
  for (let x = 0; x < w; x++) if (data[3 * (Math.floor((1000 * h) / 1080) * w + x)] > 120) marker.push(x + 0.5);
  assert.ok(marker.length, 'Missing moving marker');
  const position = (mean(marker) * 1920) / w;
  // A clock tick spans two integral millisecond values. The marker may wrap between them.
  const error = ms => Math.abs(position - (116 + (Math.floor(ms / 3) % 1664)));
  return { clock, markerError: round(Math.min(error(clock), error(clock + 1))), colors: patches.map(center) };
}

// Analyze detail at the actual resolution, without zoom, smoothing or upsampling.
function detail(data, w, h, { patches, ramp }) {
  const rgb = (x, y) => {
    const i = 3 * (Math.floor((x * w) / 1920) + w * Math.floor((y * h) / 1080));
    return [data[i], data[i + 1], data[i + 2]];
  };
  const levels = ramp.map(({ x, y }) => rgb(x + 3, y + 32)[1]);
  const lines = Array.from({ length: 6 }, (_, i) =>
    Array.from({ length: (240 * w) / 1920 }, (_, j) => rgb(102 + 288 * i + ((j + 0.5) * 1920) / w, 604)[1])
  );
  const centers = patches.map(([x, y, width, height]) => rgb(x + width / 2, y + height / 2));
  return { ...rampAndEdges(levels, lines), centers };
}

function local(folder, name) {
  const path = join(folder, name);
  assert.ok(lstatSync(path).isFile(), 'Expected a regular capture file');
  return path;
}

function readChart(folder) {
  const meta = readFileSync(local(folder, 'pattern.json'));
  assert.equal(
    digest(meta),
    '3454cc27bb28cf5db9d9162fb6d3e69e41f8c7b1c1dacc1c456cdd1fe05534de',
    'Unknown chart geometry'
  );
  const { sha, bits, colorBlocks } = JSON.parse(meta);
  assert.equal(digest(readFileSync(local(folder, 'pattern.zip'))), sha, 'Wrong chart package');
  const colors = colorBlocks.filter(b => b.kind === 'patch');
  return {
    sha,
    bits,
    patches: colors.map(({ x, y, width, height }) => [x, y, width, height]),
    ramp: colorBlocks.filter(b => b.kind === 'ramp'),
    source: colors.map(b => [...Buffer.from(b.rgb, 'hex')]),
  };
}

function probe(file) {
  const fields = 'stream=width,height,codec_name,pix_fmt,color_range,color_space,r_frame_rate:frame=pts_time';
  const {
    streams: [stream],
    frames,
  } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-select_streams',
        'v:0',
        '-show_entries',
        fields,
        '-of',
        'json',
        file,
      ],
      { timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }
    )
  );
  const [n, d] = stream.r_frame_rate.split('/').map(Number);
  const fps = n / d;
  const pts = frames.map(f => Number(f.pts_time) * 1000);
  assert.ok(pts.length <= 2000 && pts.at(-1) - pts[0] < 32768, 'Use a short recording before clock wrap');
  assert.ok(['1280x720', '1920x1080'].includes(stream.width + 'x' + stream.height), 'Unmeasured resolution');
  assert.ok(['tv', 'pc'].includes(stream.color_range), 'Unknown capture range');
  return { stream, fps, pts };
}

export function concurrentStills({ ready, stopped, shots }) {
  assert.ok(Number.isFinite(ready) && Number.isFinite(stopped) && ready < stopped, 'Invalid recording timing');
  return shots.filter(({ ms, until }) => {
    assert.ok(Number.isFinite(ms) && Number.isFinite(until) && until >= ms, 'Invalid screenshot timing');
    return ms < stopped && until > ready;
  }).length;
}

async function measure(folder, chart) {
  const run = JSON.parse(readFileSync(local(folder, 'run.json')));
  assert.equal(run.sha, chart.sha, 'Different package');
  assert.match(run.model, /^\d{4}[A-Z]+$/);
  assert.match(run.os, /^\d+(\.\d+)+$/);
  assert.ok(
    run.released === true && run.displayResolution === '1920x1080' && run.shots.length,
    'Missing FHD run or release'
  );
  const overlaps = concurrentStills(run);
  const stills = [];
  for (const [i, shot] of run.shots.entries()) {
    assert.equal(shot.filename, 'shot-' + i + '.jpg', 'Unexpected screenshot path');
    const image = readFileSync(local(folder, shot.filename));
    assert.equal(digest(image), shot.digest, 'Screenshot changed');
    const { width, height, format, chromaSubsampling } = await sharp(image).metadata();
    assert.ok(width === 1920 && height === 1080 && format === 'jpeg', 'Expected a native FHD JPEG');
    const raw = await sharp(image).removeAlpha().toColourspace('srgb').raw().toBuffer();
    stills.push({
      ...readFrame(raw, width, height, chart),
      chromaSubsampling,
      detail: detail(raw, width, height, chart),
    });
  }
  const file = local(folder, 'hdmi.mp4');
  const { stream, pts, fps } = probe(file);
  const filter = 'scale=320:180:out_range=full:flags=area';
  const frames = await decodeFrames(file, { filter, stride: 320 * 180 * 3, count: pts.length }, raw =>
    readFrame(raw, 320, 180, chart)
  );
  const timing = cadence(
    pts,
    frames.map(f => f.clock),
    fps
  );
  const matches = stills.map(({ clock }, shot) => {
    const nearest = frames.reduce(
      (best, f, i) => (Math.abs(f.clock - clock) < Math.abs(frames[best].clock - clock) ? i : best),
      0
    );
    return { shot, clock, frame: nearest, deltaMs: frames[nearest].clock - clock };
  });
  const index = pts.findIndex(ms => ms >= pts[0] + 5000);
  assert.ok(index >= 0, 'Need a five-second detail frame');
  const { width, height } = stream;
  const decode = async options => {
    const filter = 'select=eq(n\\,' + index + '),scale=iw:ih:out_range=full' + options;
    const [data] = await decodeFrames(file, { filter, stride: width * height * 3, count: 1 });
    return data;
  };
  const tagged = await decode('');
  const { centers, ...recorded } = detail(tagged, width, height, chart);
  const { centers: original, ...native } = stills[0].detail;
  const matrix = {};
  for (const mode of ['bt601', 'bt709']) {
    const raw = await decode(':in_color_matrix=' + mode);
    const samples = detail(raw, width, height, chart).centers;
    matrix[mode] = {
      sameAsTagged: raw.equals(tagged),
      meanDelta: mean(samples.map((rgb, i) => peak(rgb, original[i]))),
    };
  }
  return {
    sha: chart.sha,
    videoSha: digest(readFileSync(file)),
    model: run.model,
    os: run.os,
    stream,
    stillSampling: stills.map(s => s.chromaSubsampling),
    concurrentStills: overlaps,
    matches,
    timing,
    markerP95Px: quantile(
      frames.map(f => f.markerError),
      0.95
    ),
    colors: patchErrors(
      chart.source,
      stills.map(s => s.colors),
      frames.map(f => f.colors)
    ),
    detail: { index, native, recorded, taggedMeanDelta: mean(centers.map((rgb, i) => peak(rgb, original[i]))), matrix },
  };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ options: { usb: { type: 'string' } }, allowPositionals: true });
  const [chartDir, ...folders] = positionals;
  assert.ok(folders.length, 'Usage: gallery-signal.mjs [--usb inventory.json] CHART_DIR RUN_DIR ...');
  const chart = readChart(externalDirectory(chartDir));
  const usb = values.usb && usbModes(JSON.parse(readFileSync(values.usb)).lines);
  const runs = [];
  for (const path of folders) runs.push(await measure(externalDirectory(path), chart));
  console.log(JSON.stringify({ usb, runs }, undefined, 2));
}
