import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { REVISION } from './catalog.mjs';
import { compareLines, prepareProbe, readOverrides, validateOverride } from './probes.mjs';
import { blueBars, geometryResult, outputDirectory, replay, traceResult } from './replay.mjs';
import { runSimulator } from './simulators.mjs';

const focus = 'setfocus-return-probe';
const text = 'text-fitting-probe';
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sg-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('compares observer order and values, retaining the first difference including missing rows', () => {
  const expected = ['PROBE|set|value=1', 'PROBE|fire|calls=1', 'PROBE|done'];
  assert.equal(traceResult(focus, expected, [...expected]).status, 'pass');
  const changed = ['PROBE|set|value=1', 'PROBE|fire|calls=2', 'PROBE|fire|calls=2', 'PROBE|done'];
  const result = traceResult(focus, expected, changed);
  assert.equal(result.status, 'mismatch');
  assert.deepEqual(result.first, { line: 2, expected: expected[1], actual: changed[1] });
  assert.equal(compareLines(expected, [...expected].reverse()).line, 1);
  assert.equal(compareLines(expected, expected.slice(0, 2)).line, 3);
  assert.equal(traceResult(focus, [], expected).status, 'missing');
  assert.equal(traceResult(focus, expected, undefined).status, 'missing');
});

test('Timer compares event order separately from timing and excludes only the boot profile', () => {
  const expected = ['PROBE|000|boot|start', 'PROBE|001|x.onFire|control=start at=5', 'PROBE|002|x.onControl|data=stop'];
  const compare = lines => traceResult('timer-control-probe', expected, lines);
  const actual = [expected[0], 'PROBE|000|boot|device model=Ultra os=16.0', ...expected.slice(1)];
  assert.equal(compare(actual).matching, 3);
  assert.equal(compare(actual).timing.status, 'pass');
  actual[2] = actual[2].replace('at=5', 'at=6');
  assert.equal(compare(actual).status, 'pass');
  assert.equal(compare(actual).timing.status, 'mismatch');
  assert.equal(compare(actual.slice(0, -1)).status, 'mismatch');
  assert.equal(compare([...actual, actual[3]]).status, 'mismatch');
  assert.equal(compare([actual[0], actual[3], actual[2]]).status, 'mismatch');
  assert.equal(compare([actual[0], actual[2].replace('start', 'stop'), actual[3]]).status, 'mismatch');
});

test('float reads allow interleaving but catch missing, duplicate, mistyped and reordered deliveries', () => {
  const id = 'float-field-read-paths-probe';
  const [a, b, c, d] = ['fn.getData|a', 'port.getData|a', 'task.direct|a', 'task.direct|b'].map(
    path => 'PROBE|' + path + '|roFloat'
  );
  const compare = rows => traceResult(id, [a, b, c, d], ['PROBE|start', ...rows, 'PROBE|done']);
  assert.equal(compare([a, c, d, b]).status, 'pass');
  assert.equal(compare([a, b, c]).status, 'mismatch');
  assert.equal(compare([a, a, b, c, d]).status, 'mismatch');
  assert.equal(compare([a, b, c, d.replace('roFloat', 'Integer')]).matching, 3);
  assert.equal(compare([a, b, d, c]).status, 'mismatch');
});

test('compares every text checkpoint with only numeric Print padding removed', () => {
  const page = ['PROBE|page| 1', 'PROBE|widths|x= 123 |y= 4 ', 'PROBE|page| 2'];
  const result = traceResult(text, page, ['PROBE|page|1', 'PROBE|widths|x=123|y=4', 'PROBE|page|2']);
  assert.equal(result.status, 'pass');
  assert.equal(result.skipped, 0);
  assert.equal(traceResult(text, page, page.slice(0, 1)).status, 'mismatch');
  assert.equal(traceResult(text, page, [page[0], page[1].replace('123', '124'), page[2]]).first.line, 2);
});

