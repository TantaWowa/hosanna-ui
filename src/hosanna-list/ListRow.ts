import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow, RenderEvent } from './CollectionViewAPI';
import { ListRowLayout } from './ListRowLayout';
import { clamp } from './ListUtil';

/**
 * `ListRow` is a specialized implementation of `BaseCollectionViewRow`
 * designed to handle list-based layouts for rows in a collection view.
 * It manages the layout, configuration, and animations for rows with vertically arranged items.
 */
export class ListRow extends BaseCollectionViewRow<ListRowLayout> {
  /**
   * Creates the layout for this row.
   * Overrides the base implementation to use `ListRowLayout`.
   */
  protected override createLayout() {
    this.layout = new ListRowLayout();
  }

  /**
   * Calculates the height of the row based on its content.
   * Uses the number of items and their individual heights.
   * @param content - The data source row content.
   * @returns The calculated row height.
   */
  protected override calculateRowHeight(content: ICollectionViewDataSourceRow): number {
    const rowHeight = this.initialHeight;
    if (rowHeight !== undefined && rowHeight >= 0) {
      return rowHeight;
    }
    const spacing = this.cellPadding;
    const itemHeight = this.cellSize[1] + spacing;
    return this.headerHeight + content.items.length * itemHeight - spacing + this.footerHeight;
  }

  override getFloatingFocusAreaHeight(itemIndex: number): number {
    const rowHeight = this.initialHeight;
    if (rowHeight !== undefined && rowHeight >= 0) {
      return rowHeight;
    }
    const cellSize = this.cellSize;
    return itemIndex === 0 ? this.headerHeight + cellSize[1] : cellSize[1];
  }

  /**
   * Jumps to the specified item index without animation.
   * @param index - The target item index.
   */
  public override jumpToItemIndex(index: number) {
    //! This should depend on focus animation type
    // For ListRow we assume that CollectionView will handle vertical scrolling
    // After jumping to an row, we just need to update focused index and virtual position
    console.debug('jumpToItemIndex ', index);
    index = clamp(index, 0, Math.max(0, this.layout.numberOfItems - 1));
    this.direction = 0;
    this.currentTime = 0;
    this.layout.virtualPosition = 0;
    this.startIndex = index;
    this.targetIndex = index;
    this.focusedIndex = index;
    this.isAnimating = false;
  }

  override getPointerItemIndex(localX: number, localY: number, rowTop: number): number {
    const layout = this.layout;
    const itemCount = layout.numberOfItems;
    if (itemCount <= 0) return 0;
    const yInRowContent = localY - rowTop - this.headerHeight + layout.virtualPosition;
    return clamp(layout.getCellIndexAtVirtualPosition(yInRowContent), 0, itemCount - 1);
  }

  /**
   * Gets the boundary item index when moving vertically.
   * @param direction - The direction of movement (1 for down, -1 for up).
   * @returns The index of the boundary item.
   */
  override getBoundaryItemIndexWhenMovingVertically(direction: number): number {
    // Go to last or first item in the column
    return direction === 1 ? this.layout.numberOfItems - 1 : 0;
  }


  /**
   * Gets the item index based on the focus strategy when moving vertically.
   * @param direction -1 for up, 1 for down
   * @returns The item index based on the focus strategy.
   */
  override getRowTargetItemIndexForVerticalSingleMove(direction: number): number {
    switch (this.focusStrategy) {
      case CollectionViewRowFocusStrategy.FocusOnSelectedItem:
        return this.selectedIndex > -1 ? this.selectedIndex : this.focusedIndex;
      case CollectionViewRowFocusStrategy.FocusOnPreviousItem:
        return this.focusedIndex;
      case CollectionViewRowFocusStrategy.FocusOnClosestItem:
        return this.layout.getClosestItemIndexToXPosition(direction);
      default:
        console.warn('Unknown focus strategy');
        return this.focusedIndex;
    }
  }

  /**
  * Gets the next item index based on the focus strategy when moving vertically.
  * @param direction -1 for up, 1 for down
  * @returns The next item index based on the focus strategy.
  */
  override getItemIndexWhenEnteringRowVertically(direction: number): number {
    return direction === 1 ? 0 : this.layout.numberOfItems - 1;
  }

  override animateBetweenIndexesUsingTime(event: RenderEvent) {
    // No horizontal animation needed for ListRow
  }
}
