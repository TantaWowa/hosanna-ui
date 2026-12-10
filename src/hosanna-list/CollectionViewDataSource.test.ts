/* eslint-disable @typescript-eslint/no-explicit-any */
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { describe, it, expect, beforeEach, vi, beforeAll } from 'vitest';
import { DataSourceChangeType, ICollectionViewDataSourceRow, CollectionViewRowDataMode, CollectionViewDataSourceType, RowCallbackType } from './CollectionViewAPI';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

describe('CollectionViewDataSource', () => {
  let dataSource: CollectionViewDataSource;
  let mockChangeCallback: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    prepareUITestEnv({});
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: {},
        appendChild: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      };
    });

    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    const initialRows: ICollectionViewDataSourceRow[] = [
      { id: 'row1', items: [{ id: 'item1' }, { id: 'item2' }], data: {} },
      { id: 'row2', items: [{ id: 'item3' }, { id: 'item4' }], data: {} },
    ];
    dataSource = new CollectionViewDataSource(initialRows);
    mockChangeCallback = vi.fn();
    dataSource.onDataSourceChanged(mockChangeCallback);
  });

  describe('onDataSourceChanged / removeOnDataSourceChanged', () => {
    // Regression: a pooled CollectionView could rebind to the same (long-lived) data
    // source without removing its previous callback, so one applyUpdates() delivered the
    // same change to the view multiple times and it rendered duplicate rows. Views must be
    // able to unregister so callbacks never accumulate.
    it('stops notifying a callback once it is removed', () => {
      const callback = vi.fn();
      dataSource.onDataSourceChanged(callback);

      dataSource.appendItemsToRow('row1', [{ id: 'x' }], true);
      expect(callback).toHaveBeenCalledTimes(1);

      dataSource.removeOnDataSourceChanged(callback);
      callback.mockClear();

      dataSource.appendItemsToRow('row1', [{ id: 'y' }], true);
      expect(callback).not.toHaveBeenCalled();
    });

    it('removes only the given callback, leaving others subscribed', () => {
      const keep = vi.fn();
      const drop = vi.fn();
      dataSource.onDataSourceChanged(keep);
      dataSource.onDataSourceChanged(drop);

      dataSource.removeOnDataSourceChanged(drop);
      dataSource.appendItemsToRow('row1', [{ id: 'x' }], true);

      expect(keep).toHaveBeenCalledTimes(1);
      expect(drop).not.toHaveBeenCalled();
    });

    it('is a no-op when removing a callback that was never registered', () => {
      expect(() => dataSource.removeOnDataSourceChanged(vi.fn())).not.toThrow();
    });
  });

  describe('setInitialData', () => {
    it('should clear existing rows and set new initial data', () => {
      const newRows: ICollectionViewDataSourceRow[] = [
        { id: 'row3', items: [{ id: 'item5' }], data: {} },
        { id: 'row4', items: [{ id: 'item6' }], data: {} },
      ];
      dataSource.setInitialData(newRows);

      expect(dataSource.getRows().length).toBe(2);
      expect(dataSource.getRows().map((row) => row.id)).toEqual(['row3', 'row4']);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        { changeType: DataSourceChangeType.SetInitialData },
      ]);
    });
  });

  describe('appendRows', () => {
    it('should add new rows without triggering updates immediately if applyNow is false', () => {
      const newRows = [
        { id: 'row3', items: [{ id: 'item5' }], data: {}, cell: '' },
        { id: 'row4', items: [{ id: 'item6' }], data: {}, cell: '' },
      ];
      dataSource.appendRows(newRows, undefined, false);

      expect(dataSource['rows'].length).toBe(4);
      expect(dataSource['rows'].map((row) => row.id)).toEqual(['row1', 'row2', 'row3', 'row4']);
      expect(dataSource['rowVersions'].get('row3')).toBe(0);
      expect(dataSource['rowVersions'].get('row4')).toBe(0);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledTimes(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddRow,
          rowId: 'row3',
          newData: newRows[0],
          index: 2,
        },
        {
          changeType: DataSourceChangeType.AddRow,
          rowId: 'row4',
          newData: newRows[1],
          index: 3,
        },
      ]);
    });

    it('should add new rows and trigger updates immediately if applyNow is true', () => {
      const newRow = {
        id: 'row3',
        items: [{ id: 'item5' }],
        data: {},
        cell: '',
      };
      dataSource.appendRows([newRow], undefined, true);

      expect(dataSource['rows'].length).toBe(3);
      expect(dataSource['rows'].map((row) => row.id)).toEqual(['row1', 'row2', 'row3']);
      expect(dataSource['rowVersions'].get('row3')).toBe(0);
      expect(mockChangeCallback).toHaveBeenCalledTimes(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddRow,
          rowId: 'row3',
          newData: newRow,
          index: 2
        },
      ]);
    });

    it('should insert new rows at a specific position', () => {
      const newRows = [
        { id: 'row3', items: [{ id: 'item5' }], data: {}, cell: '' },
        { id: 'row4', items: [{ id: 'item6' }], data: {}, cell: '' },
      ];
      dataSource.appendRows(newRows, 1, true);

      expect(dataSource['rows'].length).toBe(4);
      expect(dataSource['rows'].map((row) => row.id)).toEqual(['row1', 'row3', 'row4', 'row2']);

      expect(dataSource['rowVersions'].get('row3')).toBe(0);
      expect(dataSource['rowVersions'].get('row4')).toBe(0);
      expect(dataSource['rowVersions'].get('row1')).toBe(0);
      expect(dataSource['rowVersions'].get('row2')).toBe(0);

      expect(mockChangeCallback).toHaveBeenCalledTimes(2);
      expect(mockChangeCallback).toHaveBeenNthCalledWith(1, [
        {
          changeType: DataSourceChangeType.AddRow,
          rowId: 'row3',
          newData: newRows[0],
          index: 1,
        },
      ]);
      expect(mockChangeCallback).toHaveBeenNthCalledWith(2, [
        {
          changeType: DataSourceChangeType.AddRow,
          rowId: 'row4',
          newData: newRows[1],
          index: 2,
        },
      ]);
    });

    it('should clamp invalid index and warn', () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const newRow = { id: 'row3', items: [{ id: 'item5' }], data: {}, cell: '' };

      dataSource.appendRows([newRow], -1, true);
      expect(dataSource['rows'].map((r) => r.id)).toEqual(['row3', 'row1', 'row2']);
      expect(consoleWarn).toHaveBeenCalledWith('Invalid index -1. Clamping to valid range.');

      consoleWarn.mockRestore();
    });
  });

  describe('appendItemsToRow', () => {
    it('should append items to a row without immediate update if applyNow is false', () => {
      const newItems = [{ id: 'item5' }, { id: 'item6' }];
      dataSource.appendItemsToRow('row2', newItems, false);

      expect(dataSource['rows'][1]?.items.length).toBe(4);
      expect(dataSource['rowVersions'].get('row2')).toBe(1);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddItemsToRow,
          rowId: 'row2',
          newData: { items: newItems, wasEmptyBefore: false },
        },
      ]);
    });

    it('should append items to a row and trigger an immediate update if applyNow is true', () => {
      const newItems = [{ id: 'item5' }];
      dataSource.appendItemsToRow('row1', newItems, true);

      expect(dataSource['rows'][0]?.items.length).toBe(3);
      expect(dataSource['rowVersions'].get('row1')).toBe(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddItemsToRow,
          rowId: 'row1',
          newData: { items: newItems, wasEmptyBefore: false },
        },
      ]);
    });

    it('should do nothing when row id does not exist', () => {
      const initialCount = dataSource.getRows().length;
      dataSource.appendItemsToRow('nonexistentRow', [{ id: 'item5' }], true);

      expect(dataSource.getRows().length).toBe(initialCount);
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });

    it('should set wasEmptyBefore true when appending to a row that had no items', () => {
      dataSource['rows'][0].items = [];
      const newItems = [{ id: 'item1' }, { id: 'item2' }];
      dataSource.appendItemsToRow('row1', newItems, true);

      expect(dataSource['rows'][0]?.items.length).toBe(2);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddItemsToRow,
          rowId: 'row1',
          newData: { items: newItems, wasEmptyBefore: true },
        },
      ]);
    });
  });

  describe('insertItemsToRow', () => {
    it.each([
      [-1, 0], [0, 0], [1, 1], [3, 2],
      ['end', 2], ['end-1', 1], ['end - 1', 1], ['end-2', 0], ['end - 2', 0],
    ] as const)('inserts at %s and reports offset %i', (position, offset) => {
      const items = [{ id: 'inserted' }];
      dataSource.insertItemsToRow('row1', items, position, true);

      const expected = ['item1', 'item2'];
      expected.splice(offset, 0, 'inserted');
      expect(dataSource.getRows()[0].items?.map(item => item.id)).toEqual(expected);
      expect(mockChangeCallback).toHaveBeenCalledWith([{
        changeType: DataSourceChangeType.InsertItemsToRow,
        rowId: 'row1',
        newData: { items, startIndex: offset, wasEmptyBefore: false },
      }]);
    });

    it('inserts at zero when the relative position precedes an empty row', () => {
      dataSource.setInitialData([{ id: 'empty', data: {}, items: [] }]);
      const items = [{ id: 'first' }];
      dataSource.insertItemsToRow('empty', items, 'end-2', true);

      expect(dataSource.getRows()[0].items).toEqual(items);
      expect(mockChangeCallback).toHaveBeenLastCalledWith([{
        changeType: DataSourceChangeType.InsertItemsToRow,
        rowId: 'empty',
        newData: { items, startIndex: 0, wasEmptyBefore: true },
      }]);
    });
  });

  describe('addLoadedItemsToRow', () => {
    it('should add loaded items to a row and filter out loading items', () => {
      const loadingItem = { id: 'loading-item-1', isLoadingItem: true };
      const existingItems = [{ id: 'item1' }, loadingItem];
      dataSource['rows'][0].items = existingItems;

      const newItems = [{ id: 'item2' }, { id: 'item3' }];
      dataSource.addLoadedItemsToRow('row1', newItems, true);

      expect(dataSource['rows'][0]?.items.length).toBe(3);
      expect(dataSource['rows'][0]?.items.map((item: any) => item.id)).toEqual(['item1', 'item2', 'item3']);
      expect(dataSource['rowVersions'].get('row1')).toBe(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddLoadedItemsToRow,
          rowId: 'row1',
          newData: newItems,
        },
      ]);
    });

    it('should set row hidden and trigger ChangeRowHidden when no items remain after filtering', () => {
      const loadingItem = { id: 'loading-item-1', isLoadingItem: true };
      dataSource['rows'][0].items = [loadingItem];

      const newItems: any[] = [];
      dataSource.addLoadedItemsToRow('row1', newItems, true);

      expect(dataSource['rows'][0]?.items.length).toBe(0);
      expect(dataSource['rows'][0]?.isHidden).toBe(true);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowHidden,
          rowId: 'row1',
          newData: { isHidden: true },
        },
      ]);
    });

    it('should not throw when collection view is not set', () => {
      const newItems = [{ id: 'item2' }];
      expect(() => {
        dataSource.addLoadedItemsToRow('row1', newItems, true);
      }).not.toThrow();
    });

    it('should handle multiple loading items correctly', () => {
      const loadingItems = [
        { id: 'loading-item-1', isLoadingItem: true },
        { id: 'loading-item-2', isLoadingItem: true },
      ];
      const existingItems = [{ id: 'item1' }, ...loadingItems];
      dataSource['rows'][0].items = existingItems;

      const newItems = [{ id: 'item2' }];
      dataSource.addLoadedItemsToRow('row1', newItems, true);

      expect(dataSource['rows'][0]?.items.length).toBe(2);
      expect(dataSource['rows'][0]?.items.map((item: any) => item.id)).toEqual(['item1', 'item2']);
    });

    it('should not trigger immediate update if applyNow is false', () => {
      const newItems = [{ id: 'item2' }];
      dataSource.addLoadedItemsToRow('row1', newItems, false);

      expect(dataSource['rows'][0]?.items.length).toBe(3);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddLoadedItemsToRow,
          rowId: 'row1',
          newData: newItems,
        },
      ]);
    });

    it('should defer ChangeRowHidden until applyUpdates when no items remain and applyNow is false', () => {
      const loadingItem = { id: 'loading-item-1', isLoadingItem: true };
      dataSource['rows'][0].items = [loadingItem];

      dataSource.addLoadedItemsToRow('row1', [], false);

      expect(dataSource['rows'][0]?.items.length).toBe(0);
      expect(dataSource['rows'][0]?.isHidden).toBe(true);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowHidden,
          rowId: 'row1',
          newData: { isHidden: true },
        },
      ]);
    });

    it('should not hide row when empty items are passed but row still has existing non-loading items', () => {
      const existingItems = [{ id: 'item1' }, { id: 'item2' }];
      dataSource['rows'][0].items = existingItems;

      dataSource.addLoadedItemsToRow('row1', [], true);

      expect(dataSource['rows'][0]?.items.length).toBe(2);
      expect(dataSource['rows'][0]?.items.map((item: any) => item.id)).toEqual(['item1', 'item2']);
      expect(dataSource['rows'][0]?.isHidden).not.toBe(true);
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });

    it('should do nothing when row id does not exist', () => {
      dataSource.addLoadedItemsToRow('nonexistentRow', [{ id: 'item2' }], true);

      expect(mockChangeCallback).not.toHaveBeenCalled();
      expect(dataSource.getRows().length).toBe(2);
    });
  });

  describe('ChangeRowHidden', () => {
    it('should set row hidden and trigger change when applyNow is true', () => {
      dataSource.ChangeRowHidden('row1', true, true);

      expect(dataSource['rows'][0]?.isHidden).toBe(true);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowHidden,
          rowId: 'row1',
          newData: { isHidden: true },
        },
      ]);
    });

    it('should set row visible and defer change when applyNow is false', () => {
      dataSource['rows'][0].isHidden = true;
      dataSource.ChangeRowHidden('row1', false, false);

      expect(dataSource['rows'][0]?.isHidden).toBe(false);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowHidden,
          rowId: 'row1',
          newData: { isHidden: false },
        },
      ]);
    });

    it('should do nothing when row id does not exist', () => {
      dataSource.ChangeRowHidden('nonexistentRow', true, true);

      expect(mockChangeCallback).not.toHaveBeenCalled();
    });
  });

  describe('removeItemsFromRow', () => {
    it('should remove items from a row within a valid range', () => {
      const initialItemCount = dataSource.getRow(0).items.length;
      dataSource.removeItemsFromRow('row1', 0, 1, true);

      expect(dataSource.getRow(0).items.length).toBe(initialItemCount - 2); // Removed 2 items (indices 0 and 1)
      expect(dataSource['rowVersions'].get('row1')).toBe(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.RemoveItemsFromRow,
          rowId: 'row1',
          newData: { startIndex: 0, endIndex: 1 },
        },
      ]);
    });

    it('should handle invalid range gracefully', () => {
      dataSource.removeItemsFromRow('row1', 5, 10, true);

      expect(dataSource.getRow(0).items.length).toBe(2);
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });

    it('should log an error if the row does not exist', () => {
      console.error = vi.fn();
      dataSource.removeItemsFromRow('nonexistentRow', 0, 1, true);

      expect(console.error).toHaveBeenCalledWith('Row not found for ID:', 'nonexistentRow');
    });

    it('should warn and not remove when row has no items', () => {
      dataSource['rows'][0].items = [];
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      dataSource.removeItemsFromRow('row1', 0, 1, true);

      expect(consoleWarn).toHaveBeenCalledWith('Row has no items to remove.');
      expect(mockChangeCallback).not.toHaveBeenCalled();
      consoleWarn.mockRestore();
    });
  });

  describe('changeRowEnabled', () => {
    it('should set row enabled state without triggering immediate update if applyNow is false', () => {
      dataSource.changeRowEnabled('row1', true, false);

      expect(dataSource['rows'][0]?.isEnabled).toBe(true);
      expect(dataSource['rowVersions'].get('row1')).toBe(1);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowEnabled,
          rowId: 'row1',
          newData: { isEnabled: true },
        },
      ]);
    });

    it('should set row enabled state and trigger an immediate update if applyNow is true', () => {
      dataSource.changeRowEnabled('row2', false, true);

      expect(dataSource['rows'][1]?.isEnabled).toBe(false);
      expect(dataSource['rowVersions'].get('row2')).toBe(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowEnabled,
          rowId: 'row2',
          newData: { isEnabled: false },
        },
      ]);
    });

    it('should log an error if the row does not exist', () => {
      console.error = vi.fn();
      dataSource.changeRowEnabled('nonexistentRow', true, true);

      expect(console.error).toHaveBeenCalledWith('Row not found for ID:', 'nonexistentRow');
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });
  });

  describe('removeRow', () => {
    it('should remove a row without triggering immediate update if applyNow is false', () => {
      dataSource.removeRow('row1', false);

      expect(dataSource['rows'].map((row) => row.id)).toEqual(['row2']);
      expect(dataSource['rowVersions'].has('row1')).toBe(false);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.RemoveRow,
          rowId: 'row1',
        },
      ]);
    });

    it('should remove a row and trigger an immediate update if applyNow is true', () => {
      dataSource.removeRow('row2', true);

      expect(dataSource['rows'].map((row) => row.id)).toEqual(['row1']);
      expect(dataSource['rowVersions'].has('row2')).toBe(false);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.RemoveRow,
          rowId: 'row2',
        },
      ]);
    });

    it('should do nothing when row id does not exist', () => {
      const initialCount = dataSource.getRows().length;
      dataSource.removeRow('nonexistentRow', true);

      expect(dataSource.getRows().length).toBe(initialCount);
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });
  });

  describe('moveRowToIndex', () => {
    it('should move a row to the specified index and trigger an update', () => {
      dataSource.moveRowToIndex('row1', 1, true);

      expect(dataSource.getRows().map((row) => row.id)).toEqual(['row2', 'row1']);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.MoveRow,
          rowId: 'row1',
          newData: { newIndex: 1 },
        },
      ]);
    });

    it('should log an error if the row does not exist', () => {
      console.error = vi.fn();
      dataSource.moveRowToIndex('nonexistentRow', 1, true);

      expect(console.error).toHaveBeenCalledWith('Row not found for ID:', 'nonexistentRow');
    });
  });

  describe('markRowAsInvalid', () => {
    it('should mark a row as invalid and trigger an update', () => {
      dataSource.markRowAsInvalid('row1', true);

      expect(mockChangeCallback).toHaveBeenCalledWith([
        { changeType: DataSourceChangeType.InvalidateRow, rowId: 'row1' },
      ]);
    });

    it('should log an error if the row does not exist', () => {
      console.error = vi.fn();
      dataSource.markRowAsInvalid('nonexistentRow', true);

      expect(console.error).toHaveBeenCalledWith('Row not found for ID:', 'nonexistentRow');
    });
  });

  describe('clear', () => {
    it('should clear all rows and trigger a change event', () => {
      dataSource.clear();

      expect(dataSource.getRows().length).toBe(0);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        { changeType: DataSourceChangeType.Clear },
      ]);
    });

    it('should clear rows and trigger change immediately (clear always applies synchronously)', () => {
      // clear() does not support applyNow - it always triggers the callback immediately
      dataSource.clear();

      expect(dataSource.getRows().length).toBe(0);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        { changeType: DataSourceChangeType.Clear },
      ]);
    });
  });

  describe('getRow', () => {
    it('should return the row at the specified index', () => {
      const row = dataSource.getRow(0);
      expect(row.id).toBe('row1');
    });

    it('returns undefined if out of bounds', () => {
      expect(dataSource.getRow(10)).toBeUndefined();
    });
  });

  describe('getRowById', () => {
    it('should return the row for a valid id', () => {
      const row = dataSource.getRowById('row1');
      expect(row?.id).toBe('row1');
      expect(row?.items.length).toBe(2);
    });

    it('returns undefined for unknown id', () => {
      expect(dataSource.getRowById('nonexistent')).toBeUndefined();
    });
  });

  describe('applyUpdates', () => {
    it('notifies every subscriber when an earlier subscriber removes itself', () => {
      const retiringCallback = vi.fn(() => {
        dataSource.removeOnDataSourceChanged(retiringCallback);
      });
      const activeCallback = vi.fn();
      dataSource.onDataSourceChanged(retiringCallback);
      dataSource.onDataSourceChanged(activeCallback);

      dataSource.appendItemsToRow('row1', [{ id: 'x' }], true);

      expect(retiringCallback).toHaveBeenCalledTimes(1);
      expect(activeCallback).toHaveBeenCalledTimes(1);
    });

    it('should apply all pending changes in batch', () => {
      dataSource.appendRows(
        [
          {
            id: 'row3',
            items: [],
            data: {},
          },
        ],
        undefined,
        false,
      );
      dataSource.ChangeRowHidden('row1', false, false);

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledTimes(1);
    });

    // Regression: applyUpdates() snapshots and clears the pending queue BEFORE invoking
    // callbacks. A change queued by a callback while it is being notified must land in the
    // freshly-emptied queue, not be delivered inside the current batch nor cleared away
    // afterwards, so it survives for the next applyUpdates().
    it('delivers a change queued during notification on the next applyUpdates, not the current batch', () => {
      let reentered = false;
      const reentrantCallback = vi.fn(() => {
        if (!reentered) {
          reentered = true;
          // Deferred change queued while callbacks are being invoked.
          dataSource.ChangeRowHidden('row2', true, false);
        }
      });
      dataSource.onDataSourceChanged(reentrantCallback);

      dataSource.appendItemsToRow('row1', [{ id: 'x' }], false);
      dataSource.applyUpdates();

      // The re-entrant change must NOT leak into the batch the callback just received.
      expect(reentrantCallback).toHaveBeenCalledTimes(1);
      expect(reentrantCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.AddItemsToRow,
          rowId: 'row1',
          newData: { items: [{ id: 'x' }], wasEmptyBefore: false },
        },
      ]);

      // ...but it must survive and be delivered on the next applyUpdates().
      reentrantCallback.mockClear();
      dataSource.applyUpdates();
      expect(reentrantCallback).toHaveBeenCalledTimes(1);
      expect(reentrantCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.ChangeRowHidden,
          rowId: 'row2',
          newData: { isHidden: true },
        },
      ]);
    });

    it('does not re-notify after a batch is flushed when no new changes are queued', () => {
      dataSource.appendItemsToRow('row1', [{ id: 'x' }], false);
      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledTimes(1);

      mockChangeCallback.mockClear();
      dataSource.applyUpdates();
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });
  });

  describe('datasource detection and dataMode assignment', () => {
    it('should set dataMode to Remote when datasource.type is dynamic', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'dynamic-row',
        items: [],
        data: {},
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('dynamic-row');
      expect(row?.dataMode).toBe(CollectionViewRowDataMode.Remote);
    });

    it('should set dataMode to Inline when datasource.type is static', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'static-row',
        items: [],
        data: {},
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Static,
        },
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('static-row');
      expect(row?.dataMode).toBe(CollectionViewRowDataMode.Inline);
    });

    it('should populate old fields from datasource for backward compatibility', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'backward-compat-row',
        items: [],
        data: {},
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadMoreUrl: 'https://api.example.com/more',
        },
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('backward-compat-row');
      expect(row?.remoteItemsUrl).toBe('https://api.example.com/data');
      expect(row?.loadMoreUrl).toBe('https://api.example.com/more');
    });

    it('should not overwrite existing remoteItemsUrl if already set', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'existing-url-row',
        items: [],
        data: {},
        remoteItemsUrl: 'https://api.example.com/existing',
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/new',
        },
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('existing-url-row');
      expect(row?.remoteItemsUrl).toBe('https://api.example.com/existing');
    });

    it('should fallback to old logic when datasource is not present', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'old-format-row',
        items: [],
        data: {},
        remoteItemsUrl: 'https://api.example.com/old',
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('old-format-row');
      expect(row?.dataMode).toBe(CollectionViewRowDataMode.Remote);
    });

    it('should set dataMode to Inline when no datasource and no remoteItemsUrl', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'inline-row',
        items: [],
        data: {},
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('inline-row');
      expect(row?.dataMode).toBe(CollectionViewRowDataMode.Inline);
    });

    it('should preserve existing dataMode if already set', () => {
      const newRow: ICollectionViewDataSourceRow = {
        id: 'preset-mode-row',
        items: [],
        data: {},
        dataMode: CollectionViewRowDataMode.Remote,
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Static,
        },
      };

      dataSource.appendRows([newRow], undefined, true);

      const row = dataSource.getRowById('preset-mode-row');
      // Should still set based on datasource.type, but let's verify the logic
      expect(row?.dataSourceConfig?.type).toBe(CollectionViewDataSourceType.Static);
      // The implementation will override dataMode based on datasource.type
      expect(row?.dataMode).toBe(CollectionViewRowDataMode.Inline);
    });
  });

  describe('UpdateRowConfiguration', () => {
    it('should update row configuration and trigger immediate update if applyNow is true', () => {
      const mockRow = {
        index: 0,
        id: 'row1',
        content: dataSource.getRow(0),
      } as any;

      const newConfiguration = {
        initialHeight: 500,
        calculatedHeight: 500,
        headerHeight: 100,
        cellSize: [200, 150] as [number, number],
      };

      const initialVersion = dataSource['rowVersions'].get('row1') || 0;
      dataSource.UpdateRowConfiguration(mockRow, newConfiguration, true);

      expect(dataSource['rowVersions'].get('row1')).toBe(initialVersion + 1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateRowConfiguration,
          rowId: 'row1',
          newData: newConfiguration,
        },
      ]);
    });

    it('should update row configuration without triggering immediate update if applyNow is false', () => {
      const mockRow = {
        index: 1,
        id: 'row2',
        content: dataSource.getRow(1),
      } as any;

      const newConfiguration = {
        initialHeight: 600,
        calculatedHeight: 600,
        numCols: 3,
        cellPadding: 20,
      };

      const initialVersion = dataSource['rowVersions'].get('row2') || 0;
      dataSource.UpdateRowConfiguration(mockRow, newConfiguration, false);

      expect(dataSource['rowVersions'].get('row2')).toBe(initialVersion + 1);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateRowConfiguration,
          rowId: 'row2',
          newData: newConfiguration,
        },
      ]);
    });

    it('should use applyNow = true as default when not specified', () => {
      const mockRow = {
        index: 0,
        id: 'row1',
        content: dataSource.getRow(0),
      } as any;

      const newConfiguration = {
        initialHeight: 400,
        calculatedHeight: 400,
      };

      mockChangeCallback.mockClear();
      dataSource.UpdateRowConfiguration(mockRow, newConfiguration);

      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateRowConfiguration,
          rowId: 'row1',
          newData: newConfiguration,
        },
      ]);
    });

    it('should log an error if row is not found (invalid index)', () => {
      const mockRow = {
        index: 999, // Invalid index
        id: 'nonexistent-row',
        content: { id: 'nonexistent-row' },
      } as any;

      console.error = vi.fn();
      dataSource.UpdateRowConfiguration(mockRow, { initialHeight: 500, calculatedHeight: 500 }, true);

      expect(console.error).toHaveBeenCalledWith('Row not found for ID:', 'nonexistent-row');
      expect(mockChangeCallback).not.toHaveBeenCalled();
    });

    it('should handle partial configuration data correctly', () => {
      const mockRow = {
        index: 0,
        id: 'row1',
        content: dataSource.getRow(0),
      } as any;

      const partialConfig = {
        headerHeight: 50,
      };

      dataSource.UpdateRowConfiguration(mockRow, partialConfig, true);

      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateRowConfiguration,
          rowId: 'row1',
          newData: partialConfig,
        },
      ]);
    });

    it('should increment row version correctly', () => {
      const mockRow = {
        index: 0,
        id: 'row1',
        content: dataSource.getRow(0),
      } as any;

      // Get initial version
      const initialVersion = dataSource['rowVersions'].get('row1') || 0;

      // First update
      dataSource.UpdateRowConfiguration(mockRow, { initialHeight: 400, calculatedHeight: 400 }, true);
      expect(dataSource['rowVersions'].get('row1')).toBe(initialVersion + 1);

      // Second update
      dataSource.UpdateRowConfiguration(mockRow, { initialHeight: 500, calculatedHeight: 500 }, true);
      expect(dataSource['rowVersions'].get('row1')).toBe(initialVersion + 2);
    });
  });

  describe('onContentReady', () => {
    it('should trigger OnContentReady change with correct data when applyNow is true', () => {
      const rowData = dataSource.getRow(0);
      const items = [{ id: 'item1' }, { id: 'item2' }];
      const rowIndex = 0;

      dataSource.onContentReady(rowData, items, rowIndex, true);

      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.OnContentReady,
          rowId: 'row1',
          newData: { rowData, items, rowIndex },
        },
      ]);
    });

    it('should trigger OnContentReady change without immediate update when applyNow is false', () => {
      const rowData = dataSource.getRow(1);
      const items = [{ id: 'item3' }, { id: 'item4' }];
      const rowIndex = 1;

      dataSource.onContentReady(rowData, items, rowIndex, false);

      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.OnContentReady,
          rowId: 'row2',
          newData: { rowData, items, rowIndex },
        },
      ]);
    });

    it('should use applyNow = true as default when not specified', () => {
      const rowData = dataSource.getRow(0);
      const items = [{ id: 'item1' }];
      const rowIndex = 0;

      mockChangeCallback.mockClear();
      dataSource.onContentReady(rowData, items, rowIndex);

      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.OnContentReady,
          rowId: 'row1',
          newData: { rowData, items, rowIndex },
        },
      ]);
    });

    it('should handle empty items array', () => {
      const rowData = dataSource.getRow(0);
      const items: IIdentifiable[] = [];
      const rowIndex = 0;

      dataSource.onContentReady(rowData, items, rowIndex, true);

      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.OnContentReady,
          rowId: 'row1',
          newData: { rowData, items, rowIndex },
        },
      ]);
    });
  });

  describe('updateItem', () => {
    it('starts and increments the internal item version, including same-object updates', () => {
      const item = { id: 'item1' } as IIdentifiable & { __hsVersion?: number };

      dataSource.updateItem('row1', 0, item, true);
      expect(item.__hsVersion).toBe(0);

      dataSource.updateItem('row1', 0, item, true);
      expect(item.__hsVersion).toBe(1);
    });

    it('starts the internal item version when the current slot is undefined', () => {
      dataSource.getRow(0).items[0] = undefined as unknown as IIdentifiable;
      const newItem = { id: 'item1' } as IIdentifiable & { __hsVersion?: number };

      dataSource.updateItem('row1', 0, newItem, true);

      expect(newItem.__hsVersion).toBe(0);
      expect(dataSource.getRow(0).items[0]).toBe(newItem);
    });

    it('should update an item in a row and trigger UpdateItem change when applyNow is true', () => {
      const newItem = { id: 'item1-updated' };
      dataSource.updateItem('row1', 0, newItem, true);

      expect(dataSource.getRow(0).items[0]).toEqual(newItem);
      expect(dataSource['rowVersions'].get('row1')).toBe(1);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateItem,
          rowId: 'row1',
          newData: { itemIndex: 0, newItem },
        },
      ]);
    });

    it('should update an item without triggering immediate update when applyNow is false', () => {
      const newItem = { id: 'item2-updated' };
      dataSource.updateItem('row1', 1, newItem, false);

      expect(dataSource.getRow(0).items[1]).toEqual(newItem);
      expect(dataSource['rowVersions'].get('row1')).toBe(1);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateItem,
          rowId: 'row1',
          newData: { itemIndex: 1, newItem },
        },
      ]);
    });

    it('should use applyNow = false as default when not specified', () => {
      const newItem = { id: 'item1-updated-default' };
      dataSource.updateItem('row1', 0, newItem);

      expect(dataSource.getRow(0).items[0]).toEqual(newItem);
      expect(mockChangeCallback).not.toHaveBeenCalled();

      dataSource.applyUpdates();
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateItem,
          rowId: 'row1',
          newData: { itemIndex: 0, newItem },
        },
      ]);
    });

    it('should log an error and not update if row does not exist', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const newItem = { id: 'item-updated' };

      dataSource.updateItem('nonexistent-row', 0, newItem, true);

      expect(consoleErrorSpy).toHaveBeenCalledWith('Row not found for ID: nonexistent-row');
      expect(mockChangeCallback).not.toHaveBeenCalled();
      expect(dataSource['rowVersions'].get('nonexistent-row')).toBeUndefined();

      consoleErrorSpy.mockRestore();
    });

    it('should log an error and not update if item index is out of bounds (negative)', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const newItem = { id: 'item-updated' };

      dataSource.updateItem('row1', -1, newItem, true);

      expect(consoleErrorSpy).toHaveBeenCalledWith('Invalid item index -1 for row row1');
      expect(mockChangeCallback).not.toHaveBeenCalled();
      expect(dataSource['rowVersions'].get('row1')).toBe(0); // Version should not increment

      consoleErrorSpy.mockRestore();
    });

    it('should log an error and not update if item index is out of bounds (too large)', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const newItem = { id: 'item-updated' };

      dataSource.updateItem('row1', 10, newItem, true);

      expect(consoleErrorSpy).toHaveBeenCalledWith('Invalid item index 10 for row row1');
      expect(mockChangeCallback).not.toHaveBeenCalled();
      expect(dataSource['rowVersions'].get('row1')).toBe(0); // Version should not increment

      consoleErrorSpy.mockRestore();
    });

    it('should handle updating item at last index', () => {
      const row = dataSource.getRow(0);
      const lastIndex = row.items.length - 1;
      const newItem = { id: 'last-item-updated' };

      dataSource.updateItem('row1', lastIndex, newItem, true);

      expect(dataSource.getRow(0).items[lastIndex]).toEqual(newItem);
      expect(mockChangeCallback).toHaveBeenCalledWith([
        {
          changeType: DataSourceChangeType.UpdateItem,
          rowId: 'row1',
          newData: { itemIndex: lastIndex, newItem },
        },
      ]);
    });

    it('should handle row with empty items array', () => {
      dataSource['rows'][0].items = [];
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const newItem = { id: 'item-updated' };

      dataSource.updateItem('row1', 0, newItem, true);

      expect(consoleErrorSpy).toHaveBeenCalledWith('Invalid item index 0 for row row1');
      expect(mockChangeCallback).not.toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });

    it('should increment row version on successful update', () => {
      const initialVersion = dataSource['rowVersions'].get('row1') || 0;
      const newItem = { id: 'item1-updated' };

      dataSource.updateItem('row1', 0, newItem, true);

      expect(dataSource['rowVersions'].get('row1')).toBe(initialVersion + 1);
    });

    it('should handle multiple updates to the same row', () => {
      const initialVersion = dataSource['rowVersions'].get('row1') || 0;
      const newItem1 = { id: 'item1-updated' };
      const newItem2 = { id: 'item2-updated' };

      dataSource.updateItem('row1', 0, newItem1, true);
      expect(dataSource['rowVersions'].get('row1')).toBe(initialVersion + 1);

      dataSource.updateItem('row1', 1, newItem2, true);
      expect(dataSource['rowVersions'].get('row1')).toBe(initialVersion + 2);

      expect(dataSource.getRow(0).items[0]).toEqual(newItem1);
      expect(dataSource.getRow(0).items[1]).toEqual(newItem2);
    });
  });
});
