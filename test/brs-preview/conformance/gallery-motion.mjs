import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { tolerances } from './gallery.mjs';
import { inkBounds } from './gallery-pixels.mjs';

// Use native pixels for corner, text and spinner tracking. The other clips
// use a 320x180 activity trace for finding transitions, never for a pixel pass.
const paths = new Set(['AnimationV2DExample', 'AnimationParallelExample', 'AnimationSequentialExample']);
const ms = (frame, fps) => Math.round((frame * 1000) / fps);

function corners(pixels, width, height) {
  const blue = [new Uint16Array(width), new Uint16Array(height)];
  const green = [new Uint16Array(width), new Uint16Array(height)];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 3) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      const point = b > 165 && r < 77 && g < 74 ? blue : g > 165 && r < 119 && b < 87 ? green : undefined;
      if (point) {
        point[0][x]++;
        point[1][y]++;
      }
    }
  }
  // A bright isolated JPEG artefact must not move an edge. The green
  // rectangle can be almost fully occluded at the blue rectangle's origin.
  return [blue, green].map(([cols, rows], i) => {
    const visible = count => count >= (i ? 4 : 48);
    const x = cols.findIndex(visible),
      y = rows.findIndex(visible);
    return x < 0 || y < 0 ? [] : [x + 160, y + 180];
  });
}

function changed(a, b) {
  let count = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (
      Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) >
      tolerances.maxChannelDelta
    )
      count++;
  }
  return count;
}

const nativeAreas = {
  EventObserverExample: [100, 320, 1080, 80],
  BusySpinnerExample: [544, 264, 224, 224],
  SimpleBusySpinner: [544, 264, 224, 224],
  SimpleTask: [520, 340, 224, 60],
};

function decode(folder, run, area, track) {
  const { video } = run;
  const [left, top, width, height] = area ?? [0, 0, 320, 180];
  if (area) assert.ok(video.width === 1280 && video.height === 720, 'Native tracking requires HD');
  const filter = area ? 'crop=' + [width, height, left, top].join(':') : 'scale=320:180:flags=area';
  const stride = width * height * 3;
  return decodeFrames(
    join(folder, video.file),
    { filter, stride, count: video.frames },
    track ? frame => corners(frame, width, height) : undefined
  );
}

// A sampler consumes a borrowed RGB frame synchronously. Without one the
// caller owns every buffer, as required for pairwise change detection.
export async function decodeFrames(file, { filter, stride, count }, sample) {
  // Set an explicit bound for local media and let ffmpeg read only that file.
  const child = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-threads',
      '1',
      '-protocol_whitelist',
      'file',
      '-i',
      file,
      '-an',
      '-filter_threads',
      '1',
      '-vf',
      filter,
      '-pix_fmt',
      'rgb24',
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      '-',
    ],
    { timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] }
  );
  const closed = once(child, 'close');
  let code;
  const frames = [];
  let frame = Buffer.allocUnsafe(stride),
    offset = 0;
  try {
    for await (const chunk of child.stdout) {
      for (let pos = 0; pos < chunk.length;) {
        const size = chunk.copy(frame, offset, pos);
        offset += size;
        pos += size;
        if (offset !== stride) continue;
        frames.push(sample ? sample(frame) : frame);
        assert.ok(frames.length <= count, 'Unexpected video frame');
        if (!sample) frame = Buffer.allocUnsafe(stride);
        offset = 0;
      }
    }
  } finally {
    if (child.exitCode === null && !child.stdout.readableEnded) child.kill();
    [code] = await closed;
  }
  assert.equal(code, 0, 'Video decode failed');
  assert.equal(offset, 0, 'Truncated video frame');
  assert.equal(frames.length, count, 'Incomplete clip');
  return frames;
}

export function trackPath(points, fps, sequential) {
  // Align once, on the first rising crossing of x=280. Keep a single clock
  // through all legs, including the long hold in the sequential example.
  const starts = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1][0][0] < 280 && points[i][0][0] >= 280) starts.push(i);
  }
  const legMs = sequential ? 3000 : 2500;
  const count = sequential ? 16 : 8;
  const samples = starts.length
    ? Array.from({ length: count + 1 }, (_, i) => {
        const at = (i * legMs) / 4;
        return { at, points: points[starts[0] + Math.round((at * fps) / 1000)] };
      })
    : [];
  return {
    anchorMs: starts.length ? ms(starts[0], fps) : undefined,
    periodMs: starts.length > 1 ? ms(starts[1] - starts[0], fps) : undefined,
    samples,
  };
}

