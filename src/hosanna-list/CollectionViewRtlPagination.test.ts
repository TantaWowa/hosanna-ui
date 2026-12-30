import { expect, it } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { createRealCollection, settleCollectionView } from '../../test/collection-view-contracts/runtime-harness';
import { CollectionEventType, CollectionViewReadingDirection, RowFocusAnimationStrategy } from './CollectionViewAPI';
import { CollectionViewDataSource } from './CollectionViewDataSource';

function mountedRail(index: number, strategy = RowFocusAnimationStrategy.Fixed, rtl = true, variable = false) {
  const { collectionView: view, rows: [row], renderedCellPositions: [positions] } = createRealCollection('floating', [{
    id: 'rail',
    itemCount: 18,
    settings: {
      height: 290, cellSize: [384, 216], spacing: 30, contentOffset: [120, 0], viewportWidth: 1800,
      readingDirection: rtl ? CollectionViewReadingDirection.RightToLeft : CollectionViewReadingDirection.LeftToRight,
      focusSettings: { horizAnimSettings: strategy },
      isVariableWidth: variable,
    },
  }]);
  const source = new CollectionViewDataSource([row.content]);
  view._dataSource = source;
  source.onDataSourceChanged(view.onDataSourceChanged.bind(view));
  source.setCollectionView(view);
  if (variable) {
    const measure = (_row: unknown, content: { items: { id: string }[] }) => {
      const widths = content.items.map(item => item.id.endsWith('0') ? 200 : 320);
      const positions: number[] = [];
      let offset = 0;
      for (const width of widths) {
        positions.push(offset);
        offset += width + row.cellPadding;
      }
      return { widths, positions };
    };
    view.rowCallbacksProvider = { getCallbacksForRow: () => ({ onVariableWidthContentReady: measure }) };
    const geometry = measure(row, row.content);
    row.layout.setCellWidthsAndPositions(geometry.widths, geometry.positions);
  }
  view.jumpToRow(0, index, true);
  settleCollectionView(view, 25);
  expect(view.focusedIndices).toEqual([0, index]);
  const screenX = (i: number) => {
    expect(row.layout.getRenderedCell(i)).toBeDefined();
    return positions.get(i)![0];
  };
  const key = (keyState: KeyState) => view.onInputEvent({ key: rtl ? Key.Left : Key.Right, keyState, preventDefault: false });
  return { source, row, view, screenX, key };
}

const page = Array.from({ length: 6 }, (_, i) => ({ id: 'next-' + i }));

it.each([0, 12, 17])('keeps RTL item %i focused at the same screen X when two pages arrive in one update', index => {
  const { source, view, row, screenX } = mountedRail(index);
  const item = view.getFocusedDataSourceItem();
  const x = screenX(index);
  source.appendItemsToRow('rail', page.slice(0, 2));
  source.appendItemsToRow('rail', page.slice(2));
  source.applyUpdates();

  expect(view.focusedIndices).toEqual([0, index]);
  expect(row.focusedIndex).toBe(index);
  expect(view.getFocusedDataSourceItem()).toBe(item);
  expect(screenX(index)).toBe(x);
});

it.each([1, 2, 6])('keeps the previous RTL tail anchored when two loaders become %i cards', count => {
  const { source, row, view, screenX, key } = mountedRail(17);
  const x = screenX(17);
  source.appendItemsToRow('rail', [{ id: 'a', isLoadingItem: true }, { id: 'b', isLoadingItem: true }], true);
  expect(screenX(17)).toBe(x);
  const items = page.slice(0, count);
  source.onContentReady({ ...row.content, items }, items, 0, true);
  source.addLoadedItemsToRow('rail', items, true);
  expect(screenX(17)).toBe(x);
  expect(view.focusedIndices).toEqual([0, 17]);
  key(KeyState.Press);
  settleCollectionView(view, 25);
  expect(view.focusedIndices).toEqual([0, 18]);
  expect(view.getFocusedDataSourceItem()).toBe(items[0]);
});

it('uses the actual measured widths and spacing of an appended RTL page', () => {
  const { source, screenX } = mountedRail(12, RowFocusAnimationStrategy.Fixed, true, true);
  const x = screenX(12);
  source.appendItemsToRow('rail', page, true);
  expect(screenX(12)).toBe(x);
});

it('keeps the LTR viewport unchanged on append', () => {
  const { source, row, screenX } = mountedRail(12, RowFocusAnimationStrategy.Fixed, false);
  const offset = row.layout.virtualPosition;
  const x = screenX(12);
  source.appendItemsToRow('rail', page, true);
  expect(row.layout.virtualPosition).toBe(offset);
  expect(screenX(12)).toBe(x);
});

