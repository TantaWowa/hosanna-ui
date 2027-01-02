// Recheck the frozen prediction on a private held-out kit. Never run the
// supplied ZIP or use its layers as a prediction for either browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { calibration, measureRegion, predictCapture } from './gallery-calibration.mjs';
import { digest, dimensions } from './gallery-capture.mjs';
import { decodeStill, pixelDelta } from './gallery-pixels.mjs';
import { tolerances } from './gallery.mjs';
import { validateRun } from './gallery-score.mjs';
import { engineVersion, externalDirectory, sceneGraphVersion } from './probes.mjs';

const charts = {
  hd: '3f0e37e53a25820f1ff6486be3be4f54be18fb95adc44422994010469a6feacc',
  fhd: '2e20a4490cdd517c293d8911df06ba7dbe1defd61d13814d531e44f79ae91d91',
};
const checkpoints = [
  { type: 'initial', atMs: 0, index: 0 },
  { type: 'press', key: 'Right', index: 1, pressAtMs: 1325, atMs: 2200 },
  { type: 'press', key: 'Left', index: 2, pressAtMs: 3525, atMs: 4400 },
];

function load(root, chart, target, head) {
  const folder = join(root, chart.resolution + '-' + target);
  const run = JSON.parse(readFileSync(join(folder, 'run.json')));
  for (const key of ['id', 'sha', 'resolution']) assert.equal(run[key], chart[key]);
  assert.equal(run.target, target);
  assert.equal(run.status, 'captured');
  assert.equal(run.firstCheckpointMs, 4950);
  assert.deepEqual(run.launch, {});
  assert.deepEqual(run.checkpoints, checkpoints);
  assert.equal(run.displayResolution, calibration.display);
  const { width, height } = dimensions(chart.resolution);
  assert.equal(run.sceneResolution, width + 'x' + height);
  validateRun(run, head);
  if (target === 'device') {
    assert.equal(run.model, calibration.device);
    assert.equal(run.os, calibration.os);
  }
  if (target === 'engine') {
    assert.equal(run.displayMode, '1080p');
    assert.equal(run.engineVersion, engineVersion);
    assert.equal(run.sceneGraphVersion, sceneGraphVersion);
    assert.equal(run.canvasResolution, run.sceneResolution);
  }
  assert.deepEqual(
    run.events.map(e => e.line),
    ['Focus calibration left', 'Focus calibration right', 'Focus calibration left']
  );
  assert.deepEqual(
    run.frames.map(f => f.events),
    [1, 2, 3]
  );
  const images = run.frames.map(({ file, sha }) => {
    const image = readFileSync(join(folder, file));
    assert.equal(digest(image), sha, 'Changed validation still');
    return image;
  });
  assert.ok(images[0].equals(images[2]) && !images[0].equals(images[1]), 'Unstable or missing focus return');
  return { images, commands: run.commands };
}

function paint(rgb, width, layers) {
  for (const [x, y, w, h, hex] of layers) {
    const color = Buffer.from(hex, 'hex');
    for (let v = y; v < y + h; v++) rgb.fill(color, 3 * (v * width + x), 3 * (v * width + x + w));
  }
  return rgb;
}

async function verify(root, resolution, head) {
  const data = readFileSync(join(root, resolution + '.json'));
  assert.equal(digest(data), charts[resolution], 'Changed test plan');
  const chart = JSON.parse(data);
  assert.equal(digest(readFileSync(join(root, resolution + '.zip'))), chart.sha, 'Changed test ZIP');
  const { width, height } = dimensions(resolution);
  const refs = load(root, chart, 'device', head);
  const results = {};
  for (const target of ['hosanna', 'engine']) {
    const { images, commands } = load(root, chart, target, head);
    const keySkewMs = commands.map((key, i) => Math.abs(key.skewMs - refs.commands[i].skewMs));
    assert.ok(
      keySkewMs.every(ms => ms <= tolerances.maxKeySkewMs),
      'Unmatched key sequence'
    );
    const viewport = [];
    const clean = [];
    const defects = [];
    for (const { index } of checkpoints) {
      const expected = paint(Buffer.alloc(width * height * 3), width, [...chart.layers, ...chart.frames[index]]);
      const device = await decodeStill(refs.images[index], width, height);
      const actual = await decodeStill(images[index], width, height);
      assert.ok(actual.equals(expected), 'A changed simulator raster is not a clean control');
      const prediction = await predictCapture(refs.images[index], actual, width, height);
      assert.ok(prediction, 'Unexpected capture profile');
      viewport.push(pixelDelta(device, prediction, width, [0, 0, width, height]));
      for (const { name, box, defect, paint: edits } of chart.tests) {
        const strict = pixelDelta(device, actual, width, box);
        const baseline = measureRegion(device, actual, prediction, width, box);
        clean.push({ index, name, strict: strict.changed, ...baseline });
        // For stale focus challenge the return with the previous, right-hand state.
        if (index !== (name === 'focus' ? 2 : 0)) continue;
        const copy = paint(Buffer.from(actual), width, edits);
        assert.ok(!copy.equals(actual), 'Ineffective defect');
        const altered = await predictCapture(refs.images[index], copy, width, height);
        const result = measureRegion(device, copy, altered, width, box);
        // A reject on an already rejected clean patch cannot prove detection.
        const outcome = !result.exceeds ? 'falsePass' : baseline.exceeds ? 'uncertain' : 'detected';
        defects.push({ index, name, defect, outcome, ...result });
      }
    }
    const falseFailures = clean.filter(r => r.exceeds).length;
    const falsePasses = defects.filter(r => r.outcome === 'falsePass').length;
    const uncertain = defects.filter(r => r.outcome === 'uncertain').length;
    results[target] = { keySkewMs, viewport, falseFailures, falsePasses, uncertain, clean, defects };
  }
  const validated = Object.values(results).every(
    r => !r.falseFailures && !r.falsePasses && !r.uncertain && !r.viewport.some(v => v.over)
  );
  return { resolution, sha: chart.sha, validated, results };
}

export async function checkCalibration(root, head) {
  const profiles = {};
  for (const resolution of Object.keys(charts)) profiles[resolution] = await verify(root, resolution, head);
  return { calibration, head, profiles };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { kit: { type: 'string' }, head: { type: 'string' } } });
  console.log(JSON.stringify(await checkCalibration(externalDirectory(values.kit), values.head), undefined, 2));
}
