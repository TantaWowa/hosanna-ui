// Standalone, offline test runner. Keep external apps, traces and captures out of Git.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { arrayGridCases, arrayGridTrace, shortRowRing } from './arraygrid.mjs';
import { readCatalog } from './catalog.mjs';
import {
  catalogId,
  compareLines,
  engineVersion,
  externalDirectory,
  prepareProbe,
  readOverrides,
  sceneGraphVersion,
  supportsRefresh,
} from './probes.mjs';
import { runSimulator } from './simulators.mjs';

export function outputDirectory(root) {
  const path = externalDirectory(root);
  return mkdtempSync(join(path, 'sg-replay-'));
}

export function traceResult(id, expected, actual) {
  if (!expected?.length || !actual?.length) return { status: 'missing' };
  if (id === 'timer-control-probe') {
    // The saved traces omit Main's device profile. Keep the complete
    // ordered lifecycle and compare 100 ms buckets independently.
    const split = lines => {
      const events = [], timing = [];
      for (const [index, line] of lines.entries()) {
        if (index === 1 && /^PROBE\|000\|boot\|device model=.+ os=\d+\.\d+$/.test(line)) continue;
        const match = / at=(\d+)$/.exec(line);
        if (match) timing.push(line.split('|', 3).join('|') + ' at=' + match[1]);
        events.push(match ? line.slice(0, match.index) : line);
      }
      return { events, timing };
    };
    const target = split(expected);
    const run = split(actual);
    return { ...compareRows(target.events, run.events), timing: compareRows(target.timing, run.timing) };
  }
  if (arrayGridCases.has(id)) {
    const target = arrayGridTrace(id, expected);
    const run = arrayGridTrace(id, actual);
    const events = compareRows(target.events, run.events);
    const outcomes = compareRows(target.outcomes, run.outcomes);
    return { ...events, status: events.status === 'pass' ? outcomes.status : events.status, outcomes };
  }
  // The saved float traces omit the driver's markers. Main and Task can
  // interleave. Keep order and multiplicity within each owner, including
  // observer deliveries (the reference engine fires one extra event).
  if (id === 'float-field-read-paths-probe') {
    const group = rows => {
      const groups = { render: [], port: [], task: [] };
      for (const row of rows) {
        if (/^PROBE\|(?:start|done)$/.test(row)) continue;
        const owner = /^PROBE\|(port|task)\./.exec(row)?.[1] ?? 'render';
        groups[owner].push(row);
      }
      return groups;
    };
    const target = group(expected);
    const run = group(actual);
    const owners = Object.fromEntries(Object.keys(target).map(key => [key, compareRows(target[key], run[key])]));
    const results = Object.values(owners);
    const first = results.find(result => result.first)?.first;
    return {
      status: results.every(result => result.status === 'pass') ? 'pass' : 'mismatch',
      first,
      expected: expected.length,
      observed: Object.values(run).flat().length,
      matching: results.reduce((n, result) => n + (result.matching ?? 0), 0),
      owners,
    };
  }
  // Neither saved component-m trace includes the driver's delimiters or key requests.
  if (id === 'component-m-probe') {
    actual = actual.filter(line => !/^PROBE\|(?:start|await\|Right|done)$/.test(line));
  }
  const normalize = line => {
    if (id === 'text-fitting-probe' || id === 'monospace-grapheme-probe') {
      // Numeric Print can pad both sides. Keep every key, value and checkpoint.
      return line.replace(/([=|]) +(?=\d)/g, '$1').replace(/(\d) +(?=\||$)/g, '$1');
    }
    if (id === 'group-subtype-hierarchy-probe') {
      return line.replace(/^PROBE\|env\|model=\w+ os=\d+(\.\d+)+$/, 'PROBE|env');
    }
    if (id === 'observer-dispatch-mutation-probe') {
      return line.replace(/^PROBE\|boot\|device\|model=.+ os=\d+(\.\d+)+$/, 'PROBE|boot|device');
    }
    return line;
  };
  const rows = expected.map(normalize);
  const received = actual.map(normalize);
  return { ...compareRows(rows, received), skipped: expected.length - rows.length };
}

