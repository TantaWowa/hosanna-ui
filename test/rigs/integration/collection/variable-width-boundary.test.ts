import { test, expect } from '../fixture';
import { openRig } from '../support/rig';

test('vertical holds at variable-width boundaries preserve the column and accept the next key', async ({ hs }) => {
  await openRig(hs, 'Variable Width Boundary', 'variableWidthBoundary');
  const collection = hs.collection.byId('variableWidthBoundary');

  async function expectPosition(row: number, item: number) {
    const state = await hs.wait.forData(
      () => collection.state(),
      value => value.focusedRowIndex === row && value.focusedItemIndex === item,
      { timeoutMs: 3_000, stableMs: 250, description: `collection focus to settle at [${row}, ${item}]` },
    );
    expect([state.focusedRowIndex, state.focusedItemIndex]).toEqual([row, item]);
  }

  async function hold(key: 'Up' | 'Down') {
    await hs.remote.keyDown(key);
    try {
      await hs.wait.forIdle({ stableMs: 1200 });
    } finally {
      await hs.remote.keyUp(key);
    }
  }

  await expectPosition(0, 0);
  await hold('Up');
  await expectPosition(0, 0);
  await hs.remote.press('Down');
  await expectPosition(1, 0);
  await hs.remote.press('Right');
  await expectPosition(1, 1);
  await hold('Down');
  await expectPosition(1, 1);
  await hs.remote.press('Up');
  await expectPosition(0, 1);
});
