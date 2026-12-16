// Convert sampled native states, not simulated navigation or estimated node counts.
// IDs survive a trip to the pool. Track sibling order when the sticky row is reparented.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [verticalLog, horizontalLog, destination] = process.argv.slice(2);
const plan = [];
const changes = [];
const probe = 1000;
function step(phase, focus, ops, checkpoint) {
  plan.push({ phase, focus, checkpoint, writes: ops.filter(op => op.kind === 'set').length, operations: ops.length });
  changes.push(ops);
}
const set = (uid, name, value) => ({ kind: 'set', uid, name, value });
const create = (uid, name) => ({ kind: 'new', uid, name });
const append = (uid, parent) => ({ kind: 'append', uid, parent });
const remove = (uid, parent) => ({ kind: 'remove', uid, parent });

async function capture(file, scenario, vertical) {
  const text = (await readFile(file, 'utf8')).split('------ Running dev').at(-1);
  const result = JSON.parse(text.match(/^HS_PERF_RESULT (.+)$/m)[1]);
  assert.equal(result.scenario, scenario);
  assert.equal(result.validMeasuredRuns, 10);
  assert.equal(result.invalidMeasuredRuns, 0);
  const samples = [...text.matchAll(/^SPIKE_FRAME (.+)$/gm)].map(match => JSON.parse(match[1]));
  assert.deepEqual(samples[0][0], [0, 0]);
  assert.deepEqual(samples.at(-1)[0][0], vertical ? 9 : 0);
  if (!vertical) assert(result.scenarioEvidenceSamples.every(e => e.cellRebindings > 0 && e.completedCycles === 2));
  const known = new Map();
  const children = new Map([[0, []]]);
  let previous = new Map();
  let pinned = false;
  let rebound = false;
  const label = samples[0][1].find(([, , , fields]) => fields.text === (vertical ? 'Sticky header' : 'Item 0'));
  const uid = label[0];
  let lastKey;
  for (const [index, [focus, snapshot]] of samples.entries()) {
    const ops = [];
    const current = new Map(snapshot.map(([uid, parent]) => [uid, parent]));
    assert.equal(current.size, snapshot.length);
    const positions = new Map();
    // Detached subtrees can be reused, so detach only the roots that actually changed parent.
    for (const [uid, parent] of previous) {
      if (current.get(uid) !== parent && (parent === 0 || current.has(parent))) {
        ops.push(remove(uid, parent));
        const list = children.get(parent);
        assert(list.includes(uid));
        list.splice(list.indexOf(uid), 1);
      }
    }
    for (const [uid, parent, type, fields] of snapshot) {
      assert(uid > 0 && uid < probe);
      const prior = known.get(uid);
      if (!prior) {
        ops.push(create(uid, type));
        children.set(uid, []);
      } else {
        assert.equal(type, prior.type);
        if (fields.text?.startsWith('Item ') && fields.text !== prior.fields.text) rebound = true;
        if (type === 'Group' && parent !== previous.get(uid) &&
            snapshot.some(([, p, , f]) => p === uid && f.text === 'Sticky header')) pinned = true;
      }
      // The host's only clipping rectangles are unbounded pool resets and native sentinels.
      const clip = fields.clippingrect;
      assert(!clip.width || (clip.x < 0 && clip.y < 0 && clip.width >= 30000 && clip.height >= 30000));
      delete fields.clippingrect;
      for (const [name, value] of Object.entries(fields)) {
        if (JSON.stringify(prior?.fields[name]) !== JSON.stringify(value)) ops.push(set(uid, name, value));
      }
      const list = children.get(parent);
      const position = positions.get(parent) ?? 0;
      positions.set(parent, position + 1);
      if (list[position] !== uid) {
        if (list.includes(uid)) {
          ops.push(remove(uid, parent));
          list.splice(list.indexOf(uid), 1);
        }
        if (position === list.length) ops.push(append(uid, parent));
        else ops.push({ kind: 'insert', uid, parent, index: position, before: list[position] });
        list.splice(position, 0, uid);
      }
      known.set(uid, { type, fields });
    }
    // Read back the very same native label after a parent or binding change.
    const parents = [];
    for (let node = uid; node; node = current.get(node)) parents.unshift(node);
    const text = known.get(uid).fields.text;
    const key = vertical ? parents.join('/') : text;
    let checkpoint;
    if (current.has(uid) && key !== lastKey) {
      const route = parents.map((node, i) => children.get(parents[i - 1] ?? 0).indexOf(node));
      const y = parents.reduce((sum, node) => sum + known.get(node).fields.translation[1], 0);
      checkpoint = { uid, text, route, y };
      lastKey = key;
    }
    previous = current;
    if (index === 0 && vertical) {
      ops.push(create(probe, 'Label'), set(probe, 'width', 520), set(probe, 'height', 68),
        set(probe, 'translation', [1320, 20]), set(probe, 'text', 'Press OK'), append(probe, 0));
      step('mount', focus, ops, checkpoint);
      step('change', focus, [set(probe, 'text', 'OK received'), set(probe, 'color', 0x61e7beff)]);
      step('remove', focus, [remove(probe, 0)]);
    } else {
      step(!index ? 'switch' : vertical ? 'vertical' : 'horizontal', focus, ops, checkpoint);
    }
  }
  assert(vertical ? pinned : rebound, 'The captured object identities must demonstrate the requested scenario');
  step(vertical ? 'clear' : 'dispose', [-1, -1], [remove(1, 0)]);
}
await capture(verticalLog, 'cv-vertical-longpress-floating', true);
await capture(horizontalLog, 'cv-horizontal-disabled-recycling', false);
const data = JSON.stringify({ plan, changes });
await writeFile(destination, data);
console.log({ sha256: createHash('sha256').update(data).digest('hex'), steps: plan.length,
  writes: plan.reduce((n, p) => n + p.writes, 0), operations: changes.flat().length });