function compareRows(rows, received) {
  if (!rows.length) return { status: 'missing' };
  const first = compareLines(rows, received);
  return {
    status: first ? 'mismatch' : 'pass',
    first,
    expected: rows.length,
    observed: received.length,
    matching: rows.filter((line, i) => line === received[i]).length,
  };
}

// JPEG changes the marker colour slightly. Use long blue runs to isolate bars from text.
// All inputs must be native FHD so [x, y, width, height] can be compared with zero scaling.
export async function blueBars(input) {
  const {
    data,
    info: { width, height },
  } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (width !== 1920 || height !== 1080) throw new Error('Expected an FHD frame');
  const bars = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const i = (y * width + x) * 3;
      const blue = data[i + 2];
      if (x < width && blue > 120 && data[i] < 110 && blue - data[i] > 65 && data[i + 1] < 178) {
        if (start < 0) start = x;
        continue;
      }
      if (start < 0) continue;
      const length = x - start;
      if (length >= 86) {
        const previous = bars.find(([left, top, w, h]) => top + h === y && start < left + w && x > left);
        if (previous) {
          const right = Math.max(previous[0] + previous[2], x);
          previous[0] = Math.min(start, previous[0]);
          previous[2] = right - previous[0];
          previous[3]++;
        } else bars.push([start, y, length, 1]);
      }
      start = -1;
    }
  }
  return bars;
}

export function geometryResult(expected, actual) {
  if (expected?.length !== 6 || !actual) return { status: 'missing' };
  const first = compareLines(expected.map(String), actual.map(String));
  return { status: first ? 'mismatch' : 'pass', first, expected, actual, tolerancePx: 0 };
}

export async function ringResult(reference, frame) {
  const expected = await shortRowRing(reference);
  const actual = frame && (await shortRowRing(frame));
  if (!expected || !actual) return { status: 'missing', expected, actual };
  const first = compareLines(expected, actual);
  return { status: first ? 'mismatch' : 'pass', first, expected, actual, tolerancePx: 0 };
}

function problem(error) {
  if (['unsupported', 'error', 'missing', 'timeout'].includes(error.status)) {
    return { status: error.status, reason: error.message };
  }
  if (error.code === 'ENOENT') return { status: 'missing', reason: 'Required file unavailable' };
  if (/^Missing /.test(error.message)) return { status: 'missing', reason: error.message };
  if (/^Inventory only/.test(error.message)) return { status: 'skipped', reason: error.message };
  if (/^(Expected |Mismatched |Malformed |Incomplete )/.test(error.message)) {
    return { status: 'error', reason: error.message };
  }
  return { status: 'error', reason: 'Check the local tools build, pinned inputs and Edge installation' };
}

async function runCase(id, options, directory, catalog) {
  const probe = prepareProbe(options.checkout, id, catalog);
  const { resolution, keys, skipped } = probe;
  const output = join(directory, id);
  mkdirSync(output);
  const overrides = options.references ? readOverrides(probe, options.references) : {};
  if (options.references && supportsRefresh(id) && !Object.keys(overrides).length) {
    throw new Error('Missing accepted reference for ' + id);
  }
  const references = { ...probe.references, ...overrides };
  const focusFrame = arrayGridCases.get(id)?.focusFrame;
  const expected = !focusFrame && probe.image && (await blueBars(probe.image.bytes));
  const results = await Promise.all(
    ['hosanna', 'engine'].map(async simulator => {
      try {
        const run = await runSimulator({ probe, simulator, modules: options.modules, output });
        writeFileSync(join(output, simulator + '.txt'), run.lines.join('\n') + '\n');
        const device = traceResult(id, references.device.lines, run.lines);
        const baseline =
          simulator === 'engine' && references.engine ? traceResult(id, references.engine.lines, run.lines) : undefined;
        const geometry = focusFrame
          ? await ringResult(probe.image.bytes, run.frames[focusFrame - 1])
          : expected && geometryResult(expected, await blueBars(run.frames[0]));
        const status = [device, device.timing, geometry, baseline, baseline?.timing]
          .find(r => r && r.status !== 'pass')?.status ?? 'pass';
        return { simulator, status, port: run.port, frames: run.frames, device, geometry, baseline };
      } catch (error) {
        return { simulator, ...problem(error) };
      }
    })
  );
  const provenance = Object.values(references).map(({ lines, ...reference }) => ({
    ...reference,
    accepted: Boolean(overrides[reference.source]),
    rows: lines.length,
  }));
  const inputs = arrayGridCases.has(id) ? probe.steps.map(step => step.inputs ?? [{ key: step.key }]) : undefined;
  return {
    id,
    resolution,
    launch: probe.launch,
    keys,
    inputs,
    skipped,
    provenance,
    image: probe.image?.path,
    focusFrame,
    results,
  };
}

