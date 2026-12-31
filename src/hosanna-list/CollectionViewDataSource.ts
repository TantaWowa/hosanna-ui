import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IDebugErrorObject, DebugErrorType, createErrorWithStack } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { IViewManager } from '@hs-src/hosanna-ui/lib/IViewManager';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { getUniqueViewId } from '@hs-src/hosanna-ui/views/lib/view-api';

import { ICollectionViewDataSourceRow, DataSourceChangeType, IDataSourceChange, ICollectionViewRowSettings, CollectionViewRowDataMode, CollectionViewDataSourceType, DataSourceItemState, ILoadingItem, IBaseCollectionViewRow, IRowConfigurationData, ICollectionViewDataSourceItem } from './CollectionViewAPI';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { CollectionViewView } from './CollectionView';

/**
 * CollectionViewDataSource manages the data for a collection view.
 * Handles row and item management, change tracking, and notifies listeners of data changes.
 */
export class CollectionViewDataSource {
  /** Unique ID for this data source instance. */
  id = `ds-${getUniqueViewId()}`;

  /** Map of rows by ID for efficient access. */
  private rowsById: Map<string, ICollectionViewDataSourceRow>;

  /** Array to maintain the rows directly. */
  private rows: ICollectionViewDataSourceRow[] = [];

  /** Map to track the version of each row. */
  private rowVersions: Map<string, number> = new Map();

  /** List of callbacks to notify when the data source changes. */
  private onChangeCallbacks: ((change: IDataSourceChange[]) => void)[] = [];

  /** List of pending change notifications to be applied. */
  private pendingChangesNotifications: IDataSourceChange[] = [];

  /** Number of loading items to add to a dynamic row. */
  private loadingItemsCount = 6;

  /** Injected style registry for resolving row styles. */
  @inject({ eager: true }) private appConfig!: AppConfig;

  /** Injected view manager for error reporting. */
  @inject({ eager: true }) private viewManager!: IViewManager;

  /** Default style key for error rows. */
  private defaultErrorRowStyle = 'rows.regularError';

  /** The collection view that this data source is associated with. */
  private _collectionView: CollectionViewView | undefined = undefined;

  /**
   * Sets the collection view that this data source is associated with.
   * @param collectionView - The collection view to set.
   */
  setCollectionView(collectionView: CollectionViewView) {
    this._collectionView = collectionView;
  }

  /**
   * Clears the associated collection view reference when detaching.
   */
  clearCollectionView(collectionView?: CollectionViewView) {
    if (!collectionView || this._collectionView === collectionView) {
      this._collectionView = undefined;
    }
  }

  /**
   * Constructs a new CollectionViewDataSource with initial rows.
   * @param initialRows - The initial rows to load.
   */
  constructor(initialRows: ICollectionViewDataSourceRow[]) {
    this.rowsById = new Map();
    this.loadInitialData(initialRows);
  }

  /**
   * Sets the initial data for the data source, clearing any existing rows.
   * Changes are applied synchronously.
   * @param rows - The rows to set as initial data.
   */
  setInitialData(rows: ICollectionViewDataSourceRow[]) {
    this.clear();
    this.loadInitialData(rows);
  }

  /**
   * Replaces all rows with new data, preserving focus position when valid.
   * Stores current focused row and item index, clears and sets new data,
   * then jumps to the stored indices (or 0,0 if invalid).
   * Changes are applied synchronously.
   * @param rowsData - The new rows to set.
   */
  replaceAllRows(rowsData: ICollectionViewDataSourceRow[]) {
    let rowIndex = 0;
    let itemIndex = 0;
    if (this._collectionView) {
      const indices = this._collectionView.focusedIndices;
      rowIndex = indices[0];
      itemIndex = indices[1];
    }
    this.clear();
    this.loadInitialData(rowsData, [rowIndex, itemIndex]);
  }

