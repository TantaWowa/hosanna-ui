// Offline diagnostic only. Both targets use the same original sRGB bytes
// and foreground masks as the strict score. See gallery-perceptual.md.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { digest } from './gallery-capture.mjs';

export const perceptualMetric = Object.freeze({
  version: 'foreground-v1',
  window: 8,
  stride: 4,
  minMean: 0.985,
  minWindow: 0.75,
});

// Accumulate exact integer luma moments (Y × 256). Multiplying the
// population variance and covariance by (256 × n)² keeps all sums
// integral through the final division, even on nearly uniform patches.
function similarity(a, b, width, x, y, w, h) {
  let sumA = 0,
    sumB = 0,
    squares = 0,
    products = 0,
    red = 0,
    blue = 0;
  for (let row = y; row < y + h; row++) {
    const end = (row * width + x + w) * 3;
    for (let i = (row * width + x) * 3; i < end; i += 3) {
      const u = 77 * a[i] + 150 * a[i + 1] + 29 * a[i + 2];
      const v = 77 * b[i] + 150 * b[i + 1] + 29 * b[i + 2];
      sumA += u;
      sumB += v;
      squares += u * u + v * v;
      products += u * v;
      red += a[i] - b[i];
      blue += a[i + 2] - b[i + 2];
    }
  }
  const n = w * h;
  const c = (15 * 256 * n) ** 2;
  const variance = n * squares - sumA * sumA - sumB * sumB;
  const structure = Math.max(0, (2 * (n * products - sumA * sumB) + c) / (variance + c));
  const luma = (sumA - sumB) / (256 * n);
  const distance = luma ** 2 + ((blue / n - luma) / 1.772) ** 2 + ((red / n - luma) / 1.402) ** 2;
  return (structure * 1600) / (1600 + distance);
}

// Include a window flush with the far edge once, without extending
// beyond the mask or giving a partial strip undue weight.
function origins(start, extent, size) {
  const last = start + extent - size;
  const points = [];
  for (let i = start; i < last; i += perceptualMetric.stride) points.push(i);
  points.push(last);
  return points;
}

export function perceptualRegion(device, simulator, width, rect) {
  const [left, top, w, h] = rect;
  assert.ok(
    Number.isSafeInteger(width) &&
      width > 0 &&
      device instanceof Uint8Array &&
      simulator instanceof Uint8Array &&
      device.length === simulator.length &&
      device.length % (3 * width) === 0 &&
      rect.length === 4 &&
      rect.every(Number.isSafeInteger) &&
      left >= 0 &&
      top >= 0 &&
      w > 0 &&
      h > 0 &&
      left + w <= width &&
      (top + h) * width * 3 <= device.length,
    'Invalid native RGB image or foreground region'
  );
  const { window, minMean, minWindow } = perceptualMetric;
  const dx = Math.min(w, window);
  const dy = Math.min(h, window);
  const xs = origins(left, w, dx);
  const ys = origins(top, h, dy);
  let sum = 0;
  let worst;
  for (const y of ys) {
    for (const x of xs) {
      const score = similarity(device, simulator, width, x, y, dx, dy);
      sum += score;
      if (!worst || score < worst.score) worst = { score, rect: [x, y, dx, dy] };
    }
  }
  const windows = xs.length * ys.length;
  const mean = sum / windows;
  const gap = w < window || h < window ? 'Foreground smaller than one window' : undefined;
  return { rect, windows, mean, worst, exceeds: mean < minMean || worst.score < minWindow, gap };
}

export async function perceptualFrame(strict, images, pair, width) {
  const source = { index: strict.index };
  try {
    source.deviceSha = digest(images[0]);
    source.simulatorSha = digest(images[1]);
    const [device, simulator] = await Promise.all(images.map(image => sharp(image).metadata()));
    if (device.format !== 'jpeg' || simulator.format !== 'png')
      return { ...source, gap: 'Expected a developer JPEG and an Edge PNG' };
    const regions = strict.regions.map(({ rect }) => perceptualRegion(pair[0], pair[1], width, rect));
    return { ...source, regions, gap: regions.find(region => region.gap)?.gap };
  } catch {
    return { ...source, gap: 'Foreground measurement unavailable' };
  }
}

// The boolean verdict by itself is insufficient evidence for a pass.
export function perceptualGap(row, frames) {
  if (!frames.length || frames.length !== row.checkpoints.length) return 'No complete verified checkpoint pair';
  const valid = value => Number.isFinite(value) && value >= 0 && value <= 1;
  const hash = /^[0-9a-f]{64}$/;
  for (const [index, frame] of frames.entries()) {
    if (frame.gap) return frame.gap;
    if (
      frame.index !== index ||
      !hash.test(frame.deviceSha) ||
      !hash.test(frame.simulatorSha) ||
      !frame.regions?.length
    )
      return 'Incomplete foreground provenance';
    for (const region of frame.regions) {
      if (region.gap) return region.gap;
      if (!valid(region.mean) || !valid(region.worst?.score) || typeof region.exceeds !== 'boolean')
        return 'Incomplete foreground measurement';
    }
  }
}
