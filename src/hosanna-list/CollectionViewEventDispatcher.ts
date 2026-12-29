import { CollectionViewEvent, CollectionViewView } from './CollectionView';
import { DSLTriggerType, ICollectionViewDSLManager } from './CollectionViewDSLManagerAPI';
import { CollectionEventType, CollectionViewDirection, ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { CollectionViewDataSource } from './CollectionViewDataSource';

/**
* EventDispatcher handles the dispatching of collection view events.
* Provides a centralized way to dispatch events with proper typing and defaults.
*/
export class CollectionViewEventDispatcher {
  private view: CollectionViewView;
  private readonly dslManager: ICollectionViewDSLManager;

  constructor(view: CollectionViewView) {
    this.view = view;
    this.dslManager = view.collectionViewDSLManager as ICollectionViewDSLManager;
  }

  /**
   * Breaks the back-reference to the owning CollectionView on release.
   */
  release(): void {
    this.view = undefined as unknown as CollectionViewView;
  }

  /**
   * Re-attaches the owning CollectionView on pool reuse.
   */
  attach(view: CollectionViewView): void {
    this.view = view;
  }

  /**
   * Dispatches an item selected event.
   */
  dispatchItemSelected(rowIndex: number, itemIndex?: number, isLongPress?: boolean): void {
    console.debug('dispatchItemSelected:', rowIndex, itemIndex, isLongPress);
    if (isLongPress) {
      this.dispatchItemLongPressSelected(rowIndex, itemIndex);
    } else {
      this.dispatchItemSinglePressSelected(rowIndex, itemIndex);
    }
  }

  /**
   * Dispatches an item focus event.
   */
  dispatchItemFocus(
    eventType: CollectionEventType.ItemFocused | CollectionEventType.ItemBlurred | CollectionEventType.ItemFocusing | CollectionEventType.ItemBlurring,
    rowIndex: number,
    itemIndex?: number,
    percent: number = 1,
    direction: CollectionViewDirection = CollectionViewDirection.None
  ): void {
    console.debug('dispatchItemFocus:', eventType, rowIndex, itemIndex);
    const view = this.view;
    if (view.onItemFocusHandler !== undefined) {
      const event: CollectionViewEvent = {
        type: eventType,
        view,
        rowIndex,
        itemIndex,
        percent,
        direction,
      };
      view.onItemFocusHandler(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: eventType,
        view: this.view,
        rowIndex,
        itemIndex,
        percent,
        direction,
      };
      if (eventType === CollectionEventType.ItemFocused) {
        this.dslManager.onItemFocused(dslEvent);
      } else if (eventType === CollectionEventType.ItemBlurred) {
        this.dslManager.onItemBlurred(dslEvent);
      }
    }
  }

  /**
   * Dispatches opt-in, per-frame horizontal focus progress. This deliberately
   * bypasses the regular item-focus callback and DSL manager so existing
   * collections keep their discrete start/end event cost.
   */
  dispatchItemFocusProgress(
    eventType: CollectionEventType.ItemFocusing | CollectionEventType.ItemBlurring,
    rowIndex: number,
    itemIndex: number,
    percent: number,
    direction: CollectionViewDirection
  ): void {
    const handler = eventType === CollectionEventType.ItemFocusing
      ? this.view.onItemFocusingHandler
      : this.view.onItemBlurringHandler;
    if (!handler) {
      return;
    }

    handler({
      type: eventType,
      view: this.view,
      rowIndex,
      itemIndex,
      percent,
      direction,
    });
  }

  /**
   * Dispatches a row focus event.
   */
  dispatchRowFocus(
    eventType: CollectionEventType.RowFocused | CollectionEventType.RowBlurred | CollectionEventType.RowFocusing | CollectionEventType.RowBlurring,
    rowIndex: number,
    percent: number = 1,
    direction: CollectionViewDirection = CollectionViewDirection.None
  ): void {
    const handler = this.view.onRowFocusHandler;
    if (!handler) return;
    console.debug('dispatchRowFocus:', eventType, rowIndex);
    const event: CollectionViewEvent = {
      type: eventType,
      view: this.view,
      rowIndex,
      percent,
      direction,
    };
    handler(event);
  }

  /**
   * Dispatches a cheap settled-layout signal for analytics/impression observers.
   */
  dispatchLayoutSettled(firstVisibleRow: number, lastVisibleRow: number, reason?: string): void {
    const view = this.view;
    if (view.onLayoutSettled === undefined) {
      return;
    }

    view.onLayoutSettled({
      type: CollectionEventType.LayoutSettled,
      view,
      firstVisibleRow,
      lastVisibleRow,
      reason,
    });
  }

  /**
   * Dispatches focus/blur events for both row and item when collection view focus changes.
   */
  dispatchFocusEvents(isFocused: boolean, rowIndex: number, itemIndex?: number): void {
    const rowEventType = isFocused ? CollectionEventType.RowFocused : CollectionEventType.RowBlurred;
    const itemEventType = isFocused ? CollectionEventType.ItemFocused : CollectionEventType.ItemBlurred;

    this.dispatchRowFocus(rowEventType, rowIndex);
    this.dispatchItemFocus(itemEventType, rowIndex, itemIndex);
  }


  dispatchItemOptionsKeyPressed(rowIndex: number, itemIndex?: number): void {
    console.debug('dispatchItemOptionsKeyPressed:', rowIndex, itemIndex);
    const view = this.view;
    if (view.onOptionsKeyPressed !== undefined) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemOptionsKeyPressed,
        view,
        rowIndex,
        itemIndex,
      };
      view.onOptionsKeyPressed(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: this.view,
        rowIndex,
        itemIndex,
      };
      this.dslManager.onOptionsKeyPressed(dslEvent);
    }
  }

  dispatchInputEvent(triggerType: DSLTriggerType, rowIndex: number, itemIndex?: number): boolean {
    console.debug('dispatchInputEvent:', triggerType, rowIndex, itemIndex);
    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemOptionsKeyPressed,
        view: this.view,
        rowIndex,
        itemIndex,
      };
      return this.dslManager.onInputEvent(dslEvent, triggerType);
    }
    return false;
  }

  private dispatchItemSinglePressSelected(rowIndex: number, itemIndex?: number): void {
    const view = this.view;
    if (view.onItemSelected !== undefined) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      view.onItemSelected(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemSelected,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.dslManager.onItemSelected(dslEvent);
    }
  }

  private dispatchItemLongPressSelected(rowIndex: number, itemIndex?: number): void {
    const view = this.view;
    if (view.onItemLongPressSelected !== undefined) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.ItemLongPressSelected,
        view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      view.onItemLongPressSelected(event);
    }

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.ItemLongPressSelected,
        view: this.view,
        rowIndex,
        itemIndex,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.dslManager.onItemLongPressSelected(dslEvent);
    }
  }

  /**
   * Dispatches a row load failed event.
   * Only dispatched when row state is Pending.
   * @param event - The collection view event containing datasource and row
   */
  dispatchRowLoadFailed(rowIndex: number, dataSource?: CollectionViewDataSource, rowDataSource?: ICollectionViewDataSourceRow): void {
    console.debug('dispatchRowLoadFailed:', rowIndex, dataSource?.id, rowDataSource?.id);

    if (this.view.dslManagerEnabled) {
      const dslEvent: CollectionViewEvent = {
        type: CollectionEventType.RowLoadFailed,
        view: this.view,
        rowIndex: rowIndex,
        dataSource,
        row: rowDataSource,
        percent: 0,
        direction: CollectionViewDirection.None,
      };
      this.dslManager.onRowLoadFailed(dslEvent);
    }
  }

  /**
   * Dispatches a request row load event.
   * @param dataSource - The data source containing the row
   * @param rowDataSource - The row data source
   * @param rowIndex - The index of the row
   */
  dispatchRequestRowLoad(dataSource: CollectionViewDataSource, rowDataSource: ICollectionViewDataSourceRow, rowIndex: number): void {
    console.debug('dispatchRequestRowLoad:', dataSource.id, rowDataSource.id, rowIndex);
    if (this.view.dslManagerEnabled && dataSource && rowDataSource) {
      const event: CollectionViewEvent = {
        type: CollectionEventType.RequestRowLoad,
        view: this.view,
        rowIndex,
        dataSource,
        row: rowDataSource,
      };
      this.dslManager.onRequestRowLoad(event);
    }
  }
}
