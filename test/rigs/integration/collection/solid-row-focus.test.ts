import type { HosannaCollectionState, HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { expect, test } from '../fixture';
import { openRig } from '../support/rig';

function card(state: HosannaCollectionState, row: number, item: number) {
  const id = 'PLCD'[row] + (item + 1);
  return state.rows[row].cells.find(cell => cell.item?.id === id);
}

function cardX(state: HosannaCollectionState, row: number, item: number) {
  const cell = card(state, row, item);
  const position = cell?.translation as number[] | undefined;
  expect(position, 'row ' + row + ' item ' + item).toBeDefined();
  return position![0];
}

async function exercise(hs: HosannaTestClient, rowRenderer: 'standard' | 'solid') {
  const control = await openRig(hs, 'Solid Row Focus', 'rowReturns', { rowRenderer });
  await hs.wait.forFocus(control);
  const collection = hs.collection.byId('rowReturns');
  const path: { id: unknown; x: number }[] = [];
  const at = async (row: number, item: number, key?: 'Up' | 'Down' | 'Right') => {
    if (key) await hs.remote.press(key);
    const state = await hs.wait.forData(() => collection.state(),
      value => value.focusedRowIndex === row && value.focusedItemIndex === item,
      { timeoutMs: 5000, stableMs: 160, description: rowRenderer + ' row ' + row + ' card ' + item });
    const x = cardX(state, row, item);
    const indicator = state.focusIndicator as { translation: number[]; visible: boolean };
    expect(indicator.visible).toBe(true);
    expect(indicator.translation[0]).toBeCloseTo(x, 1);
    const focused = card(state, row, item);
    expect(focused?.viewStatus).toBe('focused');
    path.push({ id: focused?.item?.id, x });
    return state;
  };

  await at(0, 0);
  for (let i = 1; i < 8; i++) await at(0, i, 'Right');
  const remembered = path[path.length - 1];
  await at(1, 0, 'Down');
  for (let i = 1; i < 7; i++) await at(1, i, 'Right');
  const trailing = await at(1, 7, 'Right');
  const x = cardX(trailing, 1, 5);
  expect(cardX(trailing, 1, 4)).toBeLessThan(100);
  expect(cardX(trailing, 1, 4) + 240).toBeGreaterThan(100);
  expect(x).toBeGreaterThanOrEqual(100);
  expect(x + 240).toBeLessThanOrEqual(1000);
  await hs.screenshot.capture(rowRenderer + '-trailing');

  await at(2, 4, 'Down');
  await hs.remote.press('Select');
  const refreshed = await hs.wait.forData(() => collection.state(),
    state => state.rows[3]?.cells.some(cell => cell.item?.title === 'D1 new'));
  expect(refreshed.focusedRowIndex).toBe(2);
  expect(refreshed.focusedItemIndex).toBe(4);
  expect(cardX(refreshed, 1, 5)).toBe(x);
  await hs.screenshot.capture(rowRenderer + '-closest');

  const leading = await at(1, 5, 'Up');
  expect(cardX(leading, 1, 5)).toBe(x);
  await hs.screenshot.capture(rowRenderer + '-leading');
  await at(0, 7, 'Up');
  expect(path[path.length - 1]).toEqual(remembered);
  await hs.screenshot.capture(rowRenderer + '-previous');
  expect(cardX(await at(1, 5, 'Down'), 1, 5)).toBe(x);

  // A horizontal move changes the stored X. L7 is nearest to C3, not the last visited C5.
  await at(1, 6, 'Right');
  await at(2, 2, 'Down');
  await at(3, 0, 'Down');
  await at(3, 1, 'Right');
  await at(3, 2, 'Right');
  const defaults = path[path.length - 1];
  await at(2, 0, 'Up');
  await at(3, 2, 'Down');
  expect(path[path.length - 1]).toEqual(defaults);
  return path;
}

test('Solid shelf entry matches native CollectionView focus and offsets through an unrelated refresh', async ({ hs }) => {
  const standard = await exercise(hs, 'standard');
  expect(await exercise(hs, 'solid')).toEqual(standard);
});