export async function replay(options, ids) {
  const catalog = readCatalog(options.checkout);
  const directory = outputDirectory(options.out);
  const selected = new Set(ids);
  const entries = new Set([...selected].map(catalogId));
  const report = {
    directory,
    revision: catalog.revision,
    license: catalog.license,
    engineVersion,
    sceneGraphVersion,
    tolerances:
      'Exact ordered events and bounds. Compare Timer 100 ms buckets separately and omit its device profile. Separate float reads by owner. Ignore numeric padding in text and monospace measurements and observer and subtype boot profiles. ArrayGrid compares selected fields and destinations as documented in arraygrid.md.',
    skipped: catalog.probes.map(p => p.id).filter(id => !entries.has(id)),
    cases: [],
  };
  for (const id of selected) {
    let result;
    try {
      result = await runCase(id, options, directory, catalog);
    } catch (error) {
      result = { id, results: [problem(error)] };
    }
    report.cases.push(result);
    for (const row of result.results) {
      const target = [id, row.simulator, row.status, row.reason].filter(Boolean).join(' ');
      const events = row.device?.expected
        ? ' (' + row.device.matching + '/' + row.device.expected + ' matching trace rows)'
        : '';
      console.log(target + events);
      for (const [name, comparison] of [
        ['device trace', row.device],
        ['device outcomes', row.device?.outcomes],
        ['device timing', row.device?.timing],
        [result.focusFrame ? 'device ring' : 'device bars', row.geometry],
        ['engine trace', row.baseline],
        ['engine timing', row.baseline?.timing],
      ]) {
        if (!comparison) continue;
        const first = comparison.first;
        if ((name === 'device outcomes' || name.endsWith('timing')) && comparison.expected)
          console.log(' ', name, comparison.matching + '/' + comparison.expected);
        if (first)
          console.log(' ', name, first.line, 'expected', first.expected ?? '<end>', 'got', first.actual ?? '<end>');
        else if (name === 'device bars')
          console.log(' ', name, comparison.status, comparison.actual?.length ?? 0, 'bars');
        else if (name === 'device ring') console.log(' ', name, comparison.status, comparison.actual);
      }
    }
    if (result.skipped?.length) console.log('Skipped:', result.skipped.join(', '));
  }
  writeFileSync(join(directory, 'report.json'), JSON.stringify(report, undefined, 2) + '\n');
  console.log(report.tolerances, report.skipped.length, 'unselected. Report:', join(directory, 'report.json'));
  return report;
}

if (import.meta.main) {
  const string = { type: 'string' };
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { checkout: string, modules: string, out: string, references: string },
  });
  if (
    !values.checkout ||
    !values.modules ||
    !values.out ||
    !positionals.length ||
    (values.references && !positionals.some(supportsRefresh))
  ) {
    throw new Error(
      'Usage: node replay.mjs --checkout <checkout> --modules <node_modules> --out <dir> [--references <accepted>] <probe> ...'
    );
  }
  const report = await replay(values, positionals);
  if (report.cases.some(c => c.results.some(r => r.status !== 'pass'))) process.exitCode = 1;
}
