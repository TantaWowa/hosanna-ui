/* eslint-disable @typescript-eslint/no-explicit-any */
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { IIdentifiable, roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IAudioGuideItem, IInstancePool, IReusable, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { IFragmentStyle, IStyleDictionary } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ReadingDirection } from '@hs-src/hosanna-ui/lib/locale';
import type { BaseCell } from './BaseCell';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { IVerticalFocusAnimationStrategy } from './focusStrategies/VerticalBaseFocusAnimationStrategy';

// Keep a concrete module value for Roku. Re-export aliases are erased by hsc,
// and assigning the enum object itself leaves a runtime dependency on an
// enum-only module that hsc intentionally erases. Referencing the members
// individually emits this object with literal values in the module initializer.
export const CollectionViewReadingDirection = {
  LeftToRight: ReadingDirection.LeftToRight,
  RightToLeft: ReadingDirection.RightToLeft,
};
export type CollectionViewReadingDirection = ReadingDirection;

// TODO - turn into a bitmasked enum
/**
 * Enum representing the result of a change operation in the collection view.
 */
export enum ChangeResult {
  none = 'none',
  SizeInvalidated = 'sizeInvalidated',
  LayoutInalidated = 'layoutInalidated',
  SizeAndLayoutInvalidated = 'sizeAndLayoutInvalidated',
  Removed = 'removed',
}


export enum ICollectionViewFocusIndicatorAppearance {
  None = 'none',
  OnTop = 'onTop',
  Behind = 'behind',
}

/** Controls how the shared CollectionView focus indicator moves between targets. */
export enum CollectionViewFocusIndicatorTransitionType {
  /** Interpolates position, size, and scale throughout the focus movement. */
  Continuous = 'continuous',
  /** Snaps to the new target without interpolating between cells. */
  Instant = 'instant',
  /** Fades out at the old target and fades in at the new target without travelling. */
  StartEnd = 'startEnd',
}

export enum CollectionViewRowFocusStrategy {
  FocusOnPreviousItem = 'focusOnPreviousItem',
  FocusOnClosestItem = 'focusOnClosestItem',
  FocusOnSelectedItem = 'focusOnSelectedItem',
  /** On vertical D-pad entry into a horizontal Hybrid row, focus its first fully visible card in reading order. */
  FocusOnLeadingEdgeItem = 'focusOnLeadingEdgeItem',
}

export interface CollectionViewItemBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollectionViewSettledVisibilityOptions {
  visibilityThreshold?: number;
}

/**
 * Additional vertical scroll extent around collection content.
 *
 * Insets extend the scrollable range without changing the drawable viewport.
 * This lets content render beneath overlays while still scrolling fully clear
 * of them when the user reaches either edge.
 */
export interface CollectionViewScrollInsets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

/**
 * Controls whether a CollectionView uses the native interaction-safe area as
 * scroll/focus breathing room while continuing to draw through the full
 * viewport. The opt-in value is intended for edge-to-edge phone layouts.
 */
export enum CollectionViewSafeAreaBehavior {
  None = 'none',
  FullViewportSafeFocus = 'fullViewportSafeFocus',
}

export interface CollectionViewVisibleItem {
  rowIndex: number;
  itemIndex: number;
  row: ICollectionViewDataSourceRow;
  item: IIdentifiable;
  cell: ICollectionViewCell;
  bounds: CollectionViewItemBounds;
  visibleBounds: CollectionViewItemBounds;
  visibilityRatio: number;
}

export interface CollectionViewVisibleRow {
  rowIndex: number;
  row: ICollectionViewDataSourceRow;
  rowView: IBaseCollectionViewRow;
  firstSettledVisibleItem: CollectionViewVisibleItem;
}

/** Optional framework cell adapter. The layout retains sole ownership of release and reuse. */
export type CollectionViewCellFactory = (pool: IInstancePool) => BaseCell;

/**
 * Interface for a collection view, extending IHosannaView.
 * Provides methods and properties for focus, data source, and cell access.
 */
export interface ICollectionView extends IHosannaView<ViewState> {
  getCellFactory?(): CollectionViewCellFactory | undefined;
  /** Whether the collection contains any rows that can participate in sticky-row behavior. */
  hasStickyRows: boolean;
  /** The indices of the currently focused row and item. */
  focusedIndices: [number, number];
  /** The scroll speed for the collection view. */
  scrollSpeed: number;
  /** Duration for ordinary vertical and horizontal focus moves. */
  baseAnimationDuration: number;
  /** Duration for accelerated vertical and horizontal focus moves. */
  fastScrollDuration: number;
  /** The spacing between rows. */
  rowSpacing: number;
  /** The root container group for the collection view. */
  container: ISGNGroup;
  /** The container for overlays like left fade effect, etc. */
  overlaysContainer: ISGNGroup;
  /** The row callbacks provider for managing row callbacks. */
  rowCallbacksProvider: IRowCallbacksProvider;
  /** The type of vertical focus animation. */
  verticalFocusAnimationType: VerticalFocusAnimationType;
  /** Default transition used by the shared focus indicator. Defaults to continuous. */
  focusIndicatorTransitionType?: CollectionViewFocusIndicatorTransitionType;
  /** The height of the floating focus area. */
  floatingFocusAreaHeight: number;
  /** Additional vertical scroll extent around the collection content. */
  scrollInsets: CollectionViewScrollInsets;
  /** Native safe-area behavior for edge-to-edge collection layouts. */
  safeAreaBehavior: CollectionViewSafeAreaBehavior;
  /** The direction of the collection view. */
  direction: number;
  /** Default horizontal reading order inherited by rows. */
  readingDirection: CollectionViewReadingDirection;
  /** The start indices of the collection view. */
  startIndices: [number, number];
  /** The virtual Y position of the collection view. */
  virtualY: number;