  /**
   * Registers a callback to be called when the data source changes.
   * @param callback - The callback function.
   */
  onDataSourceChanged(callback: (changes: IDataSourceChange[]) => void) {
    this.onChangeCallbacks.push(callback);
  }

  /**
   * Unregisters a previously registered change callback.
   *
   * A data source can outlive the CollectionView(s) bound to it (e.g. a screen keeps a
   * single data source while its pooled CollectionView is reused). Without removal, each
   * rebind leaves a stale callback in {@link onChangeCallbacks}, so one applyUpdates()
   * notifies the same view multiple times — re-queuing identical changes and rendering
   * duplicate rows. Views must call this when they detach.
   * @param callback - The exact callback reference passed to {@link onDataSourceChanged}.
   */
  removeOnDataSourceChanged(callback: (changes: IDataSourceChange[]) => void) {
    const index = this.onChangeCallbacks.indexOf(callback);
    if (index !== -1) {
      this.onChangeCallbacks.splice(index, 1);
    }
  }

  /**
   * Gets all rows in the data source.
   * @returns The array of rows.
   */
  getRows() {
    return this.rows;
  }

  /**
   * Gets a row by its index.
   * @param index - The index of the row.
   * @returns The row at the specified index.
   */
  getRow(index: number): ICollectionViewDataSourceRow {
    return this.rows[index];
  }

  /**
   * Gets a row by its unique ID.
   * @param id - The ID of the row.
   * @returns The row with the specified ID, or undefined if not found.
   */
  getRowById(id: string): ICollectionViewDataSourceRow | undefined {
    return this.rowsById.get(id);
  }

  /**
   * Applies all pending updates and notifies registered callbacks.
   */
  applyUpdates() {
    if (this.pendingChangesNotifications.length > 0) {
      const localChanges = this.pendingChangesNotifications;
      this.pendingChangesNotifications = [];
      // A callback can detach its CollectionView while handling a change. Iterate
      // a snapshot so removing that callback does not shift and skip the next
      // active subscriber in the live array.
      const callbacks = [...this.onChangeCallbacks];
      for (const callback of callbacks) {
        callback(localChanges); // Send the entire array of pending change notifications
      }
    }
  }

  /**
   * Clears all rows from the data source.
   * Changes are applied synchronously.
   */
  clear() {
    for (const rowData of this.rows) {
      this.rowsById.delete(rowData.id);
      this.rowVersions.delete(rowData.id);
    }

    this.rows = [];
    this.triggerChange(
      {
        changeType: DataSourceChangeType.Clear,
      },
      true,
    );
  }