function pixelActivity(frames, fps, commands, startMs) {
  const changes = frames.map((frame, i) => (i ? changed(frame, frames[i - 1]) : 0));
  const pulses = [];
  for (let i = 1; i < changes.length; i++) {
    // At least 12 active pixels avoids most HDMI compression noise.
    if (changes[i] < 12 || ms(i, fps) < 1200) continue;
    const at = ms(i, fps);
    let group = pulses.at(-1);
    if (!group || at - group.end > 145) {
      group = { start: at, end: at, count: 0, peak: 0 };
      pulses.push(group);
    }
    group.end = at;
    group.count++;
    group.peak = Math.max(group.peak, changes[i]);
  }
  if (!commands.length) return { pulses };
  // Bracket a key with its surrounding settled states. Count the frames
  // genuinely between them, including jumps where there is no intermediate.
  const transitions = commands.map(({ key, index, sent }) => {
    const expected = sent - startMs;
    const window = pulses.filter(p => p.start >= expected - 550 && p.start < expected + 950);
    const pulse = window.sort((a, b) => b.peak - a.peak)[0];
    if (!pulse) return { index, key };
    const first = Math.round((pulse.start * fps) / 1000),
      last = Math.round((pulse.end * fps) / 1000);
    const before = frames[first - 1],
      after = frames[last];
    const distance = changed(before, after);
    const intermediate = [];
    for (let i = first; i < last; i++) {
      if (changed(before, frames[i]) > distance * 0.05 && changed(after, frames[i]) > distance * 0.05)
        intermediate.push(i);
    }
    // Save an activity window for sampling both sides on one clock.
    const offsets = [];
    for (let i = Math.max(0, first - Math.round(fps * 0.35)); i <= Math.min(frames.length - 1, first + fps); i++) {
      offsets.push([ms(i, fps), changed(before, frames[i])]);
    }
    return {
      index,
      key,
      at: pulse.start,
      span: pulse.end - pulse.start,
      distance,
      intermediate: intermediate.length,
      offsets,
    };
  });
  return { pulses, transitions };
}

// These channels sweep a color or an opacity. A small interior patch gives
// a periodic signal even when adjacent frames differ by fewer than 24 levels.
// HDMI color conversion prevents using these levels for a still-image pass.
const ramps = {
  AnimationColorExample: [160, 90, 2, 5000],
  AnimationFloatExample: [159, 90, 2, 5000],
  RectangleAnimation: [160, 162, 2, 10000],
  PosterAnimation: [255, 164, 0, 10000],
};

export const rampCycleVersion = 1;
export const isRamp = id => Object.hasOwn(ramps, id);
const rampStart = fps => Math.ceil(1.25 * fps);

function ramp(frames, fps, [x, y, channel, cycle]) {
  const values = frames.map(pixels => {
    let sum = 0;
    for (let a = y - 1; a <= y + 1; a++)
      for (let b = x - 1; b <= x + 1; b++) sum += pixels[(a * 320 + b) * 3 + channel];
    return Math.round(sum / 9);
  });
  return trackRamp(values, fps, cycle);
}

export function trackRamp(values, fps, cycle) {
  const first = rampStart(fps);
  const settled = values.slice(first);
  const min = Math.min(...settled),
    max = Math.max(...settled);
  const crossings = { rising: [], falling: [] };
  if (max - min >= 20) {
    const threshold = (min + max) / 2;
    for (let i = first + 1; i < values.length; i++) {
      if (values[i - 1] < threshold && values[i] >= threshold) crossings.rising.push(i);
      if (values[i - 1] > threshold && values[i] <= threshold) crossings.falling.push(i);
    }
  }
  return { cycle, fps, crossings, values, min, max };
}

// Require two consecutive levels at least two steps beyond the midpoint on
// each side. Date the transition at its actual crossing, not its confirmation.
// A return to the original side cancels a candidate. Confirmed edges alternate.
function confirmRamp({ values, fps, min, max }) {
  const confirmed = { rising: [], falling: [] };
  if (max - min < 20) return confirmed;
  const midpoint = (min + max) / 2;
  let side = 0;
  let crossing;
  let previous = 0;
  for (let i = rampStart(fps); i < values.length; i++) {
    const delta = values[i] - midpoint;
    if (side * delta > 0) crossing = undefined;
    else crossing ??= i;
    const current = Math.abs(delta) >= 2 ? Math.sign(delta) : 0;
    if (current && current === previous && current !== side) {
      if (side) confirmed[current > 0 ? 'rising' : 'falling'].push(crossing);
      side = current;
      crossing = undefined;
    }
    previous = current;
  }
  return confirmed;
}

function compareRamp(a, b, rampCycles) {
  const edges = [a, b].map(q => (rampCycles ? confirmRamp(q) : q.crossings));
  const common = ['rising', 'falling'].find(key => edges.every(pair => pair[key].length >= 2));
  // A brief reversal can cross the midpoint twice. The first candidate
  // must also visit both outer quarters of the observed range. Never
  // search for a later pair that fits the declared duration better.
  const complete = (q, i) => {
    const [first, next] = edges[i][common];
    const levels = q.values.slice(first, next);
    const quarter = (q.max - q.min) / 4;
    return Math.min(...levels) <= q.min + quarter && Math.max(...levels) >= q.max - quarter;
  };
  const direction = common && (!rampCycles || [a, b].every(complete)) ? common : undefined;
  const profile = (q, confirmed) => {
    const [first, next] = confirmed[direction] ?? [];
    const points = [];
    if (direction)
      for (let i = 0; i <= 8; i++) {
        const at = (i * q.cycle) / 8;
        points.push({ at, level: q.values[first + Math.round((at * q.fps) / 1000)] });
      }
    const periodMs = direction ? ms(next - first, q.fps) : undefined;
    const trace = rampCycles ? { ...q, confirmed } : { min: q.min, max: q.max };
    return { direction, ...trace, periodMs, points };
  };
  return {
    ...(rampCycles && { rampCycleVersion }),
    device: profile(a, edges[0]),
    simulator: profile(b, edges[1]),
  };
}

