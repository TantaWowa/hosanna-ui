// Local inventory and capture contract only. No app execution or device / network access.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { scenarios } from './gallery-cases.mjs';
import { packages } from './gallery-inputs.mjs';
import { engineVersion, sceneGraphVersion } from './probes.mjs';

export const revision = '35f8dcb7a1e0840f950920e7a635e45542c94d01';
export const resources = { sha: 'a138d685aa80904af4d396e845a08161327861355b0b2c1356c6174bf9726641', entries: 61 };
const namesHash = '3e321425870d91508c477f164a166a7d09e4e0a856bb47170379dd32dbdeffe2';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export const tolerances = {
  maxChannelDelta: 24,
  maxChangedFractionPerRegion: 0.02,
  maxEdgePx: 3,
  maxBaselinePx: 2,
  maxMotionPx: 6,
  minVideoFps: 15,
  maxTimingDeltaMs: 134,
  maxKeySkewMs: 100,
};
const keys = {
  R: 'Right',
  L: 'Left',
  U: 'Up',
  D: 'Down',
  E: 'Select',
  I: 'Info',
  B: 'Back',
  F: 'Fwd',
  V: 'Rev',
  '.': 'Wait',
};
const reasons = {
  typography: 'No rendered text in this scene.',
  focus: 'No interactive focus target or visible focus indicator.',
  navigation: 'No traversal between focus targets or scroll positions.',
  selection: 'No selectable action in this journey.',
  events: 'No separate callback log or ordered state transition exposed by the example.',
  motion: 'No animated change in this journey.',
  timing: 'The example is static after initialization.',
};

function plan([folder, design, sha]) {
  const id = posix.basename(folder);
  const sample = scenarios[id];
  const input = sample.input ?? '.';
  const cadence = 2200;
  const postDelay = 875;
  const actions = [...input].map(code => keys[code]);
  // Times are relative to the initial settled frame, not process launch.
  const checkpoints = [{ index: 0, atMs: 0, type: 'initial' }];
  for (const [i, key] of actions.entries()) {
    const atMs = (i + 1) * cadence;
    const action = key === 'Wait' ? { type: 'wait' } : { type: 'press', key, pressAtMs: atMs - postDelay };
    checkpoints.push({ index: i + 1, atMs, ...action });
  }
  const checks = {
    content: sample.subject,
    geometry: 'Measure position, size and alignment of each foreground element against the device.',
    clipping: 'Compare visible edges, overlap, crops and pixels beyond expected bounds.',
    state: sample.state ?? 'Compare the displayed state of ' + sample.subject + ' at every checkpoint.',
  };
  if (sample.text) checks.typography = 'Compare text, line breaks, style, glyphs, baselines and truncation.';
  if (sample.focus) checks.focus = sample.focus;
  if (sample.focus && /[RLUDBIFV]/.test(input)) checks.navigation = 'Compare the focus path and response to every key.';
  if (sample.selection) checks.selection = sample.selection;
  if (sample.events) checks.events = sample.events;
  else if (sample.focus && sample.selection)
    checks.events = 'Compare focus changes followed by selection and release in order.';
  if (sample.motion) checks.motion = sample.motion;
  if (sample.motion || /[^.]/.test(input))
    checks.timing = 'Compare response and transition times from matched inputs or cycle edges.';
  return {
    id,
    path: 'ux components/' + folder,
    sha,
    design,
    resolutions: design === 'implicit' ? ['hd'] : design.split(','),
    mode: sample.external ? 'external' : 'offline',
    keys: actions,
    cadence,
    postDelay,
    checkpoints,
    checks,
    inapplicable: Object.fromEntries(Object.entries(reasons).filter(([name]) => !checks[name])),
    exclusions: sample.clock ? { clockDigits: sample.clock } : {},
  };
}

export const gallery = packages.map(plan);

export function validatePlan(rows) {
  const ids = rows.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate gallery sample');
  assert.equal(new Set(rows.map(row => row.sha)).size, ids.length, 'Duplicate original ZIP');
  assert.equal(digest(ids.join('\n') + '\n'), namesHash, 'Expected the original 64 gallery names in order');
  assert.deepEqual(Object.keys(scenarios).sort(), ids.slice().sort(), 'Missing or extra gallery scenario');
  for (const [i, row] of rows.entries()) {
    assert.match(row.sha, /^[0-9a-f]{64}$/);
    assert.ok(
      row.keys.every(key => Object.values(keys).includes(key)),
      'Unknown gallery key'
    );
    assert.ok(row.resolutions.length && row.resolutions.every(resolution => ['hd', 'fhd'].includes(resolution)));
    assert.ok(row.checkpoints.length > 1 && row.checkpoints.length === row.keys.length + 1);
    for (const name of ['content', 'geometry', 'clipping', 'state', ...Object.keys(reasons)]) {
      assert.ok(Boolean(row.checks[name]?.trim()) !== Boolean(row.inapplicable[name]?.trim()), row.id + ' ' + name);
      if (!row.checks[name]) assert.equal(row.inapplicable[name], reasons[name]);
    }
    const { clock } = scenarios[row.id];
    assert.deepEqual(row.exclusions, clock ? { clockDigits: clock } : {}, 'Unexpected pixel exclusion');
    assert.deepEqual(row, plan(packages[i]), row.id + ' plan drift');
  }
}
validatePlan(gallery);

