// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { GridGroupViewStruct, GridGroup } from '@hs-generated/hosanna-ui/views/groups/GridGroup-generated-struct';

export { GridGroupViewStruct, GridGroup }

import { Direction } from '@hs-src/hosanna-bridge-core/api';
import type { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { SGHorizontalAlignment, SGVerticalAlignment, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { aggregateView, state } from '../../lib/decorators';
import { NextViewFocus, ViewState } from '../lib/view-api';
import { GroupFocusEntryStrategy } from './GroupFocusEntryStrategy';
import { BaseView } from '../lib/BaseView';
import { getLayoutChildren } from '../lib/utils';

/**
 * State interface for {@link GridGroupView}.
 */
export interface GridGroupState extends ViewState {
  /** Whether to add item spacing after the last child in each row. */
  addItemSpacingAfterChild?: boolean;
  /** Horizontal alignment of the grid content. */
  horizAlignment?: SGHorizontalAlignment;
  /** Spacing between items, as a number or [horizontal, vertical] tuple. */
  itemSpacing?: number | [number, number];
  /** Vertical alignment of the grid content. */
  vertAlignment?: SGVerticalAlignment;
  /** Number of columns per row. Can be a single number or an array describing each row. */
  columns?: number | number[];
  /** How this group chooses a child when focus enters from outside the group. */
  focusEntryStrategy?: GroupFocusEntryStrategy;
}

/**
 * GridGroupView is a composite view for displaying children in a grid layout.
 *
 * @remarks
 * - Supports configurable columns, alignment, and spacing.
 * - Handles focus navigation and layout measurement.
 */
@aggregateView('GridGroup')
export class GridGroupView extends BaseView<GridGroupState> {
  /** Whether to add item spacing after the last child in each row. */
  @state addItemSpacingAfterChild = false;
  /** Horizontal alignment of the grid content. */
  @state horizAlignment = SGHorizontalAlignment.Left;
  /** Spacing between items, as a number or [horizontal, vertical] tuple. */
  @state itemSpacing: number | [number, number] = 0;
  /** Vertical alignment of the grid content. */
  @state vertAlignment = SGVerticalAlignment.Top;
  /** Number of columns per row. Can be a single number or an array describing each row. */
  @state columns: number | number[] = 3;
  /** How this group chooses a child when focus enters from outside the group. */
  @state focusEntryStrategy = GroupFocusEntryStrategy.Default;

  /** List of child views to be laid out in the grid. */
  private layoutChildrenList: BaseView<ViewState>[] = [];
  /** Widths of each row in the grid. */
  private rowWidths: number[] = [];
  /** Heights of each row in the grid. */
  private rowHeights: number[] = [];
  /** Total height of the grid. */
  private gridHeight = 0;
  /** Total width of the grid. */
  private gridWidth = 0;
  /** Horizontal offset for grid alignment. */
  private xOffset = 0;
  /** Vertical offset for grid alignment. */
  private yOffset = 0;
  /** Cached spacing constants [horizontal, vertical]. */
  private spacingConstants: [number, number] = [0, 0];
  /** Cached number of rows in the current layout. */
  private numRows = 0;

  /**
   * Creates the native renderer for this grid group view.
   * @returns The native group renderer instance.
   */
  protected override createRenderer(): ISGNGroup {
    return this.reserveRenderer('Group') as ISGNGroup;
  }

  /**
   * Renders the grid group view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  override render(changes: GridGroupState): void {
    if (this.renderer) {
      if (this.visible) {
        this.renderer.visible = true;
        super.render(changes);
      } else {
        this.renderer.visible = false;
      }
    }
  }

  /**
   * Lays out the grid group view at the specified position.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    this.calculatedX = x;
    this.calculatedY = y;

    if (this.renderer) {
      if (this.renderer.translation) {
        this.renderer.translation = [x, y];
        this._rendereredTranslation = [x, y];
      }
    }
  }

  /**
   * Lays out the child views in the grid according to the current configuration.
   */
  override layoutChildren() {
    if (!this.includeInLayout) {
      return;
    }
    const yOffset = this.yOffset;
    const [spaceX, spaceY] = this.spacingConstants;

    let y = yOffset;
    let currentRow = 0;
    let columnsForRow = this.getColumnsForRow(currentRow);
    let colInRow = 0;

    // Calculate x offset for the current row
    let x = this.getXOffsetForRow(currentRow);

    for (let i = 0; i < this.layoutChildrenList.length; i++) {
      const child = this.layoutChildrenList[i];
      //FIXME - should not happen!
      if (!child.calculatedWidth || !child.calculatedHeight) {
        continue;
      }
      if (i !== 0 && colInRow === 0) {
        // Starting a new row - calculate the x offset for this specific row
        x = this.getXOffsetForRow(currentRow);
        const prevRowIndex = currentRow - 1;
        y += (this.rowHeights[prevRowIndex] ?? 0) + spaceY;
      }
      child.layoutAt(x, y, this.calculatedWidth, this.calculatedHeight);
      x += child.calculatedWidth + spaceX;

      // advance within row
      colInRow++;
      if (colInRow >= columnsForRow) {
        // move to next row
        currentRow++;
        columnsForRow = this.getColumnsForRow(currentRow);
        colInRow = 0;
      }
    }
  }

  /**
   * Measures the grid group and its children, updating layout properties.
   */
  override measure() {
    this.layoutChildrenList = getLayoutChildren(this.children);
    this.spacingConstants = this.getSpacingConstants();

    const gridMeasuredDimensions = this.getGridMeasuredDimensions();
    this.rowHeights = gridMeasuredDimensions.rowHeights;
    this.rowWidths = gridMeasuredDimensions.rowWidths;
    this.gridHeight = gridMeasuredDimensions.gridHeight;
    this.gridWidth = gridMeasuredDimensions.gridWidth;
    this.numRows = this.rowHeights.length;

    this.xOffset = this.getXOffset(this.gridWidth);
    this.yOffset = this.getYOffset(this.gridHeight);

    this.calculatedWidth = this.getGridWidth(this.gridWidth);
    this.calculatedHeight = this.getGridHeight(this.gridHeight);
    console.debug('grid groups dims: ', this.calculatedWidth, this.calculatedHeight);
  }

  /**
   * Calculates the widths and heights of each row, and the total grid dimensions.
   * @returns An object containing rowWidths, rowHeights, gridHeight, and gridWidth.
   */
  private getGridMeasuredDimensions(): { rowWidths: number[]; rowHeights: number[]; gridHeight: number; gridWidth: number } {
    const rowWidths: number[] = [];
    const rowHeights: number[] = [];
    let rowWasPushed;
    const [spaceX, spaceY] = this.spacingConstants;
    let rowWidth = 0;
    let rowHeight = 0;
    let currentRow = 0;
    let columnsForRow = this.getColumnsForRow(currentRow);
    let colInRow = 0;

    for (let i = 0; i < this.layoutChildrenList.length; i++) {
      const child = this.layoutChildrenList[i];
      if (!child.calculatedWidth || !child.calculatedHeight) {
        continue;
      }
      rowWidth += child.calculatedWidth + spaceX;
      rowHeight = Math.max(rowHeight, child.calculatedHeight);
      colInRow++;
      if (colInRow >= columnsForRow) {
        rowWidth -= spaceX;
        rowWidths.push(rowWidth);
        rowHeights.push(rowHeight);
        rowWidth = 0;
        colInRow = 0;
        rowWasPushed = true;
        rowHeight = 0;
        currentRow++;
        columnsForRow = this.getColumnsForRow(currentRow);
      } else {
        rowWasPushed = false;
      }
    }
    if (!rowWasPushed) {
      rowWidths.push(rowWidth - spaceX);
      rowHeights.push(rowHeight);
    }

    const gridHeight = rowHeights.reduce((sum, height) => sum + height, 0) + (rowHeights.length - 1) * spaceY;
    const gridWidth = Math.max(...rowWidths);
    return { rowWidths, rowHeights, gridHeight, gridWidth };
  }

  /**
   * Calculates the horizontal offset for grid alignment.
   * @param gridWidth The total width of the grid.
   * @returns The x offset.
   */
  private getXOffset(gridWidth: number): number {
    let xOffset = 0;
    // Use calculatedWidth if width is not explicitly set
    const containerWidth = this.width || this.calculatedWidth;
    if (containerWidth && containerWidth > 0) {
      if (this.horizAlignment === SGHorizontalAlignment.Center) {
        xOffset = (containerWidth - gridWidth) / 2;
      } else if (this.horizAlignment === SGHorizontalAlignment.Right) {
        xOffset = containerWidth - gridWidth;
      }
    }
    return xOffset;
  }

  /**
   * Calculates the horizontal offset for a specific row based on its width.
   * @param rowIndex The index of the row.
   * @returns The x offset for that row.
   */
  private getXOffsetForRow(rowIndex: number): number {
    let xOffset = 0;
    const containerWidth = this.width || this.calculatedWidth;

    if (containerWidth && containerWidth > 0 && this.rowWidths && this.rowWidths[rowIndex] !== undefined) {
      const rowWidth = this.rowWidths[rowIndex];

      if (this.horizAlignment === SGHorizontalAlignment.Center) {
        xOffset = (containerWidth - rowWidth) / 2;
      } else if (this.horizAlignment === SGHorizontalAlignment.Right) {
        xOffset = containerWidth - rowWidth;
      }
      // For Left alignment, xOffset remains 0
    }

    return xOffset;
  }

  /**
   * Calculates the vertical offset for grid alignment.
   * @param gridHeight The total height of the grid.
   * @returns The y offset.
   */
  private getYOffset(gridHeight: number): number {
    let yOffset = 0;
    // Use calculatedHeight if height is not explicitly set
    const containerHeight = this.height || this.calculatedHeight;
    if (containerHeight && containerHeight > 0) {
      if (this.vertAlignment === SGVerticalAlignment.Center) {
        yOffset = (containerHeight - gridHeight) / 2;
      } else if (this.vertAlignment === SGVerticalAlignment.Bottom) {
        yOffset = containerHeight - gridHeight;
      }
    }
    return yOffset;
  }

  /**
   * Returns the grid width, using the configured width if set.
   * @param gridWidth The measured grid width.
   * @returns The width to use for the grid.
   */
  private getGridWidth(gridWidth: number): number {
    if (this.width && this.width > 0) return this.width;
    return gridWidth;
  }

  /**
   * Returns the grid height, using the configured height if set.
   * @param gridHeight The measured grid height.
   * @returns The height to use for the grid.
   */
  private getGridHeight(gridHeight: number): number {
    if (this.height && this.height > 0) return this.height;
    return gridHeight;
  }

  /**
   * Handles focus events for the grid group view.
   */
  override onFocus(): void {
    super.onFocus();
    console.debug('GridGroupView focus');
    if (!this.restoreFocusToFocusedChildId() && this.children.length > 0) {
      this.focusManager.setFocus(this.children[0]);
    }
  }

  /**
   * Finds the next focusable child in the specified direction.
   * @param event The focus resolution event.
   * @returns The next focusable view or undefined.
   */
  findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    if (this.eventHandlers['onFindNextFocusable']) {
      return this.eventHandlers['onFindNextFocusable'](event);
    }

    if (event.direction === Direction.None) {
      return this.findNextFocusableView(1, event);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const childIndex = this.getChildIndex(event.previousView as any);

    const { rowIndex, columnIndex } = this.getRowAndColumnForIndex(childIndex);

    if (event.direction === Direction.Left) {
      const rowStart = this.getFlatIndexForRowAndColumn(rowIndex, 0);
      for (let i = childIndex - 1; i >= rowStart; i--) {
        const v = this.children[i];
        if (v && v.canReceiveFocus && v.visible) {
          return v;
        }
      }
      return undefined;
    }
    if (event.direction === Direction.Right) {
      const colsInRow = this.getColumnsForRow(rowIndex);
      const rowStart = this.getFlatIndexForRowAndColumn(rowIndex, 0);
      const lastChildIndex = this.children.length - 1;
      const actualItemsInRow = Math.max(0, Math.min(colsInRow, lastChildIndex - rowStart + 1));
      const rowEnd = rowStart + actualItemsInRow - 1;
      for (let i = childIndex + 1; i <= rowEnd; i++) {
        const v = this.children[i];
        if (v && v.canReceiveFocus && v.visible) {
          return v;
        }
      }
      return undefined;
    }

    if (event.direction === Direction.Up || event.direction === Direction.Down) {
      const targetRow = event.direction === Direction.Up ? rowIndex - 1 : rowIndex + 1;
      if (targetRow < 0) {
        return undefined;
      }

      const targetRowCols = this.getColumnsForRow(targetRow);
      const currentRowCols = this.getColumnsForRow(rowIndex);
      let targetCol: number;
      if (targetRowCols < currentRowCols) {
        // Map proportionally when moving to a row with fewer columns; bias to the left using floor
        const denom = Math.max(1, currentRowCols - 1);
        targetCol = Math.floor((columnIndex / denom) * (targetRowCols - 1));
      } else {
        // Same or more columns: keep the same column index, clamped
        targetCol = Math.min(columnIndex, targetRowCols - 1);
      }

      const rowStart = this.getFlatIndexForRowAndColumn(targetRow, 0);
      // If grid has not been measured, numRows may be estimated by columns spec only.
      // Guard rowStart against children length.
      if (rowStart >= this.children.length) {
        return undefined;
      }
      const lastChildIndex = this.children.length - 1;
      const actualItemsInRow = Math.max(0, Math.min(targetRowCols, lastChildIndex - rowStart + 1));
      if (actualItemsInRow <= 0) {
        return undefined;
      }
      const rowEnd = rowStart + actualItemsInRow - 1;

      let targetIndex = this.getFlatIndexForRowAndColumn(targetRow, Math.min(targetCol, actualItemsInRow - 1));
      targetIndex = Math.min(targetIndex, rowEnd);
      if (targetIndex < rowStart || targetIndex > rowEnd) {
        return undefined;
      }

      // Prefer desired column; if not focusable, scan left first, then right within the row
      const isFocusable = (i: number) => {
        const v = this.children[i];
        return v && v.canReceiveFocus && v.visible;
      };
      if (isFocusable(targetIndex)) {
        return this.children[targetIndex];
      }
      for (let i = targetIndex - 1; i >= rowStart; i--) {
        if (isFocusable(i)) return this.children[i];
      }
      for (let i = targetIndex + 1; i <= rowEnd; i++) {
        if (isFocusable(i)) return this.children[i];
      }
      return undefined;
    }

    return this.findNextFocusableUsingFocusMap(event.direction);
  }

  /** Compute flat index for a given row and column using the columns spec. */
  private getFlatIndexForRowAndColumn(rowIndex: number, columnIndex: number): number {
    let idx = 0;
    for (let r = 0; r < rowIndex; r++) {
      idx += this.getColumnsForRow(r);
    }
    return idx + columnIndex;
  }

  /**
   * Returns the spacing constants as a [horizontal, vertical] tuple.
   * @returns The spacing constants.
   */
  private getSpacingConstants(): [number, number] {
    if (typeof this.itemSpacing === 'number') {
      return [this.itemSpacing, this.itemSpacing];
    }
    return this.itemSpacing;
  }

  /**
   * Returns the number of columns for the given row. If `columns` is a number, returns that value.
   * If it is an array, returns the value at the given row index, falling back to the last entry
   * for rows beyond the array length.
   */
  private getColumnsForRow(rowIndex: number): number {
    const cols = this.columns;
    if (typeof cols === 'number') return cols;
    if (!cols || cols.length === 0) return 1;
    if (rowIndex < 0) return cols[0];
    if (rowIndex >= cols.length) return Math.max(1, cols[cols.length - 1]);
    return Math.max(1, cols[rowIndex]);
  }


  /**
   * Computes row/column indices for a flat child index given the columns-by-row rules.
   */
  private getRowAndColumnForIndex(childFlatIndex: number): { rowIndex: number; columnIndex: number } {
    const cols = this.columns;
    if (typeof cols === 'number') {
      const rowIndex = Math.floor(childFlatIndex / cols);
      const columnIndex = childFlatIndex % cols;
      return { rowIndex, columnIndex };
    }
    let remaining = childFlatIndex;
    let rowIndex = 0;
    while (true) {
      const c = this.getColumnsForRow(rowIndex);
      if (remaining < c) {
        return { rowIndex, columnIndex: remaining };
      }
      remaining -= c;
      rowIndex++;
    }
  }
}
