import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  IBaseCollectionViewRow,
  ICollectionView,
  ICollectionViewCell,
  ICollectionViewFocusPercentRegistration,
  ICollectionViewDataSourceItem,
  isSameRowItem,
} from './CollectionViewAPI';
// import { IReusable, ViewStatus } from '..hosanna-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { getUniqueViewId } from '@hs-src/hosanna-ui/views/lib/view-api';

/**
 * @class BaseCell
 * @implements {ICollectionViewCell}
 * @description Base class for collection view cells that provides core cell functionality
 * including content management, recycling, and rendering capabilities.
 */
export class BaseCell implements ICollectionViewCell {
  /** @internal Allocated only for opted-in cells, reused across pooled bindings. */
  _focusPercentRegistration?: ICollectionViewFocusPercentRegistration;
  /**
   * The cache key for the cell.
   * Initialized to an empty string by default.
   */
  _cacheKey: string = '';

  /**
   * The index of the cell in the list.
   * Initialized to -1 by default.
   */
  index: number = -1;

  /**
   * @property _hid
   * @description Internal hierarchical identifier for the cell
   * @private
   */
  _hid: string = ''; //Internal hid

  /**
   * The item property represents an identifiable entity that will be used within the BaseCell component.
   * It is expected to implement the IIdentifiable interface.
   */
  item?: IIdentifiable;

  /** The internal version of the item content currently rendered by this cell. */
  protected itemVersion?: number;

  /** A row can switch back to its default style without changing the item or its version. */
  protected boundMixedStyles = false;

  /**
   * @property row
   * @description Reference to the row that contains this cell
   */
  row!: IBaseCollectionViewRow;

  /**
   * A protected property that represents a collection view.
   * This property is expected to be initialized elsewhere in the class.
   *
   * @type {ICollectionView}
   */
  protected list!: ICollectionView;

  /**
   * @property cellSize
   * @description Defines the dimensions of the cell [width, height]
   * @protected
   */
  protected cellSize: number[] = [640, 480];

  /**
   * @property viewStatus
   * @description Current status of the view
   */
  viewStatus: ViewStatus = ViewStatus.Normal;

  /**
   * @constructor
   * @description Initializes a new instance of the BaseCell class
   */
  constructor() {
    this._hid = `${getUniqueViewId()}`;
  }

  /**
   * @method recycle
   * @description Resets the cell to its initial state and sets the view status to Normal
   */
  recycle() {
    this.reset();
  }

  /** Clears transient press styling and back-references before this instance enters the pool. */
  onWillRelease(): void {
    if (this.viewStatus === ViewStatus.Interacted) {
      this.applyViewStatus(ViewStatus.Normal);
      this.viewStatus = ViewStatus.Normal;
    }
    this.item = undefined!;
    this.itemVersion = undefined;
    this.row = undefined!;
    this.index = -1;
    this.list = undefined!;
  }

  /**
   * @method setVisible
   * @description Controls the visibility of the cell
   * @param visible - Boolean indicating whether the cell should be visible
   */
  setVisible(visible: boolean) {
    // Override in subclass
  }

  /**
   * Renders the cell at the specified coordinates.
   *
   * @param x - The x-coordinate where the cell should be rendered.
   * @param y - The y-coordinate where the cell should be rendered.
   *
   * @remarks
   * This method should be overridden in a subclass to provide the actual rendering logic.
   */
  renderAt(x: number, y: number) {
    // Override in subclass
  }

  /**
   * Sets the item and updates the cell size based on the provided row.
   * If the row is undefined, it defaults the cell size to [640, 480].
   * If the new item is the same as the current item, it does nothing.
   * Otherwise, it updates the item and triggers the changeRowHidden method.
   *
   * For variable width rows, the cell width is retrieved from the layout's cellWidths array.
   * If variable widths are not yet available (e.g., for dynamic rows before OnContentReady),
   * it falls back to the row's default cellSize.
   *
   * @param row - The row that this cell belongs to
   * @param item - The new item to be set.
   */
  setContent(row: IBaseCollectionViewRow, item?: IIdentifiable): void {
    const previousCellSize = this.cellSize;
    if (row !== undefined) {
      // Check if this is a variable width row and if we can get the cell width
      if (row.isVariableWidth && this.index >= 0) {
        const cellWidth = row.getCellWidthForIndex?.(this.index) ?? row.cellSize[0];
        // Use variable width if available, otherwise fall back to row.cellSize
        this.cellSize = [cellWidth, row.getCellHeightForIndex?.(this.index) ?? row.cellSize[1]];
      } else {
        this.cellSize = [row.cellSize[0], row.getCellHeightForIndex?.(this.index) ?? row.cellSize[1]];
      }
    } else {
      this.cellSize = [640, 480];
    }

    // hs:disable-next-line HS-1037
    const cellSizeChanged = previousCellSize[0] !== this.cellSize[0] || previousCellSize[1] !== this.cellSize[1];
    if (this.item !== undefined && isSameRowItem(this.item, item)) {
      const nextItemVersion = (item as ICollectionViewDataSourceItem | undefined)?.__hsVersion;
      if (this.itemVersion === nextItemVersion && !cellSizeChanged && this.isSameContainer(row)) {
        if (!row?.useMixedCellStyleKeys && !this.boundMixedStyles) return;
        if (this.matchesMixedCellStyle(row, item)) return;
      }
    }

    if (this._focusPercentRegistration) this._focusPercentRegistration.needsInitialization = true;
    this.row = row;
    this.boundMixedStyles = row?.useMixedCellStyleKeys === true;
    this.item = item;
    this.itemVersion = (item as ICollectionViewDataSourceItem | undefined)?.__hsVersion;
    this.changeRowHidden(item ?? undefined);
  }

  /** @internal A removed binding must not match its replacement, even if both use the same ID.
   * Data source revisions start at zero. Keep the old item available for lifecycle callbacks.
   */
  invalidateContent(): void {
    this.itemVersion = -1;
  }

  /** Mixed rows may change the style of a retained item without changing its ID or version. */
  protected matchesMixedCellStyle(_row: IBaseCollectionViewRow, _item?: ICollectionViewDataSourceItem): boolean {
    return true;
  }

  /**
   * Resets the cell by setting item and row to undefined.
   * This method does not remove any view fragment.
   */
  reset() {
    this.item = undefined!;
    this.itemVersion = undefined;
    this.row = undefined!;
    this.index = -1;
    this.viewStatus = ViewStatus.Normal;
  }

  /**
   * Returns true if the cell's view content is still parented to the given row's container.
   * Base implementation returns true; DynamicCell overrides to check fragment parenting.
   */
  protected isSameContainer(row: IBaseCollectionViewRow): boolean {
    return true;
  }

  /**
   * @method applyViewStatus
   * @description Applies a new view status to the cell
   * @param viewStatus - The new ViewStatus to apply
   */
  applyViewStatus(viewStatus: ViewStatus) {
    // Override in subclass
  }

  applyScale(scale: number) {
  }

  /**
   * @method changeRowHidden
   * @description Handler called when the cell's content changes
   * @protected
   */
  protected changeRowHidden(item: IIdentifiable | undefined) {
    // Override in subclass
  }

  getFocusHolder(): ISGNGroup | undefined {
    return undefined;
  }

  getCellWidth(): number {
    return this.cellSize[0];
  }
}
