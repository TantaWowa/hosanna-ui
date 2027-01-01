// Inventory only. Never run a probe, recording script or external package while indexing.
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

export const REVISION = '187104278b5f98eff0e6e0b363f65935812a1158';
export const PROBE_ROOT = 'test/simulator/probes';
const traceName = /^(device|engine)-trace(?:-(.+))?\.txt$/;
const manifestName = /^manifest(?:-(?:hd|fhd))?$/;

// Read the immutable tree, even in a sparse checkout. Request only text metadata
// and traces. A missing local blob must never initiate a download.
export function readCatalog(checkout) {
  const git = (args, input) =>
    execFileSync('git', ['--no-lazy-fetch', '-C', checkout, ...args], { input, maxBuffer: 16 * 1024 * 1024 });
  if (git(['rev-parse', 'HEAD']).toString().trim() !== REVISION) {
    throw new Error(`Expected brs-engine checkout at ${REVISION}`);
  }
  const paths = git(['ls-tree', '--full-tree', '-r', '--name-only', '-z', REVISION, '--', 'LICENSE', PROBE_ROOT])
    .toString()
    .split('\0')
    .filter(Boolean);
  const metadata = paths.filter(path => {
    const name = posix.basename(path);
    return path === 'LICENSE' || name === 'README.md' || manifestName.test(name) || traceName.test(name);
  });
  const batch = git(['cat-file', '--batch'], metadata.map(path => `${REVISION}:${path}\n`).join(''));
  const files = new Map(paths.map(path => [path, undefined]));
  let offset = 0;
  for (const path of metadata) {
    const end = batch.indexOf(10, offset);
    const match = / blob (\d+)$/.exec(batch.toString('utf8', offset, end));
    if (!match) throw new Error(`Missing pinned blob for ${path}. Check the sparse checkout.`);
    const start = end + 1;
    offset = start + Number(match[1]);
    files.set(path, batch.toString('utf8', start, offset));
    offset++; // cat-file separates blobs with a newline, outside the byte count
  }
  return indexProbes(files);
}

function appManifest(path, files) {
  const value = /^ui_resolutions\s*=\s*(.+)$/im.exec(files.get(path))?.[1];
  return { manifest: path, resolutions: value ? value.trim().toLowerCase().split(/\s*,\s*/) : [] };
}

