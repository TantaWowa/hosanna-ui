import { CollectionViewItemBounds, CollectionViewReadingDirection, CollectionViewSupplementaryKind, RenderEvent, IBaseCollectionViewRow, ICollectionViewDataSourceRow, ICollectionViewCell, ICollectionViewSupplementaryPresentationState, ILoadingItem } from './CollectionViewAPI';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { BaseCell } from './BaseCell';
import { IInstancePool, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { DynamicCell } from './DynamicCell';
import { INodePool } from '@hs-src/hosanna-ui/lib/NodePool';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { clamp } from './ListUtil';
import { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { scrollJankDuration, scrollJankLog, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';
import { CollectionViewSupplementarySettings, CollectionViewSupplementaryView } from './CollectionViewSupplementaryView';
import { shapeRokuRtlText } from '@hs-src/hosanna-ui/lib/text/RokuRtlTextShaper';
import { ReadingDirection } from '@hs-src/hosanna-ui/lib/locale';

export type CollectionRenderRow = Omit<IBaseCollectionViewRow, 'content'> & {
  content: ICollectionViewDataSourceRow<{ label?: string; title?: unknown }>;
};

type ResolvedHorizontalReadingDirectionRow = Omit<IBaseCollectionViewRow, 'horizontalDirectionMultiplier'> & Required<Pick<IBaseCollectionViewRow,
  | 'readingDirection'
  | 'getLogicalIndexForPhysicalIndex'
  | 'getPhysicalIndexForLogicalIndex'
  | 'getLogicalHorizontalDirection'
  | 'getPhysicalHorizontalDirection'
>> & {
  horizontalDirectionMultiplier: 1 | -1;
  __readingDirectionCompatibility?: HorizontalReadingDirectionCompatibility;
};

interface HorizontalReadingDirectionCompatibility {
  readingDirection: boolean;
  directionMultiplier: boolean;
  logicalIndex: boolean;
  physicalIndex: boolean;
  logicalDirection: boolean;
  physicalDirection: boolean;
}

function identityHorizontalIndex(index: number, _itemCount: number): number {
  return index;
}

function reverseHorizontalIndex(index: number, itemCount: number): number {
  return itemCount - 1 - index;
}

function identityHorizontalDirection(direction: number): number {
  return direction;
}

function reverseHorizontalDirection(direction: number): number {
  return -direction;
}

/**
 * Normalizes row implementations created before reading-direction support was added.
 * Concrete Hosanna rows already provide every member, so this adds no steady-state layout work
 * and installs shared compatibility functions only for legacy external rows and test doubles.
 */
function resolveHorizontalReadingDirectionRow(
  row: IBaseCollectionViewRow,
  readingDirection?: CollectionViewReadingDirection,
): ResolvedHorizontalReadingDirectionRow {
  const resolvedRow = row as ResolvedHorizontalReadingDirectionRow;
  const missingReadingDirection = resolvedRow.readingDirection === undefined;
  const missingDirectionMultiplier = row.horizontalDirectionMultiplier !== 1 && row.horizontalDirectionMultiplier !== -1;
  const missingLogicalIndex = resolvedRow.getLogicalIndexForPhysicalIndex === undefined;
  const missingPhysicalIndex = resolvedRow.getPhysicalIndexForLogicalIndex === undefined;
  const missingLogicalDirection = resolvedRow.getLogicalHorizontalDirection === undefined;
  const missingPhysicalDirection = resolvedRow.getPhysicalHorizontalDirection === undefined;
  let compatibility = resolvedRow.__readingDirectionCompatibility;
  if (compatibility === undefined && (
    missingReadingDirection
    || missingDirectionMultiplier
    || missingLogicalIndex
    || missingPhysicalIndex
    || missingLogicalDirection
    || missingPhysicalDirection
  )) {
    compatibility = {
      readingDirection: missingReadingDirection,
      directionMultiplier: missingDirectionMultiplier,
      logicalIndex: missingLogicalIndex,
      physicalIndex: missingPhysicalIndex,
      logicalDirection: missingLogicalDirection,
      physicalDirection: missingPhysicalDirection,
    };
    resolvedRow.__readingDirectionCompatibility = compatibility;
  }
  if (readingDirection !== undefined) {
    resolvedRow.readingDirection = readingDirection;
  }
  if (resolvedRow.readingDirection === undefined) {
    resolvedRow.readingDirection = row.horizontalDirectionMultiplier === -1
      ? CollectionViewReadingDirection.RightToLeft
      : CollectionViewReadingDirection.LeftToRight;
  }
  const resolvedMultiplier = resolvedRow.readingDirection === CollectionViewReadingDirection.RightToLeft ? -1 : 1;
  if (compatibility !== undefined) {
    resolvedRow.horizontalDirectionMultiplier = resolvedMultiplier;
    if (compatibility.logicalIndex) {
      resolvedRow.getLogicalIndexForPhysicalIndex = resolvedMultiplier === -1
        ? reverseHorizontalIndex
        : identityHorizontalIndex;
    }
    if (compatibility.physicalIndex) {
      resolvedRow.getPhysicalIndexForLogicalIndex = resolvedMultiplier === -1
        ? reverseHorizontalIndex
        : identityHorizontalIndex;
    }
    if (compatibility.logicalDirection) {
      resolvedRow.getLogicalHorizontalDirection = resolvedMultiplier === -1
        ? reverseHorizontalDirection
        : identityHorizontalDirection;
    }
    if (compatibility.physicalDirection) {
      resolvedRow.getPhysicalHorizontalDirection = resolvedMultiplier === -1
        ? reverseHorizontalDirection
        : identityHorizontalDirection;
    }
  }
  return resolvedRow;
}

/**
 * BaseCollectionViewLayout provides core logic for laying out and managing cells in a collection view row.
 * Handles cell pooling, rendering, focus, and header configuration.
 */
export class BaseCollectionViewLayout {
  /** Whether this layout is enabled. */
  enabled: boolean;
  /** The current virtual scroll position. */
  virtualPosition: number;
  /** Array of currently rendered cells. */
  renderedCells: BaseCell[];
  /** Map of cell indices to cell instances. */
  cellsByIndex: Record<string, BaseCell> = {};
  /** Header label node, if present. */
  headerLabel: ISGNLabel | undefined;
  /** The current screen position (y offset). */
  screenPosition = 0;
  /** The last updated visible cells virtual position. */
  lastUpdatedVisibleCellsVirtualPosition = 0;
  /** first_last visible index window at the last configure pass; used to skip redundant per-frame reconfigure during horizontal scroll. Cleared on release. */
  protected lastConfiguredVisibleRangeKey = '';

  /** A nested data refresh can retire cells while setContent is still on the stack. */
  private visibleCellsRevision = 0;

  /** Injected instance pool for cell reuse. */
  @inject({ eager: true }) instancePool!: IInstancePool;
  /** Injected node pool for node reuse. */
  @inject({ eager: true }) nodePool!: INodePool;
  /** Injected font manager for font lookups. */
  @inject({ eager: true }) fontManager!: FontManager;

  /** The row this layout manages. */
  row!: ResolvedHorizontalReadingDirectionRow;
  /** The content data for the row. */
  /** Whether this layout has a header. */
  hasHeader = true;
  /** Whether this layout has a footer. */
  hasFooter = false;
  /** The background rectangle for the layout. */
  background!: ISGNRectangle;
  /** The debug label for the layout. */
  debugLabel!: ISGNLabel;
  /** Header fragment for component-based headers. */
  headerFragment: IViewFragment | undefined = undefined;
  /** Current header style key for component-based headers. */
  currentHeaderStyle = '';
  /** Footer fragment for component-based footers. */
  footerFragment: IViewFragment | undefined = undefined;
  /** Current footer style key for component-based footers. */
  currentFooterStyle = '';
  /** Current header controller class name. */
  currentHeaderClass = '';
  /** Current footer controller class name. */
  currentFooterClass = '';
  /** Fragment-backed header behavior object. */
  headerSupplementaryView: CollectionViewSupplementaryView | undefined;
  /** Fragment-backed footer behavior object. */
  footerSupplementaryView: CollectionViewSupplementaryView | undefined;
  /** Fast-path guard: fragment-only supplementaries never enter presentation-state work. */
  hasSupplementaryPresentationControllers = false;
  private headerSupplementaryViewIsPooled = false;
  private footerSupplementaryViewIsPooled = false;
  /** Monotonic data/settings revision used to avoid rebinding retained supplementaries on row re-entry. */
  private supplementaryContentRevision = 0;
  private headerContentRevision = -1;
  private footerContentRevision = -1;
  private lastHeaderVisibilityKind = '';
  private lastFooterVisibilityKind = '';
  private lastHeaderVisibilityTargetId = '';
  private lastFooterVisibilityTargetId = '';
  private lastHeaderVisibility: boolean | undefined;
  private lastFooterVisibility: boolean | undefined;

  /** The callback to invoke at the start of row layout rendering. */
  onRowRenderStart: ((event: RenderEvent) => void) | undefined = undefined;
  /** Receives the resolved horizontal scroll offset and cell top after the row header. */
  onRowCellsPositioned: ((virtualX: number, cellY: number) => void) | undefined = undefined;
  /** The callback to invoke at the end of row layout rendering. */
  onRowRenderFinish: ((event: RenderEvent) => void) | undefined = undefined;
  /** The callback to invoke when the row is released. */
  onReleaseFinish: ((layout: BaseCollectionViewLayout) => void) | undefined = undefined;
  /** Injected view fragment provider for component-based headers. */
  @inject({ eager: true }) viewFragmentProvider!: ViewFragmentProvider;

  /**
   * Constructs a new BaseCollectionViewLayout.
   */
  constructor() {
    this.enabled = true;
    this.virtualPosition = 0;
    this.renderedCells = [];
  }

  /**
   * Assigns a row to this layout and configures cell and header settings.
   * @param row - The row to assign.
   */
  assignRow(row: IBaseCollectionViewRow) {
    this.row = resolveHorizontalReadingDirectionRow(row);
    this.configureSupplementaryViews();
  }

  /** Configures both row-owned supplementary positions. */
  configureSupplementaryViews(refreshExistingContent = true): void {
    if (refreshExistingContent) {
      this.supplementaryContentRevision++;
    }
    this.configureHeader(false);
    this.configureFooter(false);
  }

  /** Refreshes only compatibility-installed direction members after a locale change. */
  refreshHorizontalReadingDirection(readingDirection: CollectionViewReadingDirection): void {
    this.row = resolveHorizontalReadingDirectionRow(this.row, readingDirection);
  }

  /**
   * Configures the header for the row based on settings.
   * Supports both legacy single-label headers and new component-based headers.
   */
  configureHeader(refreshExistingContent = true) {
    if (!refreshExistingContent && this.headerContentRevision === this.supplementaryContentRevision) {
      return;
    }
    const row = this.row;
    const settings = row.headerSettings;
    if (settings?.headerAppearance === 'none') {
      this.hasHeader = false;
      this.releaseHeaderSupplementaryView();
      if (this.headerLabel) {
        this.headerLabel.visible = false;
        this.lastHeaderVisibilityKind = 'label';
        const headerLabel = this.headerLabel as ISGNLabel & { _hid?: string };
        this.lastHeaderVisibilityTargetId = headerLabel._hid ?? headerLabel.id ?? '';
        this.lastHeaderVisibility = false;
      }
      this.headerContentRevision = this.supplementaryContentRevision;
      return;
    }

    this.hasHeader = true;

    const headerComponentKey = settings?.headerComponent ?? '';
    const headerClass = settings?.headerClass ?? '';
    if (headerComponentKey !== '' || headerClass !== '') {
      const parentId = this.headerFragment?.view?.getParent()?.id;
      if (
        !this.headerSupplementaryView
        || this.currentHeaderStyle !== headerComponentKey
        || this.currentHeaderClass !== headerClass
        || (this.headerFragment !== undefined && row.container.id !== parentId)
      ) {
        this.releaseHeaderSupplementaryView();
        this.headerSupplementaryView = this.createSupplementaryView(
          'header',
          headerClass,
          headerComponentKey,
          settings,
        );
        this.headerSupplementaryViewIsPooled = headerClass !== '';
        this.headerFragment = this.headerSupplementaryView.fragment;
        this.hasSupplementaryPresentationControllers = headerClass !== '' || this.footerSupplementaryViewIsPooled;
        this.currentHeaderStyle = headerComponentKey;
        this.currentHeaderClass = headerClass;
      } else {
        this.headerSupplementaryView.updateContent(settings);
        this.headerFragment = this.headerSupplementaryView.fragment;
      }
      this.headerContentRevision = this.supplementaryContentRevision;
      this.lastHeaderVisibilityKind = '';
      this.lastHeaderVisibilityTargetId = '';
      this.lastHeaderVisibility = undefined;
      this.applyMeasuredSupplementaryHeight('header', this.headerSupplementaryView.getMeasuredHeight());
      this.hasHeader = this.headerSupplementaryView.getShouldDisplay();
      if (row.isOnScreen && this.hasHeader && this.headerSupplementaryView.supportsRowFocusPercent) {
        row.parent?.getFocusManager?.().registerRowFocusPercentHeader?.(row.index, this.headerSupplementaryView, true);
      }

      if (this.headerLabel) {
        this.headerLabel.visible = false;
      }
    } else {
      // Fallback to legacy single label header
      this.releaseHeaderSupplementaryView();

      if (!this.headerLabel) {
        this.headerLabel = this.nodePool.get<ISGNLabel>('Label');
        row.container.appendChild(this.headerLabel);
      }
      const font = this.fontManager.getFontWithKey(settings?.fontKey ?? '');
      this.headerLabel.update({
        translation: [-1000, -1000],
        size: [1920, settings?.height],
        color: settings?.textColor,
        font: font,
        horizAlign: 'left',
        visible: row.isOnScreen,
      });
      const data: { label?: string } | undefined = row.content.data;
      let headerText = data?.label;
      if (__ROKU__) {
        if (typeof headerText === 'string') {
          headerText = shapeRokuRtlText(
            headerText,
            row.readingDirection === CollectionViewReadingDirection.RightToLeft
              ? ReadingDirection.RightToLeft
              : ReadingDirection.LeftToRight,
          );
        }
      }
      const headerLabel: Partial<ISGNLabel> & { _hid?: string } = this.headerLabel;
      headerLabel.text = headerText;
      this.lastHeaderVisibilityKind = 'label';
      this.lastHeaderVisibilityTargetId = headerLabel._hid ?? headerLabel.id ?? '';
      this.lastHeaderVisibility = row.isOnScreen;
      this.headerContentRevision = this.supplementaryContentRevision;
    }
  }

  /** Configures a passive, fragment-backed footer for the row. */
  configureFooter(refreshExistingContent = true): void {
    if (!refreshExistingContent && this.footerContentRevision === this.supplementaryContentRevision) {
      return;
    }
    const row = this.row;
    const settings = row.footerSettings;
    if (!settings || settings.footerAppearance === 'none') {
      this.hasFooter = false;
      this.releaseFooterSupplementaryView();
      this.applyMeasuredSupplementaryHeight('footer', 0);
      this.footerContentRevision = this.supplementaryContentRevision;
      return;
    }

    const footerComponentKey = settings.footerComponent ?? '';
    const footerClass = settings.footerClass ?? '';
    if (footerComponentKey === '' && footerClass === '') {
      this.hasFooter = false;
      this.releaseFooterSupplementaryView();
      this.applyMeasuredSupplementaryHeight('footer', settings.height ?? 0);
      this.footerContentRevision = this.supplementaryContentRevision;
      return;
    }

    this.hasFooter = true;
    const parentId = this.footerFragment?.view?.getParent()?.id;
    if (
      !this.footerSupplementaryView
      || this.currentFooterStyle !== footerComponentKey
      || this.currentFooterClass !== footerClass
      || (this.footerFragment !== undefined && row.container.id !== parentId)
    ) {
      this.releaseFooterSupplementaryView();
      this.footerSupplementaryView = this.createSupplementaryView(
        'footer',
        footerClass,
        footerComponentKey,
        settings,
      );
      this.footerSupplementaryViewIsPooled = footerClass !== '';
      this.footerFragment = this.footerSupplementaryView.fragment;
      this.hasSupplementaryPresentationControllers = footerClass !== '' || this.headerSupplementaryViewIsPooled;
      this.currentFooterStyle = footerComponentKey;
      this.currentFooterClass = footerClass;
    } else {
      this.footerSupplementaryView.updateContent(settings);
      this.footerFragment = this.footerSupplementaryView.fragment;
    }
    this.footerContentRevision = this.supplementaryContentRevision;
    this.lastFooterVisibilityKind = '';
    this.lastFooterVisibilityTargetId = '';
    this.lastFooterVisibility = undefined;
    this.applyMeasuredSupplementaryHeight('footer', this.footerSupplementaryView.getMeasuredHeight());
    this.hasFooter = this.footerSupplementaryView.getShouldDisplay();
  }

  /**
   * Gets the width for a specific cell index.
   * @param index - The cell index.
   * @returns The cell width.
   */
  getCellWidth(index: number): number {
    return this.row.cellSize[0];
  }

  /** Returns the horizontal content extent in physical layout coordinates. */
  getHorizontalContentWidth(): number {
    const itemCount = this.numberOfItems;
    if (itemCount <= 0) {
      return 0;
    }
    const lastPhysicalIndex = itemCount - 1;
    const lastLogicalIndex = this.row.getLogicalIndexForPhysicalIndex(lastPhysicalIndex, itemCount);
    return this.getHorizontalVirtualPositionForIndex(lastLogicalIndex) + this.getCellWidth(lastLogicalIndex);
  }

  /** Returns the largest valid horizontal scroll offset for this row. */
  getMaxHorizontalVirtualPosition(viewportWidth = this.row.viewportWidth): number {
    return Math.max(0, this.getHorizontalContentWidth() + this.row.xOffset - viewportWidth);
  }

  /** Returns the initial horizontal offset that rests logical item zero at the safe leading edge. */
  getInitialHorizontalVirtualPosition(): number {
    if (this.numberOfItems <= 0) {
      return 0;
    }
    const initialIndex = 0;
    const initialPosition = this.getHorizontalVirtualPositionForIndex(initialIndex);
    const row = this.row;
    if (row.horizontalDirectionMultiplier === -1) {
      const focusAreaRight = row.getFocusAreaRight?.() ?? row.floatingFocusAreaWidth;
      return initialPosition
        + row.xOffset
        - (focusAreaRight - this.getCellWidth(initialIndex));
    }
    const focusAreaLeft = row.getFocusAreaLeft?.() ?? row.xOffset;
    return initialPosition + row.xOffset - focusAreaLeft;
  }

  /**
   * Gets the rendered cell at a given virtual position.
   * @param virtualPosition - The virtual position.
   * @returns The rendered cell.
   */
  getRenderedCellAtVirtualPosition(virtualPosition: number) {
    return this.getRenderedCell(this.getCellIndexAtVirtualPosition(virtualPosition));
  }

  /**
   * Gets the cell index at a given virtual position.
   * @param virtualPosition - The virtual position.
   * @returns The cell index.
   */
  getCellIndexAtVirtualPosition(virtualPosition: number): number {
    const itemCount = this.numberOfItems;
    const row = this.row;
    const cellWidth = row.cellSize[0];
    if (cellWidth === 0) {
      return -1; // Handle zero cell size gracefully
    }
    let physicalIndex = Math.max(0, Math.floor(virtualPosition / (cellWidth + row.cellPadding)));
    if (itemCount > 0) {
      physicalIndex = Math.min(physicalIndex, itemCount - 1);
    }
    return itemCount > 0
      ? row.getLogicalIndexForPhysicalIndex(physicalIndex, itemCount)
      : physicalIndex;
  }

  /**
   * Gets the virtual position for a given cell index and position.
   * @param index - The cell index.
   * @returns The virtual position.
   */
  getHorizontalVirtualPositionForIndex(index: number): number {
    const row = this.row;
    // Ensure we always return a number, even if cellSize or cellPadding are invalid
    // In BrightScript, invalid + number = invalid, so default invalid values to 0
    // Use || 0 which works in both TypeScript and BrightScript (catches null/undefined/invalid)
    const cellWidth = (row.cellSize && row.cellSize[0]) || 0;
    const cellPadding = row.cellPadding || 0;

    if (cellWidth === 0) {
      return 0; // No valid cell size, return 0
    }

    const itemWidth = cellWidth + cellPadding; // Total width of a single item including padding
    const itemCount = this.numberOfItems;
    const physicalIndex = itemCount > 0
      ? row.getPhysicalIndexForLogicalIndex(index, itemCount)
      : index;
    return physicalIndex * itemWidth;
  }

  /**
  * Gets the virtual vertical position for a specific row index related to the row header.
  * @param rowIndex - The item index.
  * @returns The virtual vertical position for the row.
  */
  getVerticalVirtualPositionForRowIndex(rowIndex: number): number {
    return 0;
  }

  /**
   * Returns the [x, y] virtual position within this row necessary to bring the target item index
   * into view according to the requested position strategy. Base implementation returns a default
   * x using `xOffset` and a y based on the row's rendered list position and screen position.
   * Specialized layouts should override this to provide accurate item positions.
   */
  getVerticalCorrectedPositionForItemIndex(index: number): number {
    const row = this.row;
    return row.renderedListPosition - row.screenYPosition;
  }

  /**
  * Returns the vertical position of the item index.
  * @param index - The item index.
  * @returns The vertical position of the item index.
  * The same as getVerticalCorrectedPositionForItemIndex, but without the screen position offset.
  */
  getVerticalPositionForItemIndex(index: number): number {
    const row = this.row;
    return row.renderedListPosition;
  }

  getVerticalTopEdgePositionForItemIndex(index: number): number {
    const row = this.row;
    return row.renderedListPosition;
  }

  getItemBoundsForIndex(index: number): CollectionViewItemBounds | undefined {
    if (index < 0 || index >= this.numberOfItems) {
      return undefined;
    }

    const row = this.row;
    return {
      x: this.getHorizontalVirtualPositionForIndex(index) - this.virtualPosition + row.xOffset,
      y: row.lastRenderedY + row.headerHeight,
      width: row.getCellWidthForIndex(index),
      height: row.getCellHeightForIndex?.(index) ?? row.cellSize[1],
    };
  }

  /**
   * Called when the row enters the screen. Prepares visible cells and header.
   */
  onEnterScreen() {
    //TODO - we are faking loading for now
    // this.renderDebugBackground(0, '#ff00001a');
    this.getCellsForVisibleItems();
    // The retained supplementary already owns the same fragment, row data, and settings.
    // Content/configuration changes refresh it through their explicit update paths; row
    // re-entry only needs to restore visibility and position.
    this.configureSupplementaryViews(false);
    this.row.isOnScreen = true;
  }

  /**
   * Called when the row exits the screen. Releases all rendered cells and hides the header.
   */
  onExitScreen() {
    this.visibleCellsRevision++;
    // Retain this row's cells when it scrolls off-screen: hide them but keep the cell
    // objects (with their items) and their pooled fragments in place. When the row scrolls
    // back into view, getCell() returns the retained cell and setContent() takes its
    // same-item fast path, so re-entry is a near-zero reuse instead of reconfiguring every
    // cell (~40ms/row of applyDataMap + computed + constraints). Cells are only truly
    // released on reset / hidden-row / pool-release (see releaseAllCells / onWillRelease).
    for (const cell of this.renderedCells) {
      cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
      cell.setVisible(false);
    }
    // Cells are hidden above; clear the scroll throttle key so the next calculateVisibleCells
    // (on re-entry) runs its configure loop — which re-shows the retained cells via getCell()
    // (cheaply, through setContent's same-item fast path) rather than being skipped and leaving
    // the row blank.
    this.lastConfiguredVisibleRangeKey = '';
    this.row.isOnScreen = false;
    this.setSupplementaryViewsVisible(false);
    this.viewFragmentProvider.synchronizeRemovedViews();
  }

  /**
   * Renders the row as a hidden row (to be implemented by subclasses).
   * @param event - The content change event.
   */
  renderAsHiddenRow() {
    this.releaseAllCells();
    this.setSupplementaryViewsVisible(false);
  }

  /**
   * Converts placeholder cells to real cells (to be implemented by subclasses).
   */
  convertPlaceholderCells() {
    throw new Error('Method not implemented.');
  }

  /**
   * Gets the target item index in the horizontal direction.
   * @param direction -1 for left, 1 for right
   * @param isLongPress - Whether the key press is a long press.
   * @returns The index of the target item.
   */
  getTargetItemIndexInHorizontalDirection(direction: number, isLongPress: boolean): number {
    const logicalDirection = this.row.getLogicalHorizontalDirection(direction);
    if (isLongPress) {
      if (logicalDirection < 0) {
        return 0;
      } else if (logicalDirection > 0) {
        return this.numberOfItems - 1;
      } else {
        console.warn('This should never happen - no direction for long press');
        return this.row.focusedIndex;
      }
    } else {
      const targetIndex = this.row.focusedIndex + logicalDirection;
      if (targetIndex < 0) {
        return 0;
      } else if (targetIndex >= this.numberOfItems) {
        return this.numberOfItems - 1;
      }
      return targetIndex;
    }
  }

  /** Later edits can refer to shifted indices. Only inspect retained cells from the first shift. */
  invalidateRemovedCells(startIndex: number): void {
    for (const key in this.cellsByIndex) {
      const cell = this.cellsByIndex[key];
      if (cell.index >= startIndex) cell.invalidateContent?.();
    }
  }

  invalidateLoadingCells(): void {
    for (const key in this.cellsByIndex) {
      const cell = this.cellsByIndex[key];
      const item = cell.item as ILoadingItem | undefined;
      if (item !== undefined && item.isLoadingItem === true) cell.invalidateContent?.();
    }
  }

  /**
   * Gets the rendered cell at the specified index.
   * @param index - The cell index.
   * @returns The rendered cell, if any.
   */
  getRenderedCell(index: number): ICollectionViewCell | undefined {
    return this.cellsByIndex[index.toString()];
  }

  /**
   * Retrieves a cell at the specified index. If the cell does not exist, it reserves a new cell from the instancePool,
   * sets it to visible, assigns the index, and stores it in the cellsByIndex array.
   *
   * The pool key is normally the row's `cellSettingsKey` (or `loadingCellStyleKey` for loading placeholders). When the
   * row has `useMixedCellStyleKeys`, each item may supply its own `cellSettingsKey` so different cells in the same row
   * can use different styles.
   *
   * @param index - The index of the cell to retrieve.
   * @param deferVisibility - Let configureCell finish binding before showing the cell.
   * @returns The cell at the specified index, or a newly reserved cell if it did not exist.
   * @throws A warning if no cells are available in the instancePool.
   */
  getCell(index: number, deferVisibility = false): ICollectionViewCell {
    const cellKey = index.toString();
    let cell: BaseCell | undefined = this.cellsByIndex[cellKey];
    if (cell !== undefined) {
      // Retained cells are hidden on exit (see onExitScreen); ensure they are shown again on reuse.
      if (deferVisibility === false) {
        if ((cell as ICollectionViewCell).supportsFocusPercent !== true) {
          if ((cell as ICollectionViewCell).supportsRowFocusPercent !== true) cell.setVisible(true);
        }
      }
      // Retained cells keep the viewStatus they had when the row scrolled away, which can be a
      // stale Focused (focus left the CV while this cell was off-screen). Re-derive the correct
      // status on every materialization; applyViewStatus no-ops when unchanged, so this costs a
      // comparison in the common case and keeps the retain-cells scroll optimization intact.
      cell.applyViewStatus(this.getExpectedCellViewStatus(index, cell.viewStatus));
      return cell;
    }
    const row = this.row;
    const factory = row.parent?.getCellFactory?.();
    if (factory) {
      cell = factory(this.instancePool);
    } else {
      const item = row.content.items[index];
      let key = row.cellSettingsKey;
      if ((item as unknown as ILoadingItem)?.isLoadingItem) {
        key = row.loadingCellStyleKey;
      } else if (row.useMixedCellStyleKeys) {
        key = (item as JsonData).cellSettingsKey ?? key;
      }
      cell = this.instancePool.get<DynamicCell>(key, DynamicCell);
    }
    if (cell !== undefined) {
      if (deferVisibility === false) {
        if ((cell as ICollectionViewCell).supportsFocusPercent !== true) {
          if ((cell as ICollectionViewCell).supportsRowFocusPercent !== true) cell.setVisible(true);
        }
      }
      cell.index = index;
      cell.applyViewStatus(this.getExpectedCellViewStatus(index, cell.viewStatus));
      this.cellsByIndex[cellKey] = cell;
    } else {
      console.warn('cannot render - ran out of cells');
    }
    return cell;
  }

  /**
   * Derives the view status a cell at the given index should have right now, from the
   * collection view's focus state rather than whatever status the cell last wore. This is
   * what lets retained/pooled cells self-heal: the focused cell picks up Focused when it
   * materializes (even if focus was applied while it was off-screen), and any other cell
   * sheds a stale Focused left over from focus-index desync during animations.
   *
   * The focused cell is identified via the collection view's committed focusedIndices (the
   * per-row focusedIndex can lag behind during animation completions). An existing
   * FocusFootprint is preserved (see below) rather than re-derived.
   *
   * @param index - The cell index.
   * @param currentStatus - The status the cell currently wears (used to preserve footprints).
   */
  private getExpectedCellViewStatus(index: number, currentStatus: ViewStatus): ViewStatus {
    const row = this.row;
    const collectionView = row.parent;
    const isSelected = row.selectedIndex === index && row.showSelectedStyles;
    const isFocusedCell = collectionView != null
      && collectionView.isInFocusChain()
      && collectionView.focusedIndices[0] === row.index
      && collectionView.focusedIndices[1] === index;
    if (isFocusedCell) {
      return isSelected ? ViewStatus.FocusSelected : ViewStatus.Focused;
    }
    if (isSelected) {
      return ViewStatus.Selected;
    }
    // Rows with showFocusFootprint leave FocusFootprint on the last-focused cell when focus
    // leaves the row or the collection view (see CollectionViewFocusManager.applyCellViewStatus).
    // Preserve an existing footprint while the row still remembers this index - but never paint
    // a new one here: focusedIndex defaults to 0, so a row that was never focused would
    // otherwise footprint its first cell on materialization.
    if (currentStatus === ViewStatus.FocusFootprint && row.showFocusFootprint && row.focusedIndex === index) {
      return ViewStatus.FocusFootprint;
    }
    return ViewStatus.Normal;
  }

  /**
   * Renders the row and its cells at the given position.
   * @param event - The render event.
   */
  render(event: RenderEvent) {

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
    // this.renderDebugBackground(y, '#ff00001a');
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

    // console.info('this.renderedCells', this.renderedCells);
    for (const cell of this.renderedCells) {
      const x = this.getHorizontalVirtualPositionForIndex(cell.index) - virtualX + row.xOffset;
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

  renderHeader(y: number) {
    //layout header
    const headerSettings = this.row.headerSettings;

    if (this.headerSupplementaryView) {
      const offset = headerSettings?.positionOffset ?? headerSettings?.labelOffset ?? [0, 0];
      this.headerSupplementaryView.renderAt(offset[0], offset[1] + y);
    } else if (this.headerFragment) {
      // Position component-based header
      const offset = headerSettings?.positionOffset ?? headerSettings?.labelOffset ?? [0, 0];
      this.headerFragment.view.translation = [offset[0], offset[1] + y];
    } else if (this.headerLabel) {
      // Legacy label positioning
      const offset = headerSettings?.labelOffset ?? headerSettings?.positionOffset ?? [0, 0];
      this.headerLabel.translation = [offset[0], offset[1] + y];
    }
  }

  /** Positions the footer at the bottom of the measured row, independent of cell scroll X. */
  renderFooter(rowTop: number): void {
    const footerSettings = this.row.footerSettings;
    const offset = footerSettings?.positionOffset ?? [0, 0];
    const footerY = rowTop + this.row.calculatedHeight - (this.row.footerHeight ?? 0);
    if (this.footerSupplementaryView) {
      this.footerSupplementaryView.renderAt(offset[0], footerY + offset[1]);
    } else if (this.footerFragment) {
      this.footerFragment.view.translation = [offset[0], footerY + offset[1]];
    }
  }

  /** Rebinds supplementary fragments after row content changes. */
  updateSupplementaryContent(): boolean {
    this.supplementaryContentRevision++;
    if (!this.headerSupplementaryView && !this.footerSupplementaryView) {
      return false;
    }
    const previousHeight = this.row.calculatedHeight;
    if (this.headerSupplementaryView) {
      this.headerSupplementaryView.updateContent();
      this.headerContentRevision = this.supplementaryContentRevision;
      this.lastHeaderVisibilityKind = '';
      this.lastHeaderVisibilityTargetId = '';
      this.lastHeaderVisibility = undefined;
      this.applyMeasuredSupplementaryHeight('header', this.headerSupplementaryView.getMeasuredHeight());
      this.hasHeader = this.headerSupplementaryView.getShouldDisplay();
    }
    if (this.footerSupplementaryView) {
      this.footerSupplementaryView.updateContent();
      this.footerContentRevision = this.supplementaryContentRevision;
      this.lastFooterVisibilityKind = '';
      this.lastFooterVisibilityTargetId = '';
      this.lastFooterVisibility = undefined;
      this.applyMeasuredSupplementaryHeight('footer', this.footerSupplementaryView.getMeasuredHeight());
      this.hasFooter = this.footerSupplementaryView.getShouldDisplay();
    }
    return previousHeight !== this.row.calculatedHeight;
  }

  /** Delivers cached discrete or opt-in continuous row state to supplementary controllers. */
  updateSupplementaryPresentation(): void {
    if (!this.headerSupplementaryView && !this.footerSupplementaryView) {
      return;
    }

    const row = this.row;
    const virtualPosition = this.virtualPosition;
    const itemCount = this.numberOfItems;
    let firstVisibleIndex = -1;
    let lastVisibleIndex = -1;
    if (itemCount > 0) {
      const first = clamp(this.getCellIndexAtVirtualPosition(virtualPosition), 0, itemCount - 1);
      const last = clamp(
        this.getCellIndexAtVirtualPosition(virtualPosition + row.viewportWidth - row.xOffset),
        0,
        itemCount - 1,
      );
      firstVisibleIndex = Math.min(first, last);
      lastVisibleIndex = Math.max(first, last);
    }
    const isAnimating = row.isAnimating ?? false;
    const presentationIndex = itemCount > 0
      ? clamp(
        isAnimating ? (row.nextItemIndex ?? row.targetIndex) : row.focusedIndex,
        0,
        itemCount - 1,
      )
      : -1;
    const state: ICollectionViewSupplementaryPresentationState = {
      rowIndex: row.index,
      itemCount: itemCount,
      focusedIndex: itemCount > 0 ? clamp(row.focusedIndex, 0, itemCount - 1) : -1,
      targetIndex: itemCount > 0 ? clamp(row.targetIndex, 0, itemCount - 1) : -1,
      presentationIndex: presentationIndex,
      firstVisibleIndex: firstVisibleIndex,
      lastVisibleIndex: lastVisibleIndex,
      virtualPosition: virtualPosition,
      progress: isAnimating ? (row.getFocusPercent?.() ?? 0) : 1,
      isAnimating: isAnimating,
    };
    this.headerSupplementaryView?.updatePresentation(state);
    this.footerSupplementaryView?.updatePresentation(state);
  }

  /** Applies visibility to supplementary content without entering the focus system. */
  protected setSupplementaryViewsVisible(visible: boolean): void {
    const headerSupplementaryView = this.headerSupplementaryView;
    let headerVisibilityKind = '';
    let headerVisibilityTargetId = '';
    if (headerSupplementaryView !== undefined) {
      headerVisibilityKind = 'supplementary';
      const headerSupplementary = headerSupplementaryView as CollectionViewSupplementaryView & { _hid?: string };
      const headerSupplementaryId = headerSupplementary._hid;
      if (headerSupplementaryId !== undefined) {
        headerVisibilityTargetId = headerSupplementaryId;
      } else {
        headerVisibilityTargetId = headerSupplementaryView.fragment?.id ?? '';
      }
    } else if (this.headerFragment) {
      headerVisibilityKind = 'fragment';
      headerVisibilityTargetId = this.headerFragment.id ?? '';
    } else if (this.headerLabel) {
      headerVisibilityKind = 'label';
      const headerLabel = this.headerLabel as ISGNLabel & { _hid?: string };
      const headerLabelId = headerLabel._hid;
      if (headerLabelId !== undefined) {
        headerVisibilityTargetId = headerLabelId;
      } else if (headerLabel.id !== undefined) {
        headerVisibilityTargetId = headerLabel.id;
      }
    }
    let headerVisibility = false;
    if (visible) {
      headerVisibility = this.hasHeader;
    }
    let unidentifiedHeaderHasExpectedVisibility = true;
    if (headerVisibilityTargetId === '' && headerVisibilityKind !== '') {
      if (headerSupplementaryView?.fragment) {
        unidentifiedHeaderHasExpectedVisibility = headerSupplementaryView.fragment.view.visible === headerVisibility;
      } else if (this.headerFragment) {
        unidentifiedHeaderHasExpectedVisibility = this.headerFragment.view.visible === headerVisibility;
      } else if (this.headerLabel) {
        unidentifiedHeaderHasExpectedVisibility = this.headerLabel.visible === headerVisibility;
      }
    }
    if (
      headerVisibilityKind !== ''
      && (
        headerVisibilityKind !== this.lastHeaderVisibilityKind
        || headerVisibilityTargetId !== this.lastHeaderVisibilityTargetId
        || headerVisibility !== this.lastHeaderVisibility
        || !unidentifiedHeaderHasExpectedVisibility
      )
    ) {
      if (headerSupplementaryView !== undefined) {
        if (headerSupplementaryView.supportsRowFocusPercent) {
          const focusManager = this.row.parent?.getFocusManager?.();
          if (headerVisibility) {
            focusManager?.registerRowFocusPercentHeader?.(this.row.index, headerSupplementaryView);
          } else {
            focusManager?.unregisterRowFocusPercentHeader?.(headerSupplementaryView);
          }
        }
        headerSupplementaryView.setVisible(headerVisibility);
      } else if (this.headerFragment) {
        this.headerFragment.view.visible = headerVisibility;
      } else if (this.headerLabel) {
        this.headerLabel.visible = headerVisibility;
      }
      this.lastHeaderVisibilityKind = headerVisibilityKind;
      this.lastHeaderVisibilityTargetId = headerVisibilityTargetId;
      this.lastHeaderVisibility = headerVisibility;
    } else if (headerVisibilityKind === '') {
      this.lastHeaderVisibilityKind = '';
      this.lastHeaderVisibilityTargetId = '';
      this.lastHeaderVisibility = undefined;
    }

    const footerSupplementaryView = this.footerSupplementaryView;
    let footerVisibilityKind = '';
    let footerVisibilityTargetId = '';
    if (footerSupplementaryView !== undefined) {
      footerVisibilityKind = 'supplementary';
      const footerSupplementary = footerSupplementaryView as CollectionViewSupplementaryView & { _hid?: string };
      const footerSupplementaryId = footerSupplementary._hid;
      if (footerSupplementaryId !== undefined) {
        footerVisibilityTargetId = footerSupplementaryId;
      } else {
        footerVisibilityTargetId = footerSupplementaryView.fragment?.id ?? '';
      }
    } else if (this.footerFragment) {
      footerVisibilityKind = 'fragment';
      footerVisibilityTargetId = this.footerFragment.id ?? '';
    }
    let footerVisibility = false;
    if (visible) {
      footerVisibility = this.hasFooter;
    }
    let unidentifiedFooterHasExpectedVisibility = true;
    if (footerVisibilityTargetId === '' && footerVisibilityKind !== '') {
      if (footerSupplementaryView?.fragment) {
        unidentifiedFooterHasExpectedVisibility = footerSupplementaryView.fragment.view.visible === footerVisibility;
      } else if (this.footerFragment) {
        unidentifiedFooterHasExpectedVisibility = this.footerFragment.view.visible === footerVisibility;
      }
    }
    if (
      footerVisibilityKind !== ''
      && (
        footerVisibilityKind !== this.lastFooterVisibilityKind
        || footerVisibilityTargetId !== this.lastFooterVisibilityTargetId
        || footerVisibility !== this.lastFooterVisibility
        || !unidentifiedFooterHasExpectedVisibility
      )
    ) {
      if (footerSupplementaryView !== undefined) {
        footerSupplementaryView.setVisible(footerVisibility);
      } else if (this.footerFragment) {
        this.footerFragment.view.visible = footerVisibility;
      }
      this.lastFooterVisibilityKind = footerVisibilityKind;
      this.lastFooterVisibilityTargetId = footerVisibilityTargetId;
      this.lastFooterVisibility = footerVisibility;
    } else if (footerVisibilityKind === '') {
      this.lastFooterVisibilityKind = '';
      this.lastFooterVisibilityTargetId = '';
      this.lastFooterVisibility = undefined;
    }
  }

  /**
   * Calculates and updates the visible cells based on the given virtual position WHEN SCROLLING UP AND DOWN
   *
   * @param virtualPosition - The virtual position to calculate the visible cells from.
   *
   * This method determines the range of cells that should be visible within the viewport,
   * configures and renders them, and removes any cells that are no longer visible.
   *
   * The method performs the following steps:
   * 1. Calculates the first and last visible cell indices based on the virtual position and viewport width.
   * 2. Configures and renders the cells within the visible range.
   * 3. Removes cells that are no longer visible and releases them back to the cell pool.
   */
  calculateVisibleCells(virtualPosition: number, yPosition: number, useBufferCells = true) {
    let scrollJankStartMs = 0;
    const row = this.row;
    let existingCellCount = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
      existingCellCount = Object.keys(this.cellsByIndex).length;
    }
    // Handle case with no items
    const itemCount = this.numberOfItems;
    if (itemCount === 0 || row.isHidden) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('calculate-visible-cells-empty', `layout=base rowIndex=${row.index} rowId=${row.id} itemCount=${itemCount} existingCells=${existingCellCount} hidden=${row.isHidden}`);
      }
      console.debug(`Row ${row.index} has no items, clearing rendered cells`);
      this.releaseAllCells();

      return;
    }

    const previousX = this.lastUpdatedVisibleCellsVirtualPosition;
    this.lastUpdatedVisibleCellsVirtualPosition = virtualPosition;

    // Calculate visible cell indices based on virtual position and viewport width
    const itemWidth = row.cellSize[0] + row.cellPadding;
    const firstVisiblePhysicalIndex = Math.floor((virtualPosition - row.xOffset) / itemWidth);
    const lastVisiblePhysicalIndex = Math.floor((virtualPosition + row.viewportWidth - row.xOffset) / itemWidth);
    let firstVisibleCellIndex = row.getLogicalIndexForPhysicalIndex(firstVisiblePhysicalIndex, itemCount);
    let lastVisibleCellIndex = row.getLogicalIndexForPhysicalIndex(lastVisiblePhysicalIndex, itemCount);
    if (firstVisibleCellIndex > lastVisibleCellIndex) {
      const swapIndex = firstVisibleCellIndex;
      firstVisibleCellIndex = lastVisibleCellIndex;
      lastVisibleCellIndex = swapIndex;
    }

    // Ensure indices are within valid bounds
    firstVisibleCellIndex = Math.max(0, firstVisibleCellIndex);
    lastVisibleCellIndex = Math.min(itemCount - 1, lastVisibleCellIndex);

    // Add buffer cells for smooth scrolling when needed (e.g., horizontal scrolling)
    if (useBufferCells) {
      const buffer = 2;
      firstVisibleCellIndex = Math.max(0, firstVisibleCellIndex - buffer);
      lastVisibleCellIndex = Math.min(itemCount - 1, lastVisibleCellIndex + buffer);
    }

    // Horizontal-scroll throttle: during a scroll pass (useBufferCells=true), if the visible index
    // window is unchanged since the last configure, skip re-configuring every cell. render() still
    // repositions the already-configured cells each frame (via renderAt), so scrolling stays smooth
    // while avoiding O(cells) setContent/applyDataMap work per frame. Content changes always call with
    // useBufferCells=false (see BaseCollectionViewRow.render ApplyContentChanges) so they are never
    // skipped. lastConfiguredVisibleRangeKey is cleared by releaseAllCells / onExitScreen so a
    // released or re-populated row always reconfigures.
    const visibleRangeKey = firstVisibleCellIndex + '_' + lastVisibleCellIndex;
    if (useBufferCells && visibleRangeKey === this.lastConfiguredVisibleRangeKey) {
      return;
    }
    this.visibleCellsRevision++;
    const revision = this.visibleCellsRevision;
    const previousRangeKey = this.lastConfiguredVisibleRangeKey;
    this.lastConfiguredVisibleRangeKey = useBufferCells ? visibleRangeKey : '';

    let cellsToRemoveById: Record<string, BaseCell>;
    const renderedCells: BaseCell[] = [];
    let wasRetained = false;
    let configuredCells = 0;
    let reusedCells = 0;
    let newCells = 0;

    // Re-entering rows also use a buffer. Only reuse a previous buffered window when X moves.
    let reuseOverlap = false;
    if (useBufferCells && previousRangeKey !== ''
      && virtualPosition !== previousX && !row.isVariableWidth
      && !row.parent?.getCellFactory?.()) {
      reuseOverlap = true;
      // Snapshot only the departing edge. Bind new cells before returning old ones to the pool.
      cellsToRemoveById = {};
      for (const key in this.cellsByIndex) {
        const cell = this.cellsByIndex[key];
        if (cell.index < firstVisibleCellIndex || cell.index > lastVisibleCellIndex) {
          cellsToRemoveById[key] = cell;
        }
      }
    } else {
      cellsToRemoveById = { ...this.cellsByIndex };
    }

    for (let i = firstVisibleCellIndex; i <= lastVisibleCellIndex; i++) {
      // Cell callbacks can replace content.items with loaded data during this loop.
      const item = row.content.items[i];
      if (reuseOverlap === true) {
        const retained = this.cellsByIndex[i.toString()] as DynamicCell | undefined;
        if (retained !== undefined && retained.index === i
          && i !== row.selectedIndex && i !== row.parent?.focusedIndices?.[1]
          && retained.canReuseForScroll?.(row, item)) {
          retained.setVisible(true);
          renderedCells.push(retained);
          if (__SCROLL_JANK_TELEMETRY__) {
            reusedCells++;
          }
          continue;
        }
      }
      if (__SCROLL_JANK_TELEMETRY__) {
        wasRetained = this.cellsByIndex[i.toString()] !== undefined;
      }
      const cell = this.configureCell(i, item);
      // A synchronous refresh now owns both the rendered order and the pool.
      if (revision !== this.visibleCellsRevision) return;
      if (cell) {
        if (__SCROLL_JANK_TELEMETRY__) {
          configuredCells++;
          if (wasRetained) {
            reusedCells++;
          } else {
            newCells++;
          }
        }
        if (!reuseOverlap) {
          // HSC converts delete keys to strings. An explicit conversion would run twice.
          // hs:disable-next-line HS-1043
          delete cellsToRemoveById[i];
        }
        renderedCells.push(cell);
      } else {
        console.error(`Could not configure cell for index ${i}`);
      }
    }

    this.renderedCells = renderedCells;

    // Remove and release cells that are no longer visible
    let removedCells = 0;
    for (const key in cellsToRemoveById) {
      if (revision !== this.visibleCellsRevision) return;
      const cell = cellsToRemoveById[key];
      delete this.cellsByIndex[key];
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('cell-flag-remove', `layout=base rowIndex=${row.index} rowId=${row.id} cellIndex=${cell.index} itemId=${cell.item?.id ?? ''} reason=not-visible`);
      }
      cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
      cell.setVisible(false);
      this.instancePool.release(cell);
      if (__SCROLL_JANK_TELEMETRY__) {
        removedCells++;
      }
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('calculate-visible-cells-end', `layout=base rowIndex=${row.index} rowId=${row.id} virtualPosition=${virtualPosition} yPosition=${yPosition} firstCell=${firstVisibleCellIndex} lastCell=${lastVisibleCellIndex} existingCells=${existingCellCount} configured=${configuredCells} reused=${reusedCells} new=${newCells} removed=${removedCells} rendered=${renderedCells.length} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }
  }

  releaseAllCells(recycleFragments = false) {
    this.visibleCellsRevision++;
    const row = this.row;
    let existingCellCount = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      existingCellCount = Object.keys(this.cellsByIndex).length;
    }
    let releasedCells = 0;
    for (const key in this.cellsByIndex) {
      const cell = this.cellsByIndex[key];
      delete this.cellsByIndex[key];
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('cell-flag-remove', `layout=base rowIndex=${row?.index ?? -1} rowId=${row?.id ?? ''} cellIndex=${cell.index} itemId=${cell.item?.id ?? ''} reason=release-all`);
      }
      cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
      if (recycleFragments && cell.recycle) {
        cell.recycle();
      } else {
        cell.reset();
      }
      cell.setVisible(false);
      this.instancePool.release(cell);
      if (__SCROLL_JANK_TELEMETRY__) {
        releasedCells++;
      }
    }
    this.renderedCells = [];
    this.cellsByIndex = {};
    this.lastConfiguredVisibleRangeKey = '';
    this.viewFragmentProvider.synchronizeRemovedViews();
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('release-all-cells-end', `layout=base rowIndex=${row?.index ?? -1} rowId=${row?.id ?? ''} existingCells=${existingCellCount} released=${releasedCells}`);
    }
  }

  /**
   * Returns the number of items in the row.
   */
  get numberOfItems(): number {
    return this.row.content?.items?.length ?? 0;
  }

  /**
   * Determines if a cell index is in the modified floating focus area at the given virtual position.
   * The modified floating focus area is the floating focus area without the xOffset.
   * This is used for horizontal scrolling with floating focus.
   * @param index - The cell index.
   * @param virtualPosition - The virtual position.
   * @returns True if the cell is in the modified floating focus area, false otherwise.
   */
  isIndexInModifiedFloatingFocusAreaAtPosition(index: number, virtualPosition: number): boolean {
    const row = this.row;
    const cellStart = this.getHorizontalVirtualPositionForIndex(index) - virtualPosition + row.xOffset;
    const cellEnd = cellStart + row.cellSize[0];
    const focusAreaLeft = row.getFocusAreaLeft?.() ?? row.xOffset;
    const focusAreaRight = row.getFocusAreaRight?.() ?? row.floatingFocusAreaWidth;
    return cellStart >= focusAreaLeft && cellEnd <= focusAreaRight;
  }

  /**
   * Retrieves and configures cells for the currently visible items in the collection view.
   *
   * This method checks if the row is in a loading state and shows placeholders if true.
   * Otherwise, it iterates over the visible items, configures each cell, and adds it to the
   * rendered cells array.
   *
   * @private
   * @returns {void}
   */
  private getCellsForVisibleItems(): void {
    this.calculateVisibleCells(this.virtualPosition, this.row.lastRenderedY, true);
  }

  /**
   * Shows placeholder cells (not implemented).
   */
  showPlaceHolders() {
    //not implemented
  }

  /**
   * Configures a cell at the given index with the provided content.
   * @param index - The cell index.
   * @param content - The content for the cell.
   * @returns The configured cell.
   */
  protected configureCell(index: number, content: IIdentifiable): BaseCell {
    let scrollJankStartMs = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
    }
    const revision = this.visibleCellsRevision;
    const cell = this.getCell(index, true);
    if (revision !== this.visibleCellsRevision) return cell as BaseCell;
    if (cell) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('configure-cell-start', `layout=base rowIndex=${this.row.index} rowId=${this.row.id} cellIndex=${index} itemId=${content?.id ?? ''} hasExistingItem=${cell.item !== undefined}`);
      }
      // Bind before showing a newly acquired or retained hidden presentation.
      // Read capabilities afterwards: content/status callbacks may change them.
      cell.setContent(this.row, content);
      if (revision !== this.visibleCellsRevision) return cell as BaseCell;
      if (cell.supportsFocusPercent === true) {
        this.syncCellFocusPercent(cell);
      } else if (cell.supportsRowFocusPercent === true) {
        this.syncCellFocusPercent(cell);
      } else if (cell._focusPercentRegistration !== undefined) {
        const owner = cell._focusPercentRegistration.owner;
        if (owner !== undefined) owner.unregisterFocusPercentCell?.(cell);
      }
      (cell as BaseCell).setVisible(true);
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('configure-cell-end', `layout=base rowIndex=${this.row.index} rowId=${this.row.id} cellIndex=${index} itemId=${content?.id ?? ''} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
      }
    } else {
      console.error('could not find more cells');
    }
    return cell! as BaseCell;
  }

  /** Completes opt-in binding before a deferred cell becomes visible. */
  private syncCellFocusPercent(cell: ICollectionViewCell): void {
    if (cell.supportsFocusPercent || cell.supportsRowFocusPercent) {
      const registration = cell._focusPercentRegistration;
      if (registration?.owner === undefined || registration.needsInitialization
        || registration.itemIndex !== cell.index
        || registration.supportsFocusPercent !== (cell.supportsFocusPercent === true)
        || registration.supportsRowFocusPercent !== (cell.supportsRowFocusPercent === true)
        || (cell.supportsFocusPercent && cell.focusPercent === undefined)
        || (cell.supportsRowFocusPercent && cell.rowFocusPercent === undefined)) {
        this.row.parent?.getFocusManager?.().registerFocusPercentCell?.(cell);
      }
    } else if (cell._focusPercentRegistration?.owner !== undefined) {
      cell._focusPercentRegistration.owner.unregisterFocusPercentCell?.(cell);
    }
  }

  // IReusable implementation

  /**
   * Called before the layout is released back to the pool.
   * Releases all cells, resets virtual position, and clears rendered cells.
   */
  onWillRelease(): void {
    // Release all cells (recycling their pooled fragments) before clearing arrays
    this.releaseAllCells(true);
    this.virtualPosition = 0;
    this.releaseHeaderSupplementaryView();
    this.releaseFooterSupplementaryView();
    // Release the legacy header label back to the node pool so it can be
    // re-created and parented to the correct container on next use.
    // Without this, a reused layout retains a reference to a Label node
    // parented to an old (possibly orphaned) container.
    if (this.headerLabel) {
      this.headerLabel.visible = false;
      this.nodePool.release(this.headerLabel);
      this.headerLabel = undefined;
    }
    this.onRowRenderStart = undefined;
    this.onRowCellsPositioned = undefined;
    this.onRowRenderFinish = undefined;
    if (this.onReleaseFinish) {
      this.onReleaseFinish(this);
      this.onReleaseFinish = undefined;
    }
    this.row = undefined as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;
  }

  /**
   * Called before the layout is reused from the pool.
   * Resets virtual position, clears rendered cells, and hides the header.
   */
  onWillReuse(): void {
    this.virtualPosition = 0;
    this.renderedCells = [];
    this.cellsByIndex = {};
    this.setSupplementaryViewsVisible(false);
  }

  /**
   * Gets the next item index when moving vertically within row. Override this function
   * if your row has more than one item per sub-row, and you want to move to the next item when moving vertically.
   * That is, for rows containing one line of items (for instance, HorizontalRow), the method returns -1 (because the next or previous line of items does not exist)
   * @param direction -1 for up, 1 for down
   * @returns
   */
  getNextItemIndexWhenMovingVerticallyWithinRow(direction: number): number {
    return -1;
  }

  /**
   * Gets the virtual row index for the target index.
   * @param targetIndex - The target index.
   * @returns The virtual row index.
   */
  getVirtualRowIndex(targetIndex: number): number {
    return 0;
  }

  /**
   * Gets the number of virtual rows in the layout.
   * @returns The number of virtual rows in the layout.
   */
  getVirtualRowsCount(): number {
    return this.numberOfItems === 0 ? 0 : 1;
  }

  /**
   * Gets the item index whose center is closest to the stored focused cell X position.
   * Used for FocusOnClosestItem strategy.
   * @returns The item index closest to the stored X position.
   */
  getClosestItemIndexToXPosition(direction: number): number {
    const collectionView = this.row.parent;
    if (!collectionView) {
      console.warn('No collection view found, falling back to focused index');
      return this.row.focusedIndex;
    }

    const focusedX = collectionView.getFocusedCellXPosition();
    let closestIndex = this.row.focusedIndex;
    let minDistance = 999999999;

    // Check each item's center position and find the closest one
    const itemCount = this.numberOfItems;
    for (let i = 0; i < itemCount; i++) {
      const itemCenterX = this.getItemCenterXPosition(i);
      const distance = Math.abs(itemCenterX - focusedX);
      if (distance < minDistance) {
        minDistance = distance;
        closestIndex = i;
      }
    }

    console.debug(`FocusOnClosestItem: focusedX=${focusedX}, closestIndex=${closestIndex}, minDistance=${minDistance}`);
    return closestIndex;
  }

  /**
   * Gets the center X position of an item at the given index.
   * @param index - The item index.
   * @returns The center X position of the item.
   */
  protected getItemCenterXPosition(index: number): number {
    // Default implementation assumes horizontal layout
    // Subclasses should override for different layouts
    const row = this.row;
    const itemStartX = this.getHorizontalVirtualPositionForIndex(index) - this.virtualPosition + row.xOffset;
    return itemStartX + (row.cellSize[0] / 2);
  }

  /**
   * Calculates the on-screen position for a cell index, accounting for the current
   * horizontal scroll (virtualPosition). Used by pointer/touch focus so the focus
   * indicator follows the item to its scrolled location rather than its release point.
   * The returned X is clamped to the visible viewport so the indicator never renders
   * past the row edges. Assumes a horizontal layout; subclasses may override.
   * @param index - The cell index.
   * @param offset - The base offset to apply ([x, y]); offset[0] is the minimum X, offset[1] is the Y.
   * @returns The clamped [x, y] screen position, or undefined if the index is out of bounds.
   */
  getScreenPositionForIndex(index: number, offset: [number, number]): [number, number] | undefined {
    if (index < 0 || index > this.numberOfItems - 1) {
      return undefined;
    }
    const row = this.row;
    const virtualX = this.getHorizontalVirtualPositionForIndex(index);
    let screenX = virtualX - this.virtualPosition + row.xOffset;
    if (screenX < offset[0]) {
      screenX = offset[0];
    } else if (screenX + row.cellSize[0] > row.viewportWidth) {
      screenX = row.viewportWidth - row.cellSize[0];
    }
    return [screenX, offset[1]];
  }

  /**
   * Gets the next page item index when moving horizontally within row. Override this function
   * if your row has more than one item per sub-row, and you want to move to the next page item when moving horizontally.
   * @param direction -1 for left, 1 for right
   * @returns The index of the next page item.
   */
  getNextPageItemIndexWhenMovingHorizontallyWithinRow(direction: number): number {
    //TODO Step have to be calculated based on number of fully visible items
    // TODO
    // TODO
    // TODO
    const stepDelta = direction > 0 ? 2 : -2;
    const focusedIndex = this.row.focusedIndex;
    if (focusedIndex < 0 || focusedIndex >= this.numberOfItems) return -1;
    return clamp(this.row.focusedIndex + stepDelta, 0, this.numberOfItems - 1);
  }

  // Debugging aid to render a background and label with debug info
  // To use this debug feature, you need to uncomment the call to renderDebugBackground in corresponding render()
  // and onEnterScreen() methods of rows/layouts where you want to see the debug background
  renderDebugBackground(y: number, color: string = '#ff0000') {
    if (!this.background) {
      this.background = this.nodePool.get<ISGNRectangle>('Rectangle');
      this.background.id = 'background';
      this.row.container.appendChild(this.background);
      this.debugLabel = this.nodePool.get<ISGNLabel>('Label');
      this.background.appendChild(this.debugLabel);
      this.debugLabel.wrap = true;
      this.debugLabel.font = 'font:LargeBoldSystemFont';
    }
    const cv = (this.row as BaseCollectionViewRow<BaseCollectionViewLayout>).parent!;
    const data: { label?: string } | undefined = this.row.content.data;
    this.debugLabel.text = `${data?.label}
    CVI: ${cv.focusedIndices[0]},${cv.focusedIndices[1]}
    RFI:${this.row.focusedIndex}
    `;
    this.debugLabel.translation = [0, 25];
    this.background.color = color;
    this.background.visible = true;
    this.background.translation = [0, y];
    this.background.width = this.row.viewportWidth;
    this.background.height = this.row.calculatedHeight;
  }

  /**
   * Determines if the visible cells should be recalculated.
   * @param yPosition - The virtual screen y position.
   * @returns True if the visible cells should be recalculated, false otherwise.
   */
  shouldRecalculateVisibleCells(yPosition: number): boolean {
    // Does not matter if we are scrolling up or down, we need to check if the virtual (horizontal) position has changed
    return this.virtualPosition !== this.lastUpdatedVisibleCellsVirtualPosition;
  }

  private createSupplementaryView(
    kind: CollectionViewSupplementaryKind,
    className: string,
    componentKey: string,
    settings: CollectionViewSupplementarySettings,
  ): CollectionViewSupplementaryView {
    const supplementaryView = className !== ''
      ? this.instancePool.get<CollectionViewSupplementaryView>(className)
      : new CollectionViewSupplementaryView();
    supplementaryView.configure(this.row, kind, settings, componentKey, this.viewFragmentProvider);
    return supplementaryView;
  }

  private applyMeasuredSupplementaryHeight(kind: CollectionViewSupplementaryKind, height: number): void {
    if (kind === 'header') {
      if (this.row.headerHeight === height) {
        return;
      }
      this.row.headerHeight = height;
    } else {
      if (this.row.footerHeight === height) {
        return;
      }
      this.row.footerHeight = height;
    }
    this.row.updateLayoutConstants?.();
  }

  protected releaseHeaderSupplementaryView(): void {
    if (this.headerSupplementaryView) {
      if (this.headerSupplementaryView.supportsRowFocusPercent) {
        this.row?.parent?.getFocusManager?.().unregisterRowFocusPercentHeader?.(this.headerSupplementaryView);
      }
      if (this.headerSupplementaryViewIsPooled) {
        this.instancePool.release(this.headerSupplementaryView);
      } else {
        this.headerSupplementaryView.onWillRelease();
      }
    } else if (this.headerFragment) {
      // Compatibility for layouts or tests that assigned the legacy fragment field directly.
      this.viewFragmentProvider.markFragmentForRemoval(this.headerFragment);
      this.viewFragmentProvider.releaseFragment(this.headerFragment);
    }
    this.headerSupplementaryView = undefined;
    this.headerFragment = undefined;
    this.headerSupplementaryViewIsPooled = false;
    this.hasSupplementaryPresentationControllers = this.footerSupplementaryViewIsPooled;
    this.currentHeaderStyle = '';
    this.currentHeaderClass = '';
    this.headerContentRevision = -1;
    this.lastHeaderVisibilityKind = '';
    this.lastHeaderVisibilityTargetId = '';
    this.lastHeaderVisibility = undefined;
  }

  protected releaseFooterSupplementaryView(): void {
    if (this.footerSupplementaryView) {
      if (this.footerSupplementaryViewIsPooled) {
        this.instancePool.release(this.footerSupplementaryView);
      } else {
        this.footerSupplementaryView.onWillRelease();
      }
    } else if (this.footerFragment) {
      this.viewFragmentProvider.markFragmentForRemoval(this.footerFragment);
      this.viewFragmentProvider.releaseFragment(this.footerFragment);
    }
    this.footerSupplementaryView = undefined;
    this.footerFragment = undefined;
    this.footerSupplementaryViewIsPooled = false;
    this.hasSupplementaryPresentationControllers = this.headerSupplementaryViewIsPooled;
    this.currentFooterStyle = '';
    this.currentFooterClass = '';
    this.footerContentRevision = -1;
    this.lastFooterVisibilityKind = '';
    this.lastFooterVisibilityTargetId = '';
    this.lastFooterVisibility = undefined;
  }

  getItemIndexWhileScrollToIndices(itemIndex: number): number {
    return this.row.focusedIndex;
  }
}
