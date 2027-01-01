import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { prepareTaskProbe } from './probes.mjs';
import { runSimulator } from './simulators.mjs';

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const modules = process.env.BRS_ENGINE_MODULES;

// These scenarios have device observations in the pinned README files or
// self-reported invariants, not paired traces. Don't invent reference rows.
function scenario(id, verify) {
  const simulators = ['hosanna'];
  // The upstream README reports ~1.7 GB peak for its launch replay.
  if (modules && id !== 'port-observer-leak-probe') simulators.push('engine');
  for (const simulator of simulators) {
    test(simulator + ' ' + id, { skip: !checkout, timeout: 35_000 }, async t => {
      const probe = prepareTaskProbe(checkout, id);
      const output = mkdtempSync(join(tmpdir(), 'sg-task-'));
      t.after(() => rmSync(output, { recursive: true, force: true }));
      const { lines } = await runSimulator({ probe, simulator, modules, output });
      verify(lines);
    });
  }
}

test('Task cases exclude device queries and unbounded payload tests', () => {
  for (const id of ['set-port-invalid-probe', 'batch-drop', '../other'])
    assert.throws(() => prepareTaskProbe('', id), /Unknown offline Task probe/);
});

scenario('port-observer-leak-probe', lines => assert.match(lines.join(''), /^RESULT received=\s*200000$/));

scenario('task-mref-probe', lines => {
  assert.ok(lines.some(line => line.includes('VERDICT: `m` was COPIED')));
  assert.equal(lines.filter(line => line.endsWith('SAME instance')).length, 5);
  assert.ok(lines.includes("[MREF] m.task.payloadNode.title = 'changed-in-task'"));
  assert.ok(lines.includes("[MREF] m.caseD2.node.title = 'changed-via-D1'"));
  assert.ok(lines.some(line => /m.caseE.title\s*= 'changed-via-D1'/.test(line)));
});

scenario('rendezvous-probe', lines => {
  assert.deepEqual(
    lines.filter(line => line.includes(' END ') || line.includes('phaseDone = ')),
    [
      '### PHASE get END expected=5+1 sum= 205',
      '### RENDER phaseDone = get',
      '### PHASE set END expected=5+1',
      '### RENDER phaseDone = set',
      '### PHASE call END expected=5+1 sum= 1020',
      '### RENDER phaseDone = call',
      '### PHASE local END expected=0+1 total= 5050',
      '### RENDER phaseDone = local',
    ]
  );
});

// Streaming Stick, OS 15.3.4, task-fanout-batch-probe/README.md. Check
// each payload independently of the order in which the 20 workers finish.
scenario('dup-launch', lines => {
  const requests = lines.filter(line => line.startsWith('TASK SAW:'));
  assert.deepEqual(requests.sort(), Array.from({ length: 20 }, (_, i) => 'TASK SAW: [r' + (i + 1) + ']').sort());
  assert.ok(lines.includes('ROUNDS=20 DUPLICATED=0'));
});
scenario('render-port-read', lines => {
  assert.deepEqual(lines, ['PORT in init: type=roMessagePort', 'PORT on render: type=Invalid ifMessagePort=false']);
});
scenario('rerun-port', lines => {
  assert.deepEqual(
    lines.filter(line => line.startsWith('TASK SAW:')),
    [
      'TASK SAW: run 1: port=roMessagePort list=roArray timespan=roTimespan event=roSGNodeEvent',
      'TASK SAW: run 1: port=Invalid list=roArray timespan=roTimespan',
    ]
  );
});
scenario('function-observer-thread', lines => {
  assert.deepEqual(
    lines.filter(line => line.includes('OBSERVER ')),
    [
      'OBSERVER initObsTaskWrite=1 inTask=false',
      'OBSERVER runObsTaskWrite=2 inTask=false',
      'SCENE OBSERVER sceneObsTaskWrite=4',
      'OBSERVER runObsRenderWrite=3 inTask=false',
    ]
  );
});
scenario('onchange-thread', lines => {
  assert.deepEqual(lines.slice(0, 3), [
    'ONCHANGE fromRender=5 inTask=false port=Invalid',
    'TASK got port event: roSGNodeEvent',
    'ONCHANGE fromTask=7 inTask=false port=Invalid',
  ]);
});

for (const [id, expected] of [
  ['batch-throw', /^onChange ran=0 port events=41 caught=0 final field=100$/],
  ['reentrant-control', /^observer: n=0 inversions=0 \| port: n=3000 inversions=0 \| final field=3000$/],
  ['reentrant-onchange', /^observer: n=0 inversions=0 \| port: n=3000 inversions=0 \| final field=3000$/],
  ['single-reentrant', /^onChange n=0 inversions=0 missing=\[[\d,]+\] \| port n=30 \| final field=30$/],
  ['wait-in-handler', /^onChange n=0 inversions=0 \| port n=1000 \| final field=1000$/],
  ['stale-slot-restart', /^run 2: value at start=2 onChange=\[\] value at end=2$/],
]) {
  scenario(id, lines => {
    const reports = lines.filter(line => line.startsWith('TASK SAW: '));
    assert.equal(reports.length, 1);
    assert.match(reports[0].slice('TASK SAW: '.length), expected);
  });
}
