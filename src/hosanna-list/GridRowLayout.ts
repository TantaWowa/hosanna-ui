import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { INodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import type { BaseCell } from './BaseCell';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { CollectionViewItemBounds, RenderEvent } from './CollectionViewAPI';
import { scrollJankDuration, scrollJankLog, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';

/**
 * `GridRowLayout` is a specialized implementation of `BaseCollectionViewLayout`
 * designed to handle grid-based layouts for rows in a collection view.
 * It manages the rendering, focus handling, and layout calculations for grid rows.
 */
export class GridRowLayout extends BaseCollectionViewLayout {
  /**
   * Indicates whether this layout is enabled.
   */
  enabled = true;

  /**
   * The height of the viewport for visible rows.
   */
  private viewportHeight = 1080;

  /**
   * Injected node pool for managing reusable nodes.
   */
  @inject({ eager: true }) nodePool!: INodePool;

  /**
   * The width of the viewport for visible rows.
   */
  viewportWidth = 1700;

  /**
   * The vertical offset for rendering rows.
   */
  yOffset = 0;

  /**
   * The y position of layout when visible cells were calculated last time.
   */
  lastUpdatedVisibleCellsYPosition = 0;

  private getPhysicalColumn(logicalColumn: number): number {
    return this.row.horizontalDirectionMultiplier === -1
      ? this.row.numCols - 1 - logicalColumn
      : logicalColumn;
  }

  /**
   * Renders the grid row at the specified virtual position.
   * Calculates the position of each cell and updates their translations.
   * @param event - The render event containing virtual position and other details.
   */
  public override render(event: RenderEvent): void {
    if (!this.enabled) {
      console.debug(`Skipping render for disabled row ${this.row.index}`);
      return;
    }
    const row = this.row;
    if (row.isHidden) {
      if (event.isForced) {
        this.renderAsHiddenRow();
      }
      return;
    }

    let listPosition = (event.position ?? 0);
    this.row.lastRenderedY = listPosition;
    // this.renderDebugBackground(listPosition, '#00ff001a');

    this.renderHeader(listPosition);

    listPosition += row.headerHeight;


    const virtualY = event.virtualY !== undefined ? event.virtualY : this.virtualPosition;
    this.virtualPosition = virtualY;

    const itemHeight = row.cellSize[1] + row.cellPadding;
    const itemWidth = row.cellSize[0] + row.cellPadding;

    const numCols = row.numCols;


    for (const cell of this.renderedCells) {
      const colIndex = this.getPhysicalColumn(cell.index % numCols);
      const rowIndex = Math.floor(cell.index / numCols);
      const x = row.xOffset + (colIndex * itemWidth);
      const y = rowIndex * itemHeight - virtualY;
      cell.renderAt(x, y + listPosition);
    }

    if (this.hasFooter) {
      this.renderFooter(row.lastRenderedY);
    }
    this.setSupplementaryViewsVisible(this.renderedCells.length > 0);
  }

  public override getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
    if (index < 0 || index >= this.numberOfItems) {
      return undefined;
    }

    const row = this.row;
    const itemWidth = row.cellSize[0] + row.cellPadding;
    const itemHeight = row.cellSize[1] + row.cellPadding;
    const colIndex = this.getPhysicalColumn(index % row.numCols);
    const rowIndex = Math.floor(index / row.numCols);
    return {
      x: row.xOffset + (colIndex * itemWidth),
      y: row.lastRenderedY + row.headerHeight + (rowIndex * itemHeight) - this.virtualPosition,
      width: row.getCellWidthForIndex(index),
      height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
    };
  }

  /**
   * Calculates the visible cells based on the virtual position.
   * Determines which cells should be rendered and removes those that are no longer visible.
   * @param virtualPosition - The virtual position of the row.
   */
  public override calculateVisibleCells(virtualPosition1: number, yPosition: number, useBufferCells = true) {
    let scrollJankStartMs = 0;
    const row = this.row;
    let existingCellCount = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
      existingCellCount = Object.keys(this.cellsByIndex).length;
    }
    const itemCount = this.numberOfItems;
    if (itemCount === 0 || row.isHidden) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('calculate-visible-cells-empty', `layout=grid rowIndex=${row.index} rowId=${row.id} itemCount=${itemCount} existingCells=${existingCellCount} hidden=${row.isHidden}`);
      }
      console.debug(`Row ${row.index} has no items, clearing rendered cells`);
      this.releaseAllCells();

      return;
    }

    const itemHeight = row.cellSize[1] + row.cellPadding;
    // Use the calculated numCols from assignRow
    const numCols = row.numCols;

    let firstVisibleRowIndex = Math.floor((-yPosition - row.headerHeight) / itemHeight);
    let lastVisibleRowIndex = Math.floor((-yPosition + this.viewportHeight - row.headerHeight) / itemHeight);

    // Add buffer rows for smooth scrolling when needed
    if (useBufferCells) {
      firstVisibleRowIndex = Math.max(firstVisibleRowIndex - 1, 0);
      lastVisibleRowIndex = Math.min(lastVisibleRowIndex + 1, Math.ceil(itemCount / numCols) - 1);
    } else {
      // Ensure we don't go below 0 even without buffer
      firstVisibleRowIndex = Math.max(firstVisibleRowIndex, 0);
      lastVisibleRowIndex = Math.min(lastVisibleRowIndex, Math.ceil(itemCount / numCols) - 1);
    }

    const firstVisibleCellIndex = firstVisibleRowIndex * numCols;
    const lastVisibleCellIndex = Math.min((lastVisibleRowIndex + 1) * numCols - 1, itemCount - 1);

    const cellsToRemoveById = { ...this.cellsByIndex };
    const renderedCells = [];
    let configuredCells = 0;
    let reusedCells = 0;
    let newCells = 0;

    // Binding a cell can synchronously replace content.items with loaded data.
    const content = row.content;
    for (let i = firstVisibleCellIndex; i <= lastVisibleCellIndex; i++) {
      const cell = this.configureCell(i, content.items[i]);
      if (cell) {
        if (__SCROLL_JANK_TELEMETRY__) {
          configuredCells++;
          if (cellsToRemoveById[i.toString()] !== undefined) {
            reusedCells++;
          } else {
            newCells++;
          }
        }
        // HSC converts delete keys to strings. An explicit conversion would run twice.
        // hs:disable-next-line HS-1043
        delete cellsToRemoveById[i];
        renderedCells.push(cell);
      }
    }

    this.renderedCells = renderedCells;

    const cellsToRemove: BaseCell[] = [];
    for (const key in cellsToRemoveById) {
      const cell = cellsToRemoveById[key];
      delete this.cellsByIndex[key];
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('cell-flag-remove', `layout=grid rowIndex=${row.index} rowId=${row.id} cellIndex=${cell.index} itemId=${cell.item?.id ?? ''} reason=not-visible`);
      }
      cellsToRemove.push(cell);
    }

    if (cellsToRemove.length > 0) {
      for (const cell of cellsToRemove) {
        cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
        cell.setVisible(false);
        this.instancePool.release(cell);
      }
    }
    this.lastUpdatedVisibleCellsYPosition = yPosition;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('calculate-visible-cells-end', `layout=grid rowIndex=${row.index} rowId=${row.id} virtualPosition=${virtualPosition1} yPosition=${yPosition} firstCell=${firstVisibleCellIndex} lastCell=${lastVisibleCellIndex} existingCells=${existingCellCount} configured=${configuredCells} reused=${reusedCells} new=${newCells} removed=${cellsToRemove.length} rendered=${renderedCells.length} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }
  }


  /**
   * Gets the target item index in the horizontal direction.  Override this function
   * if your row has more than one item per sub-row, and you want to move to the next item when moving horizontally.
   * @param direction -1 for left, 1 for right
   * @param isLongPress
   * @returns
   */
  override getTargetItemIndexInHorizontalDirection(direction: number, isLongPress: boolean): number {
    const focusedIndex = this.row.focusedIndex;
    // Use the calculated numCols from assignRow, not recalculate here
    const numCols = this.row.numCols;
    const currentRow = Math.floor(focusedIndex / numCols);
    const currentCol = focusedIndex % numCols;
    const logicalDirection = this.row.getLogicalHorizontalDirection(direction);

    if (logicalDirection < 0) {
      if (currentCol <= 0) {
        return -1;
      }
      return isLongPress ? currentRow * numCols : focusedIndex - 1;
    } else if (logicalDirection > 0) {
      if (currentCol >= numCols - 1 || focusedIndex >= this.numberOfItems - 1) {
        return -1;
      }
      return isLongPress ? (currentRow + 1) * numCols - 1 : focusedIndex + 1;
    }
    return focusedIndex;
  }


  /**
   * Returns the relative Y within this row for the given item index based on the
   * current virtual position. Used by CollectionView to compute a global target Y
   * when animating to a specific row+item combination.
   */
  public override getVerticalCorrectedPositionForItemIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0) {
      return row.renderedListPosition - row.screenYPosition;
    }
    const itemCount = this.numberOfItems;
    if (itemCount === 0) {
      return row.renderedListPosition - row.screenYPosition;
    }

    index = Math.max(0, Math.min(index, itemCount - 1));

    const numCols = row.numCols;
    const rowIndex = Math.floor(index / numCols);

    // Reuse vertical positioning semantics (treat rowIndex like a linear list index)
    const rowTopVirtual = this.getVerticalVirtualPositionForRowIndex(rowIndex);
    return row.renderedListPosition + rowTopVirtual - row.screenYPosition;
  }

  /**
   * Returns the vertical position of the item index.
   * @param index - The item index.
   * @returns The vertical position of the item index.
   * The same as getVerticalCorrectedPositionForItemIndex, but without the screen position offset.
   */
  public override getVerticalPositionForItemIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0 || index === 0) {
      return row.renderedListPosition;
    }
    const itemCount = this.numberOfItems;
    if (itemCount === 0) {
      return row.renderedListPosition;
    }

    index = Math.max(0, Math.min(index, itemCount - 1));

    const numCols = row.numCols;
    const rowIndex = Math.floor(index / numCols);
    if (rowIndex === 0) {
      return row.renderedListPosition;
    }

    // Reuse vertical positioning semantics (treat rowIndex like a linear list index)
    const rowTopVirtual = this.getVerticalVirtualPositionForRowIndex(rowIndex);
    return row.renderedListPosition + rowTopVirtual;
  }

  public override getVerticalTopEdgePositionForItemIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0 || index === 0) {
      return row.renderedListPosition;
    }
    const itemCount = this.numberOfItems;
    if (itemCount === 0) {
      return row.renderedListPosition;
    }

    index = Math.max(0, Math.min(index, itemCount - 1));

    const numCols = row.numCols;
    const rowIndex = Math.floor(index / numCols);
    if (rowIndex === 0) {
      return row.renderedListPosition;
    }

    // Reuse vertical positioning semantics (treat rowIndex like a linear list index)
    const rowTopVirtual = this.getVerticalVirtualPositionForRowIndex(rowIndex);
    return row.renderedListPosition + rowTopVirtual + row.headerHeight;
  }

  /**
   * Gets the cell index at a specific virtual position.
   * @param virtualPosition - The virtual position.
   * @returns The index of the cell at the specified position.
   */
  public override getCellIndexAtVirtualPosition(virtualPosition: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0) {
      return -1;
    }
    const itemHeight = row.cellSize[1] + row.cellPadding;
    // Use the calculated numCols from assignRow, not recalculate here
    const numCols = row.numCols;
    return Math.max(0, Math.floor(virtualPosition / itemHeight) * numCols);
  }

  /**
   * Gets the virtual vertical position for a specific row index related to the row header.
   * @param rowIndex - The item index.
   * @returns The virtual vertical position for the row.
   */
  public override getVerticalVirtualPositionForRowIndex(rowIndex: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0 || rowIndex <= 0) {
      return 0;
    }

    const itemHeight = row.cellSize[1] + row.cellPadding;
    return rowIndex * itemHeight;
  }

  /**
   * Gets the virtual position for a specific item index.
   * @param rowIndex - The item index.
   * @returns The virtual position for the item.
   */
  public override getHorizontalVirtualPositionForIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0) {
      return 0;
    }

    const itemWidth = row.cellSize[0] + row.cellPadding;
    const numCols = row.numCols;
    const currentColumnIndex = this.getPhysicalColumn(index % numCols);
    return currentColumnIndex * itemWidth;
  }

  /**
   * Gets the next item index when moving vertically within the row.
   * @param direction -1 for up, 1 for down
   * @returns The index of the next item, or -1 if there is no valid next item.
   */
  override getNextItemIndexWhenMovingVerticallyWithinRow(direction: number): number {
    const focusedIndex = this.row.focusedIndex;
    const nextIndex = focusedIndex + (direction * this.row.numCols);
    if (nextIndex < 0) {
      return -1;
    }

    const itemCount = this.numberOfItems;
    if (nextIndex < itemCount) {
      return nextIndex;
    }

    const numCols = this.row.numCols;
    const numRows = Math.ceil(itemCount / numCols);
    const currentRowIndex = Math.floor(focusedIndex / numCols);
    // A partial final row can still be reached from the row above it.
    return currentRowIndex === numRows - 1 ? -1 : itemCount - 1;
  }

  /**
  * Gets the virtual row index for the target index.
  * @param targetIndex - The target index.
  * @returns The virtual row index.
  */
  override getVirtualRowIndex(targetIndex: number): number {
    const numCols = this.row.numCols;
    if (targetIndex < 0 || targetIndex >= this.numberOfItems || numCols === 0) {
      return 0;
    }
    return Math.floor(targetIndex / numCols);
  }

  /**
   * Gets the number of virtual rows in the layout.
   * @returns The number of virtual rows in the layout.
   */
  override getVirtualRowsCount(): number {
    const itemCount = this.numberOfItems;
    if (itemCount === 0) {
      return 0;
    }
    return Math.ceil(itemCount / this.row.numCols);
  }

  /**
     * Gets the next page item index when moving horizontally within row. Override this function
     * if your row has more than one item per sub-row, and you want to move to the next page item when moving horizontally.
     * @param direction -1 for left, 1 for right
     * @returns The index of the next page item.
     */
  getNextPageItemIndexWhenMovingHorizontallyWithinRow(direction: number): number {
    const focusedIndex = this.row.focusedIndex;
    // Use the calculated numCols from assignRow, not recalculate here
    const numCols = this.row.numCols;
    const currentRow = Math.floor(focusedIndex / numCols);
    const currentCol = focusedIndex % numCols;

    if (direction < 0) {
      if (currentCol <= 0) {
        return -1;
      }
      return currentRow * numCols;
    } else {
      if (currentCol >= numCols - 1 || focusedIndex >= this.numberOfItems - 1) {
        return -1;
      }
      return (currentRow + 1) * numCols - 1;
    }
  }

  override shouldRecalculateVisibleCells(yPosition: number): boolean {
    // For GridRowLayout, we only scroll vertically, so we need to check if the vertical
    // position has changed since the last cell update. Unlike the base class which checks
    // horizontal scrolling, we compare the current yPosition (vertical) with the
    // last updated vertical position.
    return yPosition !== this.lastUpdatedVisibleCellsYPosition;
  }

  override getClosestItemIndexToXPosition(direction: number): number {
    const closestCol = this.getClosestItemColumnToXPosition();
    if (direction === 1) {
      // Move to first row, same column
      return closestCol;
    } else {
      // Move to last row, same column (or last item if not enough items)
      const numCols = this.row.numCols;
      const totalRows = Math.ceil(this.numberOfItems / numCols);
      const lastRowIndex = totalRows - 1;
      const lastItemIndex = Math.min(this.numberOfItems - 1, (lastRowIndex * numCols) + closestCol);
      return lastItemIndex;
    }
  }

  /**
     * Gets the item index whose center is closest to the stored focused cell X position.
     * Used for FocusOnClosestItem strategy.
     * @returns The item index closest to the stored X position.
     */
  getClosestItemColumnToXPosition(): number {
    const collectionView = this.row.parent;
    if (!collectionView) {
      return 0;
    }

    const focusedX = collectionView.getFocusedCellXPosition();
    let closestCol = 0;
    let minDistance = 999999999;

    for (let col = 0; col < this.row.numCols; col++) {
      const colCenterX = this.getColumnCenterX(col);
      const distance = Math.abs(colCenterX - focusedX);
      if (distance < minDistance) {
        minDistance = distance;
        closestCol = col;
      }
    }
    return closestCol;
  }

  /**
   * Gets the center X position of an item at the given index in grid layout.
   * @param index - The item index.
   * @returns The center X position of the item.
   */
  override getItemCenterXPosition(index: number): number {
    const row = this.row;
    const col = this.getPhysicalColumn(index % row.numCols);
    const itemWidth = row.cellSize[0] + row.cellPadding;
    const itemStartX = (col * itemWidth) + row.xOffset;
    return itemStartX + (row.cellSize[0] / 2);
  }

  override getScreenPositionForIndex(index: number, offset: [number, number]): [number, number] | undefined {
    if (index < 0 || index > this.numberOfItems - 1) {
      return undefined;
    }

    const row = this.row;
    const itemWidth = row.cellSize[0] + row.cellPadding;
    const itemHeight = row.cellSize[1] + row.cellPadding;
    const colIndex = this.getPhysicalColumn(index % row.numCols);
    const rowIndex = Math.floor(index / row.numCols);

    return [
      row.xOffset + (colIndex * itemWidth),
      offset[1] + (rowIndex * itemHeight),
    ];
  }

  /**
   * Gets the center X position of a column in the grid layout.
   * @param col - The column index.
   * @returns The center X position of the column.
   */
  private getColumnCenterX(col: number): number {
    const row = this.row;
    const itemWidth = row.cellSize[0] + row.cellPadding;
    const colStartX = (this.getPhysicalColumn(col) * itemWidth) + row.xOffset;
    return colStartX + (row.cellSize[0] / 2);
  }

  override getItemIndexWhileScrollToIndices(itemIndex: number): number {
    const numCols = this.row.numCols;
    if (itemIndex < 0 || itemIndex >= this.numberOfItems || numCols === 0) {
      return 0;
    }
    return Math.floor(itemIndex / numCols) * numCols;
  }
}
