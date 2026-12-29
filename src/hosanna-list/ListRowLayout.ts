import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { INodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import type { BaseCell } from './BaseCell';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { CollectionViewItemBounds, RenderEvent } from './CollectionViewAPI';
import { scrollJankDuration, scrollJankLog, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';

/**
 * `ListRowLayout` is a specialized implementation of `BaseCollectionViewLayout`
 * designed to handle list-based layouts for rows in a collection view.
 * It manages the rendering, focus handling, and layout calculations for vertically arranged rows.
 */
export class ListRowLayout extends BaseCollectionViewLayout {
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
   * The vertical offset for rendering rows.
   */
  yOffset = 0;

  /**
   * The y position of layout when visible cells were calculated last time.
   */
  lastUpdatedVisibleCellsYPosition = 0;

  /**
   * Renders the list row at the specified virtual position.
   * Calculates the position of each cell and updates their translations.
   * @param event - The render event containing virtual position and other details.
   */
  public override render(event: RenderEvent): void {
    let listPosition = (event.position ?? 0);
    const row = this.row;
    row.lastRenderedY = listPosition;

    this.renderHeader(listPosition);
    // this.renderDebugBackground(listPosition, '#0000ff1a');
    listPosition += row.headerHeight;

    console.debug("rendering row", this.row.index, ' at y ', listPosition);

    const itemHeight = row.cellSize[1] + row.cellPadding;

    const x = row.xOffset;
    for (const cell of this.renderedCells) {
      const y = cell.index * itemHeight + listPosition;
      cell.renderAt(x, y);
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
    const itemHeight = row.cellSize[1] + row.cellPadding;
    return {
      x: row.xOffset,
      y: row.lastRenderedY + row.headerHeight + (index * itemHeight),
      width: row.getCellWidthForIndex(index),
      height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
    };
  }

  /**
   * Calculates the visible cells based on the virtual position.
   * Determines which cells should be rendered and removes those that are no longer visible.
   * @param virtualPosition - The virtual position of the row.
   */
  public override calculateVisibleCells(virtualPosition: number, yPosition: number, useBufferCells = true) {
    let scrollJankStartMs = 0;
    const row = this.row;
    let existingCellCount = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
      existingCellCount = Object.keys(this.cellsByIndex).length;
    }
    if (row.cellSize[1] === 0 || row.cellPadding === 0) {
      row.cellSize = row.content.settings?.cellSize ?? [0, 0];
      row.cellPadding = row.content.settings?.spacing ?? 0;
    }

    const itemCount = this.numberOfItems;
    if (itemCount === 0 || row.isHidden) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('calculate-visible-cells-empty', `layout=list rowIndex=${row.index} rowId=${row.id} itemCount=${itemCount} existingCells=${existingCellCount} hidden=${row.isHidden}`);
      }
      console.debug(`Row ${row.index} has no items, clearing rendered cells`);
      this.releaseAllCells();

      return;
    }

    this.lastUpdatedVisibleCellsYPosition = yPosition;

    const itemHeight = row.cellSize[1] + row.cellPadding;

    // Adjust for header then compute visible range using viewport height
    const startVirtual = yPosition - row.headerHeight;

    let firstVisibleCellIndex = Math.floor(-startVirtual / itemHeight);
    let lastVisibleCellIndex = Math.ceil((- startVirtual + this.viewportHeight) / itemHeight) - 1; // inclusive

    // Add buffer cells for smooth scrolling when needed
    if (useBufferCells) {
      const buffer = 2;
      firstVisibleCellIndex -= buffer;
      lastVisibleCellIndex += buffer;
    }

    // Clamp for negative virtual positions and bounds
    firstVisibleCellIndex = Math.max(0, firstVisibleCellIndex);
    lastVisibleCellIndex = Math.min(itemCount - 1, lastVisibleCellIndex);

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
      } else {
        console.error('could not find more cells');
      }
    }

    this.renderedCells = renderedCells;

    const cellsToRemove: BaseCell[] = [];
    for (const key in cellsToRemoveById) {
      const cell = cellsToRemoveById[key];
      delete this.cellsByIndex[key];
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('cell-flag-remove', `layout=list rowIndex=${row.index} rowId=${row.id} cellIndex=${cell.index} itemId=${cell.item?.id ?? ''} reason=not-visible`);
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
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('calculate-visible-cells-end', `layout=list rowIndex=${row.index} rowId=${row.id} virtualPosition=${virtualPosition} yPosition=${yPosition} firstCell=${firstVisibleCellIndex} lastCell=${lastVisibleCellIndex} existingCells=${existingCellCount} configured=${configuredCells} reused=${reusedCells} new=${newCells} removed=${cellsToRemove.length} rendered=${renderedCells.length} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }
  }

  /**
   * Gets the target item index in the horizontal direction.
   * @param direction -1 for left, 1 for right
   * @param isLongPress - Indicates if the navigation is a long press.
   * @returns The index of the target item.
   */
  override getTargetItemIndexInHorizontalDirection(direction: number, isLongPress: boolean): number {
    return -1;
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
    return Math.max(0, Math.floor(virtualPosition / (row.cellSize[1] + row.cellPadding)));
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
    const itemTopVirtual = this.getVerticalVirtualPositionForIndex(index);
    return row.renderedListPosition + itemTopVirtual - row.screenYPosition;
  }

  /**
   * Returns the vertical position of the item index.
   * @param index - The item index.
   * @returns The vertical position of the item index.
   * The same as getVerticalCorrectedPositionForItemIndex, but without the screen position offset.
   */
  public override getVerticalPositionForItemIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0 || this.numberOfItems === 0 || index === 0) {
      return row.renderedListPosition;
    }
    const rowTopVirtual = this.getVerticalVirtualPositionForRowIndex(index);
    return row.renderedListPosition + rowTopVirtual;
  }

  public override getScreenPositionForIndex(index: number, offset: [number, number]): [number, number] | undefined {
    const screenPosition = super.getScreenPositionForIndex(index, offset);
    if (!screenPosition) {
      return undefined;
    }

    const row = this.row;
    const itemVerticalOffset = this.getVerticalPositionForItemIndex(index) - row.renderedListPosition;
    return [screenPosition[0], offset[1] + itemVerticalOffset];
  }

  public override getVerticalVirtualPositionForRowIndex(rowIndex: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0 || rowIndex <= 0) {
      return 0;
    }

    const itemHeight = row.cellSize[1] + row.cellPadding;
    return rowIndex * itemHeight;
  }

  public override getVerticalTopEdgePositionForItemIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0 || this.numberOfItems === 0 || index === 0) {
      return row.renderedListPosition;
    }
    const rowTopVirtual = this.getVerticalVirtualPositionForRowIndex(index);
    return row.renderedListPosition + rowTopVirtual + row.headerHeight;
  }

  /**
   * Gets the virtual position for a specific item index.
   * @param index - The item index.
   * @returns The virtual position for the item.
   */
  override getHorizontalVirtualPositionForIndex(index: number): number {
    return 0;
  }

  private getVerticalVirtualPositionForIndex(index: number): number {
    const row = this.row;
    if (row.cellSize[1] === 0) {
      return 0;
    }

    const itemHeight = row.cellSize[1] + row.cellPadding;
    return index * itemHeight;
  }


  /**
   * Called when the row enters the screen.
   * Handles any necessary initialization or state updates for the row.
   */
  public override onEnterScreen(): void {
    super.onEnterScreen();
  }

  /**
   * Called when the row exits the screen.
   * Handles any necessary cleanup or state updates for the row.
   */
  public override onExitScreen(): void {
    super.onExitScreen();
  }

  /**
   * Gets the next item index when moving vertically within the row.
   * @param direction - The direction of movement (1 for down, -1 for up).
   * @returns The index of the next item, or -1 if there is no valid next item.
   */
  override getNextItemIndexWhenMovingVerticallyWithinRow(direction: number): number {
    const nextIndex = this.row.focusedIndex + direction;
    if (nextIndex < 0 || nextIndex >= this.numberOfItems) {
      return -1;
    }
    return nextIndex;
  }

  /**
   * Gets the virtual row index for the target index.
   * @param targetIndex - The target index.
   * @returns The virtual row index.
   */
  override getVirtualRowIndex(targetIndex: number): number {
    return targetIndex;
  }

  /**
   * Gets the number of virtual rows in the layout.
   * @returns The number of virtual rows in the layout.
   */
  override getVirtualRowsCount(): number {
    return this.numberOfItems;
  }

  /**
     * Gets the next page item index when moving horizontally within row. Override this function
     * if your row has more than one item per sub-row, and you want to move to the next page item when moving horizontally.
     * @param direction -1 for left, 1 for right
     * @returns The index of the next page item.
     */
  override getNextPageItemIndexWhenMovingHorizontallyWithinRow(direction: number): number {
    return this.row.focusedIndex;
  }

  override shouldRecalculateVisibleCells(yPosition: number): boolean {
    // For GridRowLayout, we only scroll vertically, so we need to check if the vertical
    // position has changed since the last cell update. Unlike the base class which checks
    // horizontal scrolling, we compare the current yPosition (vertical) with the
    // last updated vertical position.
    return yPosition !== this.lastUpdatedVisibleCellsYPosition;
  }

  override getItemIndexWhileScrollToIndices(itemIndex: number): number {
    return itemIndex;
  }
}
