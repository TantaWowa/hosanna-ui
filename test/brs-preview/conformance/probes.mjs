// Only reviewed, offline cases are executable. Never run the upstream drivers.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { zipSync } from 'fflate';
import { arrayGridCases } from './arraygrid.mjs';
import { PROBE_ROOT, readCatalog, REVISION } from './catalog.mjs';
import { focusCases } from './focus-cases.mjs';
import { gridInput, gridRect, validGridTrace } from './grid-rect.mjs';

export const engineVersion = '2.7.4';
export const sceneGraphVersion = '0.7.4';
const focus = { resolution: 'hd', deviceVariant: 'os16.0', components: ['ProbeScene.xml'] };
const refreshCases = new Map([
  ['setfocus-return-probe', focus],
  ['grid-rect-probe-hd', gridRect('hd')],
  ['grid-rect-probe-fhd', gridRect('fhd')],
]);
const cases = new Map([
  ...arrayGridCases,
  ...refreshCases,
  [
    'timer-control-probe',
    {
      resolution: 'hd',
      components: ['TimerProbeScene.xml', 'TimerProbeScene.brs'],
      stop: /^PROBE\|999\|boot\|end$/,
      timeout: 20_000,
    },
  ],
  [
    'alias-component-scope-probe',
    {
      resolution: 'hd',
      components: [
        'MainScene.xml',
        'AliasClone.xml',
        'AliasDeeper.xml',
        'AliasDynamic.xml',
        'AliasInternalOnly.xml',
        'AliasParentChildren.xml',
        'Child.xml',
        'ProbeUtil.brs',
      ],
      timeout: 20_000,
    },
  ],
  [
    'component-m-probe',
    {
      resolution: 'fhd',
      components: [
        'BaseScene.xml',
        'BaseScene.brs',
        'Bitmaps.brs',
        'Item.xml',
        'Item.brs',
        'ProbeScene.xml',
        'ProbeScene.brs',
      ],
      steps: Array.from({ length: 4 }, () => ({ stop: /^PROBE\|await\|Right$/, key: 'right' })),
      timeout: 25_000,
    },
  ],
  [
    'callfunc-result-type-probe',
    {
      resolution: 'fhd',
      components: ['Callee.xml', 'ProbeScene.xml', 'ProbeTask.xml', 'checks.brs'],
      timeout: 20_000,
    },
  ],
  [
    'float-field-read-paths-probe',
    {
      resolution: 'hd',
      components: ['ProbeScene.xml', 'ProbeScene.brs', 'ProbeTask.xml'],
      assets: ['source/types.brs'],
      timeout: 20_000,
    },
  ],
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
  ['move-child-probe', { resolution: 'fhd', components: ['ProbeScene.xml', 'ProbeScene.brs'], timeout: 50_000 }],
  [
    'field-coercion-probe',
    {
      resolution: 'hd',
      components: ['MainScene.xml', 'MainScene.brs'],
      assets: ['images/poster.png', 'images/failed.png'],
      timeout: 35_000,
    },
  ],
  ['monospace-grapheme-probe', { resolution: 'fhd', components: ['ProbeScene.xml', 'ProbeScene.brs'] }],
  ['system-font-file-probe', { resolution: 'fhd', components: ['MainScene.xml', 'MainScene.brs'] }],
  [
    'label-newline-probe',
    {
      resolution: 'fhd',
      components: ['ProbeScene.xml', 'ProbeScene.brs'],
      steps: Array.from({ length: 15 }, (_, i) => ({
        stop: new RegExp('^PROBE\\|page' + (i + 1) + ' done$'),
        key: 'play',
      })),
      stop: /^PROBE\|page16 done$/,
      timeout: 45_000,
    },
  ],
  [
    'text-fitting-probe',
    {
      resolution: 'fhd',
      components: ['ProbeScene.xml', 'ProbeScene.brs'],
      steps: [
        { stop: /^PROBE\|page\| ?1$/, key: 'play' },
        { stop: /^PROBE\|page\| ?2$/, key: 'play' },
      ],
      stop: /^PROBE\|page\| ?3$/,
      image: 'device-page1.jpg',
      skipped: ['Glyph pixels require separate comparison of the three saved frames'],
    },
  ],
]);

