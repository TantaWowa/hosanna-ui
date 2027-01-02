// Read-only diagnostics for the two HD rectangle journeys. No observations
// from this report feed the gallery scorer or replace any of its masks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { gallery, isBlankFrame, tolerances } from './gallery.mjs';
import { digest, dimensions } from './gallery-capture.mjs';
import { compareStill, decodeStill, pixelDelta } from './gallery-pixels.mjs';
import { cases, directory, readCapture } from './gallery-replay.mjs';
import { validateRun } from './gallery-score.mjs';

const ids = ['ZORectanglesExample', 'PCRectanglesInheritExample'];
const { width, height } = dimensions('hd');
const offset = (x, y) => (y * width + x) * 3;
const colors = [
  [235, 16, 16],
  [16, 235, 16],
  [16, 16, 235],
];
const encoding = { quality: 75, chromaSubsampling: '4:2:0' };

async function encode(rgb) {
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .jpeg(encoding)
    .toBuffer();
}

// Compare the actual quantization segments up to the first scan. A match
// says nothing about the encoder implementation or its quality dial.
export function tableDigest(jpeg) {
  assert.equal(jpeg.readUInt16BE(0), 0xffd8);
  const tables = [];
  for (let i = 2; i + 4 <= jpeg.length;) {
    const marker = jpeg.readUInt16BE(i);
    if (marker === 0xffda && tables.length) return digest(Buffer.concat(tables));
    const length = jpeg.readUInt16BE(i + 2);
    assert.ok(length >= 2 && i + 2 + length <= jpeg.length, 'Invalid JPEG segment');
    if (marker === 0xffdb) tables.push(jpeg.subarray(i + 4, i + 2 + length));
    i += 2 + length;
  }
  throw Error('Missing JPEG tables or scan');
}

// Distance to finite perimeter segments, including edges inside another
// mask. Count each changed pixel once per original foreground region.
function nearEdge(x, y, rects) {
  return rects.some(([left, top, w, h]) => {
    const right = left + w - 1,
      bottom = top + h - 1;
    return (
      x >= left - 2 &&
      x <= right + 2 &&
      y >= top - 2 &&
      y <= bottom + 2 &&
      Math.min(x - left, right - x, y - top, bottom - y) <= 2
    );
  });
}

export function differences(a, b, rects) {
  return rects.map(rect => {
    const strict = pixelDelta(a, b, width, rect);
    const [left, top, w, h] = rect;
    let near = 0;
    for (let y = top; y < top + h; y++) {
      for (let x = left; x < left + w; x++) {
        const i = offset(x, y);
        const delta = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (delta > tolerances.maxChannelDelta && nearEdge(x, y, rects)) near++;
      }
    }
    return { ...strict, near, other: strict.changed - near };
  });
}

// Interior patches cover the five distinct layer combinations. Project the
// measured RGB onto the nominal underlay-to-ink vector. This is an apparent
// opacity estimate, not a read of a SceneGraph node or a compositing rule.
const patches = [
  ['red', 208, 208, [0]],
  ['greenOnRed', 288, 232, [0, 1]],
  ['green', 288, 296, [1]],
  ['blueOnGreen', 528, 312, [1, 2]],
  ['blue', 704, 400, [2]],
];

function patch(rgb, background, x, y, layers, alpha) {
  const top = layers.at(-1),
    sum = [0, 0, 0];
  let dot = 0,
    norm = 0;
  for (let v = y; v < y + 16; v++) {
    for (let u = x; u < x + 16; u++) {
      for (let c = 0; c < 3; c++) {
        const i = offset(u, v) + c;
        const low = layers[0];
        const base = low === top ? background[i] : background[i] * (1 - alpha[low]) + colors[low][c] * alpha[low];
        const step = colors[top][c] - base;
        sum[c] += rgb[i];
        dot += (rgb[i] - base) * step;
        norm += step * step;
      }
    }
  }
  return { meanRgb: sum.map(n => n / 256), apparentAlpha: dot / norm };
}

