import { RemoteDebugCommand } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

test('serializes the essential mixed row contract exactly', async ({ hs }) => {
  await openRig(hs, 'CollectionViewMixedRowsRig', 'collectionView-mixed-rows');
  const state = await hs.collection.byId('collectionView-mixed-rows').state();
  expect(state.totalRowCount).toBe(7);
  expect(state.rows.map(row => row.dataSourceRowId)).toEqual([
    '0-horz', '1-horz', '2-grid', '3-horz', '4-list', '5-horz', '6-grid',
  ]);
  expect(state.rows.map(row => row.dataSourceSettingsKey)).toEqual([
    'rows.hero',
    'rows.floatingWithDefaultHeight',
    'rows.grid',
    'rows.regular',
    'rows.list',
    'rows.regular',
    'rows.grid',
  ]);
  expect(state.rows.map(row => row.dataSourceItemCount)).toEqual([0, 12, 11, 12, 3, 12, 12]);
});

test('skips rows declared non-focusable', async ({ hs }) => {
  await openRig(hs, 'CollectionViewRowIsFocusableRig', 'collectionView');
  const collection = hs.collection.byId('collectionView');
  const initial = await hs.wait.forData(
    () => collection.state(),
    state => state.totalRowCount === 10 && state.focusedRowIndex === 1,
    { description: 'first focusable row to receive focus' },
  );
  expect(initial.rows[0]?.dataSourceRowId).toBe('row-isFocusable-0');
  expect(initial.rows[2]?.dataSourceRowId).toBe('row-isFocusable-2');


  await hs.remote.press('Down');

  const moved = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedRowIndex === 3,
    { description: 'navigation to skip the next non-focusable row' },
  );
  expect(moved.focusedRowIndex).toBe(3);
  expect(moved.totalRowCount).toBe(10);
});

test('scrolls deterministically to distant mixed row types', async ({ hs }) => {
  const collectionControl = await openRig(
    hs,
    'LongContentScrollToRig',
    'longContentScrollToCollectionView',
  );
  await hs.wait.forFocus(collectionControl);
  const collection = hs.collection.byId('longContentScrollToCollectionView');
  expect((await collection.state()).totalRowCount).toBe(31);

  await hs.remote.press('Play');
  await hs.wait.forFocus(hs.control.byId('longContentScrollToJumpRow0Button'));
  for (const rowIndex of [1, 3, 5, 10]) {
    await hs.remote.press('Right');
    await hs.wait.forFocus(hs.control.byId(`longContentScrollToJumpRow${rowIndex}Button`));
  }
  await hs.wait.forFocus(hs.control.byId('longContentScrollToJumpRow10Button'));
  await hs.remote.press('Select');
  const row10 = await hs.wait.forData(
    () => collection.state(),
    state => state.focusedRowIndex === 10,
    { description: 'scrollToRow to settle on row 10' },
  );
  expect(row10.rows.find(row => row.index === 10)?.dataSourceSettingsKey).toBe('rows.regular');

  for (const rowIndex of [5, 3, 1, 0]) {
    await hs.remote.press('Left');
    await hs.wait.forFocus(hs.control.byId(`longContentScrollToJumpRow${rowIndex}Button`));
  }
  await hs.remote.press('Select');
  await hs.wait.forData(
    () => collection.state(),
    state => state.focusedRowIndex === 0,
    { description: 'Back to return a deep collection to row zero' },
  );
});

test('keeps sticky-row data stable after target-native interaction', async ({ hs }) => {
  await openRig(hs, 'CollectionViewStickyRowsRig', 'collectionViewStickyRows');
  const collection = hs.collection.byId('collectionViewStickyRows');
  const initial = await collection.state();
  expect(initial.totalRowCount).toBe(10);
  expect(initial.rows.slice(0, 6).map(row => row.dataSourceRowId)).toEqual([
    '0-horz', '1-header', 'supplements', 'collections', 'categories', 'related',
  ]);

  await hs.wait.forFocus(hs.control.byId('btn1'));
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('btn2'));

  const interacted = await collection.state();
  expect(interacted.totalRowCount).toBe(10);
  expect(interacted.rows.slice(0, 6).map(row => row.dataSourceRowId)).toEqual([
    '0-horz', '1-header', 'supplements', 'collections', 'categories', 'related',
  ]);
  await hs.proof.capture('sticky-rows-after-navigation', {
    description: 'Sticky header and tab rows after target-native interaction',
    controls: { collection: hs.control.byId('collectionViewStickyRows') },
    includeHierarchy: true,
  });
});

test('applies the floating focus spacing change to the mounted rows', async ({ hs }) => {
  await openRig(hs, 'Floating Focus', 'CollectionViewFloatingFocusRig');
  await waitForText(hs, hs.control.byId('headerLabel'), '');
  await hs.wait.forData(
    () => hs.debug.command<{ cv_id: string; rows: { lastRenderedY: number; height: number }[] }>(
      RemoteDebugCommand.GetRowsSlice,
      { row_indices: [0, 1], include_cells: false },
    ),
    ({ cv_id, rows }) => cv_id === 'CollectionViewFloatingFocusRig' && rows.length === 2
      && rows[1].lastRenderedY - rows[0].lastRenderedY - rows[0].height === 20,
    { description: 'the first two floating focus rows to be 20 pixels apart' },
  );
});
