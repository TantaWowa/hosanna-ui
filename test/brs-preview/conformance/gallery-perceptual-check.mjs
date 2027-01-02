// Offline sensitivity check. Edit only decoded copies of independent
// device repeats. These controls are never simulator evidence.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { dimensions, videoMetadata } from './gallery-capture.mjs';
import { decodeFrames, measureClip } from './gallery-motion.mjs';
import { perceptualMetric, perceptualRegion } from './gallery-perceptual.mjs';
import { compareStill, decodeStill, pixelDelta } from './gallery-pixels.mjs';
import { cases, directory, readCapture } from './gallery-replay.mjs';
import { validateRun } from './gallery-score.mjs';
import { isBlankFrame, tolerances } from './gallery.mjs';
import { externalDirectory } from './probes.mjs';

const samples = ['LabelExample', 'ExtendingCustomComponents', 'CheckListExample', 'MultiStyleLabelExample'];

function load(root, item) {
  const source = { ...item, target: 'device' };
  const run = readCapture(root, source);
  const folder = join(root, directory(source));
  assert.equal(run?.status, 'captured', 'Missing or incomplete device run');
  validateRun(run);
  if (run.video) assert.deepEqual(videoMetadata(folder, run.video.file), run.video);
  const { model, os, displayResolution, sceneResolution, capturedAt, head, sha } = run;
  const provenance = { model, os, displayResolution, sceneResolution, capturedAt, head, sha };
  return { run, folder, provenance };
}

async function still({ run, folder }, index) {
  const { width, height } = dimensions(run.resolution);
  const bytes = readFileSync(join(folder, run.frames[index].file));
  assert.equal((await sharp(bytes).metadata()).format, 'jpeg');
  assert.equal(await isBlankFrame(bytes), false);
  return decodeStill(bytes, width, height);
}

function copy(target, source, width, [left, top, w, h], dx, dy) {
  for (let y = top; y < top + h; y++) {
    const from = ((y + dy) * width + left + dx) * 3;
    source.copy(target, (y * width + left) * 3, from, from + w * 3);
  }
}

// Compare one actual moving HDMI frame with a frozen previous position.
// Do not realign the two runs or use HDMI to judge screenshot colors.
async function freeze({ run, folder }, [x, y, w, h]) {
  const { width, height, frames: count, fps, file, sha } = run.video;
  assert.ok(width === 1280 && height === 720, 'Expected native HD checklist video');
  const [press] = (await measureClip(folder, run)).transitions;
  assert.ok(press.key === 'Down' && press.intermediate > 0, 'Missing intermediate focus frame');
  const first = Math.round((press.at * fps) / 1000);
  const last = Math.round(((press.at + press.span) * fps) / 1000);
  const middle = Math.floor((first + last) / 2);
  const filter = 'crop=' + [w, h, x, y].join(':');
  const frames = await decodeFrames(join(folder, file), { filter, stride: w * h * 3, count });
  const rect = [0, 0, w, h];
  const distance = (i, j) => pixelDelta(frames[i], frames[j], w, rect).changed;
  const span = distance(first - 1, last);
  assert.ok(span && [first - 1, last].every(i => distance(middle, i) > 0.05 * span), 'Unresolved movement');
  return {
    sha,
    fps,
    before: first - 1,
    middle,
    last,
    crop: [x, y, w, h],
    clean: perceptualRegion(frames[middle], frames[middle], w, rect),
    frozen: perceptualRegion(frames[middle], frames[first - 1], w, rect),
  };
}

async function challenge(item, ref, repeat) {
  const { id, resolution } = item;
  const { width, height } = dimensions(resolution);
  const clean = [];
  const trials = [];
  let motion;
  for (const { index } of item.checkpoints) {
    const a = await still(ref, index);
    const b = await still(repeat, index);
    const { regions } = compareStill(item, width, height, a, b);
    for (const { rect } of regions) {
      const baseline = perceptualRegion(a, b, width, rect);
      clean.push({ index, sourceSha: ref.run.frames[index].sha, repeatSha: repeat.run.frames[index].sha, ...baseline });
      if (index !== 0 && !(id === 'CheckListExample' && index === 1)) continue;
      const [x, y, w, h] = rect;
      const trial = (name, edit) => {
        const candidate = Buffer.from(b);
        edit(candidate);
        assert.ok(!candidate.equals(b), 'Ineffective alteration');
        const altered = perceptualRegion(a, candidate, width, rect);
        const outcome = baseline.gap || baseline.exceeds ? 'uncertain' : altered.exceeds ? 'detected' : 'missed';
        trials.push({ index, name, outcome, ...altered });
      };
      if (id === 'LabelExample') {
        trial('shift right one pixel', target => copy(target, b, width, rect, -1, 0));
        trial('missing text', target => copy(target, b, width, rect, 0, -h));
        trial('replace first letter', target => copy(target, b, width, [x + 71, y + 8, 18, 22], 79, 0));
        const blurred = await sharp(b, { raw: { width, height, channels: 3 } })
          .blur(1.2)
          .raw()
          .toBuffer();
        trial('blur', target => copy(target, blurred, width, rect, 0, 0));
      } else if (id === 'ExtendingCustomComponents') {
        trial('clip one column', target => copy(target, b, width, [x + w - 1, y, 1, h], 4, 0));
        // The green replacement has nearly the same luma as saturated red.
        for (const [name, rgb] of [
          ['wrong color', [0, 131, 0]],
          ['subtle tint', [254, 2, 0]],
        ])
          trial(name, target => {
            for (let row = y; row < y + h; row++) {
              const start = (row * width + x) * 3;
              target.fill(Buffer.from(rgb), start, start + w * 3);
            }
          });
      } else if (id === 'CheckListExample' && index === 0) {
        const next = await still(repeat, 1);
        trial('missing focus', target => copy(target, next, width, [x, y + 44, w, 56], 0, 168));
        motion = await freeze(ref, rect);
      } else if (id === 'CheckListExample') {
        const previous = await still(repeat, 0);
        trial('stale focus', target => copy(target, previous, width, rect, 0, 0));
      }
    }
  }
  return { id, resolution, reference: ref.provenance, repeat: repeat.provenance, clean, trials, motion };
}

export async function checkPerceptual(reference, repeat) {
  const results = [];
  for (const item of cases(samples)) {
    const a = load(reference, item);
    const b = load(repeat, item);
    for (const key of ['model', 'os', 'displayResolution', 'sceneResolution']) assert.equal(a.run[key], b.run[key]);
    assert.notEqual(a.run.capturedAt, b.run.capturedAt, 'Expected independent repeats');
    for (const [i, key] of a.run.commands.entries())
      assert.ok(Math.abs(key.skewMs - b.run.commands[i].skewMs) <= tolerances.maxKeySkewMs, 'Unmatched inputs');
    results.push(await challenge(item, a, b));
  }
  return { metric: perceptualMetric, results };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { reference: { type: 'string' }, repeat: { type: 'string' } } });
  const result = await checkPerceptual(externalDirectory(values.reference), externalDirectory(values.repeat));
  console.log(JSON.stringify(result, undefined, 2));
}