// Fail closed on repacks, changed journeys and control channels with substituted URLs.
export function assertOriginalCapture(capture) {
  const row = gallery.find(sample => sample.id === capture.id);
  assert.ok(row && capture.variant === 'original', 'Expected an original gallery capture');
  assert.equal(capture.revision, revision, 'Source revision drift');
  assert.equal(capture.sha, row.sha, 'Package drift');
  assert.equal(capture.resourcesSha, row.mode === 'external' ? resources.sha : undefined, 'Offline response drift');
  assert.ok(row.resolutions.includes(capture.resolution), 'Unexpected scene resolution');
  assert.deepEqual(capture.checkpoints, row.checkpoints, 'Journey drift');
  return row;
}

// A nonblank image alone cannot establish parity. Assess the app viewport only,
// with transparency flattened to black and a small allowance for compression noise.
export async function isBlankFrame(image) {
  const data = await sharp(image).flatten({ background: '#000' }).toColourspace('srgb').raw().toBuffer();
  const min = Math.max(2, Math.ceil(data.length / 3 / 10000));
  for (let channel = 0; channel < 3; channel++) {
    const bins = new Uint32Array(256);
    for (let i = channel; i < data.length; i += 3) bins[data[i]]++;
    let low = 0;
    let high = 255;
    let count = 0;
    while (low < high && (count += bins[low]) < min) low++;
    count = 0;
    while (high > low && (count += bins[high]) < min) high--;
    if (high - low > 12) return false;
  }
  return true;
}

function inspectZip(file, expected) {
  const data = readFileSync(file);
  if (digest(data) !== expected) throw new Error('ZIP hash drift');
  // The trusted digest is checked before decompressing any third-party bytes.
  return unzipSync(data);
}

function inspectSources(folder, files) {
  const entries = readdirSync(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter(entry => !entry.isDirectory())
    .map(entry => {
      if (!entry.isFile()) throw new Error('Unexpected source entry');
      return relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/');
    });
  if (paths.length !== Object.keys(files).length) throw new Error('Source file count drift');
  for (const path of paths) {
    if (!files[path] || !readFileSync(join(folder, path)).equals(files[path])) {
      throw new Error('Source drift in ' + path);
    }
  }
  return paths.length;
}

function inspect(check) {
  try {
    return { status: 'verified', files: check() };
  } catch (error) {
    if (error.code === 'ENOENT') return { status: 'missing', reason: 'Missing file or directory' };
    return { status: 'changed', reason: error.code ?? error.message };
  }
}

export function readGallery({ checkout, packages: archives, resources: fixture }) {
  const source = inspect(() => {
    const head = execFileSync('git', ['--no-lazy-fetch', '-C', checkout, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (head !== revision) throw new Error('Unexpected Roku source revision');
  });
  const responses = inspect(() => {
    const count = Object.keys(inspectZip(fixture, resources.sha)).length;
    if (count !== resources.entries) throw new Error('Offline response count drift');
    return count;
  });
  const rows = gallery.map(row => {
    const original = inspect(() => {
      const files = inspectZip(join(archives, row.id + '.zip'), row.sha);
      return inspectSources(join(checkout, row.path), files);
    });
    const status =
      [original, source, ...(row.mode === 'external' ? [responses] : [])].find(check => check.status !== 'verified')
        ?.status ?? 'verified';
    return { ...row, original, status };
  });
  const counts = { total: rows.length, verified: 0, changed: 0, missing: 0 };
  for (const row of rows) counts[row.status]++;
  return { ...catalog, counts, source, responses, rows };
}

export const catalog = {
  firstCheckpointMs: 4950,
  launch: {},
  repository: 'https://github.com/rokudev/samples',
  revision,
  resources,
  engineVersion,
  sceneGraphVersion,
  tolerances,
};

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      plan: { type: 'boolean' },
      checkout: { type: 'string' },
      packages: { type: 'string' },
      resources: { type: 'string' },
    },
  });
  const { plan, ...paths } = values;
  if (plan ? Object.keys(paths).length : !(paths.checkout && paths.packages && paths.resources)) {
    throw new Error('Use --plan or --checkout <Roku samples> --packages <gallery ZIPs> --resources <responses.zip>');
  }
  const result = plan ? { ...catalog, rows: gallery } : readGallery(paths);
  console.log(JSON.stringify(result, undefined, 2));
  if (!plan && result.counts.verified !== gallery.length) process.exitCode = 1;
}