export function catalogId(id) {
  return cases.get(id)?.catalogId ?? id;
}

export function supportsRefresh(id) {
  return refreshCases.has(id);
}

export function referenceInput(probe) {
  const plan = refreshCases.get(probe.id);
  if (!plan || plan.resolution !== probe.resolution || probe.keys.length) {
    throw new Error('Expected a reviewed no-key refresh plan');
  }
  if (plan.catalogId !== 'grid-rect-probe') return {};
  // Refuse a package swapped after preparation before even requesting a lease.
  const input = gridInput(plan, probe.zip);
  if (probe.input?.manifest !== input.manifest || probe.input.packageSha256 !== input.packageSha256) {
    throw new Error('Mismatched grid package provenance');
  }
  return input;
}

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
  const paths = ['source/main.brs', ...plan.components.map(file => 'components/' + file), ...(plan.assets ?? [])];
  const files = { manifest: blob(root + '/' + (plan.manifest ?? 'manifest')) };
  for (const file of paths) files[file] = blob(root + '/' + file);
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

// These two offline packages publish device findings in their READMEs only.
// Keep the original output order and the two contexts, including caught failures.
export function prepareIdentityProbe(checkout, id) {
  const plan = {
    'node-container-copy-probe': { components: ['Agent.xml', 'MainScene.xml'] },
    'clone-and-setref-probe': {
      components: ['Agent.xml', 'MainScene.xml', 'MainScene.brs'],
      assets: ['source/probelib.brs'],
    },
  };
  if (!Object.hasOwn(plan, id)) throw Error('Unknown identity case');
  const root = PROBE_ROOT + '/' + id;
  return {
    id,
    revision: REVISION,
    resolution: 'fhd',
    steps: [],
    capture: /^(?:\s*[SC]\d+\.\d+\s|--- C\d+ \[|.*ABORTED|=== .* Probe Complete ===)/,
    stop: /^=== .* Probe Complete ===/,
    timeout: 12_000,
    zip: packageProbe(root, plan[id], path => readBlob(checkout, path)),
    verdict: readBlob(checkout, root + '/README.md').toString('utf8').split('## Device output').slice(1),
  };
}

// The Task probes use README verdicts or print their own results. Keep
// the allow-list independent of replay cases with paired trace files.
const fanout = new Set([
  'batch-throw',
  'dup-launch',
  'function-observer-thread',
  'onchange-thread',
  'reentrant-control',
  'reentrant-onchange',
  'render-port-read',
  'rerun-port',
  'single-reentrant',
  'stale-slot-restart',
  'wait-in-handler',
]);

export function prepareTaskProbe(checkout, id) {
  let components, stop;
  const steps = [];
  if (fanout.has(id)) {
    components = ['MainScene.xml', 'WorkerTask.xml'];
    stop = id === 'render-port-read' ? /PORT on render:/ : /=== DONE ===/;
    id = 'task-fanout-batch-probe/' + id;
  } else if (id === 'task-mref-probe') {
    components = ['MainScene.xml', 'MainScene.brs', 'ProbeTask.xml', 'ProbeTask.brs', 'lib.brs'];
    stop = /\[MREF\].*========== end/;
  } else if (id === 'port-observer-leak-probe') {
    components = ['ReproScene.xml', 'ReproScene.brs', 'Sink.xml', 'Sink.brs'];
    stop = /RESULT received=/;
  } else if (id === 'rendezvous-probe') {
    components = [
      'ProbeScene.xml',
      'ProbeScene.brs',
      'ProbeTask.xml',
      'ProbeTask.brs',
      'ProbeTarget.xml',
      'ProbeTarget.brs',
    ];
    // Skip the deliberate two-second render-thread spin and ECP diagnostics.
    steps.push(
      { stop: /### TASK ready/, key: 'up' },
      { stop: /phaseDone = get/, key: 'down' },
      { stop: /phaseDone = set/, key: 'left' },
      { stop: /phaseDone = call/, key: 'right' }
    );
    stop = /phaseDone = local/;
  } else throw new Error('Unknown offline Task probe');
  return {
    id,
    revision: REVISION,
    resolution: id === 'task-mref-probe' ? 'fhd' : 'hd',
    steps,
    capture: /^(?:\[MREF\]|###|RESULT|TASK|PORT|SCENE|ONCHANGE|OBSERVER|ROUNDS|===)/,
    stop,
    timeout: 20_000,
    zip: packageProbe(PROBE_ROOT + '/' + id, { components }, path => readBlob(checkout, path)),
  };
}

export function prepareProbe(checkout, id, catalog) {
  return prepare(checkout, id, catalog, cases.get(id));
}

export function prepareFocusProbe(checkout, id, catalog) {
  return prepare(checkout, id, catalog, focusCases.get(id));
}

function prepare(checkout, id, catalog, plan) {
  if (!plan) throw new Error('Inventory only. Select a reviewed probe.');
  catalog ??= readCatalog(checkout);
  const entry = catalog.probes.find(p => p.id === (plan.catalogId ?? id));
  const blob = path => readBlob(checkout, path);
  const references = {};
  for (const source of plan.deviceOnly ? ['device'] : ['device', 'engine']) {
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
  const zip = packageProbe(entry.path, plan, blob);
  return {
    id,
    revision: REVISION,
    resolution: plan.resolution,
    launch: plan.launch,
    steps: plan.steps ?? [],
    keys: (plan.steps ?? []).flatMap(step => step.inputs?.map(input => input.key) ?? [step.key]),
    stop: plan.stop ?? /^PROBE\|done$/,
    timeout: plan.timeout ?? 12_000,
    skipped: plan.skipped ?? [],
    zip,
    input: plan.catalogId === 'grid-rect-probe' ? gridInput(plan, zip) : undefined,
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

function validFocusTrace(lines, required) {
  return lines
    .slice(0, -1)
    .every(
      (line, i) =>
        typeof line === 'string' &&
        /^PROBE\|[A-G]2?\|ret=(true|false) hasFocus=(true|false) inChain=(true|false) chain=[/\w]*$/.test(line) &&
        line.split('|')[1] === required[i].split('|')[1]
    );
}

// Reject truncated, duplicated and reordered cases, even with a valid end marker.
export function validateOverride(probe, source, value) {
  const input = referenceInput(probe);
  const profile = source === 'device' ? ['model', 'os'] : ['engineVersion', 'sceneGraphVersion'];
  const fields = [
    ...profile,
    ...Object.keys(input),
    'id',
    'source',
    'revision',
    'keys',
    'resolution',
    'displayResolution',
    'lines',
  ];
  const validProfile =
    source === 'device'
      ? typeof value?.model === 'string' &&
        /^\d{4}[A-Z]+$/.test(value.model) &&
        typeof value.os === 'string' &&
        /^\d+\.\d+(\.\d+)*$/.test(value.os) &&
        ['1280x720', '1920x1080', '3840x2160'].includes(value.displayResolution) &&
        (probe.resolution !== 'fhd' || value.displayResolution !== '1280x720')
      : source === 'engine' &&
        value?.engineVersion === engineVersion &&
        value.sceneGraphVersion === sceneGraphVersion &&
        value.displayResolution === (probe.resolution === 'fhd' ? '1920x1080' : '1280x720');
  if (
    !validProfile ||
    Object.keys(value).some(key => !fields.includes(key)) ||
    Object.entries(input).some(([key, expected]) => value[key] !== expected) ||
    value.source !== source ||
    value.id !== probe.id ||
    value.revision !== REVISION ||
    value.resolution !== probe.resolution ||
    !Array.isArray(value.keys) ||
    value.keys.length
  ) {
    throw new Error('Mismatched ' + source + ' reference provenance');
  }
  const required = probe.references[source].lines;
  const validTrace = input.manifest ? validGridTrace : validFocusTrace;
  if (
    !Array.isArray(value.lines) ||
    value.lines.length !== required.length ||
    value.lines.at(-1) !== 'PROBE|done' ||
    !validTrace(value.lines, required, probe.resolution)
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
