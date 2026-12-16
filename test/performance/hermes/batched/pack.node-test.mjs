import assert from 'node:assert/strict';
import test from 'node:test';
import { pack } from './pack.ts';

const set = (uid, name, value) => ({ kind: 'set', uid, name, value });

test('batch preserves structure, sibling position and distinct field values', () => {
  const ops = [
    { kind: 'new', uid: 2, name: 'Label' },
    set(2, 'visible', false), set(2, 'translation', [0, -3.5]), set(2, 'text', 'Item | 2'),
    { kind: 'append', uid: 2, parent: 0 },
    set(2, 'width', 0), set(3, 'color', -1),
    { kind: 'remove', uid: 2, parent: 0 },
    { kind: 'insert', uid: 2, parent: 1, index: 0, before: 3 },
    set(2, 'height', 80), set(2, 'opacity', 1),
  ];
  assert.deepEqual(JSON.parse(pack(ops, 'vertical')), [
    ['n', 2, 'Label'], ['g', 2, { visible: false, translation: [0, -3.5], text: 'Item | 2' }],
    ['a', 2, 0], ['s', 2, 'width', 0], ['s', 3, 'color', -1],
    ['r', 2, 0], ['i', 2, 1, 0], ['g', 2, { height: 80, opacity: 1 }],
  ]);
});

test('observed text and color remain ordered individual writes on OK', () => {
  const ops = [set(1000, 'text', 'OK received'), set(1000, 'color', 0x61e7beff)];
  assert.deepEqual(JSON.parse(pack(ops, 'change')), [['s', 1000, 'text', 'OK received'], ['s', 1000, 'color', 0x61e7beff]]);
});

test('a command with no edits still travels as an empty batch', () => {
  assert.equal(pack([], 'horizontal'), '[]');
});