  /**
   * Appends rows to the data source at the specified index.
   * @param rowsData - The rows to append.
   * @param index - The index to insert at (optional).
   * @param applyNow - Whether to apply the change immediately.
   */
  appendRows(rowsData: ICollectionViewDataSourceRow[], index?: number, applyNow = false) {
    // Determine the insertion point: use provided index or append to the end
    const rowCount = this.rows.length;
    let insertIndex = index !== undefined ? index : rowCount;

    // Validate the index to ensure it's within bounds
    if (insertIndex < 0 || insertIndex > rowCount) {
      console.warn(`Invalid index ${insertIndex}. Clamping to valid range.`);
      insertIndex = Math.max(0, Math.min(insertIndex, rowCount));
    }

    // Insert each row at the specified position
    for (let i = 0; i < rowsData.length; i++) {
      const rowData = rowsData[i];

      // Detect datasource.type and set dataMode automatically
      if (rowData.dataSourceConfig) {
        if (rowData.dataSourceConfig.type === CollectionViewDataSourceType.Dynamic) {
          rowData.dataMode = CollectionViewRowDataMode.Remote;
          rowData.dataSourceState = {
            itemState: DataSourceItemState.Pending,
            itemCount: 0,
            loadedCount: 0,
            hasMore: true,
            failCount: 0,
            lastUpdateTime: HsDate.now(),
          };
          this.addLoadingItemsToDynamicRow(rowData);
        } else {
          rowData.dataMode = CollectionViewRowDataMode.Inline;
          rowData.dataSourceState = {
            itemState: DataSourceItemState.Loaded,
            itemCount: rowData.items.length,
            loadedCount: rowData.items.length,
            hasMore: false,
            failCount: 0,
            lastUpdateTime: HsDate.now(),
          };
        }

        // Backward compatibility: populate old fields from datasource if not already set
        if (!rowData.remoteItemsUrl && rowData.dataSourceConfig.url) {
          rowData.remoteItemsUrl = rowData.dataSourceConfig.url;
        }
        if (!rowData.loadMoreUrl && rowData.dataSourceConfig.loadMoreUrl) {
          rowData.loadMoreUrl = rowData.dataSourceConfig.loadMoreUrl;
        }
      } else if (!rowData.dataMode) {
        // Fallback to old logic: set dataMode based on remoteItemsUrl
        rowData.dataMode = rowData.remoteItemsUrl ? CollectionViewRowDataMode.Remote : CollectionViewRowDataMode.Inline;
      }

      // Store row data by ID
      this.rowsById.set(rowData.id, rowData);
      // Insert the row at the calculated position
      this.rows.splice(insertIndex + i, 0, rowData);
      // Initialize row version
      this.rowVersions.set(rowData.id, 0);

      // Handle row styling if settings are present
      if (rowData.settingsKey || rowData.settingsOverrides) {
        try {
          const resolveResult = this.appConfig.resolveRowStyle(rowData);
          if (!resolveResult.success) {
            this.reportError(resolveResult.message ? resolveResult.message : 'Error in ResolveRowStyleForRow', DebugErrorType.KnownError);
            this.applyDefaultErrorStyle(rowData);
          }
        } catch {
          this.reportError('Error in ResolveRowStyleForRow', DebugErrorType.GeneralMessage);
          this.applyDefaultErrorStyle(rowData);
        }
      }

      // Trigger a change event with the specific index
      this.triggerChange(
        {
          changeType: DataSourceChangeType.AddRow,
          rowId: rowData.id,
          newData: rowData,
          index: insertIndex + i, // Pass the exact index of insertion
        },
        applyNow
      );
    }

    // Update indices of all rows after insertion
    const rows = this.rows;
    const updatedCount = rows.length;
    for (let i = 0; i < updatedCount; i++) {
      rows[i].index = i;
    }
  }

  onContentReady(rowData: ICollectionViewDataSourceRow, items: IIdentifiable[], rowIndex: number, applyNow = true): void {
    this.triggerChange(
      {
        changeType: DataSourceChangeType.OnContentReady,
        rowId: rowData.id,
        newData: { rowData, items, rowIndex },
      },
      applyNow
    );
  }

  /**
   * Applies the default error style to a row if style resolution fails.
   * @param rowData - The row to apply the error style to.
   */
  private applyDefaultErrorStyle(rowData: ICollectionViewDataSourceRow) {
    try {
      const rowSettings = this.appConfig.get<ICollectionViewRowSettings>(this.defaultErrorRowStyle);
      if (rowSettings) {
        rowData.settings = rowSettings;
      } else {
        this.reportError('Error in applyDefaultStyle, default eror row style not found', DebugErrorType.KnownError);
      }
    } catch {
      this.reportError('Error in applyDefaultStyle', DebugErrorType.GeneralMessage);
    }
  }

  /**
   * Reports an error to the view manager.
   * @param message - The error message.
   * @param errorType - The type of error.
   */
  private reportError(message: string, errorType: DebugErrorType) {
    console.error(message);
    this.viewManager.registerControlWithError({ error: createErrorWithStack(message), errorType }, this);
  }

  /**
   * Sets an error object for the data source (not implemented).
   * @param errorObj - The debug error object.
   */
  setError(errorObj: IDebugErrorObject) {
    // TODO implement setError
  }

