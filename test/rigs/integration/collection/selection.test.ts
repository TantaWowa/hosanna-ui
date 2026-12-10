import { test, expect } from '../fixture';
import { expectPositiveBounds } from '../support/assertions';
import { openRig } from '../support/rig';

test('moves collection focus and preserves a selected cell', async ({ hs }) => {
  await openRig(hs, 'CellSelectedStatusRig', 'cellSelectedStatusList');
  const collection = hs.collection.byId('cellSelectedStatusList');
  const initial = await collection.state();
  expect(initial.totalRowCount).toBeGreaterThanOrEqual(5);

  await hs.remote.press('Right');
  const focused = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedItemIndex === initial.focusedItemIndex + 1,
    { description: 'next collection cell focus' },
  );
  await hs.remote.press('Select');
  const selectedIndex = focused.focusedItemIndex;
  const selected = await hs.wait.forData(
    () => collection.state(),
    state => JSON.stringify(state.rows).includes('focusSelected'),
    { description: 'selected collection cell status' },
  );
  expect(selected.focusedItemIndex).toBe(selectedIndex);

  await hs.remote.press('Right');
  const moved = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedItemIndex === selectedIndex + 1,
    { description: 'focus leaves selected collection cell' },
  );
  expect(JSON.stringify(moved.rows)).toMatch(/selected/i);

  await hs.remote.press('Left');
  const restored = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedItemIndex === selectedIndex,
    { description: 'focus returns to selected collection cell' },
  );
  expect(restored.focusedItemIndex).toBe(selectedIndex);
  expectPositiveBounds(await hs.control.byId('view').state());

  await hs.proof.capture('collection-selected-state', {
    description: 'Selected collection cell after focus leaves and returns',
    controls: { collection: hs.control.byId('cellSelectedStatusList') },
    includeHierarchy: true,
  });
});