function trackInk(frames, fps, [, , width, height], label) {
  const trace = frames.map(
    data => inkBounds(data, width, [0, 0, width, height], (r, g, b) => Math.min(r, g, b) >= 170).bounds
  );
  const first = Math.ceil(1.2 * fps);
  if (!label) {
    // The lit arc rotates. Its envelope over the whole clip avoids treating
    // a different initial phase as a size or alignment error.
    const visible = trace.slice(first).filter(Boolean);
    if (!visible.length) return {};
    const envelope = [Math.min, Math.min, Math.max, Math.max].map((fn, i) => fn(...visible.map(b => b[i])));
    return { envelope, visible: visible.length };
  }
  // The observer swaps long and short strings near each reversal. Use the
  // first long-to-short edge once and retain the original 10 s clock.
  const wide = b => b && b[2] - b[0] > 160;
  const edges = [];
  for (let i = first + 1; i < trace.length; i++) {
    if (trace[i - 1] && trace[i] && wide(trace[i - 1]) !== wide(trace[i])) edges.push(i);
  }
  const start = edges.find(i => !wide(trace[i]));
  const samples =
    start === undefined
      ? []
      : Array.from({ length: 9 }, (_, i) => {
          const at = i * 1250;
          const left = trace[start + Math.round((at * fps) / 1000)]?.[0];
          return { at, points: left === undefined ? undefined : [[left]] };
        });
  return { edgesMs: edges.map(i => ms(i, fps)), samples };
}

export async function measureClip(folder, run) {
  const { video, id } = run;
  if (!video) return;
  assert.ok(
    video.fps >= tolerances.minVideoFps && video.frames >= 2 && video.frames <= 720,
    'Insufficient or excessive recording'
  );
  assert.ok(
    Math.abs(ms(video.frames, video.fps) - video.durationMs) <= tolerances.maxTimingDeltaMs,
    'Inconsistent recording length'
  );
  const track = paths.has(id);
  const area = track ? [160, 180, 960, 360] : nativeAreas[id];
  const frames = await decode(folder, run, area, track);
  if (track) return trackPath(frames, video.fps, id === 'AnimationSequentialExample');
  if (area && id !== 'SimpleTask') return trackInk(frames, video.fps, area, id === 'EventObserverExample');
  if (ramps[id]) return ramp(frames, video.fps, ramps[id]);
  const startMs = run.target === 'device' ? run.recordStopMs - video.durationMs : 0;
  return pixelActivity(frames, video.fps, run.commands, startMs);
}

export function compareMotion(device, simulator, { rampCycles = true } = {}) {
  if (!device || !simulator) return;
  if (device.crossings) return compareRamp(device, simulator, rampCycles);
  if (device.samples) {
    const offsets = device.samples.map(({ at, points }, i) => {
      const other = simulator.samples[i]?.points;
      if (!points || !other) return { at };
      return {
        at,
        device: points,
        simulator: other,
        delta: points.map((xy, k) =>
          xy.map((v, j) => (other[k][j] === undefined ? undefined : Math.abs(v - other[k][j])))
        ),
      };
    });
    const deltas = offsets.flatMap(row => row.delta?.flat() ?? []).filter(Number.isFinite);
    return { device, simulator, offsets, maxPx: deltas.length ? Math.max(...deltas) : undefined };
  }
  if (!device.transitions) return { device, simulator };
  const first = device.transitions.findIndex((t, i) => t.distance >= 100 && simulator.transitions[i].distance >= 100);
  const anchor = first === -1 ? 0 : simulator.transitions[first].at - device.transitions[first].at;
  const shifted = device.transitions.map((r, i) => {
    const s = simulator.transitions[i];
    if (first === -1 || r.at === undefined || s.at === undefined) return { index: r.index };
    const startDeltaMs = s.at - r.at - anchor;
    const quarters = [0.25, 0.5, 0.75].map(fraction => {
      const at = r.at + fraction * r.span;
      const nearest = (list, time) =>
        list.reduce((best, point) => (Math.abs(point[0] - time) < Math.abs(best[0] - time) ? point : best));
      const value = (side, time) => {
        const [actual, count] = nearest(side.offsets, time);
        return Math.abs(actual - time) <= 1000 / tolerances.minVideoFps ? count : undefined;
      };
      return { at, device: value(r, at), simulator: value(s, at + anchor) };
    });
    return { index: r.index, startDeltaMs, endDeltaMs: startDeltaMs + s.span - r.span, quarters };
  });
  const summary = ({ pulses, transitions }) => ({
    pulses,
    transitions: transitions.map(({ offsets, ...record }) => record),
  });
  return {
    device: summary(device),
    simulator: summary(simulator),
    anchorIndex: device.transitions[first]?.index,
    shifted,
  };
}
