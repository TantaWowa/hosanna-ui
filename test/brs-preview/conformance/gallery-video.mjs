import { execFile } from 'node:child_process';
import { unlinkSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { videoMetadata } from './gallery-capture.mjs';

const fps = 25;
const periodMs = 1000 / fps;
const maxFrames = 720;

// A burst of 60 Hz swaps followed by idle time can play too slowly in
// Playwright's 25 fps recording. Sample the latest *presented* frame at
// each boundary, dropping intervening swaps and holding only through gaps.
export function sampleSwaps(start, initial) {
  const slots = [initial];
  const swapsMs = [];
  return {
    swapsMs,
    onFrame({ timestamp, data }) {
      const ms = timestamp - start;
      swapsMs.push(ms);
      const index = Math.ceil(ms / periodMs);
      if (index >= 0 && index < maxFrames) slots[index] = data;
    },
    frames(duration) {
      const count = Math.ceil(duration / periodMs);
      if (
        !(count > 0 && count <= maxFrames) ||
        !swapsMs.length ||
        swapsMs.some((ms, i) => !(ms >= (swapsMs[i - 1] ?? 0) && ms <= duration))
      )
        throw Error('Invalid Edge swap clock');
      let current = initial;
      const frames = [];
      for (let i = 0; i < count; i++) {
        current = slots[i] ?? current;
        frames.push(current);
      }
      return frames;
    },
  };
}

export async function encodeVideo(clock, duration, folder, run) {
  const raw = join(folder, 'frames.mjpeg');
  const name = 'screen.webm';
  const frames = clock.frames(duration);
  // Check the JPEG headers after playback. An encoder can silently pad
  // or resize a smaller intermediate frame to match the first one.
  for (const frame of new Set(frames)) {
    const { width, height } = await sharp(frame).metadata();
    const size = width + 'x' + height;
    if (size !== run.viewport) throw Error('Unexpected Edge frame ' + size + ', expected ' + run.viewport);
  }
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
  run.frameClock = { source: 'edge-frame-swap', periodMs, swapsMs: clock.swapsMs, colorRange: 'tv' };
}