  /**
   * Appends items to a row by row ID.
   * @param rowId - The ID of the row.
   * @param items - The items to append.
   * @param applyNow - Whether to apply the change immediately.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  appendItemsToRow(rowId: string, items: any[], applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (row) {
      const existingRowItems = row.items ?? [];
      row.items = existingRowItems.concat(items);
      console.debug('Appended items to row:', rowId);
      // hs:disable-next-line HS-1073
      console.debug('Ids after append:', row.items.map((item) => item.id));
      this.incrementRowVersion(rowId);
      this.triggerChange(
        {
          changeType: DataSourceChangeType.AddItemsToRow,
          rowId,
          newData: { items: items, wasEmptyBefore: existingRowItems.length === 0 },
        },
        applyNow,
      );
    }
  }

  insertItemsToRow(rowId: string, items: IIdentifiable[], index: number | 'end' | 'end-1' | 'end-2' | 'end - 1' | 'end - 2', applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (!row) {
      console.error('Row not found for ID:', rowId);
      return;
    }

    const existingRowItems = row.items ?? [];
    const wasEmptyBefore = existingRowItems.length === 0;
    const insertIndex = this.resolveItemInsertIndex(index, existingRowItems.length);
    existingRowItems.splice(insertIndex, 0, ...items);
    row.items = existingRowItems;
    this.incrementRowVersion(rowId);
    this.triggerChange(
      {
        changeType: DataSourceChangeType.InsertItemsToRow,
        rowId,
        newData: { items, startIndex: insertIndex, wasEmptyBefore },
      },
      applyNow,
    );
  }

  /**
   * Adds loaded items to a row by row ID.
   * @param rowId - The ID of the row.
   * @param items - The items to add.
   * @param applyNow - Whether to apply the change immediately.
   */

  addLoadedItemsToRow(rowId: string, items: IIdentifiable[], applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (row) {
      const existingRowItems = row.items ?? [];
      const itemsToKeep = existingRowItems.filter((item) => !(item as ILoadingItem).isLoadingItem);
      const newItems = itemsToKeep.concat(items);
      row.items = newItems;

      console.debug('Appended items to row:', rowId);
      // hs:disable-next-line HS-1073
      console.debug('Ids after append:', row.items.map((item) => item.id));
      this.incrementRowVersion(rowId);
      // An empty page (including a failed request) can still remove visible loading cells.
      if (newItems.length > 0 && (items.length > 0 || itemsToKeep.length !== existingRowItems.length)) {
        this.triggerChange(
          {
            changeType: DataSourceChangeType.AddLoadedItemsToRow,
            rowId,
            newData: items,
          },
          applyNow,
        );
      } else if (newItems.length === 0) {
        row.isHidden = true;
        this.triggerChange(
          {
            changeType: DataSourceChangeType.ChangeRowHidden,
            rowId,
            newData: { isHidden: true },
          },
          applyNow,
        );
      }
    }
  }

  private resolveItemInsertIndex(index: number | 'end' | 'end-1' | 'end-2' | 'end - 1' | 'end - 2', length: number): number {
    if (typeof index === 'number') return Math.max(0, Math.min(index, length));
    if (index === 'end') return length;
    if (index === 'end-1' || index === 'end - 1') return Math.max(0, length - 1);
    return Math.max(0, length - 2);
  }


