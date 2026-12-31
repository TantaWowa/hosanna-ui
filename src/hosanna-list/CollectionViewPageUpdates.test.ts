import { expect, it } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { createRealCollection, settleCollectionView } from '../../test/collection-view-contracts/runtime-harness';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { CollectionViewDataSourceType, DataSourceChangeType, DataSourceItemState, RowState } from './CollectionViewAPI';
import { CollectionViewDSLManager } from './CollectionViewDSLManager';
import { CollectionViewEventDispatcher } from './CollectionViewEventDispatcher';
import { DataSourceRowLoadingManager } from './DataSourceRowLoadingManager';
import { DynamicCell } from './DynamicCell';
import { GridRow } from './GridRow';
import { HorizontalRow } from './HorizontalRow';
import { ListRow } from './ListRow';

function mountedRail(rtl = false, mixed = false, variable = false) {
  const { collectionView: view, rows: [row] } = createRealCollection('floating', [{
    id: 'rail',
    itemCount: 8,
    settings: {
      height: 290, cellSize: [384, 216], spacing: 30, contentOffset: [120, 0], viewportWidth: 1800,
      readingDirection: rtl ? 'rtl' : 'ltr', useMixedCellStyleKeys: mixed,
      cellSettingsKey: 'regular', loadingCellStyleKey: 'skeleton', isVariableWidth: variable,
    },
  }]);
  for (const item of row.content.items) item.title = item.id;
  const source = new CollectionViewDataSource([row.content]);
  view._dataSource = source;
  source.onDataSourceChanged(view.onDataSourceChanged.bind(view));
  source.setCollectionView(view);

  // Keep real cells, data maps and row layout. Only the SceneGraph fragment host is substituted.
  const provider = {
    getViewFragmentByStyleKey: (styleKey: string) => ({
      styleKey, viewStatus: ViewStatus.Normal,
      view: { visible: false, translation: [0, 0], getParent: () => row.container },
      dataMap: { view: {}, data: { label: { text: 'title' } }, fn: {} },
      dataMapViewsById: { label: { text: '', setField(_key: string, value: string) { this.text = value; } } },
    }),
    synchronizeRemovedViews() {}, applyViewStatus() {}, appendChild() {}, releaseFragment() {}, markFragmentForRemoval() {},
  };
  row.layout.viewFragmentProvider = provider;
  row.layout.instancePool = {
    get: () => Object.assign(new DynamicCell(), { appConfig: { get: () => ({}) }, viewFragmentProvider: provider }),
    release: (cell: DynamicCell) => cell.onWillRelease(),
  };
  if (variable) {
    const measure = (_row: unknown, content: { items: { isLoadingItem?: boolean }[] }) => {
      let offset = 0;
      const positions: number[] = [];
      const widths = content.items.map(item => {
        const width = item.isLoadingItem ? 120 : 320;
        positions.push(offset);
        offset += width + row.cellPadding;
        return width;
      });
      return { widths, positions };
    };
    view.rowCallbacksProvider = { getCallbacksForRow: () => ({ onVariableWidthContentReady: measure }) };
    const geometry = measure(row, row.content);
    row.layout.setCellWidthsAndPositions(geometry.widths, geometry.positions);
  }
  const focus = (index: number) => {
    view.jumpToRow(0, index, true);
    settleCollectionView(view, 25);
    expect(view.focusedIndices).toEqual([0, index]);
  };
  const cell = (index: number) => row.layout.getRenderedCell(index);
  const label = (index: number) => cell(index).viewFragment.dataMapViewsById.label.text;
  focus(6);
  return { source, row, view, focus, cell, label };
}

const loader = { id: 'last', title: 'Loading', isLoadingItem: true };

it('publishes a deferred empty page only if loading cells were removed', () => {
  const { source, cell } = mountedRail();
  source.appendItemsToRow('rail', [loader], true);
  const changes: DataSourceChangeType[] = [];
  source.onDataSourceChanged(batch => changes.push(...batch.map(change => change.changeType)));
  source.addLoadedItemsToRow('rail', [], false);
  expect(changes).toEqual([]);
  source.applyUpdates();
  expect(changes).toEqual([DataSourceChangeType.AddLoadedItemsToRow]);
  source.addLoadedItemsToRow('rail', [], true);
  expect(changes).toHaveLength(1);
  expect(source.getRowById('rail')?.items).toHaveLength(8);
  expect(cell(8)).toBeUndefined();
});

