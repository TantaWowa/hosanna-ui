import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { arrayGridCases, arrayGridTrace } from './arraygrid.mjs';
import { readCatalog } from './catalog.mjs';
import { prepareProbe, supportsRefresh } from './probes.mjs';
import { replay, ringResult, traceResult } from './replay.mjs';

const select = 'grid-ok-midmotion-probe';
const motion = 'grid-focus-motion-probe';
const short = 'rowlist-short-row-probe-';
const refill = 'focus-populate-buttons-probe-grid';
const removal = 'rowlist-row-removal-probe';
const empty = 'rowlist-empty-row-probe';

// ProbeScene truncates fractions to hundredths. An initial frame that
// advances less than 0.01 can repeat the previous position. Keep the
// strict replay intact and tolerate only that prefix in the live test.
function okOrder(events) {
  const previous = new Map([
    ['currFocusRow', '0'],
    ['currFocusColumn', '0'],
  ]);
  return events.filter((event, index) => {
    const [axis, value] = event.split('=');
    if (!previous.has(axis) || value === 'moving') return true;
    const duplicate = previous.get(axis) === value;
    previous.set(axis, value);
    return !(duplicate && events[index - 1]?.startsWith('itemUnfocused=') && events[index + 1] === axis + '=moving');
  });
}

test('OK preserves duplicate focus and callback order across different frame rates', () => {
  const events = [
    'MANUAL|press',
    'scrollingStatus=true',
    'itemUnfocused=8',
    'currFocusRow=0.6',
    'itemFocused=12',
    'scrollingStatus=false',
    'currFocusRow=1',
    'itemFocused=12',
    'itemSelected=12',
  ];
  const timed = (events, delay) => events.map((event, i) => 'PROBE|' + i * delay + '|' + event);
  const compare = observed => traceResult(select, timed(events, 10), timed(observed, 17));
  assert.equal(compare(events.toSpliced(3, 1, 'currFocusRow=0.1', 'currFocusRow=0.7')).status, 'pass');
  const firstFrame = events.toSpliced(3, 0, 'currFocusRow=0');
  const order = lines => okOrder(arrayGridTrace(select, timed(lines, 17)).events);
  assert.equal(compare(firstFrame).status, 'mismatch');
  assert.deepEqual(order(firstFrame), order(events));
  assert.notDeepEqual(order(firstFrame.with(3, 'currFocusRow=2')), order(events));
  assert.notDeepEqual(order(firstFrame.toSpliced(4, 1)), order(events));
  for (const changed of [
    events.toSpliced(3, 1),
    events.with(3, 'currFocusColumn=0.6'),
    events.with(6, 'currFocusRow=2'),
    events.toSpliced(7, 1),
    events.with(4, events[5]).with(5, events[4]),
  ]) {
    const result = compare(changed);
    assert.equal(result.status, 'mismatch');
    assert.equal(result.outcomes.status, 'pass');
  }
  assert.equal(compare(events.with(-1, 'itemSelected=8')).outcomes.status, 'mismatch');
  assert.equal(compare(events.slice(0, -1)).outcomes.status, 'mismatch');
});

test('a missing wrap callback fails that step without misaligning the next one', () => {
  const steps = [
    'PROBE|01|50|step|6 key:Up',
    'PROBE|await|Up',
    'PROBE|02|80|lf|A.itemFocused=3',
    'PROBE|03|90|lf|A.scrollingStatus=false',
    'PROBE|04|150|step|7 key:Right',
    'PROBE|await|Right',
    'PROBE|05|170|lf|A.itemFocused=4',
    'PROBE|done',
  ];
  const result = traceResult(motion, steps, steps.toSpliced(3, 1));
  assert.equal(result.status, 'mismatch');
  assert.match(result.first.expected, /6 key:Up/);
  assert.equal(result.matching, result.expected - 1);
  assert.equal(result.outcomes.matching, 2);
  const missingFocus = traceResult(motion, steps, steps.toSpliced(2, 1));
  assert.equal(missingFocus.outcomes.matching, 1);
  assert.equal(missingFocus.outcomes.first.actual, '6 key:Up');
  assert.equal(traceResult(motion, steps, steps.slice(0, -1)).status, 'mismatch');
});

