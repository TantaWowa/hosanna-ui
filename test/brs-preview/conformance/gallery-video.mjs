import { execFile } from 'node:child_process';
import { unlinkSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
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
  await writeFile(raw, clock.frames(duration), { flag: 'wx', mode: 0o600 });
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
  run.frameClock = { source: 'edge-frame-swap', periodMs, swapsMs: clock.swapsMs };
}
