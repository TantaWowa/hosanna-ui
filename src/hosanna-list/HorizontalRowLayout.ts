import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { INodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import { BaseCollectionViewLayout, type CollectionRenderRow } from './BaseCollectionViewLayout';
import { CollectionViewItemBounds, ILoadingItem, RenderEvent } from './CollectionViewAPI';
import { scrollJankDuration, scrollJankLog, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';

/**
 * `HorizontalRowLayout` is a specialized implementation of `BaseCollectionViewLayout`
 * designed to handle horizontal layouts for rows in a collection view.
 * It manages the rendering, lifecycle events, and layout calculations for horizontally arranged rows.
 */
export class HorizontalRowLayout extends BaseCollectionViewLayout {
  /**
   * Indicates whether this layout is enabled.
   */
  enabled = true;

  /**
   * Injected node pool for managing reusable nodes.
   */
  @inject({ eager: true }) nodePool!: INodePool;

  /**
   * Array storing individual cell widths when isVariableWidth is true.
   * Index corresponds to cell index.
   */
  private cellWidths: number[] = [];

  /**
   * Array storing individual cell positions (virtual X positions) when isVariableWidth is true.
   * Index corresponds to cell index.
   */
  private cellPositions: number[] = [];

  /** Cached physical content extent for variable-width rows. */
  private horizontalContentWidth = 0;
  private previousRtlContentWidth = 0;

  resetHorizontalPosition(): void {
    this.virtualPosition = this.getInitialHorizontalVirtualPosition();
    if (this.row.horizontalDirectionMultiplier === -1) {
      this.previousRtlContentWidth = this.getHorizontalContentWidth();
    }
  }

  // RTL item positions are measured from the right edge. Move the viewport by
  // the same amount as that edge, once even when several pages arrive together.
  syncRtlContentWidth(): number {
    const previous = this.previousRtlContentWidth;
    const width = this.getHorizontalContentWidth();
    if (width === previous) return 0;
    this.previousRtlContentWidth = width;
    if (previous === 0 || width === 0) {
      this.virtualPosition = this.getInitialHorizontalVirtualPosition();
      return 0;
    }
    const delta = width - previous;
    this.virtualPosition += delta;
    return delta;
  }

  /**
   * Sets the cell widths and positions arrays.
   * This method should be called from the row's OnContentReady callback to populate
   * the cellWidths and cellPositions arrays based on content.
   * @param widths - Array of cell widths, indexed by cell index.
   * @param positions - Array of cell virtual X positions, indexed by cell index.
   */
  setCellWidthsAndPositions(widths: number[], positions: number[]): void {
    if (this.row.isVariableWidth) {
      const row = this.row;
      this.cellWidths = widths;
      this.cellPositions = positions;
      const defaultWidth = row.cellSize[0];
      const count = positions.length;
      let contentWidth = 0;
      for (let i = 0; i < count; i++) {
        contentWidth = Math.max(contentWidth, positions[i] + (widths[i] ?? defaultWidth));
      }
      this.horizontalContentWidth = contentWidth;
      if (row.horizontalDirectionMultiplier === -1 && this.previousRtlContentWidth === 0) {
        this.resetHorizontalPosition();
      }
    }
  }

  /**
   * Gets the current cell widths array.
   * @returns Array of cell widths.
   */
  getCellWidths(): number[] {
    return this.cellWidths;
  }

  /**
   * Gets the current cell positions array.
   * @returns Array of cell positions.
   */
  getCellPositions(): number[] {
    return this.cellPositions;
  }

  /**
   * Gets the width for a specific cell index.
   * Returns the stored width if variable width is enabled, otherwise returns the row's cellSize[0].
   * @param index - The cell index.
   * @returns The cell width.
   */
  public override getCellWidth(index: number): number {
    const row = this.row;
    if (row.isVariableWidth) {
      const width = this.cellWidths[index];
      if (width !== undefined) {
        return width;
      }
    }
    return row.cellSize[0];
  }

  /**
   * Gets the virtual position for a specific cell index.
   * Returns the stored position if variable width is enabled, otherwise calculates using fixed width.
   * @param index - The cell index.
   * @returns The virtual X position.
   */
  private getCellPosition(index: number): number {
    const row = this.row;
    let position = row.isVariableWidth ? this.cellPositions[index] : undefined;
    if (position === undefined) {
      position = index * (row.cellSize[0] + row.cellPadding);
    }
    if (row.horizontalDirectionMultiplier !== -1) {
      return position;
    }
    return this.getHorizontalContentWidth() - position - this.getCellWidth(index);
  }

  public override getHorizontalContentWidth(): number {
    if (!this.row.isVariableWidth) {
      return super.getHorizontalContentWidth();
    }
    return this.horizontalContentWidth;
  }

  /**
   * Gets the virtual position for a given cell index.
   * Overrides base implementation to support variable cell widths.
   * @param index - The cell index.
   * @returns The virtual position.
   */
  public override getHorizontalVirtualPositionForIndex(index: number): number {
    if (!this.row.isVariableWidth) {
      return super.getHorizontalVirtualPositionForIndex(index);
    }
    // For variable-width rows, use positions array
    // Default invalid/out-of-bounds indices to 0 to avoid BrightScript 'invalid' type
    return this.getCellPosition(index);
  }

  /**
   * Gets the cell index at a given virtual position.
   * Overrides base implementation to support variable cell widths.
   * @param virtualPosition - The virtual position.
   * @returns The cell index.
   */
  public override getCellIndexAtVirtualPosition(virtualPosition: number): number {
    if (!this.row.isVariableWidth) {
      return super.getCellIndexAtVirtualPosition(virtualPosition);
    }

    // For variable width, iterate through cellPositions to find the index
    const count = this.cellPositions.length;
    const padding = this.row.cellPadding;
    for (let i = 0; i < count; i++) {
      const cellStart = this.getCellPosition(i);
      if (virtualPosition >= cellStart && virtualPosition < cellStart + this.getCellWidth(i) + padding) {
        return i;
      }
    }
    // If position is beyond all cells, return last index
    return Math.max(0, this.numberOfItems - 1);
  }

  /**
   * Calculates and updates the visible cells based on the given virtual position.
   * Overrides base implementation to support variable cell widths.
   * @param virtualPosition - The virtual position to calculate the visible cells from.
   * @param yPosition - The y position (unused for horizontal rows).
   * @param useBufferCells - Whether to add buffer cells for smooth scrolling.
   */
  public override calculateVisibleCells(virtualPosition: number, yPosition: number, useBufferCells = true): void {
    if (!this.row.isVariableWidth) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('calculate-visible-cells-delegate', `layout=horizontal rowIndex=${this.row.index} rowId=${this.row.id} reason=not-variable virtualPosition=${virtualPosition} yPosition=${yPosition}`);
      }
      super.calculateVisibleCells(virtualPosition, yPosition, useBufferCells);
      return;
    }

    const row = this.row;
    let scrollJankStartMs = 0;
    let existingCellCount = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
      existingCellCount = Object.keys(this.cellsByIndex).length;
    }
    // Handle case with no items
    const itemCount = this.numberOfItems;
    if (itemCount === 0 || row.isHidden) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('calculate-visible-cells-empty', `layout=horizontal rowIndex=${row.index} rowId=${row.id} itemCount=${itemCount} existingCells=${existingCellCount} hidden=${row.isHidden}`);
      }
      console.debug(`Row ${row.index} has no items, clearing rendered cells`);
      this.releaseAllCells();
      return;
    }

    this.lastUpdatedVisibleCellsVirtualPosition = virtualPosition;

    const viewportStart = virtualPosition - row.xOffset;
    const viewportEnd = viewportStart + row.viewportWidth + row.xOffset;

    // Find visible items by checking cellPositions and cellWidths
    let visibleIndices: number[] = [];
    for (let i = 0; i < itemCount; i++) {
      const cellStart = this.getCellPosition(i);
      const cellWidth = this.getCellWidth(i);
      const cellEnd = cellStart + cellWidth;
      if (cellEnd >= viewportStart && cellStart <= viewportEnd) {
        visibleIndices.push(i);
      }
    }

    if (useBufferCells && visibleIndices.length > 0) {
      const buffer = 2;
      const first = Math.max(0, visibleIndices[0] - buffer);
      const last = Math.min(itemCount - 1, visibleIndices[visibleIndices.length - 1] + buffer);
      visibleIndices = [];
      for (let i = first; i <= last; i++) {
        visibleIndices.push(i);
      }
    }

    // Prepare to track and render cells
    const cellsToRemoveById = { ...this.cellsByIndex };
    const renderedCells = [];
    // Binding a cell can synchronously replace content.items with loaded data.
    const content = row.content;
    let configuredCells = 0;
    let reusedCells = 0;
    let newCells = 0;

    // Configure and render visible cells
    for (const i of visibleIndices) {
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
        console.error(`Could not configure cell for index ${i}`);
      }
    }

    this.renderedCells = renderedCells;

    // Remove and release cells that are no longer visible
    let removedCells = 0;
    for (const key in cellsToRemoveById) {
      const cell = cellsToRemoveById[key];
      delete this.cellsByIndex[key];
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('cell-flag-remove', `layout=horizontal rowIndex=${row.index} rowId=${row.id} cellIndex=${cell.index} itemId=${cell.item?.id ?? ''} reason=not-visible`);
      }
      cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
      cell.setVisible(false);
      this.instancePool.release(cell);
      if (__SCROLL_JANK_TELEMETRY__) {
        removedCells++;
      }
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('calculate-visible-cells-end', `layout=horizontal rowIndex=${row.index} rowId=${row.id} virtualPosition=${virtualPosition} yPosition=${yPosition} visibleCount=${visibleIndices.length} existingCells=${existingCellCount} configured=${configuredCells} reused=${reusedCells} new=${newCells} removed=${removedCells} rendered=${renderedCells.length} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }
  }

  /**
   * Determines if a cell index is visible on screen at the given virtual position.
   * Overrides base implementation to support variable cell widths.
   * @param index - The cell index.
   * @param virtualPosition - The virtual position.
   * @returns True if the cell is on screen, false otherwise.
   */
  public override isIndexInModifiedFloatingFocusAreaAtPosition(index: number, virtualPosition: number): boolean {
    if (!this.row.isVariableWidth) {
      return super.isIndexInModifiedFloatingFocusAreaAtPosition(index, virtualPosition);
    }

    const row = this.row;
    const cellStart = this.getCellPosition(index) - virtualPosition + row.xOffset;
    const focusAreaLeft = row.getFocusAreaLeft?.() ?? row.xOffset;
    const focusAreaRight = row.getFocusAreaRight?.() ?? row.floatingFocusAreaWidth;
    return cellStart >= focusAreaLeft && cellStart + this.getCellWidth(index) <= focusAreaRight;
  }

  /**
   * Gets the center X position of an item at the given index.
   * Overrides base implementation to support variable cell widths.
   * @param index - The item index.
   * @returns The center X position of the item.
   */
  protected override getItemCenterXPosition(index: number): number {
    if (!this.row.isVariableWidth) {
      return super.getItemCenterXPosition(index);
    }

    const itemStartX = this.getCellPosition(index) - this.virtualPosition + this.row.xOffset;
    return itemStartX + (this.getCellWidth(index) / 2);
  }

  /** Finds the first card inside the focus margins using the retained scroll offset. */
  getFirstFullyVisibleItemIndex(): number {
    const row = this.row;
    const left = (row.getFocusAreaLeft?.() ?? row.xOffset) + this.virtualPosition - row.xOffset;
    const right = (row.getFocusAreaRight?.() ?? row.floatingFocusAreaWidth) + this.virtualPosition - row.xOffset;
    const items = row.content.items;
    const fromRight = row.horizontalDirectionMultiplier === -1;

    // Find the first logical card whose leading edge is inside the viewport.
    let first = 0;
    let endIndex = items.length;
    while (first < endIndex) {
      const index = Math.floor((first + endIndex) / 2);
      const x = this.getHorizontalVirtualPositionForIndex(index);
      const clippedAtLeadingEdge = fromRight ? x + this.getCellWidth(index) > right : x < left;
      if (clippedAtLeadingEdge) {
        first = index + 1;
      } else {
        endIndex = index;
      }
    }

    for (let index = first; index < items.length; index++) {
      const x = this.getHorizontalVirtualPositionForIndex(index);
      const width = this.getCellWidth(index);
      if (fromRight ? x < left : x + width > right) {
        break;
      }
      const item = items[index] as ILoadingItem | undefined;
      if (width > 0 && item && !item.isLoadingItem) {
        return index;
      }
    }
    return -1;
  }

  public override getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
    if (index < 0 || index >= this.numberOfItems) {
      return undefined;
    }

    const row = this.row;
    return {
      x: this.getHorizontalVirtualPositionForIndex(index) - this.virtualPosition + row.xOffset,
      y: row.lastRenderedY + row.headerHeight,
      width: this.getCellWidth(index),
      height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
    };
  }

  /**
   * Renders the horizontal row at the specified virtual position.
   * Overrides base implementation to support variable cell widths in rendering.
   * @param event - The render event containing virtual position and other details.
   */
  public override render(event: RenderEvent): void {
    if (!this.enabled) {
      console.debug(`Skipping render for disabled row ${this.row.index}`);
      return;
    }
    if (this.row.isHidden) {
      if (event.isForced) {
        this.renderAsHiddenRow();
      }
      return;
    }

    if (this.onRowRenderStart) {
      this.onRowRenderStart(event);
    }

    let y = event.position || 0;
    const row: CollectionRenderRow = this.row;
    row.lastRenderedY = y;
    this.renderHeader(y);
    y += row.headerHeight;
    console.debug("rendering row ", row.content.data?.label, row.index, ' at y ', y);
    let virtualX: number;
    if (event.virtualX !== undefined) {
      virtualX = event.virtualX;
      this.virtualPosition = virtualX;
    } else {
      virtualX = this.virtualPosition;
    }

    // Render cells with variable or fixed width
    for (const cell of this.renderedCells) {
      const x = this.getCellPosition(cell.index) - virtualX + row.xOffset;
      cell.renderAt(x, y);
    }

    if (this.hasFooter) {
      this.renderFooter(row.lastRenderedY);
    }
    this.setSupplementaryViewsVisible(this.renderedCells.length > 0);

    if (this.onRowCellsPositioned) {
      this.onRowCellsPositioned(virtualX, y);
    }
    if (this.onRowRenderFinish) {
      this.onRowRenderFinish(event);
    }
  }

  /**
   * Called before the layout is released back to the pool.
   * Clears cell widths and positions arrays.
   */
  public override onWillRelease(): void {
    super.onWillRelease();
    this.cellWidths = [];
    this.cellPositions = [];
    this.horizontalContentWidth = 0;
    this.previousRtlContentWidth = 0;
  }

  /**
   * Called before the layout is reused from the pool.
   * Clears cell widths and positions arrays.
   */
  public override onWillReuse(): void {
    super.onWillReuse();
    this.cellWidths = [];
    this.cellPositions = [];
    this.horizontalContentWidth = 0;
    this.previousRtlContentWidth = 0;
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
}
