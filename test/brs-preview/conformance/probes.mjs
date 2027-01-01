// Only reviewed, offline cases are executable. Never run the upstream drivers.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { zipSync } from 'fflate';
import { PROBE_ROOT, readCatalog, REVISION } from './catalog.mjs';

export const engineVersion = '2.7.4';
export const sceneGraphVersion = '0.7.4';
const focus = { resolution: 'hd', deviceVariant: 'os16.0', components: ['ProbeScene.xml'] };
const cases = new Map([
  ['setfocus-return-probe', focus],
  ['focus-flag-probe', { ...focus, timeout: 25_000 }],
  [
    'observer-dispatch-mutation-probe',
    {
      resolution: 'hd',
      components: ['MutationProbeScene.xml', 'MutationProbeScene.brs'],
    },
  ],
  [
    'group-subtype-hierarchy-probe',
    {
      resolution: 'fhd',
      components: ['MainScene.xml', 'MyRowList.xml', 'MyRenderable.xml'],
      stop: /^PROBE\|MyRenderable\|/,
    },
  ],
  [
    'move-child-probe',
    { resolution: 'fhd', components: ['ProbeScene.xml', 'ProbeScene.brs'], timeout: 50_000 },
  ],
  [
    'field-coercion-probe',
    {
      resolution: 'hd',
      components: ['MainScene.xml', 'MainScene.brs'],
      assets: ['images/poster.png', 'images/failed.png'],
      timeout: 35_000,
    },
  ],
  [
    'text-fitting-probe',
    {
      resolution: 'fhd',
      components: ['ProbeScene.xml', 'ProbeScene.brs'],
      stop: /^PROBE\|page\| ?1$/,
      image: 'device-page1.jpg',
      skipped: ['Text metrics, glyphs and wrapping', 'Pages 2 and 3 after Play'],
    },
  ],
]);