test('ring comparison catches a one-pixel shift and rejects missing or scaled frames', async () => {
  const frame = (left, width = 1280) => {
    const pixels = Buffer.alloc(width * 720 * 3);
    if (left) {
      for (let y = 103; y < 223; y++) {
        for (let x = left; x < left + 160; x++) {
          if (x === left || x === left + 159 || y === 103 || y === 222) {
            const i = (y * width + x) * 3;
            pixels.fill(245, i, i + 3);
          }
        }
      }
    }
    return sharp(pixels, { raw: { width, height: 720, channels: 3 } })
      .png()
      .toBuffer();
  };
  const reference = await frame(78);
  assert.equal((await ringResult(reference, reference)).status, 'pass');
  assert.deepEqual((await ringResult(reference, await frame(79))).first, { line: 1, expected: 78, actual: 79 });
  assert.equal((await ringResult(reference, await frame())).status, 'missing');
  await assert.rejects(ringResult(reference, await frame(78, 640)), /HD frame/);
});

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const modules = process.env.BRS_ENGINE_MODULES;
const catalog = checkout && readCatalog(checkout);
const prepare = id => prepareProbe(checkout, id, catalog);
const pinned = { skip: !checkout };

test('original grid variants retain a matching control and a real slot-size mismatch', pinned, () => {
  for (const resolution of ['hd', 'fhd']) {
    const {
      id,
      references: { device, engine },
    } = prepare('grid-rect-probe-' + resolution);
    const rects = (trace, name) => trace.lines.filter(line => line.startsWith('PROBE|' + name + '|'));
    const compare = name => traceResult(id, rects(device, name), rects(engine, name));
    assert.equal(compare('mg_base').matching, 5);
    assert.equal(compare('mg_base').status, 'pass');
    const mismatch = compare('mg_2x2');
    assert.equal(mismatch.status, 'mismatch');
    assert.match(mismatch.first.expected, /item0\|p=\{0,0,200,50\}/);
    assert.match(mismatch.first.actual, /item0\|p=\{0,0,100,100\}/);
  }
});

test('all recorded grid prompts, boundaries, wraps and holds match their input plan', pinned, () => {
  const probe = prepare(motion);
  const { device, engine } = probe.references;
  const prompts = device.lines.filter(line => line.startsWith('PROBE|await|'));
  assert.equal(prompts.length, 48);
  assert.equal(probe.steps.length, prompts.length);
  for (const [i, step] of probe.steps.entries()) {
    assert.match(prompts[i], step.stop);
    const prompt = prompts[i].split('|')[2];
    if (prompt === 'Down_Down') assert.deepEqual(step.inputs, [{ key: 'down' }, { key: 'down', atMs: 150 }]);
    else if (prompt.startsWith('Hold'))
      assert.deepEqual(step.inputs, [{ key: prompt.slice(4).toLowerCase(), holdMs: 1200 }]);
    else assert.equal(step.key, prompt.toLowerCase());
  }
  const { outcomes } = arrayGridTrace(motion, device.lines);
  assert.equal(outcomes.length, 72);
  assert.equal(outcomes.filter(step => step.includes('.itemFocused=')).length, 56);
  for (const [step, grid] of [
    [26, 'GW'],
    [62, 'PW'],
  ]) {
    assert.ok(outcomes.includes(step + ' key:Down_Down ' + grid + '.itemFocused=1'));
    assert.ok(outcomes.includes(step + 1 + ' hold:Down ' + grid + '.itemFocused=13'));
    assert.ok(outcomes.includes(step + 3 + ' key:Up ' + grid + '.itemFocused=12'));
  }
  assert.equal(traceResult(motion, device.lines, engine.lines).outcomes.matching, 68);
});

