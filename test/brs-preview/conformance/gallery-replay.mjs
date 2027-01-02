// Explicit commands only. The report never opens a browser or contacts a device.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { assertOriginalCapture, catalog, gallery, readGallery, resources, revision } from './gallery.mjs';
import { classify, digest, dimensions } from './gallery-capture.mjs';
import { isRamp, rampCycleVersion } from './gallery-motion.mjs';
import { makeControl } from './gallery-controls.mjs';
import { captureDevice } from './gallery-device.mjs';
import { engineVersion, externalDirectory, sceneGraphVersion } from './probes.mjs';

export const launchTimingVersion = 1;
const targets = ['device', 'hosanna', 'engine'];
export const directory = ({ id, resolution, variant, target }) => [id, resolution, variant, target].join('-');
const manifest = 'run.json';

export function cases(ids = [], control = false) {
  for (const id of ids) {
    const row = gallery.find(r => r.id === id);
    if (!row || (control && row.mode !== 'external')) throw Error('Unknown gallery sample or unavailable control');
  }
  const selected = gallery.filter(r => (!ids.length || ids.includes(r.id)) && (!control || r.mode === 'external'));
  return selected.flatMap(row =>
    row.resolutions.map(resolution => ({
      id: row.id,
      revision,
      resolution,
      checkpoints: row.checkpoints,
      variant: control ? 'control' : 'original',
      sha: row.sha,
      resourcesSha: row.mode === 'external' ? resources.sha : undefined,
      recordMotion: Boolean(row.checks.motion || row.checks.timing),
    }))
  );
}

function verifiedFile(file, sha) {
  const bytes = readFileSync(file);
  if (digest(bytes) !== sha) throw Error('Capture or input digest changed');
  return bytes;
}

function localPath(folder, file) {
  if (!/^[\w.-]+$/.test(file) || file === '.' || file === '..') throw Error('Invalid evidence filename');
  const path = join(folder, file);
  if (!lstatSync(path).isFile()) throw Error('Expected a local evidence file');
  return path;
}

export function readCapture(root, item) {
  const folder = join(root, directory(item));
  if (!existsSync(folder)) return;
  if (!lstatSync(folder).isDirectory()) throw Error('Expected a private capture directory');
  const run = JSON.parse(readFileSync(localPath(folder, manifest)));
  for (const key of ['id', 'target', 'variant', 'revision', 'resolution', 'checkpoints', 'recordMotion']) {
    assert.deepEqual(run[key], item[key], 'Stale replay ' + key);
  }
  assert.equal(run.firstCheckpointMs, catalog.firstCheckpointMs, 'Stale checkpoint time');
  if (run.launchTimingVersion !== undefined)
    assert.equal(run.launchTimingVersion, launchTimingVersion, 'Unknown launch timing version');
  if (run.rampCycleVersion !== undefined)
    assert.ok(isRamp(run.id) && run.rampCycleVersion === rampCycleVersion, 'Invalid ramp cycle version');
  assert.deepEqual(run.launch, catalog.launch, 'Stale launch arguments');
  if (run.motionFailure) {
    assert.ok(
      run.target !== 'device' &&
        run.recordMotion &&
        run.status !== 'captured' &&
        !run.video &&
        !run.frameClock &&
        run.motionFailure.file === 'motion-clock.json' &&
        run.gaps.includes(run.motionFailure.reason),
      'Invalid motion failure record'
    );
  }
  if (run.status === 'captured') {
    const { width, height } = dimensions(item.resolution);
    assert.equal(run.displayResolution, '1920x1080', 'Stale display profile');
    assert.equal(run.sceneResolution, width + 'x' + height, 'Stale scene dimensions');
    if (run.target === 'engine') {
      assert.equal(run.displayMode, '1080p', 'Stale display mode');
      assert.equal(run.canvasResolution, run.sceneResolution, 'Stale canvas dimensions');
    }
  }
  if (item.variant === 'original') assertOriginalCapture(run);
  else {
    assert.equal(run.originalSha, item.sha);
    assert.equal(run.originalResourcesSha, resources.sha);
    assert.notEqual(run.sha, item.sha);
    if (item.target !== 'device') {
      const device = readCapture(root, { ...item, target: 'device' });
      if (device && (run.sha !== device.sha || run.resourcesSha !== device.resourcesSha))
        throw Error('Control input drift');
    }
  }
  if (run.target === 'engine') {
    assert.equal(run.engineVersion, engineVersion);
    assert.equal(run.sceneGraphVersion, sceneGraphVersion);
  }
  for (const asset of [...run.frames, run.video, run.diagnostic, run.motionFailure].filter(Boolean)) {
    verifiedFile(localPath(folder, asset.file), asset.sha);
  }
  return run;
}

function inputs(paths, item) {
  const zip = verifiedFile(join(paths.packages, item.id + '.zip'), item.sha);
  const fixture = item.resourcesSha && verifiedFile(paths.resources, resources.sha);
  if (item.variant === 'original' || item.target === 'device') return { zip, fixture };
  const device = { ...item, target: 'device' };
  const reference = readCapture(paths.out, device);
  if (!reference?.homeAndRelease) throw Error('Capture the offline control on Roku first');
  const origin = readFileSync(localPath(join(paths.out, directory(device)), 'endpoint'), 'utf8');
  const control = makeControl(zip, fixture, origin);
  if (digest(control.zip) !== reference.sha || digest(control.fixture) !== reference.resourcesSha)
    throw Error('Control input drift');
  return control;
}

