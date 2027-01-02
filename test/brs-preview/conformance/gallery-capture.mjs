import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import sharp from 'sharp';
import { isBlankFrame, tolerances } from './gallery.mjs';

export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const dimensions = mode => (mode === 'hd' ? { width: 1280, height: 720 } : { width: 1920, height: 1080 });

// Both consoles include private host diagnostics as well as application
// output. Keep only the reviewed sample messages, in their original order.
export function recordLine(run, line, ms) {
  line = line.trim();
  if (
    !line ||
    line.length > 220 ||
    /https?:|(?:\d+\.){3}\d+|token|password|serial|session|lease|auth|deviceid|[\\/]/i.test(line)
  )
    return;
  if (
    !/^(?:inside |leaving init|in [a-z]|thelist focusedchildchanged|tlist.*(?:lbr|is :|focusedchildchanged)|new translations|button pressed|screen closed|invalid readertask|start(?:ing)? (?:of |init)|finished init|mslb|current|currtarget|focu|scroll|moving|item|label|row|col |child|currItemIndex|\+\+\+|--- child|right |left |down |up |active |target|setup |on[a-z]+|[xy]:\s*-?\d+(?:\.\d+)?$|width|height|\d+ :|got up|yellow lbr|animating |gotContent|(?:not )?all content|contentupdate|updating content|root content|data model|-- selected item|(?:after )?setting (?:the focus|list))/i.test(
      line
    )
  )
    return;
  if (run.events.length >= 4000) run.truncated = true;
  else run.events.push({ ms, line });
}

export function videoMetadata(folder, name) {
  const file = join(folder, name);
  const fields = 'stream=width,height,avg_frame_rate,nb_read_frames:format=duration';
  const {
    streams: [stream],
    format,
  } = JSON.parse(
    execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', fields, '-of', 'json', file],
      { stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }
    )
  );
  const [n, d] = stream.avg_frame_rate.split('/').map(Number);
  return {
    file: name,
    sha: digest(readFileSync(file)),
    width: stream.width,
    height: stream.height,
    fps: n / d,
    frames: Number(stream.nb_read_frames),
    durationMs: Math.round(Number(format.duration) * 1000),
  };
}

// Schedule against one monotonic origin. Never add capture latency, a
// previous key's hold, or a late screenshot to the next key's due time.
export async function journey(run, { now, signal, active, press, screenshot, sleep = wait }) {
  const delay = async at => {
    const remaining = at - now();
    if (remaining > 0) await sleep(remaining, undefined, { signal });
    signal.throwIfAborted();
  };
  run.originMs = Math.max(run.firstCheckpointMs, now());
  for (const point of run.checkpoints) {
    if (point.type === 'press') {
      const due = run.originMs + point.pressAtMs;
      await delay(due);
      if (!(await active())) break;
      const sent = now();
      await press(point.key);
      run.commands.push({ key: point.key, index: point.index, sent, ack: now(), skewMs: sent - due });
    }
    const due = run.originMs + point.atMs;
    await delay(due);
    if (!(await active())) break;
    const requested = now();
    const events = run.events.length;
    const file = await screenshot(point.index);
    const received = now();
    if (!(await active())) break;
    run.frames.push({ index: point.index, file, requested, received, skewMs: requested - due, events });
  }
  if (run.frames.length !== run.checkpoints.length) run.gaps.push('App not active at checkpoint ' + run.frames.length);
}

export async function classify(run, folder) {
  const target = dimensions(run.resolution);
  for (const frame of run.frames) {
    const image = readFileSync(join(folder, frame.file));
    frame.sha = digest(image);
    frame.blank = await isBlankFrame(image);
    const { width, height } = await sharp(image).metadata();
    frame.width = width;
    frame.height = height;
    if (run.target === 'device') run.sceneResolution = width + 'x' + height;
    if (width !== target.width || height !== target.height) run.gaps.push('Frame resolution mismatch');
  }
  if (run.displayResolution && run.displayResolution !== '1920x1080') run.gaps.push('Display mode mismatch');
  if (run.commands.some(c => Math.abs(c.skewMs) > tolerances.maxKeySkewMs))
    run.gaps.push('Key timing outside tolerance');
  if (run.frames.some(c => Math.abs(c.skewMs) > tolerances.maxTimingDeltaMs)) run.gaps.push('Late checkpoint');
  if (run.truncated) run.gaps.push('Console limit reached');
  if (run.requests.missing) run.gaps.push('Unmapped requests');
  if (run.frames.length && run.resourcesSha && !run.requests.hits.length) run.gaps.push('No mapped resource observed');
  if (run.motionFailure) run.gaps.push(run.motionFailure.reason);
  else if (run.frames.length && run.recordMotion && !run.video) run.gaps.push('Missing recording');
  if (run.variant === 'control') {
    // Strip the local endpoint from Edge control lookups. Device control
    // hits already use the canonical response archive paths.
    run.requests.hits = run.requests.hits.map(name => name.replace(/^http\/[^/]+\/offline-[a-f0-9]{20}\//, ''));
  }
  if (run.video && !(run.video.fps >= tolerances.minVideoFps)) run.gaps.push('Low video frame rate');
  // A file can decode at the expected frame rate even if the Deck stopped
  // early. Use the latest possible start, allowing the same sampling error.
  if (
    run.target === 'device' &&
    run.video &&
    run.frames.length &&
    run.recordReadyMs + run.video.durationMs + tolerances.maxTimingDeltaMs < run.frames.at(-1).requested
  )
    run.gaps.push('Recording ends before last checkpoint');
  run.gaps = [...new Set(run.gaps)];
  if (run.failure) return run.failure;
  if (!run.frames.length || run.gaps.some(reason => /resolution mismatch|Display mode mismatch/.test(reason)))
    return 'unmeasured';
  if (run.frames.every(frame => frame.blank)) return 'blank';
  return run.gaps.length || run.frames.length !== run.checkpoints.length ? 'partial' : 'captured';
}
