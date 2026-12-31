import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { HorizontalRowLayout } from './HorizontalRowLayout';
import { CollectionViewDataSourceType, CollectionViewRowFocusStrategy, ICollectionView, ICollectionViewDataSourceRow, RowCallbackType, RowFocusAnimationStrategy } from './CollectionViewAPI';

/**
 * `HorizontalRow` is a specialized implementation of `BaseCollectionViewRow`
 * designed to handle horizontal layouts for rows in a collection view.
 * It manages the layout and configuration of rows with horizontally arranged items.
 */
export class HorizontalRow extends BaseCollectionViewRow<HorizontalRowLayout> {
  /**
   * Whether cells in this row have variable widths.
   * When true, cellWidths and cellPositions arrays must be populated via onMount callback.
   */
  isVariableWidth = false;

  /**
   * Configures the row with content data and updates its properties.
   * @param content - The row content data.
   */
  protected override configure(content: ICollectionViewDataSourceRow) {
    super.configure(content);
    this.isVariableWidth = content.settings?.isVariableWidth ?? this.isVariableWidth;
  }

  /**
   * Creates the layout for this row.
   * Overrides the base implementation to use `HorizontalRowLayout`.
   */
  protected override createLayout() {
    this.layout = new HorizontalRowLayout();
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.isVariableWidth = false;
  }

  override mount(view: ICollectionView, content: ICollectionViewDataSourceRow) {
    super.mount(view, content);

    // Handle variable width callback if content is already ready
    const hasDynamicDataSource = content.dataSourceConfig?.type === CollectionViewDataSourceType.Dynamic;
    const hasLegacyUrl = !!content.remoteItemsUrl;
    const needsRemoteLoading = hasDynamicDataSource || hasLegacyUrl;

    if (!needsRemoteLoading && this.isVariableWidth) {
      this.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);
    }
    this.layout.resetHorizontalPosition();
  }

  override prepareForItemsChange(): void {
    if (this.horizontalDirectionMultiplier !== -1) return;

    const delta = this.layout.syncRtlContentWidth();
    if (delta !== 0 && this.isAnimating === true) {
      this.focusAnimationStrategy.shiftVirtualPosition?.(delta);
      this.lastFocusedVirtualPosition += delta;
      this.nextVirtualPosition += delta;
    }
  }

  override invokeRowCallbacks(callbackType: RowCallbackType, content: ICollectionViewDataSourceRow) {
    if (callbackType === RowCallbackType.OnVariableWidthContentReady) {
      console.info('Invoking OnVariableWidthContentReady callback for row ', content.id);
      const callbacks = this.parent?.rowCallbacksProvider?.getCallbacksForRow(content);
      if (!callbacks) {
        console.info(`Row ${content.id} has no callbacks defined`);
        return;
      }

      const handler = callbacks[callbackType];
      if (!handler || typeof handler !== 'function') {
        console.info(`Row ${content.id} has no ${callbackType} callback defined`);
        return;
      }

      console.info(`Invoking ${callbackType} callback for row ${content.id}`);
      const { widths, positions } = handler(this, content);
      this.layout.setCellWidthsAndPositions(widths, positions);
      return;
    }

    // For other callback types, delegate to base class (handles arrays)
    super.invokeRowCallbacks(callbackType, content);
  }

  override getCellWidthForIndex(index: number): number {
    return this.layout.getCellWidth(index);
  }

  override get usesLeadingEdgeItemOnEntry(): boolean {
    return this.focusStrategy === CollectionViewRowFocusStrategy.FocusOnLeadingEdgeItem
      && this.focusSettings.horizAnimSettings === RowFocusAnimationStrategy.Hybrid;
  }

  override resolveVerticalEntryItemIndex(defaultIndex: number): number {
    if (!this.usesLeadingEdgeItemOnEntry) {
      return defaultIndex;
    }
    const index = this.layout.getFirstFullyVisibleItemIndex();
    return index === -1 ? defaultIndex : index;
  }

  override canHandleHorizontalPointerScroll(): boolean {
    return true;
  }
}