for (const rtl of [false, true]) {
  const direction = rtl ? 'RTL' : 'LTR';

  it(`removes stale ${direction} loaders on an empty response and allows a retry`, () => {
    const { source, row, view, cell, label } = mountedRail(rtl);
    const anchor = view.getFocusedDataSourceItem();
    source.appendItemsToRow('rail', [loader, { ...loader, id: 'another' }], true);
    expect(label(8)).toBe('Loading');
    source.onContentReady({ ...row.content, items: [] }, [], 0, true);
    source.addLoadedItemsToRow('rail', [], true);
    expect(cell(8)).toBeUndefined();
    expect(cell(9)).toBeUndefined();
    expect(row.isHidden).toBeFalsy();
    expect(view.getFocusedDataSourceItem()).toBe(anchor);
    const retry = { id: 'retry', title: 'Ready' };
    source.addLoadedItemsToRow('rail', [retry], true);
    expect(label(8)).toBe('Ready');
  });

  it.each(['empty', 'failed', 'same ID'])(`keeps measured ${direction} geometry after pagination (%s)`, result => {
    const { source, row, cell, label } = mountedRail(rtl, false, true);
    const position = row.layout.getItemBoundsForIndex(6).x;
    source.appendItemsToRow('rail', [loader], true);
    expect(row.layout.getCellWidth(8)).toBe(120);
    const page = result === 'same ID' ? [{ id: loader.id, title: 'Ready' }] : [];
    if (result !== 'failed') source.onContentReady({ ...row.content, items: page }, page, 0, true);
    source.addLoadedItemsToRow('rail', page, true);
    expect(row.layout.getCellWidths()).toHaveLength(8 + page.length);
    expect(row.layout.getItemBoundsForIndex(6).x).toBe(position);
    if (page.length) {
      expect(row.layout.getCellWidth(8)).toBe(320);
      expect(label(8)).toBe('Ready');
    } else {
      expect(cell(8)).toBeUndefined();
    }
  });

  it(`recovers ${direction} focus when a failed load removes the focused placeholder`, () => {
    const { source, row, view, focus, cell } = mountedRail(rtl);
    source.appendItemsToRow('rail', [loader], true);
    focus(8);
    source.addLoadedItemsToRow('rail', [], true);
    expect(view.focusedIndices).toEqual([0, 7]);
    expect(row.focusedIndex).toBe(7);
    expect(view.getFocusedDataSourceItem()).toBe(row.content.items[7]);
    expect(view.getFocusManager().getCurrentTransitionFocusInfo().itemIndex).toBe(7);
    expect(cell(8)).toBeUndefined();
  });

  it(`finishes a ${direction} long press when the remaining page is empty`, () => {
    const { source, row, view, cell } = mountedRail(rtl);
    source.appendItemsToRow('rail', [loader, { ...loader, id: 'another' }], true);
    const key = rtl ? Key.Left : Key.Right;
    view.onInputEvent({ key, keyState: KeyState.LongPress, preventDefault: false });
    for (let i = 0; i < 6; i++) view._tick(25);
    expect(view.isAnimating).toBe(true);
    source.addLoadedItemsToRow('rail', [], true);
    for (let i = 0; i < 15; i++) view._tick(25);
    view.onInputEvent({ key, keyState: KeyState.LongPressEnd, preventDefault: false });
    settleCollectionView(view, 25);
    expect(view.focusedIndices).toEqual([0, 7]);
    expect(row.focusedIndex).toBe(7);
    expect(view.getFocusedDataSourceItem()).toBe(row.content.items[7]);
    expect(cell(7)).toBeDefined();
  });

  it(`binds a loaded ${direction} card that reuses its placeholder ID`, () => {
    const { source, cell, label } = mountedRail(rtl);
    source.appendItemsToRow('rail', [loader], true);
    expect(cell(8).currentStyle).toBe('skeleton');
    const card = Object.freeze({ id: loader.id, title: 'Available' });
    source.addLoadedItemsToRow('rail', [card], true);
    expect(cell(8).item).toBe(card);
    expect(label(8)).toBe('Available');
    expect(cell(8).currentStyle).toBe('regular');
  });

  it.each([false, true])(`refreshes a retained ${direction} card replaced in one batch (mixed %s)`, mixed => {
    const { source, row, view, cell, label } = mountedRail(rtl, mixed);
    const adjacent = cell(7).viewFragment;
    const original = cell(6);
    const replacement = Object.freeze({ ...row.content.items[6], title: 'Replacement' });
    source.removeItemsFromRow('rail', 6, 6);
    source.insertItemsToRow('rail', [replacement], 6);
    source.applyUpdates();
    expect(cell(6)).toBe(original);
    expect(cell(6).item).toBe(replacement);
    expect(label(6)).toBe('Replacement');
    expect(view.getFocusedDataSourceItem()).toBe(replacement);
    expect(cell(7).viewFragment).toBe(adjacent);
  });
}