// The README sometimes records a more precise OS patch than the boot event.
// Keep references to the exact lines. Don't borrow model names from nearby
// examples, particularly where the same probe ran on more than one device.
function deviceNotes(readme) {
  const notes = [];
  const models = /(?:Roku )?(?:Express 4K\+|Streaming Stick(?: 4K)?\+?|Ultra)(?: \d{4}[A-Z]+)?|(?:Roku )?\d{4}[A-Z]+/;
  for (const [i, line] of readme.split('\n').entries()) {
    if (!/^(?:## |Device|Measured on|from a Roku|Roku Ultra|The device traces|\| Case)|`device-/.test(line)) continue;
    const model = models.exec(line)?.[0];
    const os = /\bOS (\d+\.\d+(?:\.\d+)?)/.exec(line)?.[1];
    if (model && (os || line.startsWith('## Results (Roku Ultra,'))) {
      notes.push({
        model,
        code: /\b\d{4}[A-Z]+\b/.exec(line)?.[0],
        os,
        line: i + 1,
        files: [...line.matchAll(/`(device-[^`]+)`/g)].map(match => match[1]),
      });
    }
  }
  return notes;
}

function observation(path, source, text, notes, scene) {
  const name = posix.basename(path);
  const model = /\bmodel=([A-Za-z0-9+ ]+) os=/.exec(text)?.[1];
  const os = /\bos=(\d+(?:\.\d+)+)/.exec(text)?.[1] ?? /-os(\d+(?:\.\d+)*)\b/.exec(name)?.[1];
  const exact = notes.find(note => note.files.includes(name));
  const unique = notes.every(note => note.model === notes[0].model && note.os === notes[0].os);
  const note = source === 'device' ? exact ?? (unique ? notes[0] : undefined) : undefined;
  const sameModel = !model || !note || [note.model, note.code, note.model.replace(/^Roku /, '')].includes(model);
  const sameOS = !os || !note?.os || note.os === os || note.os.startsWith(os + '.') || os.startsWith(note.os + '.');
  const device = sameModel && sameOS ? note : undefined;

  // A CLI profile can report HD even when the captured scene is explicitly FHD.
  const profileResolution = /\|boot\|ui\|(F?HD)\b/i.exec(text)?.[1].toLowerCase();
  const header = /(?:^resolution\s*=\s*|\|boot\|res=|^Engine baseline .+?, )(F?HD)\b/im.exec(text)?.[1].toLowerCase();
  const suffix = /-(hd|fhd)\b/.exec(name)?.[1];
  return {
    path,
    source,
    model: model ?? device?.model,
    os: device?.os && (!os || device.os.startsWith(os + '.')) ? device.os : os,
    readmeLine: device?.line,
    conflictingReadmeLine: device ? undefined : note?.line,
    resolution: header ?? suffix ?? scene?.resolution,
    resolutionSource: header ? 'trace' : suffix ? 'filename' : scene?.source,
    profileResolution,
  };
}

function indexProbe(id, paths, files) {
  const path = `${PROBE_ROOT}/${id}`;
  const readme = paths.find(file => file === `${path}/README.md`);
  const description = files.get(readme) ?? '';
  const notes = deviceNotes(description);
  const resolution = /The scene is (F?HD)\b|\b(F?HD) scene\b/.exec(description);
  const scene = resolution && { resolution: (resolution[1] ?? resolution[2]).toLowerCase(), source: 'README.md' };
  const apps = paths.filter(file => file.endsWith('/manifest')).map(manifest => ({
    path: posix.dirname(manifest),
    ...appManifest(manifest, files),
    alternatives: paths.filter(file => file.startsWith(`${manifest}-`)).map(file => appManifest(file, files)),
  }));
  const traces = [];
  const images = [];
  const otherResults = [];
  const scripts = [];
  for (const file of paths) {
    if (posix.dirname(file) !== path) continue; // captures live beside the README, never under app assets
    const name = posix.basename(file);
    const trace = traceName.exec(name);
    const image = /^(device|engine|derived)-.+\.(?:png|jpe?g)$/.exec(name);
    if (trace) {
      const [, source, variant = 'default'] = trace;
      traces.push({
        ...observation(file, source, files.get(file), notes, scene),
        variant,
        derived: variant === 'decoded',
      });
    } else if (image) {
      // The separate clip scene is packaged with a resolution override (README line 35).
      const settings = file === `${PROBE_ROOT}/zoomrowlist-defaults-probe/device-clip.jpg`
        ? { resolution: 'hd', source: 'README.md:35' }
        : scene;
      images.push(observation(file, image[1], '', notes, settings));
    } else if (/^(device|engine)-/.test(name)) {
      otherResults.push(file);
    } else if (/\.(?:sh|py|m?js)$|^cases\.txt$/.test(name)) {
      scripts.push(file);
    }
  }
  const device = traces.some(trace => trace.source === 'device' && !trace.derived);
  const engine = traces.some(trace => trace.source === 'engine' && !trace.derived);
  const coverage = device && engine ? 'paired' : device ? 'deviceOnly' : engine ? 'engineOnly' : 'neither';
  return { id, path, coverage, readme, apps, traces, images, otherResults, scripts };
}

export function indexProbes(files) {
  const directories = new Map();
  const helpers = [];
  for (const path of [...files.keys()].sort()) {
    if (!path.startsWith(`${PROBE_ROOT}/`)) continue;
    const [id, name] = path.slice(PROBE_ROOT.length + 1).split('/');
    if (!name) {
      helpers.push(path);
      continue;
    }
    if (!directories.has(id)) directories.set(id, []);
    directories.get(id).push(path);
  }
  const probes = [...directories].map(([id, paths]) => indexProbe(id, paths, files));
  const counts = { total: probes.length, paired: 0, deviceOnly: 0, engineOnly: 0, neither: 0 };
  for (const probe of probes) counts[probe.coverage]++;
  return {
    repository: 'https://github.com/lvcabral/brs-engine',
    revision: REVISION,
    root: PROBE_ROOT,
    license: { id: 'MIT', path: 'LICENSE', notice: files.get('LICENSE') },
    counts,
    helpers,
    probes,
  };
}

if (import.meta.main) {
  if (process.argv.length !== 3) throw new Error('Usage: node catalog.mjs <brs-engine checkout>');
  console.log(JSON.stringify(readCatalog(process.argv[2]), undefined, 2));
}
