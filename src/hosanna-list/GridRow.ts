import { Key } from '@hs-src/hosanna-bridge-core/api';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow, RenderEvent, RowFocusAnimationStrategy } from './CollectionViewAPI';
import { GridRowLayout } from './GridRowLayout';
import { clamp } from './ListUtil';

/**
 * `GridRow` is a specialized implementation of `BaseCollectionViewRow` designed to handle grid-based layouts.
 * It manages the layout, rendering, and animations for rows in a grid collection view.
 */
export class GridRow extends BaseCollectionViewRow<GridRowLayout> {
  /**
   * Creates the layout for this row.
   * Overrides the base implementation to use `GridRowLayout`.
   */
  protected override createLayout() {
    this.layout = new GridRowLayout();
  }

  /**
   * Configures the row with the provided content.
   * Calculates the row height based on the content.
   * @param content - The data source row content.
   */
  protected override configure(content: ICollectionViewDataSourceRow) {
    super.configure(content);
    // enable floating focus to allow focus indicator to animate between items
    this.updateFocusAnimationStrategy(RowFocusAnimationStrategy.Floating);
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
    const cellSize = this.cellSize;
    const spacing = this.cellPadding;

    const numCols = this.numCols;
    const numRows = numCols > 0 ? Math.ceil((content?.items?.length ?? 0) / numCols) : 0;
    const itemHeight = cellSize[1] + spacing;
    return this.headerHeight + numRows * itemHeight - spacing + this.footerHeight;
  }

  override getFloatingFocusAreaHeight(itemIndex: number): number {
    const rowHeight = this.initialHeight;
    if (rowHeight !== undefined && rowHeight >= 0) {
      return rowHeight;
    }
    const cellSize = this.cellSize;
    const numCols = this.numCols;
    const currentRowIndex = Math.floor(itemIndex / numCols);
    return currentRowIndex === 0 ? this.headerHeight + cellSize[1] : cellSize[1];
  }

  /**
     * Jumps to the specified item index without animation.
     * @param index - The target item index.
     */
  public override jumpToItemIndex(index: number) {
    //! This should depend on focus animation type
    // For GridRow we assume that CollectionView will handle vertical scrolling
    // After jumping to an row, we just need to update focused index and virtual position
    console.debug('jumpToItemIndex ', index);
    index = clamp(index, 0, Math.max(0, (this.layout as BaseCollectionViewLayout).numberOfItems - 1));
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
    const itemWidth = this.cellSize[0] + this.cellPadding;
    const itemHeight = this.cellSize[1] + this.cellPadding;
    const physicalColIndex = itemWidth > 0 ? Math.floor((localX - this.xOffset) / itemWidth) : 0;
    const colIndex = this.getLogicalIndexForPhysicalIndex(physicalColIndex, this.numCols);
    const yInRowContent = localY - rowTop - this.headerHeight + layout.virtualPosition;
    const gridRowIndex = itemHeight > 0 ? Math.floor(yInRowContent / itemHeight) : 0;
    const itemIndex = gridRowIndex * this.numCols + colIndex;
    return clamp(itemIndex, 0, itemCount - 1);
  }

  /**
   * Configures the row for navigation to the next item.
   * Calculates the animation parameters and updates the focus tracking fields.
   * @param event - The render event containing navigation details.
   */
  protected override configureForNextItem(event: RenderEvent) {
    this.currentTime = 0;
    if (this.targetIndex === this.startIndex || this.targetIndex < 0) {
      this.timeToNextItem = 0;
      this.timeToTargetItem = 0;
      this.isAnimating = false;
      this.isNextItemAtTargetPosition = false;
      return;
    }

    if (!this.isAnimating) {
      if (this.targetIndex > this.startIndex) {
        this.direction = 1;
      } else {
        this.direction = -1;
      }
      this.timeToTargetItem = this.getTimeToTargetItem();
      this.isAnimating = true;
    }

    if (event.source === Key.Up || event.source === Key.Down) {
      this.nextItemIndex = this.targetIndex;
    } else {
      this.nextItemIndex = this.focusedIndex + this.direction;
    }

    this.timeToNextItem = this.getTimeToNextItem();

    // For correctly configure GridRow we assume that each item is always on screen in the modified viewport
    this.isNextItemAtTargetPosition = true;
    // Keep focus manager informed so focus indicator can animate
    const nextFocusInfo = this.getFocusInfo(this.nextItemIndex);
    this.focusManager.setNextFocusInfo(nextFocusInfo);
  }