test('restricts exclusions to observer and subtype boot metadata', () => {
  const device = ['PROBE|boot|device|model=Roku os=15.0', 'PROBE|c1|calls=1'];
  const simulator = ['PROBE|boot|device|model=TV os=16.0', 'PROBE|c1|calls=2'];
  assert.equal(traceResult('observer-dispatch-mutation-probe', device, simulator).first.line, 2);
  assert.equal(traceResult(focus, device, simulator).first.line, 1);
  const subtype = 'group-subtype-hierarchy-probe';
  const env = ['PROBE|env|model=3930X os=16.0'];
  assert.equal(traceResult(subtype, env, ['PROBE|env|model=4850X os=16.1.4']).status, 'pass');
  assert.equal(traceResult(subtype, env, ['PROBE|env|model=4850X os=bad']).status, 'mismatch');
});

test('measures connected bar bounds including antialiased corners and catches one-pixel shifts', async () => {
  const pixels = Buffer.alloc(1920 * 1080 * 3);
  for (let y = 20; y < 24; y++) {
    const end = y === 20 || y === 23 ? 199 : 200;
    for (let x = 0; x < end; x++) pixels[(y * 1920 + x) * 3 + 2] = 255;
  }
  const png = await sharp(pixels, { raw: { width: 1920, height: 1080, channels: 3 } })
    .png()
    .toBuffer();
  assert.deepEqual(await blueBars(png), [[0, 20, 200, 4]]);
  const bars = Array.from({ length: 6 }, (_, index) => [10, 10 + index * 20, 200, 4]);
  const shifted = structuredClone(bars);
  shifted[2][0]++;
  assert.equal(geometryResult(bars, shifted).first.line, 3);
  assert.equal(geometryResult(bars, []).status, 'mismatch');
  assert.equal(geometryResult([], []).status, 'missing');
});

test('overrides require the reviewed input, profile, keys and a complete, ordered trace', t => {
  const dir = temporary(t);
  const lines = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'A2', 'B2', 'C2', 'D2', 'E2'].map(
    name => 'PROBE|' + name + '|ret=true hasFocus=true inChain=true chain=/sample'
  );
  lines.push('PROBE|done');
  const probe = { id: focus, resolution: 'hd', keys: [], references: { device: { lines }, engine: { lines } } };
  const device = {
    id: focus,
    source: 'device',
    resolution: 'hd',
    displayResolution: '1920x1080',
    keys: [],
    revision: REVISION,
    model: '4850X',
    os: '16.0.1',
    lines,
  };
  const engine = {
    id: focus,
    source: 'engine',
    resolution: 'hd',
    displayResolution: '1280x720',
    keys: [],
    revision: REVISION,
    engineVersion: '2.7.4',
    sceneGraphVersion: '0.7.4',
    lines,
  };
  assert.deepEqual(readOverrides(probe, dir), {});
  mkdirSync(join(dir, focus));
  const file = join(dir, focus, 'device.json');
  writeFileSync(file, JSON.stringify(device));
  assert.deepEqual(readOverrides(probe, dir), { device });
  assert.equal(validateOverride(probe, 'engine', engine), engine);
  assert.throws(() => validateOverride(probe, 'engine', { ...engine, sceneGraphVersion: '0.7.3' }));
  for (const bad of [
    { id: text },
    { source: 'engine' },
    { revision: 'old' },
    { resolution: 'fhd' },
    { keys: ['up'] },
    { model: 'private' },
    { extra: true },
    { lines: lines.slice(1) },
    { lines: [lines[1], ...lines.slice(1)] },
  ]) {
    writeFileSync(file, JSON.stringify({ ...device, ...bad }));
    assert.throws(() => readOverrides(probe, dir), /provenance|trace/);
  }
});

