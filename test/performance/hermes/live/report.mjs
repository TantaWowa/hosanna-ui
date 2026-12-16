// Read only native SceneGraph observations from a live journey. These intervals
// end at the Scene observer. Pixel presentation requires independent swap data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const dirs = process.argv.slice(2);
if (!dirs.length) throw new Error('Supply one or more live run directories');
const topics = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const keyNames = ['right', 'right', 'down', 'OK', 'up', 'left', 'play'];
const round = n => Math.round(n * 1000) / 1000;
const asMs = us => round(us / 1000);
function stats(us) {
  assert.ok(us.length);
  const ordered = [...us].sort((a, b) => a - b);
  const pct = p => asMs(ordered[Math.ceil(p * ordered.length) - 1]);
  return { n: us.length, p50: pct(0.5), p95: pct(0.95), max: pct(1) };
}
function frame([at, text], i) {
  const [tick, seq, row, column, moving, loaded, work, flush, nodes, writes, moves, orders, focus, quiet, translations] =
    text.split('|').map(Number);
  assert.equal(tick, i + 1, 'Missing or out-of-order applied sample');
  return { at, tick, seq, row, column, moving, loaded, work, flush, nodes, writes, moves, orders, focus, quiet, translations };
}
function verifyCards(check, row, col, selected) {
  assert.equal(check.title, 'THE NIGHT SKY');
  assert.equal(check.selection, selected ? 'Selected   /   2.1' : '');
  assert.equal(check.reparented, 0);
  const cards = [...check.cards].sort((a, b) => a[3] - b[3] || a[2] - b[2]);
  assert.equal(cards.length, 18);
  for (let i = 0; i < cards.length; ++i) {
    const r = Math.floor(i / 6);
    const c = i % 6;
    const number = (r ? 0 : col) + c + 1;
    const title = row + r === 0 && topics[number - 1] || 'Field ' + number;
    const code = '0' + (row + r + 1) + '   /   ' + String(number).padStart(2, '0');
    const color = i === 0 ? 0x85efe0ff | 0 : 0x1b304cff;
    assert.deepEqual(cards[i], [title, code, 112 + 342 * c, 288 + 309 * r, color]);
  }
}
function analyse(dir) {
  const log = readFileSync(path.join(dir, 'device.log'), 'utf8');
  const { mode, ...hardware } = JSON.parse(readFileSync(path.join(dir, 'hardware.json')));
  assert.ok(['live', 'live-media'].includes(mode));
  assert.doesNotMatch(log, /LIVE_(JS|TX)_ERROR|runtime error|BrightScript Debugger>|Unhandled exception|EXIT_JAVASCRIPT_EXCEPTION/i);
  const driver = log.match(/^LIVE_START (hermes|hsc)/m)?.[1];
  assert.ok(driver, 'Missing live host');
  const js = driver === 'hermes';
  if (js) {
    assert.match(log, /LIVE_TASK event default-0 Idle/);
    const id = log.match(/LIVE_TASK request (\S+) File\.ReadFile/)?.[1];
    assert.ok(id && log.includes('LIVE_TASK event ' + id + ' Completed'));
  }
  assert.match(log, /^LIVE_SHUTDOWN/m);
  assert.equal(log.match(/^LIVE_RESULT /gm)?.length, 1);
  const { keys, checks, samples } = JSON.parse(log.match(/^LIVE_RESULT (.+)$/m)[1]);
  const frames = samples.map(frame);
  assert.equal(keys.length, keyNames.length * 2);
  for (const [i, event] of keys.entries()) {
    assert.equal(event.key, keyNames[Math.floor(i / 2)]);
    assert.equal(event.id, i + 1);
    assert.equal(event.pressed, i % 2 === 0);
    if (js) assert.ok(frames.some(f => f.seq === event.id), 'Missing input ' + event.id);
  }
  assert.equal(checks.length, 8);
  const far = frames[checks[2].frames - 1].column;
  assert.ok(far > 9);
  const expected = [[0, 0], [0, 0], [0, far], [1, 0], [0, far], [0, 0], [0, 0]];
  for (const [index, [row, col]] of expected.entries()) {
    const check = checks[index];
    const f = frames[check.frames - 1];
    assert.deepEqual([f.row, f.column, f.focus, f.loaded, f.moving], [row, col, 1, 1, 0]);
    if (js) assert.deepEqual([f.moves, f.orders, f.quiet], [0, 0, 2]);
    verifyCards(check, row, col, index >= 3);
  }
  assert.ok(checks[2].reused > 0, 'No identical native Label reused for a different card');
  const disposed = frames[checks[7].frames - 1];
  assert.deepEqual([disposed.row, disposed.column, disposed.focus, checks[7].title, checks[7].cards.length], [-1, -1, 0, '', 0]);
  const idle = [0, 5].map(i => ({
    ms: asMs(checks[i + 1].at - checks[i].at),
    ticks: checks[i + 1].frames - checks[i].frames,
  }));
  for (const window of idle) {
    assert.ok(window.ms >= 2000);
    if (js) assert.equal(window.ticks, 0);
  }

  // Compare only ticks reporting an active CollectionView animation during
  // either held key. Exclude the long-press threshold and stationary tail.
  const moving = frames.filter(f => f.moving && (f.seq === 3 || f.seq === 11));
  const gaps = moving.filter(f => f.tick > 1 && frames[f.tick - 2].seq === f.seq && frames[f.tick - 2].moving)
    .map(f => f.at - frames[f.tick - 2].at);
  assert.ok(moving.length > 60 && gaps.length);
  const firstMotionMs = [1, 5, 9].map(id => {
    const f = frames.find(f => f.seq >= id && f.seq <= id + 1 && f.moving);
    assert.ok(f, 'Missing animation for ' + id);
    return asMs(f.at - keys[id - 1].at);
  });
  const settled = frames[checks[6].frames - 1];
  const maxTranslations = js ? Math.max(...moving.map(f => f.translations)) : undefined;
  const workMs = f => asMs(f.work + f.flush);
  let firstRight;
  if (js) {
    assert.ok(maxTranslations > 1, 'Expected individual Group positions');
    // Only Hermes reports individual position writes. The animation flag
    // can change a tick or two before the first card actually moves.
    const position = frames.find(f => f.seq > 0 && f.translations > 0);
    assert.equal(position?.seq, 2, 'Expected a position change on the first Right tap');
    firstRight = {
      pressWorkMs: workMs(frames.find(f => f.seq === 1)),
      releaseWorkMs: workMs(frames.find(f => f.seq === 2)),
      keyToTranslationMs: asMs(position.at - keys[0].at),
      releaseToTranslationMs: asMs(position.at - keys[1].at),
    };
  }
  return {
    run: path.basename(dir), driver, mode, hardware,
    firstTickWorkMs: workMs(frames[0]),
    readyFromSceneInitMs: asMs(frames.find(f => f.loaded && f.focus).at),
    firstMotionMs, heldMotionTickMs: stats(moving.map(f => f.work + f.flush)), heldMotionIntervalMs: stats(gaps),
    heldMotionOver25Ms: gaps.filter(g => g > 25000).length,
    afterRightIndex: far, reusedLabels: checks[2].reused, idle,
    availableMemoryKB: checks.map(c => c.available),
    direct: js ? {
      firstRight,
      setterMs: stats(moving.map(f => f.flush)), maxTranslations, initialRefsIncludingAnchor: frames[0].nodes,
      finalRefsBeforeDisposal: settled.nodes, navigationMoves: settled.moves, navigationReorders: settled.orders,
      disposalMoves: disposed.moves - settled.moves, disposalReorders: disposed.orders - settled.orders,
      ticks: frames.length, writes: frames.reduce((total, f) => total + f.writes, 0),
    } : undefined,
  };
}
const results = dirs.map(analyse);
for (const r of results) {
  assert.deepEqual(r.hardware, results[0].hardware, 'Mixed targets');
  assert.equal(r.mode, results[0].mode, 'Keep media and timing runs separate');
}
console.log(JSON.stringify(results, undefined, 2));