it.each([RowFocusAnimationStrategy.Fixed, RowFocusAnimationStrategy.Floating, RowFocusAnimationStrategy.Hybrid])(
  'keeps the in-flight RTL %s animation on the same screen trajectory after pagination', strategy => {
    const control = mountedRail(5, strategy);
    const actual = mountedRail(5, strategy);
    for (const rail of [control, actual]) {
      // Floating focus moves inside the viewport before scrolling the row.
      const initial = rail.row.layout.virtualPosition;
      rail.key(KeyState.LongPress);
      for (let frame = 0; frame < 40 && rail.row.layout.virtualPosition === initial; frame++) {
        rail.view._tick(25);
      }
      expect(rail.row.layout.virtualPosition).not.toBe(initial);
      expect(rail.row.isAnimating).toBe(true);
    }
    actual.source.appendItemsToRow('rail', page, true);
    for (let frame = 0; frame < 8; frame++) {
      expect(actual.view.focusedIndices).toEqual(control.view.focusedIndices);
      const index = control.row.focusedIndex;
      expect(actual.screenX(index)).toBeCloseTo(control.screenX(index));
      control.view._tick(25);
      actual.view._tick(25);
    }
    for (const rail of [control, actual]) {
      rail.key(KeyState.LongPressEnd);
      settleCollectionView(rail.view, 25);
    }
    expect(actual.view.focusedIndices).toEqual(control.view.focusedIndices);
    expect(actual.screenX(actual.row.focusedIndex)).toBeCloseTo(control.screenX(control.row.focusedIndex));
  },
);

it.each([false, true])('keeps measured RTL items on remote pagination (loading cell %s)', withLoader => {
  const { source, row, view, screenX } = mountedRail(12, RowFocusAnimationStrategy.Fixed, true, true);
  const x = screenX(12);
  if (withLoader) {
    source.appendItemsToRow('rail', [{ id: 'busy', isLoadingItem: true }], true);
    expect(screenX(12)).toBe(x);
  }
  source.onContentReady({ ...row.content, items: page }, page, 0, true);
  source.addLoadedItemsToRow('rail', page, true);
  expect(screenX(12)).toBe(x);
  expect(row.layout.getCellWidths()).toHaveLength(24);
  expect(row.layout.getCellWidth(18)).toBe(200);
  expect(view.focusedIndices).toEqual([0, 12]);
});

it('keeps the final RTL frame aligned when an item focus handler appends immediately', () => {
  const { source, view, row, screenX, key } = mountedRail(16);
  const x = screenX(16);
  const dispatch = view.dispatchItemFocusEvent.bind(view);
  view.dispatchItemFocusEvent = (type: CollectionEventType, ...args: unknown[]) => {
    dispatch(type, ...args);
    if (type === CollectionEventType.ItemFocused && row.content.items?.length === 18) {
      source.appendItemsToRow('rail', page, true);
    }
  };
  key(KeyState.Press);
  settleCollectionView(view, 25);
  expect(view.focusedIndices).toEqual([0, 17]);
  expect(row.content.items).toHaveLength(24);
  expect(screenX(17)).toBe(x);
});

it('moves focus to the last real RTL card if a shorter page removes the focused loader', () => {
  const { source, row, view, screenX } = mountedRail(17);
  const x = screenX(17);
  source.appendItemsToRow('rail', [{ id: 'a', isLoadingItem: true }, { id: 'b', isLoadingItem: true }], true);
  view.jumpToRow(0, 19, true);
  settleCollectionView(view, 25);
  expect(view.focusedIndices).toEqual([0, 19]);
  source.addLoadedItemsToRow('rail', [page[0]], true);
  expect(view.focusedIndices).toEqual([0, 18]);
  expect(row.focusedIndex).toBe(18);
  expect(view.getFocusedDataSourceItem()).toBe(page[0]);
  expect(view.getFocusManager().getCurrentTransitionFocusInfo().itemIndex).toBe(18);
  expect(screenX(18)).toBe(x);
});

it('keeps the RTL anchor on the first step away from item zero in a measured row', () => {
  const control = mountedRail(0, RowFocusAnimationStrategy.Fixed, true, true);
  const actual = mountedRail(0, RowFocusAnimationStrategy.Fixed, true, true);
  for (const rail of [control, actual]) {
    rail.key(KeyState.Press);
    rail.view._tick(25);
    rail.view._tick(25);
    expect(rail.row.isAnimating).toBe(true);
  }
  actual.source.appendItemsToRow('rail', page, true);
  expect(actual.screenX(0)).toBeCloseTo(control.screenX(0));
  for (const rail of [control, actual]) {
    rail.view._tick(25);
  }
  expect(actual.screenX(0)).toBeCloseTo(control.screenX(0));
  settleCollectionView(actual.view, 25);
  settleCollectionView(control.view, 25);
  expect(actual.view.focusedIndices).toEqual([0, 1]);
  expect(actual.screenX(1)).toBeCloseTo(control.screenX(1));
});

it('measures an RTL page inserted at the logical end and lets focus enter it', () => {
  const { source, row, view, screenX, key } = mountedRail(17, RowFocusAnimationStrategy.Fixed, true, true);
  const x = screenX(17);
  source.insertItemsToRow('rail', page, 'end', true);
  expect(screenX(17)).toBe(x);
  expect(row.layout.getCellWidths()).toHaveLength(24);
  key(KeyState.Press);
  settleCollectionView(view, 25);
  expect(view.getFocusedDataSourceItem()).toBe(page[0]);
  expect(screenX(18) + row.layout.getCellWidth(18)).toBe(x + row.layout.getCellWidth(17));
});
