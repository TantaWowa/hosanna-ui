import assert from 'node:assert/strict';
import { journeys } from './journey.mjs';

export function verifySample({sample, nodes, ticks, labels, visible, sendKey, advance, idle, observers, treeEvents, anchor, timers, transfers}) {
  const {taps, delay} = journeys[sample];
  const states = {
    mixed:    ['01', '02', '03', '04', '03', '02', '01', '00', '01', '02', '01', '00'],
    sticky:   ['10', '20', '10', '00', '01', '10', '20', '10', '01', '00'],
    handover: ['--', '00', '01', '02', '03', '04', '05', '06', '05', '04', '03', '02', '01', '00', '--', '--'],
  };
  function atRest() {
    const tick = ticks.at(-1);
    assert.equal(tick[4], 0, 'Animation did not finish');
    assert.equal(tick[5], 1, 'Missing Task result');
    return tick[12] === 1 ? tick.slice(2, 4).join('') : '--';
  }
  const initial = sample === 'handover' ? '--' : '00';
  assert.equal(atRest(), initial);
  assert.ok(labels().length);
  const posters = () => nodes.filter(x => x.type === 'Poster' && visible(x) && x.values.uri?.startsWith('pkg:/'));
  assert.ok(posters().length);
  if (sample === 'mixed') {
    assert.ok(posters().some(x => x.values.loadSync && x.values.loadWidth === 300));
  } else {
    assert.ok(labels().some(x => x.values.font?.type === 'Font'));
    if (sample === 'handover') {
      assert.equal(labels().find(n => n.values.text === 'Top 1')?.values.font, 'font:LargeBoldSystemFont,32');
      assert.equal(labels().find(n => n.values.text === 'Top 1')?.values.vertAlign, 'center');
      const buttons = posters().filter(n => n.values.uri.endsWith('button-details-fhd.9.png'));
      assert.equal(buttons.length, 8);
      assert.ok(buttons.every(n => n.values.loadDisplayMode === 'limitSize'));
    }
    assert.ok(observers.size);
    for (const ref of observers) treeEvents.onNodeStringFieldChange(anchor, ref, 'loadStatus', 'ready');
    assert.equal(timers.size, 1, 'Coalesce image notifications');
    advance(200);
  }
  idle();
  const actual = [];
  for (const key of taps) {
    sendKey(' URDL'.indexOf(key), 28);
    advance(delay);
    actual.push(atRest());
  }
  assert.deepEqual(actual, states[sample]);
  assert.equal(atRest(), initial);
  idle();
  // Only the existing pinned layer changes parents. The same header and
  // four cells must pin twice and return twice before screen disposal.
  if (sample === 'sticky') {
    const list = nodes.find(n => n.values.id?.startsWith('collection_view_container_'));
    const pinned = nodes.find(n => n.values.id?.startsWith('sticky_rows_container_'));
    assert.ok(list && pinned);
    assert.equal(transfers.length, 20);
    const moved = new Set(transfers.map(t => t.child));
    assert.deepEqual([...moved].map(n => n.type).sort(), ['Group', 'Group', 'Group', 'Group', 'Label']);
    for (const node of moved) {
      const moves = transfers.filter(t => t.child === node);
      assert.equal(moves.length, 4);
      for (const [i, {from, to}] of moves.entries()) {
        assert.equal(from, i % 2 ? pinned : list);
        assert.equal(to, i % 2 ? list : pinned);
      }
      assert.equal(node.parent, list);
    }
  } else {
    assert.equal(transfers.length, 0);
  }
  const stale = [...observers];
  sendKey(6, 30);
  advance(400);
  assert.deepEqual(ticks.at(-1).slice(2, 4), [-1, -1]);
  assert.equal(posters().length, 0);
  // The app owns this offscreen measurement cache across screen lifetimes.
  assert.equal(labels().length, sample === 'mixed' ? 1 : 0);
  for (const label of labels()) {
    assert.equal(label.parent.values.id, '__measurementUtils');
    assert.equal(label.parent.values.translation.join(','), '-10000,-10000');
  }
  assert.equal(observers.size, 0, 'Leaked poster observer');
  for (const ref of stale) treeEvents.onNodeStringFieldChange(anchor, ref, 'loadStatus', 'failed');
  idle();
}