test('isolates outputs and refuses Git paths and unknown apps before executing anything', t => {
  const root = temporary(t);
  assert.notEqual(outputDirectory(root), outputDirectory(root));
  assert.throws(() => outputDirectory(import.meta.dirname), /outside Git/);
  assert.throws(() => prepareProbe(root, 'unreviewed'), /Inventory only/);
});

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const modules = process.env.BRS_ENGINE_MODULES;
test('only the reviewed bytes go into the stable ZIP from the pinned checkout', { skip: !checkout }, () => {
  const probe = prepareProbe(checkout, focus);
  assert.equal(probe.references.device.os, '16.0');
  assert.equal(probe.references.device.lines.length, 13);
  assert.deepEqual(probe.zip, prepareProbe(checkout, focus).zip);
  const files = unzipSync(probe.zip);
  assert.deepEqual(Object.keys(files), ['manifest', 'source/main.brs', 'components/ProbeScene.xml']);
  for (const [path, contents] of Object.entries(files)) {
    assert.deepEqual(
      Buffer.from(contents),
      execFileSync('git', [
        '--no-lazy-fetch',
        '-C',
        checkout,
        'show',
        REVISION + ':test/simulator/probes/' + focus + '/' + path,
      ])
    );
  }
});

test(
  'concurrent offline runs use separate outputs and ports and match device geometry',
  {
    skip: !checkout || !modules,
    timeout: 60_000,
  },
  async t => {
    const options = { checkout, modules, out: temporary(t) };
    const runs = await Promise.all([replay(options, [text]), replay(options, [text])]);
    assert.notEqual(runs[0].directory, runs[1].directory);
    const results = runs.flatMap(run => run.cases[0].results);
    assert.equal(new Set(results.map(result => result.port)).size, 4);
    for (const result of results) {
      assert.equal(result.geometry.status, 'pass');
      assert.equal(result.geometry.actual.length, 6);
      assert.equal(result.device.skipped, 0);
      assert.equal(result.frames.length, 3);
      if (result.simulator === 'hosanna') assert.equal(result.device.status, 'pass');
      else assert.equal(result.device.first.line, 2);
      assert.ok(readFileSync(result.frames[0]).length > 0);
    }
  }
);

test(
  'the reference advances one page on Play and records both frames',
  {
    skip: !checkout || !modules,
    timeout: 30_000,
  },
  async t => {
    const first = prepareProbe(checkout, text);
    const probe = { ...first, steps: [first.steps[0]], keys: ['play'], stop: first.steps[1].stop };
    const run = await runSimulator({ probe, simulator: 'engine', modules, output: temporary(t) });
    assert.deepEqual(run.lines, first.references.engine.lines.slice(0, 3));
    assert.equal(run.frames.length, 2);
    assert.notDeepEqual(readFileSync(run.frames[0]), readFileSync(run.frames[1]));
  }
);

test('a missing accepted reference cannot silently fall back to upstream', { skip: !checkout }, async t => {
  const out = temporary(t);
  const report = await replay({ checkout, out, references: out }, [focus]);
  assert.equal(report.cases[0].results[0].status, 'missing');
});

test(
  'both simulators complete the focus trace and agree with Roku on focusable leaves',
  {
    skip: !checkout || !modules,
    timeout: 30_000,
  },
  async t => {
    const probe = prepareProbe(checkout, focus);
    const output = temporary(t);
    const leafCases = lines => lines.filter(line => /^PROBE\|[AB]2\|/.test(line));
    const expected = leafCases(probe.references.device.lines);
    assert.equal(expected.length, 2);
    for (const simulator of ['hosanna', 'engine']) {
      const run = await runSimulator({ probe, simulator, modules, output });
      assert.equal(run.lines.at(-1), 'PROBE|done');
      assert.equal(run.lines.length, probe.references.device.lines.length);
      assert.deepEqual(leafCases(run.lines), expected);
    }
  }
);

test(
  'a partial run missing its final checkpoint times out',
  { skip: !checkout || !modules, timeout: 30_000 },
  async t => {
    const probe = { ...prepareProbe(checkout, text), stop: /^PROBE\|never$/, timeout: 1000 };
    await assert.rejects(runSimulator({ probe, simulator: 'hosanna', output: temporary(t) }), { status: 'timeout' });
  }
);
