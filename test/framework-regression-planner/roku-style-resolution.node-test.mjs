import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { evaluateSamples, withSimulatorDirectory } from '../roku-style-resolution/run.mjs';

function rounds() {
  function card(horizontalAlignment) {
    return { horizontalAlignment, child: { horizontalAlignment } };
  }
  return Array.from({ length: 10 }, (_, round) => ({
    round,
    control: { count: 1800, ms: 120, unchanged: true, result: card('start') },
    cards: { count: 350, ms: 106, unchanged: true, result: card('left') },
    urls: { count: 175, ms: 60, unchanged: true, result: {
      hero: 'https://cdn/a-en.png', a: 'pkg:/b-en.avif', b: '//cdn/-en/a-en.jpg', c: '/js/ui-en.png',
      d: 'HTTP://a/a-en', e: 'user@locale.com', f: 'text@locale',
    } },
    pins: { count: 40, ms: 150, unchanged: true, result: {
      views: { base: [{ id: 'poster', width: 384, height: 216 }, { id: 'title' }, { id: 'label' }] },
      _dataMap: { constraints: [
        { viewId: 'title', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24] },
        { viewId: 'title', property: 'y', fn: 'pin', args: ['poster', 'top', 'top', 0] },
        { viewId: 'label', property: 'width', fn: 'fillX', args: ['cell', 'left', 'cell', 'right', 0, 40] },
      ] },
    } },
  }));
}

test('style budgets tolerate common host slowdown and outliers but catch regressions in every workload', () => {
  const samples = rounds();
  for (const sample of samples) {
    for (const name of ['control', 'cards', 'urls', 'pins']) sample[name].ms *= 3;
  }
  samples[0].cards.ms *= 10;
  assert.deepEqual(evaluateSamples(samples).failures, []);
  for (const name of ['cards', 'urls', 'pins']) {
    const slower = structuredClone(samples);
    for (const sample of slower) sample[name].ms *= 1.5;
    assert.deepEqual(evaluateSamples(slower).failures, [name]);
  }
});

test('short, duplicated, invalid, or incorrect style samples cannot pass as faster', () => {
  assert.throws(() => evaluateSamples([]), /ten measured rounds/);
  for (const change of [
    row => { row.round = 1; },
    row => { row.control.ms = 0; },
    row => { row.control.unchanged = false; },
    row => { row.cards.count--; },
    row => { row.urls.unchanged = false; },
    row => { row.cards.result.child.horizontalAlignment = 'start'; },
    row => { row.pins.result._dataMap.constraints.pop(); },
  ]) {
    const samples = rounds();
    change(samples[0]);
    assert.throws(() => evaluateSamples(samples), assert.AssertionError);
  }
});

test('simultaneous simulator installs are isolated and removed after success or failure', async () => {
  let outer;
  let inner;
  await withSimulatorDirectory(async first => {
    outer = first;
    await assert.rejects(withSimulatorDirectory(async second => {
      inner = second;
      assert.notEqual(first, second);
      assert.ok(existsSync(path.join(first, 'package-lock.json')));
      assert.ok(existsSync(path.join(second, 'package-lock.json')));
      throw new Error('interrupted');
    }), /interrupted/);
    assert.ok(existsSync(first));
    assert.ok(!existsSync(inner));
  });
  assert.ok(!existsSync(outer));
});