  /**
   * Grid rows do not move their children horizontally when navigating items.
   * Override to run a time-based animation that only updates focus percent/state,
   * allowing the CollectionView to manage vertical scrolling and rendering.
   */
  public override animateBetweenIndexesUsingTime(event: RenderEvent) {
    if (this.targetIndex === this.startIndex || this.targetIndex < 0) {
      return;
    }

    this.currentTime += event.delta;
    let percentToNextItem = 1.0;
    if (this.timeToNextItem > 0 && isFinite(this.timeToNextItem)) {
      percentToNextItem = clamp(this.currentTime / this.timeToNextItem, 0, 1.0);
    }

    const completedStep = percentToNextItem >= 1;

    if (completedStep) {
      this.updateFocusTracker(1);
      this.configureForNextItem(event);
      if (this.targetIndex === this.focusedIndex) {
        this.startIndex = this.targetIndex;
        this.isAnimating = false;
      }
      this.parent?.updateFocusedCellXPosition();
      return;
    }

    // Update focus indicator progress; rendering handled by CollectionView
    this.updateFocusTracker(percentToNextItem);
  }


  /**
   * Gets the boundary item index when moving vertically.
   * @param direction - The direction of movement (1 for down, -1 for up).
   * @returns The index of the boundary item.
   */
  override getBoundaryItemIndexWhenMovingVertically(direction: number): number {

    const numCols = this.numCols;
    let focusableColIndex: number;
    switch (this.focusStrategy) {
      case CollectionViewRowFocusStrategy.FocusOnSelectedItem:
        focusableColIndex = (this.selectedIndex > -1 ? this.selectedIndex : this.focusedIndex) % numCols;
        break;
      case CollectionViewRowFocusStrategy.FocusOnPreviousItem:
        focusableColIndex = this.focusedIndex % numCols;
        break;
      case CollectionViewRowFocusStrategy.FocusOnClosestItem:
        focusableColIndex = this.layout.getClosestItemColumnToXPosition();
        break;
      default:
        console.warn('Unknown focus strategy');
        focusableColIndex = this.focusedIndex % numCols;
        break;
    }

    if (direction === 1) {
      // Move to last row, same column (or last item if not enough items)
      const numberOfItems = this.layout.numberOfItems;
      const totalRows = Math.ceil(numberOfItems / numCols);
      const lastRowIndex = totalRows - 1;
      const lastItemIndex = Math.min(numberOfItems - 1, (lastRowIndex * numCols) + focusableColIndex);
      return lastItemIndex;
    } else {
      // Move to first row, same column
      return focusableColIndex;
    }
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
    const numCols = this.numCols;
    let focusableColIndex: number;
    switch (this.focusStrategy) {
      case CollectionViewRowFocusStrategy.FocusOnSelectedItem:
        focusableColIndex = (this.selectedIndex > -1 ? this.selectedIndex : this.focusedIndex) % numCols;
        break;
      case CollectionViewRowFocusStrategy.FocusOnPreviousItem:
        focusableColIndex = this.focusedIndex % numCols;
        break;
      case CollectionViewRowFocusStrategy.FocusOnClosestItem: {
        focusableColIndex = this.layout.getClosestItemColumnToXPosition();
        break;
      }
      default:
        console.warn('Unknown focus strategy');
        focusableColIndex = this.focusedIndex % numCols;
        break;
    }

    if (direction === 1) {
      // Move to first row, same column
      return focusableColIndex;
    } else {
      // Move to last row, same column (or last item if not enough items)
      const numberOfItems = this.layout.numberOfItems;
      const totalRows = Math.ceil(numberOfItems / numCols);
      const lastRowIndex = totalRows - 1;
      const lastItemIndex = Math.min(numberOfItems - 1, (lastRowIndex * numCols) + focusableColIndex);
      return lastItemIndex;
    }
  }
}