test('list and RowList probes preserve rapid inputs and all held-key landings', pinned, () => {
  for (const [id, prompts, groups, actions] of [
    ['list-focus-motion-probe', 32, 59, 56],
    ['rowlist-focus-motion-probe', 33, 58, 57],
  ]) {
    const probe = prepare(id);
    const { lines } = probe.references.device;
    const markers = lines.filter(line => line.startsWith('PROBE|await|')).slice(0, prompts);
    assert.equal(probe.steps.length, prompts);
    assert.equal(probe.keys.length, 36);
    for (const [i, step] of probe.steps.entries()) assert.match(markers[i], step.stop);
    const { events, outcomes } = arrayGridTrace(id, lines);
    assert.equal(events.length, groups);
    assert.equal(outcomes.length, actions);
    if (id.startsWith('list-')) {
      // The original Express log published both landings in three of
      // four double presses. Keep that timing-sensitive difference visible.
      assert.ok(outcomes.includes('5 key:Down_Down LF.itemFocused=5 LF.itemFocused=6'));
      assert.ok(outcomes.includes('33 key:Down_Down MF.itemFocused=6'));
      assert.deepEqual(
        outcomes.filter(s => s.includes('hold:Down')).map(s => s.split('=').at(-1)),
        ['9', '1', '9', '1']
      );
    } else {
      assert.ok(outcomes.includes('9 hold:Right RF.rowItemFocused=[0,1,] RF.rowItemFocused=[0,4,]'));
      assert.ok(outcomes.includes('11 hold:Down RF.rowItemFocused=[1,0,] RF.rowItemFocused=[3,0,]'));
      assert.ok(!events.some(s => s.includes('list:ZR')));
      const swap = lines.findIndex(line => line.includes('R0I0.rowHasFocus=false'));
      assert.equal(traceResult(id, lines, lines.toSpliced(swap, 1)).status, 'mismatch');
    }
  }
});

test('focus transfer distinguishes a moving axis from an early landing and a lost notification', pinned, () => {
  const id = 'focus-motion-edge-probe';
  const { lines } = prepare(id).references.device;
  const { events, outcomes } = arrayGridTrace(id, lines);
  assert.equal(events.length, 53);
  assert.equal(outcomes.length, 20);
  const sample = lines.findIndex(line => line.includes('A2 pre|'));
  const position = value => lines.with(sample, lines[sample].replace(/currFocusRow=[^ ]+/, 'currFocusRow=' + value));
  assert.equal(traceResult(id, lines, position(1.5)).status, 'pass');
  assert.equal(traceResult(id, lines, position(3)).status, 'mismatch');
  assert.equal(traceResult(id, lines, lines.toSpliced(sample, 1)).outcomes.status, 'mismatch');
});

test('short rows use identical inputs and unchanged source with distinct device outcomes', pinned, () => {
  const wrap = prepare(short + 'fixedFocusWrap');
  for (const [style, count, back, last] of [
    ['fixedFocusWrap', 10, '1,0', '0,5'],
    ['fixedFocus', 10, '1,1', '0,5'],
    ['floatingFocus', 9, '1,1', '0,1'],
  ]) {
    const probe = prepare(short + style);
    assert.deepEqual(probe.zip, wrap.zip);
    assert.equal(probe.launch.style, style);
    assert.equal(probe.references.device.variant, style + '-os16.0');
    assert.equal(probe.references.engine, undefined);
    assert.deepEqual(probe.keys, [...Array(5).fill('right'), 'down', 'right', 'down', 'up', 'up']);
    const { outcomes } = arrayGridTrace(probe.id, probe.references.device.lines);
    assert.equal(outcomes.length, count);
    assert.deepEqual(outcomes.slice(-2), ['rowItemFocused=' + back, 'rowItemFocused=' + last]);
  }
  const mid = prepare(select);
  const rest = prepare(select + '-rest');
  assert.deepEqual(mid.zip, rest.zip);
  assert.equal(mid.references.engine, undefined);
  assert.deepEqual(mid.keys.slice(-3), ['left', 'left', 'select']);
  assert.equal(rest.steps[1].inputs[1].atMs, 650);
  for (const id of arrayGridCases.keys()) assert.equal(supportsRefresh(id), false);
});

