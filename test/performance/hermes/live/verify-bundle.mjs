// Local contract for the actual SDK output. A deterministic TM sink and task
// event fixtures check the JS side only. Device proof is a separate run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const source = readFileSync(path.resolve(process.argv[2], 'hermes/dist-build/pkg-dir/source/compiled/index.js'), 'utf8');
const sample = process.argv[3];
const observers = new Set();
let treeEvents;
const nodes = [];
const detached = new Map();
const transfers = [];
const ticks = [];
const appliedAt = [];
const commands = [];
const errors = [];
const timers = new Map();
let next = 1;
let now = 0;
let active;
let transactions = 0;
let anchorNode;
function create(type) {
  const node = { type, children: [], parent: undefined, values: {} };
  nodes.push(node);
  return node;
}
const anchor = create('anchor');
function insert(parent, child, i) {
  assert.ok(active);
  assert.equal(child.parent, undefined);
  if (detached.has(child)) {
    transfers.push({child, from: detached.get(child), to: parent});
    detached.delete(child);
  }
  parent.children.splice(i, 0, child);
  child.parent = parent;
}
function write(_, node, key, value) {
  assert.ok(active);
  // LiveLabel's onChange replaces the native font. Track the actual target
  // so switching back to the cached embedded font is a change too.
  if (key === 'systemFontSpec') {
    assert.equal(node.type, 'Label');
    assert.match(value, /^font:\w+SystemFont,\d+$/);
    key = 'font';
  }
  if (key === 'clippingRect') assert.ok(value[2] > 0 && value[3] > 0, 'Zero-sized native clip');
  const identity = nodes.indexOf(node) + '.' + key;
  assert.ok(!active.has(identity), 'Two writes to ' + identity + ' in one transaction');
  active.add(identity);
  assert.notDeepEqual(value, node.values[key], 'Redundant write to ' + identity);
  node.values[key] = value;
}
const noop = () => {};
const roku = {
  LogLevel: { INFO: 2, ERROR: 4 },
  getRuntimeSingletonSync(name) { assert.equal(name, "LoggerAPI"); return { getLoggerRef: noop, logDevConsole: noop }; },
  Setup: { initApiObject(api) { anchorNode = api.anchorNode; treeEvents = api.treeManipulation; } },
  ComponentDeclarationApi: { declareComponent: noop, addIntField: noop, addStringField: noop, commit: noop },
  Transaction: {
    start() { assert.equal(active, undefined); active = new Set(); },
    end() { assert.ok(active); active = undefined; transactions++; },
  },
  InternStringApi: { internString: s => s },
  StructuredDataApi: { createArray: () => [], appendFloat: (a, v) => a.push(v) },
  TreeManipulationApi: {
    createNode(_, name) {
      assert.ok(active);
      if (name === 'LiveLabel') assert.ok(sample);
      return create(name === 'LiveLabel' ? 'Label' : name);
    },
    appendNode: (_, p, c) => insert(p, c, p.children.length),
    insertNodeBefore: (_, p, c, b) => insert(p, c, p.children.indexOf(b)),
    removeNode(_, parent, child) {
      assert.ok(active);
      assert.equal(child.parent, parent);
      parent.children.splice(parent.children.indexOf(child), 1);
      detached.set(child, parent);
      child.parent = undefined;
    },
    setNodePropString: write, setNodePropBool: write, setNodePropInt: write,
    setNodePropArray: write, setNodePropFloat: write,
    setNodePropNodeRef(_, node, key, ref) {
      assert.equal(key, 'font');
      assert.equal(ref.type, 'Font');
      assert.ok(ref.values.size > 0 && ref.values.uri.startsWith('pkg:/'));
      write(_, node, key, ref);
    },
    registerFieldChangeHandler(_, node, key) {
      assert.equal(node.type, 'Poster');
      assert.equal(key, 'loadStatus');
      assert.ok(!observers.has(node));
      observers.add(node);
    },
    unregisterFieldHandler(_, node, key) {
      assert.equal(key, 'loadStatus');
      assert.ok(observers.delete(node));
    },
  },
  AnchorManipulationEventApi: {
    onAnchorNodeStringPropChange(_, prop, value) {
      assert.ok(active);
      if (prop === 'taskCommand') commands.push(JSON.parse(value));
      else if (prop === 'applied') {
        ticks.push(value.split('|').map(Number));
        appliedAt.push(now);
      } else throw new Error('Unexpected output ' + prop);
    },
  },
};
vm.runInNewContext(source, {
  roku, performance: { now: () => now },
  console: { log: noop, info: noop, debug: noop, warn: noop, error: (...args) => errors.push(args.map(String).join(' ')) },
  setTimeout(callback, ms) {
    assert.equal(timers.size, 0, 'Only one pending frame per screen');
    assert.ok(ms > 0, 'A frame must yield to the event loop');
    const id = next++;
    timers.set(id, { callback, deadline: now + ms });
    return id;
  },
  clearTimeout: id => timers.delete(id),
}, {filename: 'index.js'});
function advance(ms) {
  const target = now + ms;
  while (timers.size) {
    const [id, timer] = [...timers].sort((a, b) => a[1].deadline - b[1].deadline)[0];
    if (timer.deadline > target) break;
    now = timer.deadline;
    timers.delete(id);
    timer.callback();
    assert.ok(transactions < 1000, 'Unexpected continuous render loop');
  }
  now = target;
  assert.deepEqual(errors, []);
}
const event = obj => anchorNode.updateAnchorNodePropString(anchor, 'taskEvent', JSON.stringify(obj));
const input = code => anchorNode.updateAnchorNodePropInt(anchor, 'input', code);
let seq = 0;
function sendKey(key, duration) {
  input(++seq * 100 + key * 2 + 1);
  advance(duration);
  input(++seq * 100 + key * 2);
}
function press(key, duration = 35) {
  sendKey(key, duration);
  const releaseAt = now;
  advance(600);
  if (key !== 6) verifyFocus();
  console.log({ key, duration, last: ticks.at(-1), transactions, nodes: nodes.length });
  return releaseAt;
}
function idle() {
  const before = transactions;
  advance(3000);
  assert.equal(transactions, before, 'Render callbacks while idle');
}
function visible(node) {
  if (node === anchor) return true;
  return !!node.parent && node.values.visible !== false && node.values.opacity !== 0 && visible(node.parent);
}
const labels = () => nodes.filter(n => n.type === 'Label' && visible(n));
function verifyFocus() {
  const [row, index] = ticks.at(-1).slice(2, 4);
  const selected = nodes.filter(n => n.type === 'Rectangle' && n.values.id === 'background' &&
    n.values.color === (0x85efe0ff | 0) && visible(n));
  assert.equal(selected.length, 1, 'Exactly one card must have focus');
  const code = selected[0].parent.children.find(n => n.values.id === 'code');
  assert.equal(code.values.text, '0' + (row + 1) + '   /   ' + String(index + 1).padStart(2, '0'));
  assert.equal(ticks.at(-1)[12], 1);
}
anchorNode.createAnchorNode('LiveHosanna', anchor);
input(1);
advance(200);
assert.deepEqual(commands.shift(), {control:'RUN', id:'default-0'});
event({id:'default-0',type:'TaskReady',state:'Idle'});
advance(100);
const request = commands.shift();
assert.equal(request.scope, 'File');
assert.equal(request.handler, 'ReadFile');
assert.equal(request.args.path, 'pkg:/live-title.txt');
event({id:request.id,state:'Completed',data:{success:true,text:sample ?? 'THE NIGHT SKY'}});
advance(300);
if (sample) {
  const { verifySample } = await import('./samples/verify.mjs');
  verifySample({sample, nodes, ticks, labels, visible, sendKey, advance, idle, observers, treeEvents, anchor, timers, transfers});
} else verifySky();