// Compare visible foreground with the packaged background. The nearest
// color is only a diagnostic classifier, especially for translucent blue.
// Keep spill and missing pixels separate even if the areas happen to tie.
function footprint(rgb, background, rects, alpha) {
  let expected = 0,
    missing = 0,
    spill = 0;
  function closerToInk(i, layers) {
    let difference = 0;
    for (let c = 0; c < 3; c++) {
      const bg = background[i + c],
        value = rgb[i + c];
      let ink = bg;
      for (const layer of layers) ink += (colors[layer][c] - ink) * alpha[layer];
      difference += (value - bg) ** 2 - (value - ink) ** 2;
    }
    return difference > 0;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = offset(x, y);
      const inside = rects.some(([l, t, w, h]) => x >= l && x < l + w && y >= t && y < t + h);
      const visible = patches.some(([, , , layers]) => closerToInk(i, layers));
      if (inside) expected++;
      if (inside && !visible) missing++;
      if (!inside && visible) spill++;
    }
  }

  // Every scan crosses an exposed side. Require one transition in a
  // +/-12 px search and a majority of 11 parallel lines at each position.
  function edge(layer, vertical, at, across, entering) {
    let previous;
    const transitions = [];
    for (let k = at - 12; k <= at + 12; k++) {
      let count = 0;
      for (let s = across - 5; s <= across + 5; s++) {
        if (closerToInk(vertical ? offset(k, s) : offset(s, k), [layer])) count++;
      }
      const current = count >= 6;
      if (previous !== undefined && previous !== current) transitions.push({ k, current });
      previous = current;
    }
    return transitions.length === 1 && transitions[0].current === entering ? transitions[0].k : 'unmeasured';
  }
  const scans = [
    [210, 220, 220],
    [265, 440, 315],
    [410, 800, 800],
  ];
  const edges = rects.map(([x, y, w, h], i) => {
    const [row, colTop, colBottom] = scans[i];
    return [
      edge(i, true, x, row, true),
      edge(i, false, y, colTop, true),
      edge(i, true, x + w, row, false),
      edge(i, false, y + h, colBottom, false),
    ];
  });
  return { expected, observed: expected - missing + spill, missing, spill, edges };
}

export function inspect(rgb, background, rects, nested) {
  const alpha = nested ? [1, 0.5, 0.125] : [1, 1, 1];
  return {
    ...footprint(rgb, background, rects, alpha),
    patches: Object.fromEntries(
      patches.map(([name, x, y, layers]) => [name, patch(rgb, background, x, y, layers, alpha)])
    ),
  };
}

// Change copies of the opaque Edge frame only. Measure each defect against
// the untouched image, then compare the two independently encoded frames.
// This isolates sensitivity without confounding existing device mismatches.
export async function defects(rgb, encoded, background, rects) {
  const out = {};
  for (const kind of ['right1', 'clip1', 'redAboveGreen', 'tint18', 'tint48']) {
    const copy = Buffer.from(rgb);
    if (kind === 'right1') {
      for (let y = 0; y < height; y++) copy.copyWithin(offset(1, y), offset(0, y), offset(width - 1, y));
    } else if (kind === 'clip1') {
      const [x, y, w, h] = rects[2];
      for (let v = y; v < y + h; v++) {
        const i = offset(x + w - 1, v);
        background.copy(copy, i, i, i + 3);
      }
    } else if (kind === 'redAboveGreen') {
      const [x, y, w, h] = rects[0];
      const [l, t] = rects[1];
      for (let v = t; v < y + h; v++) copy.fill(Buffer.from(colors[0]), offset(l, v), offset(x + w, v));
    } else {
      const [x, y, w, h] = rects[2];
      for (let v = y; v < y + h; v++) {
        for (let u = x; u < x + w; u++) {
          const i = offset(u, v);
          copy[i] = Math.min(255, copy[i] + (kind === 'tint18' ? 18 : 48));
        }
      }
    }
    const roundTrip = await decodeStill(await encode(copy), width, height);
    out[kind] = {
      raw: rects.map(rect => pixelDelta(rgb, copy, width, rect).changed),
      encoded: rects.map(rect => pixelDelta(encoded, roundTrip, width, rect).changed),
    };
  }
  return out;
}