  /** Gets the focus manager for the collection view. */
  getFocusManager(): ICollectionViewFocusManager;
  /** Gets focus info for a specific row and item index. */
  getFocusInfo(rowIndex: number, itemIndex?: number): IFocusInfo | undefined;
  /** Gets the data source row for a given index. */
  getDataSourceRowForIndex(rowIndex: number): ICollectionViewDataSourceRow | undefined;
  /** Gets the row instance for a given index. */
  getRowForIndex(rowIndex: number): IBaseCollectionViewRow | undefined;
  /** Gets the currently focused data source row. */
  getFocusedDataSourceRow(): ICollectionViewDataSourceRow | undefined;
  /** Gets the currently focused row instance. */
  getFocusedRow(): IBaseCollectionViewRow | undefined;
  /** Gets the currently focused data source item. */
  getFocusedDataSourceItem(): IIdentifiable | undefined;
  /** Gets the data source item for a given row and item index. */
  getDataSourceItemForIndex(rowIndex: number, itemIndex: number): IIdentifiable & JsonData | undefined;
  /** Gets the cell for a given row and item index. */
  getCellForIndex(rowIndex: number, itemIndex: number): ICollectionViewCell | undefined;
  /** Gets the data source instance. */
  getDataSource(): CollectionViewDataSource | undefined;
  /** Gets all rows instances */
  getRows(): IBaseCollectionViewRow[];
  /** Gets rendered item cells whose visible area meets the settled visibility threshold. */
  getSettledVisibleItems(options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleItem[];
  /** Gets one rendered item cell if its visible area meets the settled visibility threshold. */
  getSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleItem | undefined;
  /** Returns whether one rendered item cell meets the settled visibility threshold. */
  isSettledVisibleItem(rowIndex: number, itemIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean;
  /** Gets rendered rows that contain at least one settled visible item. */
  getSettledVisibleRows(options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleRow[];
  /** Gets one rendered row if it contains at least one settled visible item. */
  getSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): CollectionViewVisibleRow | undefined;
  /** Returns whether one rendered row contains at least one settled visible item. */
  isSettledVisibleRow(rowIndex: number, options?: CollectionViewSettledVisibilityOptions): boolean;
  /** Gets the X position of the currently focused cell's center for FocusOnClosestItem strategy. */
  getFocusedCellXPosition(): number;
  /** Updates the focused cell X position based on the current focused indices. */
  updateFocusedCellXPosition(): void;
  /** Gets the next item indices. */
  getNextItemIndices(): [number, number];
  /** Gets the sticky rows. */
  getStickyRows(): IBaseCollectionViewRow[];
  /** Gets the cached virtual Y position for the next row. */
  getCachedNextRowVirtualY(): number;
  /** Gets the vertical focus animation strategy instance. */
  getVerticalFocusAnimationStrategy(): IVerticalFocusAnimationStrategy;
  /** Gets the normalized top scroll inset. */
  getScrollInsetTop(): number;
  /** Gets the normalized bottom scroll inset. */
  getScrollInsetBottom(): number;
  /** Gets the normalized left interaction/scroll inset. */
  getScrollInsetLeft(): number;
  /** Gets the normalized right interaction/scroll inset. */
  getScrollInsetRight(): number;
  /** Gets the top edge of the unobstructed focus area. */
  getFocusAreaTop(): number;
  /** Gets the bottom edge of the unobstructed focus area. */
  getFocusAreaBottom(): number;
  /** Gets the left edge of the unobstructed focus area. */
  getFocusAreaLeft(): number;
  /** Gets the right edge of the unobstructed focus area. */
  getFocusAreaRight(): number;

  /** Instantly jumps to the specified row index without animation. */
  jumpToRow(rowIndex: number, rowItemIndex?: number, force?: boolean): void;
  /** Instantly jumps to the specified row index with animation. */
  scrollToRow(rowIndex: number, itemIndex?: number, force?: boolean): void;
  /** Renders the collection view for the specified indices. Returns true if the rendering was successful, false otherwise. */
  renderForIndices(rowIndex: number, itemIndex: number, force?: boolean): boolean;

  dispatchItemFocusEvent(ItemFocused: CollectionEventType, index: number, focusedIndex: number, arg3: number, None: CollectionViewDirection): unknown;

  /** Returns whether this collection opted into per-frame horizontal item focus events. */
  hasHighFidelityItemFocusHandlers?(): boolean;

  /** Dispatches an opt-in per-frame horizontal item focus event. */
  dispatchItemFocusProgressEvent?(
    eventType: CollectionEventType.ItemFocusing | CollectionEventType.ItemBlurring,
    rowIndex: number,
    itemIndex: number,
    percent: number,
    direction: CollectionViewDirection
  ): unknown;

  dispatchRequestRowLoadEvent(dataSource: CollectionViewDataSource, row: ICollectionViewDataSourceRow, rowIndex: number): void;

  dispatchRowLoadFailedEvent(rowIndex: number, dataSource?: CollectionViewDataSource, rowDataSource?: ICollectionViewDataSourceRow): void;
  /** Gets the first focusable row index. */
  getFirstFocusableRowIndex(): number;
  /** Whether the row is focusable. */
  isRowFocusable(rowIndex: number): boolean;
  /** Builds the expected header chain for the specified row. */
  buildExpectedHeaderChain(row: IBaseCollectionViewRow): IBaseCollectionViewRow[]
}

/**
 * Interface for a collection view focus manager.
 * Handles rendering and updating focus info and animations.
 */
export interface ICollectionViewFocusManager {
  /** Registers a realized cell after its content and optional progress callbacks are bound. */
  registerFocusPercentCell?(cell: ICollectionViewCell, force?: boolean): void;
  /** Detaches a cell before hiding, rebinding or releasing it. */
  unregisterFocusPercentCell?(cell: ICollectionViewCell): void;
  /** Registers a visible complex header; legacy label headers never participate. */
  registerRowFocusPercentHeader?(rowIndex: number, header: ICollectionViewRowFocusPercentHeader, force?: boolean): void;
  unregisterRowFocusPercentHeader?(header: ICollectionViewRowFocusPercentHeader): void;
  /** Reconciles effective focus without changing navigation or the active progress pair. */
  syncFocusPercentFocusChain?(): void;
  /** Uses -1 when ordinary item focus replaces supplementary focus. */
  setFocusPercentSupplementary?(rowIndex?: number): void;
  /** Applies the cell view status. */
  applyCellViewStatus(rowIndex: number, itemIndex: number, focused: boolean, isFootprint?: boolean): void;
  /** Starts the active strategy's gesture-level long-press lifecycle. */
  beginLongPressFocusTransition?(): void;
  /** Marks the active strategy's long-press traversal ready to finish after settling. */
  endLongPressFocusTransition?(): void;
  /** Completes the active strategy's long-press traversal, optionally at a held boundary. */
  completeLongPressFocusTransition?(force?: boolean): boolean;
  /** Starts the active strategy's lifecycle for overlapping rapid presses. */
  beginRapidPressFocusTransition?(): boolean;
  /** Completes the active strategy's rapid-press traversal after the queue settles. */
  completeRapidPressFocusTransition?(): boolean;
  /** Notifies the active transition strategy after CollectionView rendered settled row geometry. */
  onFocusIndicatorLayoutSettled?(): boolean;
  /** Suppresses or restores focus indicator visibility without changing committed focus. */
  setFocusIndicatorSuppressed?(suppressed: boolean): void;
  /** Sets and renders the focus info. */
  setAndRenderFocusInfo(info: IFocusInfo | undefined, preserveFocusPercentTransition?: boolean): void;
  /** Renders the next focus info. */
  renderNextFocusInfo(): void;
  /** Sets the next focus info for animation or transition. */
  setNextFocusInfo(info: IFocusInfo): void;
  /** Renders focus state while moving between items. */
  renderWhileMovingBetweenItems(percent: number): void;
  /** Speaks the currently focused row and item. */
  speakAudioGuideItemForCurrentFocus(force?: boolean): void;
  /** Speaks one whole supplementary-view announcement. */
  speakSupplementaryAudioGuideItem(item: IAudioGuideItem | undefined): void;
  /** Resets focus manager state to initial values (e.g. when collection view is cleared). */
  reset(): void;
}

/**
 * Utility function to check if two items are the same based on their IDs.
 * @param content - The first item.
 * @param otherContent - The second item.
 * @returns True if both items have the same ID, false otherwise.
 */
export function isSameRowItem(content?: IIdentifiable, otherContent?: IIdentifiable) {
  // hs:disable-next-line HS-1073
  return content?.id === otherContent?.id;
}

export interface IRowConfigurationData {
  /** The selected tab for the row. */
  currentSelectedTab?: string;

  /** The initial height of the row. */
  initialHeight?: number;

  /** The calculated height of the row. */
  calculatedHeight: number;

  /** The size of the cell. */
  cellSize: [number, number];

  /** The number of columns in the row. */
  numCols: number;

  /** The padding of the cell. */
  cellPadding: number;

  /** The header height of the row. */
  headerHeight: number;

  /** The footer height of the row. */
  footerHeight?: number;

  /** The content offset of the row. */
  xOffset: number;

  /** The screen Y position of the row. */
  screenYPosition: number;

  /** The header settings of the row. */
  headerSettings: ICollectionViewHeaderSettings;

  /** The footer settings of the row. */
  footerSettings?: ICollectionViewFooterSettings;

  /** The focus settings of the row. */
  focusSettings: ICollectionViewFocusSettings;

  /** The width of the viewport for this row. */
  viewportWidth: number;

  /** The width of the floating focus area for this row. */
  floatingFocusAreaWidth: number;

  /** Whether to peek into the row. */
  canPeekInto: boolean;

  /** The height to peek into the row. */
  peekAheadHeight: number;

  /** The style key for the loading cell. */
  loadingCellStyleKey: string;

  /** The style key for the cell. */
  cellSettingsKey: string;

  /** Whether the row is a tab group selector. */
  tabGroupSelector: boolean;

  /** The name of the tab group. */
  tabGroupName: string;

  /** The name of the parent tab group. */
  parentTabGroupName: string;

  /** The section name for the row. */
  sectionName: string;

  /** The name of the parent section. */
  parentSectionName: string;

  /** Whether the row is a section header. */
  sectionHeader: boolean;

  /** The clipping rectangle for the row. */
  clippingRect: [number, number, number, number];

  /** Whether cells in this row have variable widths (for HorizontalRow). */
  isVariableWidth?: boolean;

  /**
   * When true, each non-loading entry in the row's `items` array may set its own `cellSettingsKey`, so different cells
   * in the same row resolve to different instance-pool keys and styles. When false, the row's
   * {@link IRowConfigurationData.cellSettingsKey} applies to every non-loading cell.
   */
  useMixedCellStyleKeys?: boolean;

  /**
   * When true, items in the row may provide `focusSettings` overrides used only when focus info is requested for that
   * item. When false, the row's {@link IRowConfigurationData.focusSettings} is used directly.
   */
  useMixedFocusSettings?: boolean;

  /** Whether the row is focusable. */
  isFocusable?: boolean;

  /**
   * Horizontal reading order resolved for this row.
   * Optional for backwards-compatible structural row implementations; concrete Hosanna rows
   * always provide it and layouts normalize legacy rows to LTR once when assigned.
   */
  readingDirection?: CollectionViewReadingDirection;
}


/**
 * Interface for a collection view row.
 * Extends IReusable and IIdentifiable.
 */
export interface IBaseCollectionViewRow extends IReusable, IIdentifiable, IRowConfigurationData {
  targetIndex: number;

  /** The item from which the current focus movement started. */
  startIndex?: number;

  /** The next item in a multi-item focus movement. */
  nextItemIndex?: number;

  /** Whether this row is currently animating between items. */
  isAnimating?: boolean;

  /** Returns progress through the current item-to-item movement. */
  getFocusPercent?(): number;

  /** Recalculates the row's measured layout constants. */
  updateLayoutConstants?(): void;

  /** Gets the left edge of the unobstructed horizontal focus area. */
  getFocusAreaLeft?(): number;

  /** Gets the right edge of the unobstructed horizontal focus area. */
  getFocusAreaRight?(): number;

  /** Cached multiplier for converting physical horizontal movement to logical movement. */
  horizontalDirectionMultiplier?: number;

  /** Converts a physical item slot to its stable logical item index. */
  getLogicalIndexForPhysicalIndex?(index: number, itemCount: number): number;

  /** Converts a stable logical item index to its physical item slot. */
  getPhysicalIndexForLogicalIndex?(index: number, itemCount: number): number;

  /** Converts physical Left/Right input into logical previous/next movement. */
  getLogicalHorizontalDirection?(direction: number): number;

  /** Converts logical previous/next movement into physical Left/Right movement. */
  getPhysicalHorizontalDirection?(direction: number): number;

  /** The content data for the row. */
  content: ICollectionViewDataSourceRow;

  /** The currently focused item index in the row. */
  focusedIndex: number;

  /** The view to receive focus, if any. */
  focusTarget?: IHosannaView<ViewState>;

  /** The index of the selected item in the row. */
  selectedIndex: number;

  /** Whether to apply selected styles to the row cells. */
  showSelectedStyles: boolean;

  /** Whether to show the focus footprint for the row. */
  showFocusFootprint?: boolean;

  /** Whether the row can receive focus (for custom views). */
  canReceiveFocus?: boolean;

  /** The index of the row in the collection view. */
  index: number;

  /** Whether the row is currently on screen. */
  isOnScreen: boolean;

  /** Whether the row is hidden. */
  isHidden?: boolean;

  /** Whether the row is enabled. */
  isEnabled?: boolean;

  /** The current state of the row. */
  rowState: RowState;

  /** The container group node for the row. */
  container: ISGNGroup;

  /** The container group node for the overlays. */
  overlaysContainer: ISGNGroup;

  renderedListPosition: number;

  /** The last rendered Y position. */
  lastRenderedY: number;

  /** Gets focus info for a given item index. */
  getFocusInfo(itemIndex: number): IFocusInfo | undefined;

  /** Gets the cell for a given item index. */
  getCellForIndex(itemIndex: number): ICollectionViewCell | undefined;

  /** Gets the width for a specific cell index. Supports variable width cells. */
  getCellWidthForIndex(index: number): number;

  /** Gets the height for a specific cell index. Supports variable height cells. */
  getCellHeightForIndex?(index: number): number;

  /** Gets the item index under a pointer point in collection-view local coordinates. */
  getPointerItemIndex?(localX: number, localY: number, rowTop: number): number;

  /** Whether this row can consume horizontal pointer wheel/trackpad scrolling. */
  canHandleHorizontalPointerScroll?(): boolean;

  /** Updates the view status of cells when focus changes. */
  updateCellsViewStatus(prevIndex: number, newIndex: number): void;

  /** Updates the configuration of the row. */
  updateConfiguration(data: Partial<IRowConfigurationData>): void;

  /** The parent collection view. */
  parent?: ICollectionView;

  /** The focus strategy for the row. */
  focusStrategy: CollectionViewRowFocusStrategy;
}

/**
 * Enum representing the state of a row in the collection view.
 */
export enum RowState {
  None = 'none',
  Pending = 'pending',
  Loading = 'loading',
  LoadingMore = 'loadingMore',
  Ready = 'ready',
  Failed = 'failed',
}

/**
 * Interface for a content change event in the collection view.
 */
export interface ContentChangeEvent<T> {
  /** The content affected by the change. */
  content: T;
  /** The list of changes applied. */
  changes: any[];
  /** The result of the change operation. */
  result: ChangeResult;
  /** The item index affected, if any. */
  itemIndex?: number;
}

/**
 * Enum representing the reason for a render event.
 */
export enum RenderEventReason {
  None = 'none',
  RenderOnScreen = 'renderOnScreen',
  ApplyContentChanges = 'applyContentChanges',
  VerticalScroll = 'verticalScroll',
}

/**
 * Interface for a render event in the collection view.
 */
export interface RenderEvent {
  /** Optional source of the render event. */
  source?: string;
  /** Time delta since last render. */
  delta: number;
  /** The reason for the render event. */
  reason: RenderEventReason;
  /** Whether the render is forced. */
  isForced: boolean;
  /** Optional virtual X position. */
  virtualX?: number;
  /** Optional virtual Y position. */
  virtualY?: number;
  /** Optional position value. */
  position?: number;
}

/**
 * Interface for a screen render event, extending RenderEvent.
 */
export interface ScreenRenderEvent extends RenderEvent {
  /** The position of the render event. */
  position: number;
  /** The virtual X position. */
  virtualX: number;
  /** The virtual Y position. */
  virtualY: number;
}

/**
 * Interface for a render event that applies changes.
 */
export interface ApplyChangesRenderEvent extends RenderEvent {
  isLayoutRequiredAfterChange: boolean;
  /** The list of changes to apply. */
  changes: any[];
}

/**
 * Interface for a focus request in the collection view.
 */
export interface FocusRequest {
  /** The direction of focus movement. */
  direction: number;
  /** The starting index for focus movement. */
  startIndex: number;
  /** The target index for focus movement. */
  targetIndex: number;
}

/**
 * Interface for focus information in the collection view.
 */
export interface IFocusInfo {
  /** The row index for the focus. */
  rowIndex: number;
  /** The item index for the focus. */
  itemIndex: number;
  /** The size of the focus indicator. */
  size: [number, number];
  /** The image URI for the focus indicator. */
  imageUri: string;
  /** The color for the focus indicator. */
  color: string;
  /** The target translation for the focus indicator. */
  targetTranslation: [number, number];
  /** Feedback offsets for the focus indicator. */
  feedbackOffsets: [number, number, number, number];
  /** Whether to hide the focus indicator. */
  hideFocusIndicator: boolean;
  /** if present, then cells will be scaled, when they receive focus */
  focusedScale?: number;
  /** Optional row/item override for the CollectionView focus-indicator transition. */
  transitionType?: CollectionViewFocusIndicatorTransitionType;
}

/**
 * Creates a focus info object for the collection view.
 * @param rowIndex - The row index.
 * @param itemIndex - The item index.
 * @param offset - The offset for the focus indicator.
 * @param size - The size of the focus indicator.
 * @param imageUri - The image URI for the focus indicator.
 * @param color - The color for the focus indicator.
 * @param hideFocusIndicator - Whether to hide the focus indicator.
 * @returns The focus info object.
 */
export function createFocusInfo(
  rowIndex: number,
  itemIndex: number,
  targetTranslation: [number, number],
  size: [number, number],
  imageUri: string = 'pkg:/assets/images/input-focusrect.9.png',
  color: string = '#ffffff',
  hideFocusIndicator: boolean = false,
  focusedScale?: number
): IFocusInfo {
  return {
    rowIndex: rowIndex,
    itemIndex: itemIndex,
    size: size,
    imageUri: imageUri,
    color: color,
    targetTranslation: targetTranslation,
    feedbackOffsets: [0, 0, 0, 0],
    hideFocusIndicator: hideFocusIndicator,
    focusedScale: focusedScale,
  };
}

export function createFocusInfoForRowItem(
  row: IBaseCollectionViewRow,
  index: number,
  targetTranslation: [number, number],
  size: [number, number],
): IFocusInfo {
  const rowFocusSettings = row.focusSettings;
  const itemFocusSettings = row.useMixedFocusSettings ? row.content.items[index]?.focusSettings : undefined;

  const info = createFocusInfo(
    row.index,
    index,
    targetTranslation,
    size,
    itemFocusSettings?.indicatorImageUri ?? rowFocusSettings?.indicatorImageUri ?? '',
    itemFocusSettings?.indicatorBlendColor ?? rowFocusSettings?.indicatorBlendColor,
    itemFocusSettings?.hideFocusIndicator ?? rowFocusSettings?.hideFocusIndicator,
    itemFocusSettings?.focusedScale ?? rowFocusSettings?.focusedScale
  );

  info.transitionType = itemFocusSettings?.transitionType ?? rowFocusSettings?.transitionType;

  const offsets = itemFocusSettings?.feedbackOffsets ?? rowFocusSettings?.feedbackOffsets ?? [0, 0, 0, 0];
  info.feedbackOffsets = [offsets[0], offsets[1], offsets[2] * 2, offsets[3] * 2];
  return info;
}

/** @internal Reusable cell-owned storage; only active bindings have an owner. */
export interface ICollectionViewFocusPercentRegistration {
  owner?: ICollectionViewFocusManager;
  ownerId: string;
  cell?: ICollectionViewCell;
  rowKey: string;
  itemIndex: number;
  rowCellIndex: number;
  supportsFocusPercent: boolean;
  supportsRowFocusPercent: boolean;
  needsInitialization: boolean;
}

/** Interface for a collection view cell. Extends IReusable. */
export interface ICollectionViewCell extends IReusable {
  /** @internal Retained through pooling, detached from the manager when hidden. */
  _focusPercentRegistration?: ICollectionViewFocusPercentRegistration;
  /** Optional presentation capabilities, resolved when the cell's fragment is acquired. */
  supportsFocusPercent?: boolean;
  supportsRowFocusPercent?: boolean;
  focusPercent?: number;
  rowFocusPercent?: number;
  /** Stores both supported values before notifying either callback. */
  setFocusPercents?(focusPercent: number, rowFocusPercent: number, force?: boolean): void;
  /** The item associated with the cell. */
  item?: IIdentifiable;
  /** The row this cell belongs to. */
  row: IBaseCollectionViewRow;
  /** The current view status of the cell. */
  viewStatus: ViewStatus;
  /** The index of the cell in the list. */
  index: number;
  /** Renders the cell at the specified coordinates. */
  renderAt(x: number, y: number): void;
  /** Sets the content of the cell. */
  setContent(row: IBaseCollectionViewRow, item?: IIdentifiable): void;
  /** Applies a view status to the cell. */
  applyViewStatus(viewStatus: ViewStatus): void;

  applyScale(scale: number): void;

  getFocusHolder(): ISGNGroup | undefined;
}

/** Narrow reusable-header contract for CollectionView-owned row focus presentation. */
export interface ICollectionViewRowFocusPercentHeader extends IReusable {
  supportsRowFocusPercent: boolean;
  setRowFocusPercent(percent: number, force?: boolean): void;
}

/*******************************************************************
 * Data Source
 *******************************************************************/

/**
 * Enum representing the type of change in the data source.
 */
export enum DataSourceChangeType {
  AddRow = 'AddRow',
  RemoveRow = 'RemoveRow',
  UpdateRow = 'UpdateRow',
  AddItemsToRow = 'AddItemsToRow',
  InsertItemsToRow = 'InsertItemsToRow',
  AddLoadedItemsToRow = 'AddLoadedItemsToRow',
  RemoveItemsFromRow = 'RemoveItemsFromRow',
  ChangeRowHidden = 'ChangeRowHidden',
  UpdateItem = 'UpdateItem',
  ChangeRowEnabled = 'ChangeRowEnabled',
  MoveRow = 'MoveRow',
  InvalidateRow = 'InvalidateRow',
  Clear = 'Clear',
  AddRows = 'AddRows',
  SetInitialData = 'SetInitialData',
  UpdateRowConfiguration = 'UpdateRowConfiguration',
  OnContentReady = 'OnContentReady',
}

/**
 * Interface for a data source change event.
 */
export interface IDataSourceChange {
  /** The type of change. */
  changeType: DataSourceChangeType;
  /** The row ID affected, if any. */
  rowId?: string;
  /** The index of the row affected, if any. */
  index?: number;
  /** The item ID affected, if any. */
  itemId?: string;
  /** New data for the change, if any. */
  newData?: JsonData;
  /** Visibility flag for the change, if any. */
  visibility?: boolean;
}

/**
 * Enum representing the data mode for a collection view row.
 */
export enum CollectionViewRowDataMode {
  Inline = 'inline',
  Remote = 'remote'
}

export enum DataSourceParamType {
  String = 'string',
  Number = 'number',
  Boolean = 'boolean',
  Picker = 'picker',
}

/**
 * Interface for row-level declarative parameters.
 * Parameters can be used in {{...}} substitution expressions.
 */
export interface IDataSourceParam<T = any> {
  /** The current value of the parameter. */
  value: T;
  /** The type of the parameter. */
  type: DataSourceParamType;
  /** Options array required when type is 'picker'. */
  options?: string[];
  /** Optional metadata (icon, label, etc.) for UI bindings. */
  data?: Record<string, any>;
}

/**
 * Enum representing the type of data source.
 */
export enum CollectionViewDataSourceType {
  Static = 'static',
  Dynamic = 'dynamic',
}

/**
 * Enum representing the loading strategy for a data source.
 */
export enum CollectionViewDataSourceLoadingStrategy {
  Eager = 'eager',
  Lazy = 'lazy',
}

/**
 * Interface for a data source configuration in a collection view row.
 * Replaces the flat remoteItemsUrl/loadMoreUrl fields with a structured object.
 */
//FIXME: move to different file
export interface IDataSourceConfig {
  /** Type of data source: static (inline items) or dynamic (remote). */
  type: CollectionViewDataSourceType;
  /** Loading strategy: eager (load immediately) or lazy (wait until visible). */
  loadingStrategy?: CollectionViewDataSourceLoadingStrategy;
  /** URL for fetching items (replaces remoteItemsUrl). */
  url?: string;
  /** URL for pagination/loading more items (replaces loadMoreUrl). */
  loadMoreUrl?: string;
  /** HTTP method (default: 'GET'). */
  method?: string;
  /** HTTP headers as key-value pairs. */
  headers?: Record<string, string>;
  /** Request body (for POST/PUT requests). */
  body?: any;
  /** Post-process function to apply to the data. */
  postProcessFunction?: AsyncFunctionPointer<(response: IHsFetchResponse) => void>;
  /** Context data passed to the post-process function as response.contextData (e.g. row id, request key). */
  contextData?: JsonData;
}

export enum DataSourceItemState {
  Pending = 'pending',
  Loaded = 'loaded',
  Loading = 'loading',
  Failed = 'failed',
}

export interface IDataSourceState {
  itemState: DataSourceItemState,
  itemCount: number,
  loadedCount: number,
  hasMore: boolean,
  failCount: number,
  lastUpdateTime: number
}

export type CollectionViewTriggerHandler = (
  view: IHosannaView<ViewState>,
  row: ICollectionViewDataSourceRow | undefined,
  rowIndex: number | undefined,
  itemIndex: number | undefined,
) => void;

export type TriggerEntry = string | AsyncFunctionPointer<CollectionViewTriggerHandler>;

export interface ICollectionViewDataSourceItemFocusSettings {
  focusSettings?: Partial<ICollectionViewFocusSettings>;
}

export interface ICollectionViewDataSourceItem extends IIdentifiable, ICollectionViewDataSourceItemFocusSettings {
  /** Spoken card label. If omitted or blank, Audio Guide uses the item's title. */
  audioGuideLabel?: string;
  /** Internal content revision advanced by CollectionViewDataSource.updateItem(). */
  __hsVersion?: number;
  /** Optional per-item style key used when the row has `useMixedCellStyleKeys` enabled. */
  cellSettingsKey?: string;
}

/**
 * Interface for a data source row in the collection view.
 */
export interface ICollectionViewDataSourceRow<T = any, I extends IIdentifiable = ICollectionViewDataSourceItem> {
  /** The unique ID for the row. */
  id: string;

  /** The focus target view for the row, if any. */
  focusTarget?: IHosannaView<ViewState>;

  /** The data for the row. */
  data: T;

  /** The array of items within the row. */
  items: I[];
  /** The index of the row (assigned by the data source). */
  index?: number;

  /** Reference key for predefined row settings. */
  settingsKey?: string;

  /** Inline or resolved settings for the row. */
  settings?: ICollectionViewRowSettings;

  /** Specific overrides for the row settings. */
  settingsOverrides?: Partial<ICollectionViewRowSettings>;

  /** Optional flag for hiding a row, which is still in the collection view - this can be used for loading. */
  isHidden?: boolean;

  /** Optional flag for row interaction. */
  isEnabled?: boolean;

  /** The current state of the row. */
  state?: RowState;

  /** URL for the items in the row (for remote data). @deprecated Use datasource.url instead. */
  remoteItemsUrl?: string;

  /** URL for loading more items in the row. @deprecated Use datasource.loadMoreUrl instead. */
  loadMoreUrl?: string;

  /** Data mode for the row (inline or remote). */
  dataMode?: CollectionViewRowDataMode;

  /** Modern datasource configuration object. Replaces remoteItemsUrl/loadMoreUrl. */
  dataSourceConfig?: IDataSourceConfig;

  dataSourceState?: IDataSourceState;

  /** Row-level declarative parameters for {{...}} substitution. */
  params?: Record<string, IDataSourceParam>;


  /** DSL triggers that activate when this row/item is selected or focused. */
  selectTriggers?: TriggerEntry[];

  /** DSL triggers that activate when this row/item is long pressed. */
  longPressSelectTriggers?: TriggerEntry[];

  /** DSL triggers that activate when this row/item is focused. */
  focusTriggers?: TriggerEntry[];

  /** DSL triggers that activate when the Options key is pressed on this row/item. */
  optionsTriggers?: TriggerEntry[];

  /** DSL triggers that activate when the left key is pressed on this row/item. */
  leftKeyTriggers?: TriggerEntry[];

  /** DSL triggers that activate when the right key is pressed on this row/item. */
  rightKeyTriggers?: TriggerEntry[];

  /** DSL triggers that activate when the up key is pressed on this row/item. */
  upKeyTriggers?: TriggerEntry[];

  /** DSL triggers that activate when the down key is pressed on this row/item. */
  downKeyTriggers?: TriggerEntry[];

  /** Row callbacks dictionary mapping callback types to arrays of callback handler names. */
  callbacks?: IRowCallbackNameMap;

  /** Group name for tab-based row management (rows with same tabGroupName are shown/hidden together). */
  tabGroupName?: string;

  /** Section name for grouping related rows (used for sticky row management). */
  sectionName?: string;
}

export enum RowFocusAnimationStrategy {
  Floating = 'floating',
  Fixed = 'fixed',
  Hybrid = 'hybrid',
}
/**
 * Interface for focus settings in a collection view row.
 */
export interface ICollectionViewFocusSettings {
  /** Horizontal animation strategy. */
  horizAnimSettings?: RowFocusAnimationStrategy;
  /** Whether long press is enabled. */
  canLongPress?: boolean;
  /** Vertical animation settings. */
  vertAnimSettings?: 'fixed';
  /** Appearance of the focus indicator. */
  hideFocusIndicator?: boolean;
  /** Image URI for the focus indicator. */
  indicatorImageUri?: string;
  /** Blend color for the focus indicator. */
  indicatorBlendColor?: string;
  /** Feedback offsets for the focus indicator. */
  feedbackOffsets?: [number, number, number, number];

  /** Overrides how the shared focus indicator transitions into this row or item. */
  transitionType?: CollectionViewFocusIndicatorTransitionType;

  focusedScale?: number;
}

/**
 * Interface for header settings in a collection view row.
 */
export interface ICollectionViewHeaderSettings {
  /** Appearance of the header ('none', 'onTop', 'underneath'). */
  headerAppearance?: 'none' | 'onTop' | 'underneath';
  /** Header class name. */
  headerClass?: string;
  /** Offset position of the header. */
  positionOffset?: [number, number];
  /** Height of the header. */
  height?: number;
  /** Offset for label position within header. */
  labelOffset?: [number, number];
  /** Font key for header label. */
  fontKey?: string;
  /** Text color for header label. */
  textColor?: string;
  /** Header background color. */
  backgroundColor?: string;
  /** Header background opacity. */
  backgroundOpacity?: number;
  /** Visibility of the header background. */
  backgroundVisible?: boolean;
  /** Component key for component-based headers (references headerComponents in style config). */
  headerComponent?: string;

  /** Opts a custom header supplementary into CollectionView-owned focus and selection. */
  isFocusable?: boolean;

  /** Controls whether the header controller receives scroll-position changes. */
  presentationUpdateMode?: CollectionViewSupplementaryPresentationUpdateMode;
}

/** Controls how often a supplementary controller receives presentation updates. */
export type CollectionViewSupplementaryPresentationUpdateMode = 'discrete' | 'continuous';

/** Identifies a supplementary view's role within a collection row. */
export type CollectionViewSupplementaryKind = 'header' | 'footer';

/**
 * Read-only row presentation state delivered to header and footer controllers.
 * Indexes are logical data indexes and therefore remain stable in RTL layouts.
 */
export interface ICollectionViewSupplementaryPresentationState {
  /** Index of the owning row. */
  rowIndex: number;
  /** Number of logical items in the row. */
  itemCount: number;
  /** Currently focused logical item index. */
  focusedIndex: number;
  /** Final logical target index for an in-flight focus movement. */
  targetIndex: number;
  /** Logical item currently being presented by a discrete focus movement. */
  presentationIndex: number;
  /** First logical item intersecting the horizontal viewport. */
  firstVisibleIndex: number;
  /** Last logical item intersecting the horizontal viewport. */
  lastVisibleIndex: number;
  /** Current row-local scroll position. */
  virtualPosition: number;
  /** Progress through the current item-to-item movement, from 0 to 1. */
  progress: number;
  /** Whether the row is currently animating between items. */
  isAnimating: boolean;
}

/**
 * Configuration for a row footer. Footers are passive supplementary content:
 * CollectionView owns their position, visibility, measurement, and lifecycle.
 */
export interface ICollectionViewFooterSettings {
  /** Appearance of the footer ('none', 'onTop', 'underneath'). */
  footerAppearance?: 'none' | 'onTop' | 'underneath';
  /** Fragment-backed footer controller class registered in app.config classMap. */
  footerClass?: string;
  /** Offset from the layout-owned footer position. */
  positionOffset?: [number, number];
  /** Height reserved for the footer within the row. */
  height?: number;
  /** Component key for the footer fragment. */
  footerComponent?: string;
  /** Controls whether the footer controller receives scroll-position changes. */
  presentationUpdateMode?: CollectionViewSupplementaryPresentationUpdateMode;
}

/**
 * Interface for row settings in a collection view.
 * Extends IStyleDictionary.
 */
export interface ICollectionViewRowSettings extends IStyleDictionary {
  /** Type of the row. */
  rowType?: string;
  /** Class name of the custom view to use, if any. */
  customViewType?: string;
  /** Height of the row. */
  height?: number;
  /** Offset for content within the row. */
  contentOffset?: [number, number];
  /** Space between items. */
  spacing?: number;
  /** Size of the cell. */
  cellSize?: [number, number];
  /** Position on screen for focused row. */
  screenPosition?: [number, number];
  /** Key for cell settings within the row. */
  cellSettingsKey?: string;
  /** Key for loading cell settings within the row. */
  loadingCellStyleKey?: string;
  /** Optional EPG channel fragment, bound to row data within the channel column and cell height. */
  channelSettingsKey?: string;
  /** Optional header settings. */
  headerSettings?: ICollectionViewHeaderSettings;
  /** Optional passive footer settings. */
  footerSettings?: ICollectionViewFooterSettings;
  /** Focus-specific styling options. */
  focusSettings?: ICollectionViewFocusSettings;
  /** Number of columns in the row. */
  numCols?: number;
  /** Whether the row is a section header. */
  sectionHeader?: boolean;
  /** The name of the section. */
  sectionName?: string;
  /** The name of the parent section. */
  parentSectionName?: string;
  /** The name of the tab group. */
  tabGroupName?: string;
  /** The name of the parent tab group. */
  parentTabGroupName?: string;
  /** Whether the row is a tab group selector. */
  tabGroupSelector?: boolean;
  /** The default selected tab. */
  defaultSelectedTab?: string;
  /** The clipping rectangle for the row. */
  /** DSL triggers that activate when this row/item is selected or focused. */
  selectTriggers?: TriggerEntry[];
  /** Whether this row supports dynamic width adjustments. */
  supportsDynamicWidth?: boolean;
  /** Whether cells in this row have variable widths (each cell can have its own width). Only applies to HorizontalRow. */
  isVariableWidth?: boolean;
  /** Clipping rectangle for the row. */
  clippingRect?: [number, number, number, number];
  /** Whether to apply selected styles to the row. */
  showSelectedStyles?: boolean;
  /** Whether to show the focus footprint for the row. */
  showFocusFootprint?: boolean;
  /** The focus strategy for the row. */
  focusStrategy?: CollectionViewRowFocusStrategy;
  /** The EPG start time in seconds. */
  epgStartTimeInSeconds?: roLongInteger;
  /** The width of the viewport for this row. */
  viewportWidth?: number;
  /** The width of the floating focus area for this row. */
  floatingFocusAreaWidth?: number;
  /** Whether to peek into the row. */
  canPeekInto?: boolean;
  /** The height to peek into the row. */
  peekAheadHeight?: number;
  /**
   * When true, each non-loading item in the row's `items` array may set its own `cellSettingsKey`, so cells within one
   * row can use different style keys from the pool. When false or omitted, the row-level {@link ICollectionViewRowSettings.cellSettingsKey}
   * applies to all non-loading cells.
   */
  useMixedCellStyleKeys?: boolean;

  /**
   * When true, items in the row may provide `focusSettings` overrides used only for the item currently producing focus
   * info. When false or omitted, the row-level {@link ICollectionViewRowSettings.focusSettings} applies to every cell.
   */
  useMixedFocusSettings?: boolean;

  /** Whether the row is focusable. */
  isFocusable?: boolean;

  /** Optional row override for the collection view's reading order. */
  readingDirection?: CollectionViewReadingDirection;
}

export interface ICollectionViewCellSettings extends IFragmentStyle {
  class?: string;
}

/**
 * Enum representing the type of collection view event.
 */
export enum CollectionEventType {
  ItemSelected = 'ItemSelected',
  ItemLongPressSelected = 'ItemLongPressSelected',
  ItemOptionsKeyPressed = 'ItemOptionsKeyPressed',
  ItemFocused = 'ItemFocused',
  ItemBlurred = 'ItemBlurred',
  RowFocused = 'RowFocused',
  RowBlurred = 'RowBlurred',
  ItemFocusing = 'ItemFocusing',
  ItemBlurring = 'ItemBlurring',
  RowFocusing = 'RowFocusing',
  RowBlurring = 'RowBlurring',
  RequestRowLoad = 'RequestRowLoad',
  RowLoadFailed = 'RowLoadFailed',
  LayoutSettled = 'LayoutSettled'
}

/**
 * Enum representing the direction of navigation in the collection view.
 */
export enum CollectionViewDirection {
  Forward = 'forward',
  Backward = 'backward',
  None = "none",
}

export interface ILoadingItem extends IIdentifiable {
  isLoadingItem: boolean;
}


/**
 * Interface for the RowCallbacksProvider.
 */
export interface IRowCallbacksProvider {
  /**
   * Registers a callback handler for a specific row callback type and name.
   * @param type - The type of the row callback event.
   * @param name - The name of the callback handler.
   * @param handler - The callback handler function.
   */
  registerRowCallback(type: RowCallbackType, name: string, handler: RowCallbackHandler): void;

  /**
   * Gets callbacks for a row data source.
   * Resolves callback names from the row's callbacks property to actual handler functions.
   * @param rowData - The data source row containing callbacks.
   * @returns The callbacks map or undefined if no callbacks are defined.
   */
  getCallbacksForRow(rowData: ICollectionViewDataSourceRow): IRowCallbackMap | undefined;
}

/**
 * Map of callback types to arrays of handler functions.
 */
export interface IRowCallbackMap {
  onMount?: RowCallbackHandler[];
  onContentReady?: RowCallbackHandler[];
  onVariableWidthContentReady?: VariableWidthRowCallbackHandler;
}

/**
 * Enum representing the type of row callback.
 */
export enum RowCallbackType {
  OnMount = 'onMount',
  OnContentReady = 'onContentReady',
  OnVariableWidthContentReady = 'onVariableWidthContentReady',
}

/**
 * Callback handler for row callbacks.
 * Similar to ViewFragmentCallbackHandler but accepts IBaseCollectionViewRow instead of ICollectionViewCell | IHosannaView.
 */
export type RowCallbackHandler = (
  row: IBaseCollectionViewRow,
  content: ICollectionViewDataSourceRow<any, IIdentifiable>,
) => void;


export type VariableWidthRowCallbackHandler = (
  row: IBaseCollectionViewRow,
  content: ICollectionViewDataSourceRow<any, IIdentifiable>,
) => {
  widths: number[];
  positions: number[];
};

export type RowCallbackEntry = string | AsyncFunctionPointer<RowCallbackHandler>;
export type VariableWidthRowCallbackEntry = string | AsyncFunctionPointer<VariableWidthRowCallbackHandler>;

export interface IRowCallbackNameMap {
  onMount?: RowCallbackEntry[];
  onContentReady?: RowCallbackEntry[];
  onVariableWidthContentReady?: VariableWidthRowCallbackEntry;
}

export enum VerticalFocusAnimationType {
  Fixed = 'fixed',
  Floating = 'floating',
  Hybrid = 'hybrid',
}