test('content indices, refill order and both row-removal sizes have independent controls', pinned, () => {
  const observed = id => {
    const { device, engine } = prepare(id).references;
    const comparison = traceResult(id, device.lines, engine.lines);
    assert.equal(comparison.outcomes.status, 'pass');
    if (id !== removal) assert.equal(comparison.status, 'pass');
    else assert.match(comparison.first.expected, /title=banner-0 /);
    return arrayGridTrace(id, device.lines);
  };
  const pairs = observed(empty).outcomes.map(row => row.split('=')[1]);
  assert.deepEqual(pairs, ['[0,-1]', '[1,0]', '[2,-1]', '[3,1]', '[1,1]']);
  const a6 = observed(refill).events.filter(row => row.startsWith('A6|'));
  assert.deepEqual(
    a6.map(row => row.split('|')[1]),
    ['begin', 'cleared', 'returned', 'itemFocused', 'settled']
  );
  assert.match(a6.at(-1), /itemFocused=3 count=8$/);
  const removed = observed(removal);
  for (const [name, size] of [
    ['A', 'w=1600 h=100'],
    ['B', 'w=220 h=300'],
  ]) {
    const events = removed.events.filter(row => row.startsWith('down|' + name + '|title=recommended-0 '));
    assert.equal(events.length, 1);
    assert.ok(events[0].includes('rowIndex=1 index=0 ' + size));
    assert.ok(events[0].endsWith(' focus=true'));
  }
});

test(
  'both Edge previews select the target during motion, after it settles and after two queued Left presses',
  {
    skip: !checkout || !modules,
    timeout: 60_000,
  },
  async t => {
    const out = mkdtempSync(join(tmpdir(), 'sg-selection-'));
    t.after(() => rmSync(out, { recursive: true, force: true }));
    const report = await replay({ checkout, modules, out }, [select, select + '-rest']);
    for (const entry of report.cases) {
      assert.deepEqual(
        entry.provenance.map(p => p.source),
        ['device']
      );
      assert.deepEqual(
        entry.results.map(r => r.simulator),
        ['hosanna', 'engine']
      );
      for (const result of entry.results) {
        // Destination agreement alone says nothing about the motion.
        assert.equal(result.device?.outcomes.status, 'pass', JSON.stringify(result));
        assert.equal(result.device.outcomes.matching, entry.id === select ? 4 : 3);
        assert.equal(result.baseline, undefined);
      }
      // On Roku, early OK republishes focus, settled OK does not.
      const expected = arrayGridTrace(entry.id, prepare(entry.id).references.device.lines).events;
      const observed = simulator => {
        const lines = readFileSync(join(report.directory, entry.id, simulator + '.txt'), 'utf8')
          .trim()
          .split('\n');
        return arrayGridTrace(entry.id, lines).events;
      };
      assert.deepEqual(okOrder(observed('hosanna')), expected);
      const dispatch = event => /^(itemFocused|itemUnfocused|itemSelected|scrollingStatus)=/.test(event);
      assert.deepEqual(observed('engine').filter(dispatch), expected.filter(dispatch));
    }
  }
);

test(
  'both Edge previews keep the fixed short row in slot zero and re-enter on column one',
  {
    skip: !checkout || !modules,
    timeout: 45_000,
  },
  async t => {
    const out = mkdtempSync(join(tmpdir(), 'sg-short-row-'));
    t.after(() => rmSync(out, { recursive: true, force: true }));
    const report = await replay({ checkout, modules, out }, [short + 'fixedFocus']);
    const [entry] = report.cases;
    assert.equal(entry.results.length, 2);
    assert.equal(entry.results[0].device.status, 'pass');
    assert.equal(entry.results[0].geometry.status, 'pass');
    for (const result of entry.results) {
      assert.equal(result.device?.outcomes.matching, 10, JSON.stringify(result));
      assert.equal(result.device.outcomes.status, 'pass');
      const center = ([x, y, w, h]) => [x + w / 2, y + h / 2];
      // The CLI also compares extents. Border thickness is still different.
      assert.deepEqual(center(result.geometry.actual), center(result.geometry.expected));
    }
  }
);