async function load(out, item, head) {
  const run = readCapture(out, item);
  assert.equal(run?.status, 'captured', 'Need a complete original capture for ' + directory(item));
  validateRun(run, head);
  const frames = [];
  for (const frame of run.frames) {
    const image = readFileSync(join(out, directory(item), frame.file));
    assert.equal(digest(image), frame.sha);
    assert.equal(await isBlankFrame(image), false, 'Blank checkpoint');
    const { format, chromaSubsampling } = await sharp(image).metadata();
    assert.equal(format, item.target === 'device' ? 'jpeg' : 'png');
    const tables = format === 'jpeg' ? tableDigest(image) : undefined;
    frames.push({ sha: frame.sha, format, chromaSubsampling, tables, rgb: await decodeStill(image, width, height) });
  }
  const { model, os, browser, engineVersion, sceneGraphVersion, displayResolution, sceneResolution, capturedAt } = run;
  const source = {
    head: run.head,
    model,
    os,
    browser,
    engineVersion,
    sceneGraphVersion,
    displayResolution,
    sceneResolution,
    capturedAt,
    repeated: frames[0].sha === frames[1].sha,
    frames: frames.map(({ rgb, ...frame }) => frame),
  };
  return { source, frames };
}

export async function diagnose({ out, packages, head }) {
  const samples = [];
  for (const item of cases(ids)) {
    const zip = readFileSync(join(packages, item.id + '.zip'));
    assert.equal(digest(zip), item.sha, 'Changed original ZIP');
    const background = await decodeStill(unzipSync(zip)['images/rsgde_bg_hd.jpg'], width, height);
    const runs = {};
    for (const target of ['device', 'hosanna', 'engine']) runs[target] = await load(out, { ...item, target }, head);
    const nested = item.id === 'PCRectanglesInheritExample';
    const checkpoints = [];
    for (const { index, atMs } of item.checkpoints) {
      const device = runs.device.frames[index];
      const pair = {};
      for (const target of ['hosanna', 'engine']) {
        const { rgb } = runs[target].frames[index];
        const { regions } = compareStill(item, width, height, device.rgb, rgb);
        const rects = regions.map(r => r.rect);
        const jpeg = await encode(rgb);
        const encoded = await decodeStill(jpeg, width, height);
        const matchingTablesAndSampling =
          device.tables === tableDigest(jpeg) && device.chromaSubsampling === encoding.chromaSubsampling;
        const result = {
          matchingTablesAndSampling,
          strict: differences(device.rgb, rgb, rects),
          sameFrame: differences(rgb, encoded, rects),
          residual: differences(device.rgb, encoded, rects),
          scene: inspect(rgb, background, rects, nested),
        };
        if (!nested && index === 0) result.defects = await defects(rgb, encoded, background, rects);
        pair[target] = result;
      }
      const rects = pair.hosanna.strict.map(r => r.rect);
      checkpoints.push({ index, atMs, device: inspect(device.rgb, background, rects, nested), ...pair });
    }
    const sources = Object.fromEntries(Object.entries(runs).map(([key, run]) => [key, run.source]));
    samples.push({ id: item.id, sha: item.sha, revision: item.revision, sources, checkpoints });
  }
  return { gallerySize: gallery.length, encoding, sharp: sharp.versions.sharp, samples };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { out: { type: 'string' }, packages: { type: 'string' }, head: { type: 'string' } },
  });
  assert.ok(values.out && values.packages && values.head, 'Expected --out DIR --packages DIR --head SHA');
  console.log(JSON.stringify(await diagnose(values), undefined, 2));
}