for (const rtl of [false, true]) {
  const direction = rtl ? 'RTL' : 'LTR';
  it(`keeps ${direction} widths aligned after a deferred insert and append`, () => {
    const { source, row } = mountedRail(rtl, false, true);
    source.insertItemsToRow('rail', [loader], 'end');
    source.appendItemsToRow('rail', [{ id: 'page', title: 'Loaded' }]);
    source.applyUpdates();
    expect(row.layout.getCellWidths()).toEqual([...Array(8).fill(320), 120, 320]);
    expect(row.layout.getCellPositions()).toHaveLength(10);
  });

  it(`does not remove ${direction} geometry twice when a page and removal share a batch`, () => {
    const { source, row } = mountedRail(rtl, false, true);
    source.addLoadedItemsToRow('rail', [{ id: 'page' }]);
    source.removeItemsFromRow('rail', 0, 0);
    source.applyUpdates();
    expect(row.layout.getCellWidths()).toEqual(Array(8).fill(320));
    expect(row.layout.getCellPositions()).toHaveLength(8);
  });

  it(`rebinds both ${direction} cards after repeated removals at a shifted index`, () => {
    const { source, row, label, cell } = mountedRail(rtl);
    const replacements = row.content.items.slice(6).map((item: { id: string }) => ({ ...item, title: 'Updated ' + item.id }));
    source.removeItemsFromRow('rail', 6, 6);
    source.removeItemsFromRow('rail', 6, 6);
    source.insertItemsToRow('rail', replacements, 6);
    source.applyUpdates();
    expect(label(6)).toBe(replacements[0].title);
    expect(label(7)).toBe(replacements[1].title);
    expect(cell(7).item).toBe(replacements[1]);
  });

  it(`updates the ${direction} focus rectangle when a card replaces a narrower placeholder`, () => {
    const { source, row, view, focus } = mountedRail(rtl, false, true);
    source.appendItemsToRow('rail', [loader], true);
    focus(8);
    const manager = view.getFocusManager();
    expect(manager.getCurrentTransitionFocusInfo().size[0]).toBe(120);
    const replacement = { id: loader.id, title: 'Ready' };
    source.addLoadedItemsToRow('rail', [replacement], true);
    expect(row.getFocusInfo(8).size[0]).toBe(320);
    expect(manager.getCurrentTransitionFocusInfo().size[0]).toBe(320);
  });
}

it.each([
  { name: 'GridRow', rowClass: GridRow },
  { name: 'ListRow', rowClass: ListRow },
  { name: 'HorizontalRow', rowClass: HorizontalRow },
])('retains one loaded page when revisiting a lazy $name tab', ({ rowClass }) => {
  const settings = { height: 230, cellSize: [320, 180], cellPadding: 12, viewportWidth: 1800 };
  const { collectionView: view, rows: [tabs, other, remote] } = createRealCollection('floating', [
    { id: 'tabs', itemCount: 2, settings: { ...settings, tabGroupSelector: true, tabGroupName: 'library' } },
    { id: 'all', itemCount: 4, rowClass, settings: { ...settings, numCols: 4, parentTabGroupName: 'library' } },
    { id: 'remote', itemCount: 0, rowClass, settings: { ...settings, numCols: 4, parentTabGroupName: 'library' } },
  ]);
  tabs.content.items[0].tabId = other.content.id;
  tabs.content.items[1].tabId = remote.content.id;
  const source = new CollectionViewDataSource([tabs.content, other.content, remote.content]);
  view._dataSource = source;
  source.onDataSourceChanged(view.onDataSourceChanged.bind(view));
  source.setCollectionView(view);
  const dsl = new CollectionViewDSLManager();
  const manager = new DataSourceRowLoadingManager();
  const pages: HsPromise<unknown>[] = [];
  manager.registerCallbackFunctions = () => ({
    loadPage: () => {
      const page = new HsPromise<unknown>();
      pages.push(page);
      return page;
    },
  });
  dsl.dataSourceRowLoadingManager = manager;
  view.collectionViewDSLManager = dsl;
  view.eventDispatcher = new CollectionViewEventDispatcher(view);
  remote.content.dataSourceConfig = { type: CollectionViewDataSourceType.Dynamic, url: 'func://loadPage' };
  remote.content.state = RowState.Pending;
  expect(remote).toBeInstanceOf(rowClass);
  for (let i = 0; i < 7; i++) {
    dsl['selectTabByItemId'](view, 0, 0, 'library');
    expect(remote.isHidden).toBe(true);
    // The harness keeps neighboring rows warm. Exercise a complete viewport exit on each visit.
    remote.onExitScreen();
    dsl['selectTabByItemId'](view, 0, 1, 'library');
    expect(remote.isHidden).toBe(false);
    expect(remote.isOnScreen).toBe(true);
    if (i === 0) {
      expect(remote.content.state).toBe(RowState.Loading);
      pages[0].resolve([{ id: 'one', title: 'Only card' }]);
    }
    expect(remote.content.state).toBe(RowState.Ready);
    expect(remote.content.dataSourceState).toMatchObject({ itemState: DataSourceItemState.Loaded, failCount: 0 });
    expect(remote.content.items).toMatchObject([{ title: 'Only card' }]);
    expect(remote.layout.numberOfItems).toBe(1);
  }
  expect(pages).toHaveLength(1);
});
