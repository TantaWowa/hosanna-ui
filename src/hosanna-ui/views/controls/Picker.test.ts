/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSourceChangeType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { prepareUITestEnv } from '../../lib/test-utils';
import { PickerView } from './Picker';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-list/CollectionView', () => ({
  CollectionView: (state: unknown) => ({ state, isInitialFocus() { return this; } }),
}));

describe('Picker', () => {

  beforeEach(() => {
    prepareUITestEnv({ __hs_container: { appConfig: { resolveRowStyle: vi.fn(() => ({ success: true })) } } });
    vi.clearAllMocks();

  });
  afterEach(() => vi.unstubAllGlobals());

  it('uses CollectionView on Roku and its browser simulator', () => {
    const view = new PickerView();
    expect(view.compositeView).toBe(true);
    expect((view as any).getViews()[0].state.id).toBe('pickerItems');
  });

  it('uses one retained CollectionView data source with standard rows on Roku and its browser simulator', () => {
    const view = new PickerView();
    view.setState({ items: ['One', 'Two'], width: 320, height: 192 });
    const first = (view as any).getViews()[0].state;
    expect(view.selectedIndex).toBe(0);
    expect(view.compositeView).toBe(true);
    expect(first.dataSource.getRow(0).settingsKey).toBe('rows.picker');
    expect(first.dataSource.getRow(0).items.map((item: any) => item.title)).toEqual(['One', 'Two']);
    view.items = ['New'];
    const second = (view as any).getViews()[0].state;
    expect(second.dataSource).toBe(first.dataSource);
    expect(second.dataSource.getRow(0).items.map((item: any) => item.title)).toEqual(['New']);
    view.items = [];
    expect((view as any).getViews()[0].state.dataSource.getRows()).toEqual([]);
    expect(view.selectedIndex).toBe(-1);
  });

  it('does not emit a selection change from a programmatic fallback jump', () => {
    const view = new PickerView();
    view.setState({ items: ['One', 'Two'], selectedIndex: 1 });
    const onSelectionChange = vi.fn();
    view.onSelectionChange = onSelectionChange;
    const collectionState = (view as any).getViews()[0].state;
    vi.spyOn(view, 'getSubView').mockReturnValue({
      renderer: {}, getRowForIndex: () => ({}),
      jumpToRow: () => collectionState.onItemFocus({ itemIndex: 0 }),
    } as any);
    collectionState.onLayoutSettled();
    expect(view.selectedIndex).toBe(1);
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it('updates a mounted fallback selection without waiting for another layout event', () => {
    const view = new PickerView();
    view.setState({ items: ['One', 'Two'], selectedIndex: 0 });
    const getSubView = vi.spyOn(view, 'getSubView').mockReturnValue(undefined);
    vi.spyOn(view, 'inflateViewStructs').mockImplementation(() => {});
    view.applyStateChanges();
    const collectionState = (view as any).getViews()[0].state;
    const jumpToRow = vi.fn();
    getSubView.mockReturnValue({ renderer: {}, getRowForIndex: () => ({}), jumpToRow } as any);
    collectionState.onLayoutSettled();
    jumpToRow.mockClear();
    const onSelectionChange = vi.fn();
    view.onSelectionChange = onSelectionChange;
    view.selectedIndex = 1;
    view.applyStateChanges();
    expect(jumpToRow).toHaveBeenCalledExactlyOnceWith(0, 1, true);
    expect(onSelectionChange).not.toHaveBeenCalled();
    collectionState.onItemFocus({ itemIndex: 0 });
    expect(view.selectedIndex).toBe(0);
    expect(onSelectionChange).toHaveBeenCalledOnce();
  });

  it('keeps accepting selection after an equal-content replacement on a settled collection', () => {
    const view = new PickerView();
    view.setState({ items: ['One', 'Two'], selectedIndex: 0 });
    const getSubView = vi.spyOn(view, 'getSubView').mockReturnValue(undefined);
    vi.spyOn(view, 'inflateViewStructs').mockImplementation(() => {});
    view.applyStateChanges();
    const collectionState = (view as any).getViews()[0].state;
    getSubView.mockReturnValue({ renderer: {}, getRowForIndex: () => ({}), jumpToRow: vi.fn() } as any);
    collectionState.onLayoutSettled();
    const dataChanged = vi.fn();
    collectionState.dataSource.onDataSourceChanged(dataChanged);
    const onSelectionChange = vi.fn();
    view.onSelectionChange = onSelectionChange;
    view.items = ['One', 'Two'];
    view.applyStateChanges();
    expect(dataChanged).not.toHaveBeenCalled();
    collectionState.onItemSelected({ itemIndex: 1 });
    expect(view.selectedIndex).toBe(1);
    expect(onSelectionChange).toHaveBeenCalledExactlyOnceWith({ type: 'selectionChange', view, index: 1, item: 'Two' });
  });

  it('versions changed fallback labels without replacing the retained row', () => {
    const view = new PickerView();
    view.setState({ items: ['One', 'Two'], width: 320, height: 192 });
    const dataSource = (view as any).getViews()[0].state.dataSource;
    const row = dataSource.getRow(0);
    const changes = vi.fn();
    dataSource.onDataSourceChanged(changes);
    view.items = ['Updated one', 'Updated two'];
    (view as any).getViews();
    expect(dataSource.getRow(0)).toBe(row);
    expect(row.items.map((item: any) => [item.title, item.__hsVersion])).toEqual([
      ['Updated one', 0], ['Updated two', 0],
    ]);
    expect(changes).toHaveBeenCalledOnce();
    expect(changes.mock.calls[0][0].map((change: any) => change.changeType)).toEqual([
      DataSourceChangeType.UpdateItem, DataSourceChangeType.UpdateItem,
    ]);
    view.items = ['Updated again', 'Updated two'];
    (view as any).getViews();
    expect(row.items[0].__hsVersion).toBe(1);
    expect(row.items[1].__hsVersion).toBe(0);
  });
});