function verifySky() {
  assert.ok(labels().some(n=>n.values.text==='THE NIGHT SKY'));
  assert.deepEqual(ticks.at(-1).slice(2,6), [0,0,0,1]);
  verifyFocus();
  assert.ok(nodes.some(n => n.type === 'Group' && visible(n) &&
    n.values.clippingRect?.join(',') === '0,0,1920,900'), 'Collection viewport clip');
  idle();
  const first = labels().filter(n=>n.values.id==='code').map(node=>({node, parent:node.parent, code:node.values.text}));
  assert.ok(first.length >= 5);
  // A tap commits on release. With no simulated CPU cost, row setup and the
  // first actual card translation must fit into the next 60 Hz frame.
  const releaseAt = press(2);
  const firstMove = ticks.findIndex(tick => tick[1] > 0 && tick[14] > 0);
  assert.ok(firstMove >= 0, 'Missing position change after Right');
  assert.equal(ticks[firstMove][1], 2, 'Tap must wait for the real release');
  const firstMoveDelay = appliedAt[firstMove] - releaseAt;
  assert.ok(firstMoveDelay > 0 && firstMoveDelay <= Math.ceil(1000 / 60),
    'Row setup consumed a whole extra frame before the first translation');
  assert.deepEqual(ticks.at(-1).slice(2,4), [0,1]);
  press(2, 1800);
  const index = ticks.at(-1)[3];
  assert.ok(index > 9);
  assert.ok(ticks.some(t => t[1] > 0 && t[14] > 1), 'Group translations while scrolling');
  assert.ok(first.some(({node,parent,code}) => visible(node) && node.parent === parent && node.values.text !== code));
  press(3);
  assert.deepEqual(ticks.at(-1).slice(2,4), [1,0]);
  press(5);
  assert.ok(labels().some(n=>n.values.text==='Selected   /   2.1'));
  press(1);
  assert.deepEqual(ticks.at(-1).slice(2,4), [0,index]);
  press(4, 2300);
  assert.deepEqual(ticks.at(-1).slice(2,4), [0,0]);
  assert.deepEqual(ticks.at(-1).slice(10,12), [0,0], 'Stable parents and order during navigation');
  idle();
  // Close immediately after a tap, before row preparation can run.
  sendKey(2, 35);
  assert.equal(timers.size, 1);
  const beforeClose = transactions;
  press(6);
  assert.equal(transactions - beforeClose, 2, 'Unexpected timer after close');
  assert.equal(labels().length, 0);
  assert.deepEqual(ticks.at(-1).slice(2,4), [-1,-1]);
}
anchorNode.removeAnchorNode(anchor);
idle();
assert.deepEqual(errors, []);
assert.equal(transactions, ticks.length);
assert.equal(commands.length, 0);
console.log('Local SDK bundle contract passed');