function readBlob(checkout, path) {
  try {
    return execFileSync(
      'git',
      ['--no-replace-objects', '--no-lazy-fetch', '-C', checkout, 'cat-file', 'blob', REVISION + ':' + path],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } catch {
    throw new Error('Missing pinned blob for ' + path);
  }
}

function packageProbe(root, plan, blob) {
  const paths = [
    'manifest',
    'source/main.brs',
    ...plan.components.map(file => 'components/' + file),
    ...(plan.assets ?? []),
  ];
  const files = Object.fromEntries(paths.map(file => [file, blob(root + '/' + file)]));
  return Buffer.from(zipSync(files, { mtime: new Date(2000, 0, 1) }));
}

// The upstream verdict is in the README only, without a device-trace file.
// Keep its assertions separate from the raw trace replay and refresh path.
export function prepareCloneProbe(checkout) {
  const id = 'clone-basetype-probe';
  const components = [
    'MainScene.xml',
    'agentlib.brs',
    'NodeAgent.xml',
    'GroupAgent.xml',
    'LabelAgent.xml',
    'DataAgent.xml',
    'DerivedAgent.xml',
  ];
  return {
    id,
    revision: REVISION,
    resolution: 'fhd',
    steps: [],
    capture: /^\s*D\d\.\d+\s/,
    stop: /^\s*D6\.6\s/,
    timeout: 12_000,
    zip: packageProbe(PROBE_ROOT + '/' + id, { components }, path => readBlob(checkout, path)),
  };
}

export function prepareProbe(checkout, id, catalog) {
  const plan = cases.get(id);
  if (!plan) throw new Error('Inventory only. Select a reviewed probe.');
  catalog ??= readCatalog(checkout);
  const entry = catalog.probes.find(p => p.id === id);
  const blob = path => readBlob(checkout, path);
  const references = {};
  for (const source of ['device', 'engine']) {
    const variant = plan[source + 'Variant'] ?? 'default';
    const trace = entry.traces.find(t => !t.derived && t.source === source && t.variant === variant);
    if (!trace || (trace.resolution && trace.resolution !== plan.resolution)) {
      throw new Error('Missing matching ' + source + ' trace for ' + id);
    }
    const lines = blob(trace.path)
      .toString()
      .split(/\r?\n/)
      .filter(line => line.startsWith('PROBE|'));
    if (!lines.length) throw new Error('Missing ' + source + ' events for ' + id);
    references[source] = { ...trace, lines };
  }
  const image = plan.image && entry.images.find(i => i.path === entry.path + '/' + plan.image);
  if (plan.image && !image) throw new Error('Missing device image for ' + id);
  return {
    id,
    revision: REVISION,
    resolution: plan.resolution,
    steps: plan.steps ?? [],
    keys: (plan.steps ?? []).map(step => step.key),
    stop: plan.stop ?? /^PROBE\|done$/,
    timeout: plan.timeout ?? 12_000,
    skipped: plan.skipped ?? [],
    zip: packageProbe(entry.path, plan, blob),
    references,
    image: image && { ...image, bytes: blob(image.path) },
    license: catalog.license.notice,
  };
}

export function compareLines(expected, actual) {
  for (let i = 0; i < Math.max(expected.length, actual.length); i++) {
    if (expected[i] !== actual[i]) return { line: i + 1, expected: expected[i], actual: actual[i] };
  }
}

// Refresh currently accepts only the complete, no-key setFocus experiment.
// Reject truncated, duplicated and reordered cases, even with a valid end marker.
export function validateOverride(probe, source, value) {
  const profile = source === 'device' ? ['model', 'os'] : ['engineVersion', 'sceneGraphVersion'];
  const fields = [...profile, 'id', 'source', 'revision', 'keys', 'resolution', 'displayResolution', 'lines'];
  const validProfile =
    source === 'device'
      ? typeof value?.model === 'string' &&
        /^\d{4}[A-Z]+$/.test(value.model) &&
        typeof value.os === 'string' &&
        /^\d+\.\d+(\.\d+)*$/.test(value.os) &&
        ['1280x720', '1920x1080', '3840x2160'].includes(value.displayResolution)
      : source === 'engine' &&
        value?.engineVersion === engineVersion &&
        value.sceneGraphVersion === sceneGraphVersion &&
        value.displayResolution === '1280x720';
  if (
    !validProfile ||
    Object.keys(value).some(key => !fields.includes(key)) ||
    probe.id !== 'setfocus-return-probe' ||
    value.source !== source ||
    value.id !== probe.id ||
    value.revision !== REVISION ||
    value.resolution !== probe.resolution ||
    !Array.isArray(value.keys) ||
    value.keys.length ||
    probe.keys.length
  ) {
    throw new Error('Mismatched ' + source + ' reference provenance');
  }
  const required = probe.references[source].lines;
  if (
    !Array.isArray(value.lines) ||
    value.lines.length !== required.length ||
    value.lines.at(-1) !== 'PROBE|done' ||
    !value.lines
      .slice(0, -1)
      .every(
        (line, i) =>
          typeof line === 'string' &&
          /^PROBE\|[A-G]2?\|ret=(true|false) hasFocus=(true|false) inChain=(true|false) chain=[/\w]*$/.test(line) &&
          line.split('|')[1] === required[i].split('|')[1]
      )
  ) {
    throw new Error('Incomplete or malformed ' + source + ' trace');
  }
  return value;
}

export function externalDirectory(root) {
  const path = realpathSync(root);
  for (let dir = path; dirname(dir) !== dir; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) throw new Error('Choose an output directory outside Git');
  }
  return path;
}

export function readOverrides(probe, directory) {
  const references = {};
  for (const source of ['device', 'engine']) {
    let json;
    try {
      json = readFileSync(join(directory, probe.id, source + '.json'), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    let value;
    try {
      value = JSON.parse(json);
    } catch {
      throw new Error('Malformed ' + source + ' reference JSON');
    }
    references[source] = validateOverride(probe, source, value);
  }
  return references;
}