  /**
   * Removes items from a row by row ID and item index range.
   * @param rowId - The ID of the row.
   * @param startIndex - The start index of items to remove.
   * @param endIndex - The end index of items to remove.
   * @param applyNow - Whether to apply the change immediately.
   */
  removeItemsFromRow(rowId: string, startIndex: number, endIndex: number, applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (!row) {
      console.error('Row not found for ID:', rowId);
      return;
    }

    const rowItemsLength = row.items?.length ?? 0;
    if (rowItemsLength === 0) {
      console.warn('Row has no items to remove.');
      return;
    }
    const validStart = Math.max(0, Math.min(startIndex, rowItemsLength));
    const validEnd = Math.max(validStart, Math.min(endIndex, rowItemsLength - 1));
    if (validStart >= rowItemsLength || validEnd >= rowItemsLength || validStart > validEnd || validStart >= rowItemsLength) {
      console.warn('Invalid range for item removal. No items removed.');
      return;
    }
    row.items.splice(validStart, validEnd - validStart + 1);
    console.debug('Removed items from row:', rowId, 'from index', validStart, 'to', validEnd);
    // hs:disable-next-line HS-1073
    console.debug('Ids after removal:', row.items.map((item) => item.id));
    this.incrementRowVersion(rowId);
    this.triggerChange(
      {
        changeType: DataSourceChangeType.RemoveItemsFromRow,
        rowId,
        newData: { startIndex: validStart, endIndex: validEnd },
      },
      applyNow
    );
  }

  /**
   * Changes the visibility of a row.
   * @param rowId - The ID of the row.
   * @param isHidden - Whether the row should be visible.
   * @param applyNow - Whether to apply the change immediately.
   */
  ChangeRowHidden(rowId: string, isHidden: boolean, applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (row) {
      row.isHidden = isHidden;
      this.incrementRowVersion(rowId);
      this.triggerChange(
        {
          changeType: DataSourceChangeType.ChangeRowHidden,
          rowId,
          newData: { isHidden: isHidden },
        },
        applyNow,
      );
    }
  }

  /**
   * Changes the enabled state of a row.
   * @param rowId - The ID of the row.
   * @param isEnabled - Whether the row should be enabled.
   * @param applyNow - Whether to apply the change immediately.
   */
  changeRowEnabled(rowId: string, isEnabled: boolean, applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (row) {
      row.isEnabled = isEnabled;
      this.incrementRowVersion(rowId);
      this.triggerChange(
        {
          changeType: DataSourceChangeType.ChangeRowEnabled,
          rowId,
          newData: { isEnabled },
        },
        applyNow,
      );
    } else {
      console.error('Row not found for ID:', rowId);
    }
  }

  /**
   * Removes a row from the data source by ID.
   * @param rowId - The ID of the row to remove.
   * @param applyNow - Whether to apply the change immediately.
   */
  removeRow(rowId: string, applyNow = false) {
    if (this.rowsById.delete(rowId)) {
      this.rows = this.rows.filter((row) => row.id !== rowId);
      this.rowVersions.delete(rowId);
      this.triggerChange({ changeType: DataSourceChangeType.RemoveRow, rowId }, applyNow);
    }
  }

  /**
   * Moves a row to a new index in the data source.
   * @param rowId - The ID of the row to move.
   * @param newIndex - The new index to move the row to.
   * @param applyNow - Whether to apply the change immediately.
   */
  moveRowToIndex(rowId: string, newIndex: number, applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (row) {
      this.rows = this.rows.filter((r) => r.id !== rowId);
      this.rows.splice(newIndex, 0, row);
      this.incrementRowVersion(rowId);
      this.triggerChange(
        {
          changeType: DataSourceChangeType.MoveRow,
          rowId,
          newData: { newIndex },
        },
        applyNow,
      );
    } else {
      console.error('Row not found for ID:', rowId);
    }
  }

  /**
   * Marks a row as invalid, triggering a change event.
   * @param rowId - The ID of the row.
   * @param applyNow - Whether to apply the change immediately.
   */
  markRowAsInvalid(rowId: string, applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (row) {
      this.incrementRowVersion(rowId);
      this.triggerChange({ changeType: DataSourceChangeType.InvalidateRow, rowId }, applyNow);
    } else {
      console.error('Row not found for ID:', rowId);
    }
  }

