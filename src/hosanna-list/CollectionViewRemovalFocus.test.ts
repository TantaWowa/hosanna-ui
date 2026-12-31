import { expect, it } from 'vitest';
import { createRealCollection } from '../../test/collection-view-contracts/runtime-harness';
import { CollectionViewDataSource } from './CollectionViewDataSource';

function mountedRows() {
  const { collectionView: view, rows } = createRealCollection('floating', ['rail', 'other'].map(id => ({
    id,
    itemCount: 4,
    settings: { height: 170, cellSize: [160, 100], contentOffset: [120, 0], viewportWidth: 640 },
  })));
  const source = new CollectionViewDataSource(rows.map(row => row.content));
  view._dataSource = source;
  source.onDataSourceChanged(view.onDataSourceChanged.bind(view));
  source.setCollectionView(view);
  view.jumpToRow(0, 3, true);
  expect(view.focusedIndices).toEqual([0, 3]);
  return { view, source, row: rows[0] };
}

it('commits the surviving item when a removal shortens the focused row without a full layout', () => {
  const { view, source, row } = mountedRows();
  source.removeItemsFromRow('rail', 3, 3, true);

  expect(row.focusedIndex).toBe(2);
  expect(view.focusedIndices).toEqual([0, 2]);
  expect(view.getFocusedDataSourceItem()).toBe(row.content.items[2]);
  expect(view.getFocusManager().getCurrentTransitionFocusInfo().itemIndex).toBe(2);
  expect(view.getFocusManager().getNextTransitionFocusInfo().itemIndex).toBe(2);
});

it('leaves focus on the active row when another row loses its last items', () => {
  const { view, source, row } = mountedRows();
  source.removeItemsFromRow('other', 1, 3, true);

  expect(view.focusedIndices).toEqual([0, 3]);
  expect(view.getFocusedDataSourceItem()).toBe(row.content.items[3]);
  expect(view.getFocusManager().getCurrentTransitionFocusInfo().itemIndex).toBe(3);
});
