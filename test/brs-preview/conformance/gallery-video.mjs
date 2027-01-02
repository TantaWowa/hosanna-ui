import { execFile } from 'node:child_process';
import { unlinkSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { digest, videoMetadata } from './gallery-capture.mjs';

const fps = 25;
const periodMs = 1000 / fps;
const maxFrames = 720;

class InvalidSwapClock extends Error {}

// Read headers asynchronously as swaps arrive so we can release superseded
// JPEGs between video frames. Defer failure until stop.
async function frameSize(data) {
  if (!Buffer.isBuffer(data)) return 'invalid';
  try {
    const { width, height } = await sharp(data).metadata();
    return width + 'x' + height;
  } catch {
    return 'unreadable';
  }
}

// A burst of 60 Hz swaps followed by idle time can play too slowly in
// Playwright's 25 fps recording. Sample the latest *presented* frame at
// each boundary, dropping intervening swaps and holding only through gaps.
export function sampleSwaps(start, initial, viewport) {
  const slots = [];
  const swapsMs = [];
  const receivedMs = [];
  const selectedSwapIndices = [];
  const sizes = [frameSize(initial)];
  let frameError;
  if (!initial || initial.length === 0) frameError = 'Missing initial Edge frame';
  return {
    swapsMs,
    receivedMs,
    selectedSwapIndices,
    sizes,
    onFrame({ timestamp, data, viewportWidth, viewportHeight }) {
      // Both are relative to launch. Arrival order is diagnostic only.
      receivedMs.push(performance.timeOrigin + performance.now() - start);
      const ms = Number.isFinite(timestamp) ? timestamp - start : NaN;
      const swap = swapsMs.push(ms) - 1;
      sizes.push(frameSize(data));
      if ((data ?? '').length === 0) frameError = 'Missing Edge frame data';
      if (viewport && (viewportWidth !== viewport.width || viewportHeight !== viewport.height)) {
        frameError = 'Unexpected Edge viewport ' + viewportWidth + 'x' + viewportHeight;
      }
      const index = Math.ceil(ms / periodMs);
      if (index >= 0 && index < maxFrames) slots[index] = { data, swap };
    },
    frames(duration) {
      if (frameError) throw Error(frameError);
      const count = Math.ceil(duration / periodMs);
      // Edge can announce a pending presentation just before stop. Check
      // the entire trace, including the tail. A full video period of lead
      // is outside the recorder's clock budget, even for an unused swap.
      if (!Number.isFinite(start) || !Number.isFinite(duration) || count < 1 || count > maxFrames)
        throw new InvalidSwapClock(`Invalid Edge swap clock (duration ${duration} ms)`);
      for (const [index, ms] of swapsMs.entries()) {
        const previous = swapsMs[index - 1] ?? 0;
        if (!Number.isFinite(ms) || ms < previous || ms - duration >= periodMs)
          throw new InvalidSwapClock(
            `Invalid Edge swap clock at index ${index} (${ms} ms, previous ${previous} ms, stop ${duration} ms)`
          );
      }
      if (!swapsMs.length || swapsMs[0] > (count - 1) * periodMs)
        throw new InvalidSwapClock(`Invalid Edge swap clock (no usable swap, stop ${duration} ms)`);

      // Sample [0, duration). A swap after the last boundary never
      // advances that boundary or creates an additional output frame.
      let current = { data: initial, swap: -1 };
      const frames = [];
      selectedSwapIndices.length = 0;
      for (let i = 0; i < count; i++) {
        current = slots[i] ?? current;
        frames.push(current.data);
        selectedSwapIndices.push(current.swap);
      }
      return frames;
    },
  };
}

export async function encodeVideo(clock, duration, folder, run) {
  const raw = join(folder, 'frames.mjpeg');
  const name = 'screen.webm';
  // A bad timestamp must not mask a missing or cropped frame.
  const sizes = await Promise.all(clock.sizes);
  for (const [index, size] of sizes.entries()) {
    if (size !== run.viewport) {
      const source = index === 0 ? 'pre-roll' : 'swap ' + (index - 1);
      throw Error(`Unexpected Edge frame ${size}, expected ${run.viewport} at ${source}`);
    }
  }
  const trace = {
    source: 'edge-frame-swap',
    periodMs,
    durationMs: duration,
    swapsMs: clock.swapsMs.slice(),
    receivedMs: clock.receivedMs.slice(),
  };
  let frames;
  try {
    frames = clock.frames(duration);
  } catch (error) {
    if (!(error instanceof InvalidSwapClock)) throw error;
    // Keep the entire rejected trace separate from usable recording clocks.
    // Never include frame buffers, application messages or request details.
    const file = 'motion-clock.json';
    const data = JSON.stringify(trace, (_, value) =>
      typeof value === 'number' && !Number.isFinite(value) ? String(value) : value
    );
    await writeFile(join(folder, file), data, { flag: 'wx', mode: 0o600 });
    run.motionFailure = { file, sha: digest(data), reason: error.message };
    return;
  }
  const selectedSwapIndices = clock.selectedSwapIndices.slice();
  await writeFile(raw, frames, { flag: 'wx', mode: 0o600 });
  try {
    await promisify(execFile)(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-f',
        'mjpeg',
        '-framerate',
        String(fps),
        '-i',
        raw,
        '-an',
        '-c:v',
        'libvpx',
        '-deadline',
        'realtime',
        '-cpu-used',
        '8',
        '-threads',
        '2',
        // The compositor delivers full-range JPEGs. Convert and tag
        // the VP8 stream explicitly so dark fields keep their levels.
        '-vf',
        'scale=in_range=full:out_range=tv',
        '-color_range',
        'tv',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        '3M',
        join(folder, name),
      ],
      { timeout: 60000 }
    );
  } finally {
    unlinkSync(raw);
  }
  run.video = videoMetadata(folder, name);
  if (run.video.frames !== frames.length || run.video.fps !== fps) throw Error('Unexpected encoded Edge cadence');
  run.frameClock = {
    ...trace,
    selectedSwapIndices,
    excludedAtOrAfterStop: trace.swapsMs.filter(ms => ms >= duration).length,
    colorRange: 'tv',
  };
}
