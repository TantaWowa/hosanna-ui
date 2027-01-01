import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { REVISION } from './catalog.mjs';
import { captureDevice } from './device.mjs';
import {
  compareLines,
  engineVersion,
  externalDirectory,
  prepareProbe,
  readOverrides,
  referenceInput,
  sceneGraphVersion,
  validateOverride,
} from './probes.mjs';
import { runSimulator } from './simulators.mjs';

const sources = ['device', 'engine'];
const actions = ['capture', 'review', 'accept', 'reject'];

function referenceFolder(references, id) {
  const root = externalDirectory(references);
  const folder = join(root, id);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!lstatSync(folder).isDirectory()) throw new Error('Expected a local reference directory');
  for (const source of sources) {
    for (const suffix of ['.json', '.pending.json']) {
      const file = lstatSync(join(folder, source + suffix), { throwIfNoEntry: false });
      if (file && !file.isFile()) throw new Error('Refusing linked or special reference files');
    }
  }
  return externalDirectory(folder); // an existing probe folder may itself be a checkout
}

async function capture(probe, source, output, modules) {
  if (source === 'device') return captureDevice(probe, output);
  const { lines, displayResolution } = await runSimulator({ simulator: 'engine', probe, modules, output });
  return { lines, engineVersion, sceneGraphVersion, displayResolution };
}

function diff(before, after) {
  const changes = [];
  for (const field of ['model', 'os', 'engineVersion', 'sceneGraphVersion', 'displayResolution']) {
    if (before[field] !== after[field]) {
      changes.push({ field, before: before[field] ?? 'unrecorded', after: after[field] ?? 'unrecorded' });
    }
  }
  // The shared validator requires the exact case sequence and completion marker.
  for (const [i, line] of after.lines.entries()) {
    if (line !== before.lines[i]) changes.push({ line: i + 1, before: before.lines[i], after: line });
  }
  return changes;
}

export async function refresh({ action, probe, source, references, modules, confirm }, run = capture) {
  const { id, revision, resolution, keys } = probe;
  if (revision !== REVISION) throw new Error('Expected the reviewed revision');
  const input = referenceInput(probe);
  if (!sources.includes(source) || !actions.includes(action)) throw new Error('Unknown refresh source or action');
  const folder = referenceFolder(references, id);
  const pending = join(folder, source + '.pending.json');
  const output = join(folder, 'refresh.lock');
  // Serialize decisions for this probe. Never overwrite another capture or delete
  // someone else's working directory, even if an earlier run was interrupted.
  mkdirSync(output, { mode: 0o700 });
  try {
    const accepted = readOverrides(probe, dirname(folder));
    const before = accepted[source] ?? probe.references[source];
    let after;
    if (action === 'capture') {
      if (existsSync(pending)) throw new Error('Review the pending capture first');
      const result = await run(probe, source, output, modules);
      after = validateOverride(probe, source, { id, revision, resolution, keys, source, ...input, ...result });
      const staged = join(output, 'candidate.json');
      writeFileSync(staged, JSON.stringify(after, undefined, 2) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(staged, pending);
    } else {
      if (!existsSync(pending)) throw new Error('No pending capture');
      after = validateOverride(probe, source, JSON.parse(readFileSync(pending, 'utf8')));
    }
    // The engine diff includes a Roku comparison. A newly accepted Roku trace
    // changes the evidence, even if the two engine files stayed the same.
    const device = source === 'engine' ? (accepted.device ?? probe.references.device) : undefined;
    const review = createHash('sha256').update(JSON.stringify({ before, after, device })).digest('hex');
    if (action === 'accept' || action === 'reject') {
      if (confirm !== review) throw new Error('Review the current baseline and candidate before deciding');
      if (action === 'accept') renameSync(pending, join(folder, source + '.json'));
      else unlinkSync(pending);
      return { id, source, action, review };
    }
    // Always expose the verified profile, including fields unchanged from the
    // baseline (such as the same OS on two different Roku models).
    const { lines, ...profile } = after;
    return {
      ...profile,
      baseline: accepted[source] ? 'accepted' : 'pinned',
      records: lines.length,
      changes: diff(before, after),
      firstDeviceDifference: device && compareLines(device.lines, after.lines),
      review,
    };
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    const names = ['checkout', 'probe', 'source', 'references', 'modules', 'confirm'];
    const options = Object.fromEntries(names.map(name => [name, { type: 'string' }]));
    const { values, positionals } = parseArgs({ options, allowPositionals: true });
    const [action] = positionals;
    if (
      positionals.length !== 1 ||
      !actions.includes(action) ||
      !values.checkout ||
      !values.references ||
      !values.probe ||
      !sources.includes(values.source) ||
      (action === 'capture' && values.source === 'engine') !== Boolean(values.modules) ||
      ['accept', 'reject'].includes(action) !== Boolean(values.confirm)
    ) {
      throw new Error(
        'Usage: node refresh.mjs capture|review|accept|reject --checkout DIR --probe ID ' +
          '--references DIR --source device|engine [--modules DIR] [--confirm DIGEST]'
      );
    }
    const probe = prepareProbe(values.checkout, values.probe);
    console.log(JSON.stringify(await refresh({ ...values, action, probe }), undefined, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Malformed candidate JSON' : error.message);
    process.exitCode = 1;
  }
}