  /**
   * Updates an item in a row by row ID and item index.
   * @param rowId - The ID of the row.
   * @param itemIndex - The index of the item to update.
   * @param newItem - The new item to set.
   * @param applyNow - Whether to apply the change immediately.
   */
  updateItem(rowId: string, itemIndex: number, newItem: IIdentifiable, applyNow = false) {
    const row = this.rowsById.get(rowId);
    if (!row) {
      console.error(`Row not found for ID: ${rowId}`);
      return;
    }
    const rowItems = row.items ?? [];
    if (itemIndex < 0 || itemIndex >= rowItems.length) {
      console.error(`Invalid item index ${itemIndex} for row ${rowId}`);
      return;
    }
    const currentItemVersion = (rowItems[itemIndex] as ICollectionViewDataSourceItem | undefined)?.__hsVersion;
    (newItem as ICollectionViewDataSourceItem).__hsVersion = typeof currentItemVersion === 'number' ? currentItemVersion + 1 : 0;
    rowItems[itemIndex] = newItem;
    this.incrementRowVersion(rowId);
    console.debug(`Updated item at index ${itemIndex} in row ${rowId}`);
    this.triggerChange(
      {
        changeType: DataSourceChangeType.UpdateItem,
        rowId,
        newData: { itemIndex, newItem },
      },
      applyNow
    );
  }

  /**
   * Updates the layout of a row by row ID.
   * @param row - The row to update the layout for.
   * @param data - The new data for the row.
   * @param applyNow - Whether to apply the change immediately.
   */
  UpdateRowConfiguration(row: IBaseCollectionViewRow, data: Partial<IRowConfigurationData>, applyNow = true) {
    const rowDataId = this.rows[row.index]?.id;
    if (rowDataId) {
      console.debug('Updating row configuration for row:', row.id);
      this.incrementRowVersion(rowDataId);
      this.triggerChange({ changeType: DataSourceChangeType.UpdateRowConfiguration, rowId: rowDataId, newData: data }, applyNow);
    } else {
      console.error('Row not found for ID:', row.id);
    }
  }
  /*******************************************************************
   * Private Methods
   *******************************************************************/

  /**
   * Loads initial data into the data source.
   * @param rows - The rows to load.
   * @param restoreIndices - Optional [rowIndex, itemIndex] to restore scroll/focus (used by replaceAllRows).
   */
  private loadInitialData(rows: ICollectionViewDataSourceRow[], restoreIndices?: [number, number]) {
    this.appendRows(rows, undefined, false);
    this.pendingChangesNotifications = [];
    const change: IDataSourceChange = {
      changeType: DataSourceChangeType.SetInitialData,
    };
    if (restoreIndices) {
      change.newData = { restoreIndices };
    }
    this.triggerChange(change, true);
  }

  /**
   * Triggers a change event and optionally applies updates immediately.
   * @param change - The change event to trigger.
   * @param applyNow - Whether to apply the change immediately.
   */
  private triggerChange(change: IDataSourceChange, applyNow: boolean) {
    if (applyNow) {
      this.pendingChangesNotifications.push(change);
      this.applyUpdates();
    } else {
      this.pendingChangesNotifications.push(change);
    }
  }

  /**
   * Increments the version number for a row.
   * @param rowId - The ID of the row.
   */
  private incrementRowVersion(rowId: string) {
    // hs:disable-next-line HS-1037
    const currentVersion = this.rowVersions.get(rowId) || 0;
    this.rowVersions.set(rowId, currentVersion + 1);
  }

  private addLoadingItemsToDynamicRow(rowData: ICollectionViewDataSourceRow) {
    const loadingItems: ILoadingItem[] = [];
    for (let i = 0; i < this.loadingItemsCount; i++) {
      loadingItems.push({
        id: `loading-item-${Math.random().toString(36).substring(2, 15)}`,
        isLoadingItem: true
      });
    }
    rowData.items = loadingItems;
  }
}
