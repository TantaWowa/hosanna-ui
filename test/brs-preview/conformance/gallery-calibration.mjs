// Offline only. Predict the capture *from the simulator frame*. Never use
// the reference scene graph, a fitted scale, or a second encoding attempt.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { digest } from './gallery-capture.mjs';
import { decodeStill, pixelDelta } from './gallery-pixels.mjs';

export const encoding = Object.freeze({ quality: 75, chromaSubsampling: '4:2:0' });
export const calibration = Object.freeze({
  version: 'ultra-jpeg-v1',
  device: '4850X',
  os: '16.0.4',
  display: '1920x1080',
  sharp: '0.33.5',
  tables: '13660d69eacf5a054bdf3d88d8aead55e5857f704b6f3d9fa098ca93ecf9c44b',
  encoding,
  tileSize: 8,
  maxTileMean: 2,
});

export function encodeCapture(rgb, width, height) {
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .jpeg(encoding)
    .toBuffer();
}

// Compare the actual quantization segments up to the first scan. A match
// says nothing about the encoder implementation or its quality dial.
export function tableDigest(jpeg) {
  assert.equal(jpeg.readUInt16BE(0), 0xffd8);
  const tables = [];
  for (let i = 2; i + 4 <= jpeg.length; ) {
    const marker = jpeg.readUInt16BE(i);
    if (marker === 0xffda && tables.length) return digest(Buffer.concat(tables));
    const length = jpeg.readUInt16BE(i + 2);
    assert.ok(length >= 2 && i + 2 + length <= jpeg.length, 'Invalid JPEG segment');
    if (marker === 0xffdb) tables.push(jpeg.subarray(i + 4, i + 2 + length));
    i += 2 + length;
  }
  throw Error('Missing JPEG tables or scan');
}

// A one-column clip or a low-contrast tint can evade both strict limits.
// Include partial tiles at the right and bottom. Anchor them at the mask,
// never at a detected edge or the location of a simulator's content.
function worstTile(a, b, width, [x, y, w, h]) {
  let worst = { mean: 0 };
  const step = calibration.tileSize;
  for (let top = y; top < y + h; top += step) {
    const bottom = Math.min(top + step, y + h);
    for (let left = x; left < x + w; left += step) {
      const right = Math.min(left + step, x + w);
      const sums = [0, 0, 0];
      for (let v = top; v < bottom; v++) {
        const end = 3 * (v * width + right);
        for (let i = 3 * (v * width + left); i < end; i += 3) {
          sums[0] += Math.abs(a[i] - b[i]);
          sums[1] += Math.abs(a[i + 1] - b[i + 1]);
          sums[2] += Math.abs(a[i + 2] - b[i + 2]);
        }
      }
      const area = (bottom - top) * (right - left);
      for (let channel = 0; channel < 3; channel++) {
        const mean = sums[channel] / area;
        if (mean > worst.mean) worst = { mean, channel, rect: [left, top, right - left, bottom - top] };
      }
    }
  }
  return worst;
}

export async function predictCapture(deviceJpeg, simulator, width, height) {
  const info = await sharp(deviceJpeg).metadata();
  if (
    info.width !== width ||
    info.height !== height ||
    info.format !== 'jpeg' ||
    info.chromaSubsampling !== encoding.chromaSubsampling ||
    tableDigest(deviceJpeg) !== calibration.tables ||
    sharp.versions.sharp !== calibration.sharp
  )
    return;
  assert.equal(simulator.length, width * height * 3);
  const encoded = await encodeCapture(simulator, width, height);
  if (tableDigest(encoded) !== calibration.tables) return;
  return decodeStill(encoded, width, height);
}

export function measureRegion(device, simulator, predicted, width, rect) {
  const residual = pixelDelta(device, predicted, width, rect);
  const sameFrame = pixelDelta(simulator, predicted, width, rect).changed;
  const tile = worstTile(device, predicted, width, rect);
  return { ...residual, sameFrame, tile, exceeds: residual.over || tile.mean > calibration.maxTileMean };
}

// Approved strata belong to the version, never to a simulator, sample or
// input frame. Reproduce these gates with gallery-calibration-check.mjs.
export const validated = Object.freeze({ hd: false, fhd: true });

export async function calibratedFrame(strict, images, pair, width, height) {
  const { index } = strict;
  try {
    const [device, simulator] = pair;
    if ((await sharp(images[1]).metadata()).format !== 'png') return { index, gap: 'Expected lossless Edge PNG' };
    const predicted = await predictCapture(images[0], simulator, width, height);
    if (!predicted) return { index, gap: 'Unrecognized capture encoding' };
    const whole = pixelDelta(device, predicted, width, strict.whole.rect);
    const regions = strict.regions.map(({ rect }) => measureRegion(device, simulator, predicted, width, rect));
    return { index, whole, regions };
  } catch {
    // A malformed table or an unavailable encoder must not invalidate
    // the original strict measurement, or count as a calibrated pass.
    return { index, gap: 'Capture prediction unavailable' };
  }
}

export function calibrationGap(run, frames) {
  if (!run || !frames.length || frames.length !== run.checkpoints.length) return 'No complete verified checkpoint pair';
  if (run.model !== calibration.device || run.os !== calibration.os || run.displayResolution !== calibration.display)
    return 'Unvalidated device, OS or display';
  if (!Object.hasOwn(validated, run.resolution) || !validated[run.resolution])
    return 'Design resolution failed validation';
  return frames.find(frame => frame.gap)?.gap;
}