// Publish one complete directory at a time. A cancelled case leaves all
// previous observations available for inspection and the next invocation.
export async function capture(paths, item, driver) {
  const previous = readCapture(paths.out, item);
  if (previous) {
    if (item.target === 'hosanna' && previous.head !== paths.head) throw Error('Use a new directory for a new build');
    return previous;
  }
  const destination = join(paths.out, directory(item));
  const folder = destination + '.lock';
  mkdirSync(folder, { mode: 0o700 });
  try {
    const input = inputs(paths, item);
    const run = {
      ...item,
      head: paths.head,
      capturedAt: new Date().toISOString(),
      firstCheckpointMs: paths.firstCheckpointMs,
      launchTimingVersion,
      ...(isRamp(item.id) && { rampCycleVersion }),
      launch: paths.launch,
      commands: [],
      frames: [],
      events: [],
      requests: { hits: [], missing: 0 },
      errors: [],
      gaps: [],
    };
    if (item.variant === 'control') {
      run.originalSha = item.sha;
      run.originalResourcesSha = item.resourcesSha;
      run.sha = digest(input.zip);
      run.resourcesSha = digest(input.fixture);
    } else assertOriginalCapture(run);
    if (item.target === 'device' && item.variant === 'original' && input.fixture) {
      run.gaps.push('Original requires external hosts. No device launch.');
    } else {
      await driver(input, folder, run);
    }
    run.status = await classify(run, folder);
    writeFileSync(join(folder, manifest), JSON.stringify(run, undefined, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(folder, destination);
    return run;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export function report(root) {
  const rejected = [];
  const rows = gallery.map(row => ({ id: row.id, original: [], controls: [] }));
  for (const control of [false, true]) {
    for (const item of cases([], control)) {
      const results = {};
      for (const target of targets) {
        const key = { ...item, target };
        const run = readCapture(root, key);
        if (run?.motionFailure) rejected.push(directory(key));
        results[target] = run
          ? {
              status: run.status,
              report: directory(key) + '/' + manifest,
              frames: run.frames.length,
              events: run.events.length,
              video: run.video?.file,
              frameClock: run.frameClock?.source,
              motionFailure: run.motionFailure,
              gaps: run.gaps,
              errors: run.errors,
              head: run.head,
              sha: run.sha,
            }
          : { status: 'unmeasured', gaps: ['Missing capture'] };
      }
      const slot = rows.find(row => row.id === item.id);
      slot[control ? 'controls' : 'original'].push({ resolution: item.resolution, results });
    }
  }
  return { revision, engineVersion, sceneGraphVersion, rejected, rows };
}

// A rejected clock is an observation. A rejected promise is still fatal.
// Wait for both sessions to clean up before moving on or surfacing a failure.
export async function replayEdge(selected, take) {
  const failures = [];
  for (const item of selected) {
    const results = await Promise.allSettled(['hosanna', 'engine'].map(target => take(item, target)));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
      const run = result.value;
      if (run.motionFailure) failures.push(directory(run) + ': ' + run.motionFailure.reason);
    }
  }
  if (failures.length) throw Error(failures.join('\n'));
}

async function main() {
  const options = Object.fromEntries(
    ['source', 'out', 'checkout', 'packages', 'resources', 'modules'].map(key => [key, { type: 'string' }])
  );
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { ...options, control: { type: 'boolean' } },
  });
  const { source, modules, control } = values;
  if (!values.out || !['device', 'edge', 'report'].includes(source))
    throw Error('Expected --out DIR --source device|edge|report');
  const out = externalDirectory(values.out);
  if (source === 'report') {
    const index = report(out);
    if (index.rejected.length) process.exitCode = 1;
    return console.log(JSON.stringify(index, undefined, 2));
  }
  if (!values.checkout || !values.packages || !values.resources || (source === 'edge' && !modules)) {
    throw Error('Supply --checkout, --packages, --resources and (for Edge) --modules as described in gallery.md');
  }
  const { counts, firstCheckpointMs, launch } = readGallery(values);
  if (counts.verified !== gallery.length) throw Error('Validate all 64 inputs with gallery.mjs before capture');
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: import.meta.dirname }).trim();
  const paths = { ...values, out, head, firstCheckpointMs, launch };
  const selected = cases(positionals, control);
  if (selected.some(item => item.recordMotion)) {
    if (source === 'edge') execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
  }
  const take = async (item, target, driver) => {
    const run = await capture(paths, { ...item, target }, driver);
    console.log(
      directory(run),
      run.status,
      run.frames.length,
      'frames',
      run.events.length,
      'events',
      run.homeAndRelease ? 'Home and release confirmed' : ''
    );
    return run;
  };
  if (source === 'device') {
    for (const item of selected) await take(item, 'device', captureDevice);
  } else {
    const { withEdge } = await import('./gallery-edge.mjs');
    await withEdge(modules, driver => replayEdge(selected, (item, target) => take(item, target, driver)));
  }
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
