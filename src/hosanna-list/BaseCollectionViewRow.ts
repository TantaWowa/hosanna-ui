import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IReusable, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { getUniqueViewId, IHosannaView } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseCollectionViewLayout, type CollectionRenderRow } from './BaseCollectionViewLayout';
import { ApplyChangesRenderEvent, CollectionEventType, CollectionViewDataSourceLoadingStrategy, CollectionViewDataSourceType, DataSourceItemState, CollectionViewDirection, CollectionViewReadingDirection, CollectionViewRowFocusStrategy, IBaseCollectionViewRow, ICollectionView, ICollectionViewCell, ICollectionViewDataSourceRow, ICollectionViewFocusManager, ICollectionViewFocusSettings, ICollectionViewFooterSettings, ICollectionViewHeaderSettings, IFocusInfo, IRowConfigurationData, RenderEvent, RenderEventReason, RowCallbackType, RowState, createFocusInfoForRowItem, RowFocusAnimationStrategy } from './CollectionViewAPI';
import { clamp } from './ListUtil';
import { HorizontalFixedFocusAnimationStrategy } from './focusStrategies/HorizontalFixedFocusAnimationStrategy';
import { IHorizontalFocusAnimationStrategy } from './focusStrategies/HorizontalBaseFocusAnimationStrategy';
import { HorizontalFloatingFocusAnimationStrategy } from './focusStrategies/HorizontalFloatingFocusAnimationStrategy';
import { HorizontalHybridFocusAnimationStrategy } from './focusStrategies/HorizontalHybridFocusAnimationStrategy';

/**
 * BaseCollectionViewRow manages a single row in a collection view, including its layout, focus, rendering, and scrolling.
 * Handles mounting, animation between items, focus management, and cell status updates.
 * Implements IReusable and IBaseCollectionViewRow interfaces.
 */
export class BaseCollectionViewRow<T extends BaseCollectionViewLayout> implements IReusable, IBaseCollectionViewRow {
  // Public Fields


  /** The current row state (e.g., None, Loading, Loaded, etc.). */
  rowState = RowState.None;

  /** Whether the row is focusable. */
  isFocusable = true;

  /** The view to receive focus, if any. */
  focusTarget?: IHosannaView<ViewState>

  /** Whether the row is visible. */
  isHidden = false;

  /** Whether the row is sticky. */
  isSticky = false;

  /** Whether remote data has been loaded for this row (derived from content.dataSourceState.itemState). */
  get hasLoadedRemoteData(): boolean {
    return this.content?.dataSourceState?.itemState === DataSourceItemState.Loaded;
  }

  /** Whether the row is a section header. */
  sectionHeader = false;
  /** The name of the section the row belongs to. */
  sectionName = '';
  /** The name of the parent section the row belongs to. */
  parentSectionName = '';
  /** The name of the tab group the row belongs to. */
  tabGroupName = '';
  /** The name of the parent tab group the row belongs to. */
  parentTabGroupName = '';
  /** Whether the row is a tab group selector. */
  tabGroupSelector = false;
  /** The name of the selected tab the row belongs to. */
  currentSelectedTab = '';
  /** The clipping rectangle for the row. */
  clippingRect: [number, number, number, number] = [-10000, -10000, 30000, 30000];

  /** The initial height of the row. */
  initialHeight: number | undefined = undefined;

  /** The calculated height of the row. */
  calculatedHeight = 0;

  /** The row's unique identifier. */
  id = '';

  /** Internal unique identifier for the row. */
  _hid: string = ''; //Internal hid

  // List Managed Fields


  /** Whether the row is currently on screen. */
  isOnScreen = false;

  /** The index of the row in the collection view. */
  index = 0;

  /** The content data for the row. */
  content!: ICollectionViewDataSourceRow;

  /** Reference to the parent collection view. */
  parent!: ICollectionView;

  /** The rendered list position of the row. */
  renderedListPosition = 0;

  /** The last rendered Y position of the row. */
  lastRenderedY = 0;

  /** The container group node for the row. */
  container!: ISGNGroup;

  /** The container group node for the overlays. */
  overlaysContainer!: ISGNGroup;

  /** Whether the row can receive focus. */
  canReceiveFocus: boolean = false;

  /** The width of the viewport for this row. */
  viewportWidth = 1920;

  /** Horizontal reading order resolved from the row override or parent collection view. */
  readingDirection = CollectionViewReadingDirection.LeftToRight;

  /** Cached direction conversion: 1 for LTR and -1 for RTL. */
  horizontalDirectionMultiplier: 1 | -1 = 1;

  /** The width of the floating focus area for this row. */
  floatingFocusAreaWidth = 1920;

  /** Whether the row can peek into the next item. */
  canPeekInto = false;

  /** The height of the peek ahead for the row. */
  peekAheadHeight = 0;

  /** The size of the cell. */
  cellSize: [number, number] = [640, 480];

  /** The padding of the cell. */
  cellPadding = 0;

  /** The number of columns in the row. */
  numCols = 1;

  /** The header height of the row. */
  headerHeight = 0;

  /** The footer height of the row. */
  footerHeight = 0;

  /** The content offset of the row. */
  xOffset = 0;

  /** Left edge where a focused cell may safely rest. Rendering may extend past it. */
  getFocusAreaLeft(): number {
    return Math.max(this.xOffset, this.parent?.getFocusAreaLeft?.() ?? this.xOffset);
  }

  /** Right edge where a focused cell may safely rest. Rendering may extend past it. */
  getFocusAreaRight(): number {
    return Math.min(
      this.floatingFocusAreaWidth,
      this.parent?.getFocusAreaRight?.() ?? this.floatingFocusAreaWidth
    );
  }

  /** The screen Y position of the row. */
  screenYPosition = 0;

  /** The header settings of the row. */
  headerSettings: ICollectionViewHeaderSettings = {};

  /** The footer settings of the row. */
  footerSettings: ICollectionViewFooterSettings = {};

  /** The focus settings of the row. */
  focusSettings: ICollectionViewFocusSettings = {};

  /** The style key for the loading cell. */
  loadingCellStyleKey = 'cells.default';

  /** The style key for the cell. */
  cellSettingsKey = 'cells.default';

  /**
   * When true, non-loading items may each specify `cellSettingsKey` so different cells in the same row use different
   * styles (instance-pool keys). When false, {@link BaseCollectionViewRow.cellSettingsKey} applies to every cell.
   */
  useMixedCellStyleKeys = false;

  /**
   * When true, non-loading items may each specify `focusSettings` so focused cells in the same row can override row-level
   * focus indicator behavior. When false, row focus settings are used directly.
   */
  useMixedFocusSettings = false;

  // Protected Fields

  /** The layout instance managing cell arrangement for this row. */
  layout!: T;

  // Scrolling Fields

  /** The scroll speed for animations. */
  speed = 150;
  /** The base animation duration for scrolling. */
  baseAnimationDuration = 200;
  /** The duration for fast scrolling animations. */
  fastScrollDuration = 100;
  /** Cached at mount so ordinary rows avoid per-frame callback work. */
  private shouldDispatchHighFidelityItemFocusEvents = false;
  /** The starting index for scrolling/animation. */
  startIndex = -1;
  /** The target index for scrolling/animation. */
  targetIndex = 0;

  //TODO this should be in separate state, so we can readily reuse these rows.
  //make setter for focusedIndex
  protected _focusedIndex = 0;
  //FIXME - this needs a mechanism to indicate it is in fact a getter/setter when referenced by interface
  focusedIndex = 0;
  /** The index of the selected item in the row. */
  selectedIndex = -1;
  /** Whether to apply selected styles to the row cells. */
  showSelectedStyles = false;
  /** Whether to show the focus footprint for the row. */
  showFocusFootprint = false;
  /** The focus strategy for the row. */
  focusStrategy: CollectionViewRowFocusStrategy = CollectionViewRowFocusStrategy.FocusOnPreviousItem;
  // get focusedIndex() {
  //   return this._focusedIndex;
  // }

  // set focusedIndex(value: number) {
  //   const prevIndex = this._focusedIndex; // Store the previous focused index
  //   this._focusedIndex = value;
  //   this.updateCellsViewStatus(prevIndex, value);
  // }

  direction = 0;
  /** The last virtual index used for scrolling. */
  protected lastVirtualIndex = 0;

  /** If fast, it will not use easing. */
  isFastScroll = false;

  /** The focus manager for this row. */
  focusManager!: ICollectionViewFocusManager;

  protected focusAnimationStrategy: IHorizontalFocusAnimationStrategy;

  /**
   * Constructs a new BaseCollectionViewRow and creates its layout.
   */
  constructor() {
    this._hid = `${getUniqueViewId()}`;
    this.createLayout();
    this.focusAnimationStrategy = new HorizontalFixedFocusAnimationStrategy(this, this.layout);
  }

  setFocusAnimationStrategy(focusAnimationStrategy: IHorizontalFocusAnimationStrategy): void {
    this.focusAnimationStrategy = focusAnimationStrategy;
  }

  getFocusAnimationStrategy(): IHorizontalFocusAnimationStrategy {
    return this.focusAnimationStrategy;
  }

  getHeight() {
    // This cast is needed because the numberOfItems is a getter in the BaseCollectionViewLayout class, so we need to access it as a property
    return this.isHidden || (this.layout as BaseCollectionViewLayout).numberOfItems === 0 ? 0 : this.calculatedHeight;
  }

  getFloatingFocusAreaHeight(itemIndex: number) {
    return this.getHeight();
  }

  /** Updates layout constants, such as height, based on content or layout properties. */
  updateLayoutConstants() {
    this.calculatedHeight = this.calculateRowHeight(this.content);
  }

  updateFocusAnimationStrategy(horizAnimSettings: RowFocusAnimationStrategy | undefined) {
    switch (horizAnimSettings) {
      case RowFocusAnimationStrategy.Floating:
        this.focusAnimationStrategy = new HorizontalFloatingFocusAnimationStrategy(this, this.layout);
        break;
      case RowFocusAnimationStrategy.Fixed:
        this.focusAnimationStrategy = new HorizontalFixedFocusAnimationStrategy(this, this.layout);
        break;
      case RowFocusAnimationStrategy.Hybrid:
        this.focusAnimationStrategy = new HorizontalHybridFocusAnimationStrategy(this, this.layout);
        break;
      default:
        this.focusAnimationStrategy = new HorizontalFixedFocusAnimationStrategy(this, this.layout);
    }
  }

  private determineNumberOfColumns(styleDefinedNumCols?: number): number {
    if (styleDefinedNumCols !== undefined && styleDefinedNumCols !== null) {
      // If the style defined number of columns is defined, use it, otherwise calculate the number of columns based on the floating focus area width
      return Math.max(1, styleDefinedNumCols);
    }

    if (this.cellSize[0] > 0) {
      // If the cell size is greater than 0, calculate the number of columns based on the floating focus area width
      const availableWidth = this.floatingFocusAreaWidth - this.xOffset;
      const cellWidth = this.cellSize[0];
      let approximateNumCols = Math.floor(availableWidth / (cellWidth + this.cellPadding));
      if (approximateNumCols * cellWidth + (approximateNumCols - 1) * this.cellPadding > availableWidth) {
        approximateNumCols = approximateNumCols - 1;
      }
      // Ensure the number of columns is at least 1
      return Math.max(1, approximateNumCols);
    }
    // If the cell size is 0, return 1
    return 1;
  }

  /**
   * Calculates the height of the row based on its content.
   * Uses the number of items and their individual heights.
   * @param content - The data source row content.
   * @returns The calculated row height.
   */
  protected calculateRowHeight(content: ICollectionViewDataSourceRow): number {
    // For the BaseRow we don't need to calculate the height, so we return the initial height if available, otherwise 0
    return this.initialHeight ?? 0;
  }

  /**
   * Configures the row with content data and updates its properties.
   * @param content - The row content data.
   */
  protected configure(content: ICollectionViewDataSourceRow) {
    this.index = content.index!;
    this.content = content;
    const contentSettings = content.settings ?? {};
    this.readingDirection = contentSettings.readingDirection ?? this.parent?.readingDirection ?? CollectionViewReadingDirection.LeftToRight;
    this.horizontalDirectionMultiplier = this.readingDirection === CollectionViewReadingDirection.RightToLeft ? -1 : 1;
    this.initialHeight = contentSettings.height; //
    this.sectionHeader = contentSettings.sectionHeader || false;
    this.sectionName = contentSettings.sectionName || '';
    this.parentSectionName = contentSettings.parentSectionName || '';
    this.tabGroupName = contentSettings.tabGroupName || '';
    this.parentTabGroupName = contentSettings.parentTabGroupName || '';
    this.tabGroupSelector = contentSettings.tabGroupSelector || false;
    this.currentSelectedTab = contentSettings.defaultSelectedTab || '';
    this.clippingRect = contentSettings.clippingRect || [-10000, -10000, 30000, 30000];
    this.showSelectedStyles = contentSettings.showSelectedStyles ?? false;
    this.showFocusFootprint = contentSettings.showFocusFootprint ?? false;
    this.canPeekInto = contentSettings.canPeekInto ?? this.canPeekInto;
    this.peekAheadHeight = contentSettings.peekAheadHeight ?? this.peekAheadHeight;
    this.cellSize = contentSettings.cellSize ?? this.cellSize;
    this.cellPadding = contentSettings.spacing ?? this.cellPadding;
    this.viewportWidth = contentSettings.viewportWidth ?? this.viewportWidth;
    this.floatingFocusAreaWidth = contentSettings.floatingFocusAreaWidth ?? this.floatingFocusAreaWidth;
    this.xOffset = contentSettings.contentOffset?.[0] ?? this.xOffset;
    this.numCols = this.determineNumberOfColumns(contentSettings.numCols);
    this.headerHeight = contentSettings.headerSettings?.height ?? this.headerHeight;
    this.footerHeight = contentSettings.footerSettings?.height ?? this.footerHeight;
    this.screenYPosition = contentSettings.screenPosition?.[1] ?? this.screenYPosition;
    this.headerSettings = contentSettings.headerSettings ?? this.headerSettings;
    this.footerSettings = contentSettings.footerSettings ?? this.footerSettings;
    this.focusSettings = contentSettings.focusSettings ?? this.focusSettings;
    this.loadingCellStyleKey = contentSettings.loadingCellStyleKey ?? this.loadingCellStyleKey;
    this.cellSettingsKey = contentSettings.cellSettingsKey ?? this.cellSettingsKey;
    this.useMixedCellStyleKeys = contentSettings.useMixedCellStyleKeys ?? this.useMixedCellStyleKeys;
    this.useMixedFocusSettings = contentSettings.useMixedFocusSettings ?? this.useMixedFocusSettings;

    this.focusStrategy = contentSettings.focusStrategy ?? CollectionViewRowFocusStrategy.FocusOnPreviousItem;
    this.isHidden = content.isHidden ?? false;
    this.isFocusable = contentSettings.isFocusable !== undefined ? contentSettings.isFocusable : this.isFocusable;

    this.updateFocusAnimationStrategy(contentSettings.focusSettings?.horizAnimSettings);
    this.updateLayoutConstants();
  }

  /**
   * Creates the layout instance for this row.
   * Must be overridden by subclasses to return a new layout instance.
   */
  protected createLayout() {
    throw new Error('You must override createLayout in your subclass and return a new instance of your layout class');
  }

  /*******************************************************************
   * Public Methods
   *******************************************************************/

  /**
   * Mounts the row into the collection view and assigns content and layout.
   * @param view - The parent collection view.
   * @param content - The row content data.
   */
  mount(view: ICollectionView, content: ICollectionViewDataSourceRow) {
    this.parent = view;
    this.baseAnimationDuration = view.baseAnimationDuration ?? this.baseAnimationDuration;
    this.fastScrollDuration = view.fastScrollDuration ?? this.fastScrollDuration;
    this.shouldDispatchHighFidelityItemFocusEvents =
      view.hasHighFidelityItemFocusHandlers?.() ?? false;
    this.container = view.container;
    this.overlaysContainer = view.overlaysContainer;
    this.configure(content);
    this.layout.assignRow(this);
    this.focusManager = view.getFocusManager();


    this.invokeRowCallbacks(RowCallbackType.OnMount, content);

    // Check if content is already ready (no dynamic loading needed)
    const hasDynamicDataSource = content.dataSourceConfig?.type === CollectionViewDataSourceType.Dynamic;
    const hasLegacyUrl = !!content.remoteItemsUrl;
    const needsRemoteLoading = hasDynamicDataSource || hasLegacyUrl;

    if (!needsRemoteLoading) {
      console.debug('BaseCollectionViewRow: content is already ready, calling onContentReady for row ', content.id);
      const dataSource = this.parent.getDataSource();
      if (dataSource) {
        dataSource.onContentReady(content, content.items, this.index);
      }
    } else if (hasDynamicDataSource && content.dataSourceConfig?.loadingStrategy === CollectionViewDataSourceLoadingStrategy.Eager) {
      console.debug('BaseCollectionViewRow: loading remote data for row ', content.id, ' because loadingStrategy is eager');
      this.loadRemoteData(content);
    }
  }

  getLogicalIndexForPhysicalIndex(index: number, itemCount: number): number {
    return this.horizontalDirectionMultiplier === 1 ? index : itemCount - 1 - index;
  }

  getPhysicalIndexForLogicalIndex(index: number, itemCount: number): number {
    return this.horizontalDirectionMultiplier === 1 ? index : itemCount - 1 - index;
  }

  getLogicalHorizontalDirection(direction: number): number {
    return direction * this.horizontalDirectionMultiplier;
  }

  getPhysicalHorizontalDirection(direction: number): number {
    return direction * this.horizontalDirectionMultiplier;
  }

  /**
   * Animates the row to the specified item index.
   * @param index - The target item index.
   */
  prepareForAnimationToItemIndex(index: number, fast: boolean) {
    console.debug('prepareForAnimationToItemIndex ', index);
    // trigger animation on our next render cycle

    //If we are already animating we need to include the time
    //FIXMETRANSPILER: transpiler did not know that this.layout: T which extneds BaseCollectionViewLayout, with get numberOfItems, is a getter
    index = clamp(index, 0, (this.layout as BaseCollectionViewLayout).numberOfItems - 1);
    this.isFastScroll = fast;
    this.startIndex = this.focusedIndex;
    this.targetIndex = index;
    this.timeToTargetItem = this.getTimeToTargetItem();

    const oldDirection = this.direction;
    this.direction = this.determineDirection(this.startIndex, this.targetIndex);
    if (this.isAnimating && this.direction === oldDirection) {
      console.debug('Longpress animation ending detected, continuing animation');
      const targetItemPosition = this.layout.getHorizontalVirtualPositionForIndex(this.targetIndex);
      const startItemPosition = this.layout.getHorizontalVirtualPositionForIndex(this.startIndex);
      if (targetItemPosition !== startItemPosition) {
        const timeSinceLastAnimation = this.currentTime % this.timeToNextItem; // this is a time since the last animation to nextItem started
        this.currentTime = timeSinceLastAnimation;
        this.timeToNextItem = this.timeToTargetItem;
      } else {
        this.currentTime = 0;
        this.timeToTargetItem = 0;
        this.timeToNextItem = 0;
      }
      // escalate to fast scroll for continuation
      this.isFastScroll = true;
      this.focusAnimationStrategy.prepareToFinishLongpressAnimation(index, fast);
    } else if (!this.isAnimating) {
      this.focusAnimationStrategy.prepareForAnimationToItemIndex(index, fast);
    }
  }


  /**
   * Jumps to the specified item index without animation.
   * @param index - The target item index.
   */
  jumpToItemIndex(index: number) {
    console.debug('jumpToItemIndex ', index);
    index = clamp(index, 0, Math.max(0, (this.layout as BaseCollectionViewLayout).numberOfItems - 1));
    if (index === this.focusedIndex) {
      console.debug('jumpToItemIndex: target item is already focused, no need to jump');
      return;
    }

    // For floating focus, if target item is already on screen, just update focus without scrolling
    if (!this.focusAnimationStrategy.needsToScrollToTargetItem(index)) {
      console.debug('jumpToItemIndex: Floating focus - target item already on screen, updating focus only');
      this.focusedIndex = index;
      this.startIndex = index;
      this.targetIndex = index;
      this.isAnimating = false;
      // Still need to update focus manager
      const focusInfo = this.getFocusInfo(index);
      this.focusManager.setNextFocusInfo(focusInfo);
      this.parent?.updateFocusedCellXPosition();
      return;
    }

    // Fixed focus or target item not on screen - perform full jump
    this.startIndex = this.focusedIndex;
    this.targetIndex = index;
    this.direction = this.determineDirection(this.startIndex, this.targetIndex);
    this.currentTime = 0;
    const layout = this.layout;
    layout.virtualPosition = this.focusAnimationStrategy.getVirtualPositionAtJumpTo(index);
    layout.calculateVisibleCells(layout.virtualPosition, this.lastRenderedY, true);
    const event = {
      position: this.lastRenderedY,
      virtualX: layout.virtualPosition,
    } as RenderEvent;
    layout.render(event);
    this.focusedIndex = this.targetIndex;
    this.startIndex = this.targetIndex;
    this.isAnimating = false;
    this.parent?.updateFocusedCellXPosition();
  }

  /**
   * Gets focus information for a given cell index.
   * @param index - The cell index (default: -1 for current focus).
   * @returns The focus info object.
   */
  getFocusInfo(index = -1): IFocusInfo {
    const numberOfItems = (this.layout as BaseCollectionViewLayout).numberOfItems;
    if (index === -1) {
      index = this.focusedIndex;
    } else if (index < 0) {
      index = 0;
    } else if (index > numberOfItems - 1) {
      index = numberOfItems - 1;
    }

    const targetXTranslation = this.focusAnimationStrategy.getTargetXTranslationForFocusInfo(index, this.xOffset);
    const collectionView = this.parent;
    const collectionViewVerticalFocusAnimationStrategy = collectionView.getVerticalFocusAnimationStrategy();
    const targetYTranslation = collectionViewVerticalFocusAnimationStrategy.getRowYPositionForItemIndex(this, index, collectionView.getCachedNextRowVirtualY()) + this.headerHeight;

    const cellSize: [number, number] = [this.getCellWidthForIndex(index), this.cellSize[1]];

    return createFocusInfoForRowItem(this, index, [targetXTranslation, targetYTranslation], cellSize);
  }

  /**
   * Gets the width for a specific cell index.
   * Delegates to the layout to support variable width cells.
   * @param index - The cell index.
   * @returns The cell width.
   */
  getCellWidthForIndex(index: number): number {
    return this.cellSize[0];
  }

  getCellHeightForIndex(index: number): number {
    return this.cellSize[1];
  }

  getPointerItemIndex(localX: number, localY: number, rowTop: number): number {
    const layout = this.layout as BaseCollectionViewLayout;
    if (layout.numberOfItems <= 0) return 0;
    const virtualXAtPoint = localX - this.xOffset + layout.virtualPosition;
    return clamp(this.layout.getCellIndexAtVirtualPosition(virtualXAtPoint), 0, layout.numberOfItems - 1);
  }

  canHandleHorizontalPointerScroll(): boolean {
    return false;
  }

  prepareForItemsChange(): void {
    // Rows with item-dependent metrics can override to update layout before height comparison.
  }

  /**
   * Returns the currently rendered cells from the layout.
   */
  getLayoutRenderedCells() {
    return this.layout.renderedCells;
  }

  /**
   * Called when the row enters the screen. Prepares layout and marks as visible.
   */
  onEnterScreen() {
    this.isOnScreen = true;
    this.layout.onEnterScreen();

    if (this.hasLoadedRemoteData) {
      return;
    }

    const hasDynamicDataSource =
      this.content.dataSourceConfig?.type === CollectionViewDataSourceType.Dynamic;
    const hasLegacyUrl = !!this.content.remoteItemsUrl;

    // Nothing to load
    if (!hasDynamicDataSource && !hasLegacyUrl) {
      return;
    }

    // For dynamic rows, respect explicit loadingStrategy; for legacy, default to Lazy
    const loadingStrategy = hasDynamicDataSource
      ? this.content.dataSourceConfig!.loadingStrategy
      : CollectionViewDataSourceLoadingStrategy.Lazy;

    if (!loadingStrategy || loadingStrategy === CollectionViewDataSourceLoadingStrategy.Lazy) {
      console.debug(
        'BaseCollectionViewRow: loading remote data for row ',
        this.content.id,
        ' because onEnterScreen'
      );
      this.loadRemoteData(this.content);
    }
  }

  /**
   * Called when the row exits the screen. Cleans up layout and marks as not visible.
   */
  onExitScreen() {
    const content: CollectionRenderRow['content'] = this.content;
    console.debug('onExitScreen', this.index, content.data?.title, 'state:', 'CI', this.focusedIndex);
    this.isOnScreen = false;
    this.layout.onExitScreen();
  }
  /**
   * Gets the rendered cell for a given item index.
   * @param itemIndex - The index of the item.
   * @returns The rendered cell, if any.
   */
  getCellForIndex(itemIndex: number): ICollectionViewCell | undefined {
    return this.layout.getRenderedCell(itemIndex);
  }

  /**
   * Updates the configuration of the row.
   * @param data - The new configuration data.
   */
  updateConfiguration(data: Partial<IRowConfigurationData>): void {
    console.debug('update row configuration for row:', this.id, 'data: ', data);
    for (const key in data) {
      if (key in this) {
        const typedKey = key as keyof IRowConfigurationData;
        (this as Record<keyof IRowConfigurationData, unknown>)[typedKey] = data[typedKey];
      }
    }
    if (data.readingDirection !== undefined) {
      this.horizontalDirectionMultiplier = this.readingDirection === CollectionViewReadingDirection.RightToLeft ? -1 : 1;
    }
    if (data.headerSettings !== undefined || data.footerSettings !== undefined) {
      // Rows can be configured before mount, while their layout has not yet been
      // assigned back to the row. assignRow() performs the initial configuration.
      if (this.layout.row !== undefined) {
        this.layout.configureSupplementaryViews();
      }
      this.updateLayoutConstants();
    }
  }

  /**
   * Gets the next item index when moving horizontally within row. Override this function
   * if your row has more than one item per sub-row, and you want to move to the next item when moving horizontally.
   * @param direction -1 for left, 1 for right
   * @returns The index of the next item.
   */
  getNextItemIndexWhenMovingHorizontallyWithinRow(direction: number): number {
    return this.layout.getTargetItemIndexInHorizontalDirection(direction, false);
  }

  /**
   * Gets the boundary item index when moving vertically. Override this function
   * if your row has more than one item per sub-row, and you want to move to the first or last item when moving vertically.
   * @param direction -1 for up, 1 for down
   * @returns
   */
  getBoundaryItemIndexWhenMovingVertically(direction: number): number {
    return this.getRowTargetItemIndexForVerticalSingleMove(direction);
  }

  get usesLeadingEdgeItemOnEntry(): boolean {
    return false;
  }

  resolveVerticalEntryItemIndex(defaultIndex: number): number {
    return defaultIndex;
  }

  /**
   * Gets the item index based on the focus strategy when moving vertically.
   * @param direction -1 for up, 1 for down
   * @returns The item index based on the focus strategy.
   */
  getRowTargetItemIndexForVerticalSingleMove(direction: number): number {
    return this.focusAnimationStrategy.getTargetItemIndexForVerticalSingleMove(direction);
  }

  /**
  * Gets the next item index based on the focus strategy when moving vertically.
  * @param direction -1 for up, 1 for down
  * @returns The next item index based on the focus strategy.
  */
  getItemIndexWhenEnteringRowVertically(direction: number): number {
    return this.getRowTargetItemIndexForVerticalSingleMove(direction);
  }
  /*******************************************************************
   * Rendering
   *******************************************************************/

  /**
   * Renders the row and its cells based on the render event.
   * Handles forced renders and animation between indexes.
   * @param event - The render event.
   */
  render(event: RenderEvent): void {
    const layout = this.layout;
    const virtualPosition = event.virtualX ?? layout.virtualPosition;
    if (event.reason === RenderEventReason.ApplyContentChanges) {
      if (layout.updateSupplementaryContent()) {
        (event as ApplyChangesRenderEvent).isLayoutRequiredAfterChange = true;
      }
      // console.debug('BCVR: rendering content changes');
      const hadItems = layout.renderedCells.length > 0;
      layout.calculateVisibleCells(virtualPosition, event.position ?? 0, false);
      layout.render(event);
      const hasItems = layout.renderedCells.length > 0;
      if (hadItems !== hasItems) {
        (event as ApplyChangesRenderEvent).isLayoutRequiredAfterChange = true;
      }
    } else {
      // console.debug('BCVR: rendering for reason ', event.reason, ' TI ', this.targetIndex, ' FI ', this.focusedIndex, ' SI ', this.startIndex);
      if (event.isForced) {
        // console.debug('BCVR: Forced render on', this.index);
        // console.info("Forcing render on", this.index, this.targetIndex);
        if (event.reason !== RenderEventReason.VerticalScroll || layout.shouldRecalculateVisibleCells(event.position ?? 0)) {
          // console.debug('BCVR: Calculating visible cells for reason ', event.reason, ' position ', event.position ?? 0);
          const useBufferCells = event.reason !== RenderEventReason.VerticalScroll;
          layout.calculateVisibleCells(virtualPosition, event.position ?? 0, useBufferCells);
        }
        layout.render(event);
      } else if (this.targetIndex !== this.focusedIndex) {
        console.debug("BCVR: renderItemIndexChange detected TI ", this.targetIndex, "FI ", this.focusedIndex, ' SI ', this.startIndex);
        if (!this.isAnimating) {
          this.configureForNextItem(event);
        } else {
          this.animateBetweenIndexesUsingTime(event);
        }
      }
    }
    if (layout.hasSupplementaryPresentationControllers) {
      layout.updateSupplementaryPresentation();
    }
  }

  // Animation and focus tracking fields

  /** Time to reach the target item during animation. */
  timeToTargetItem = 0;
  /** Time to reach the next item during animation. */
  timeToNextItem = 0;
  /** Current animation time. */
  protected currentTime = 0;
  /** Whether the next item is on screen. */
  isNextItemAtTargetPosition = false;
  /** Whether the row is currently animating. */
  isAnimating = false;
  /** The next item index for focus movement. */
  nextItemIndex = 0;
  /** The last focused virtual position. */
  protected lastFocusedVirtualPosition = 0;
  /** The next virtual position for focus movement. */
  protected nextVirtualPosition = 0;
  /** The distance to travel during animation. */
  protected distanceToTravel = 0;

  /** One-shot guards for item focus event emissions during a single item animation */
  private _didEmitItemBlurForAnimation = false;
  private _didEmitItemFocusForAnimation = false;

  /**
   * Configures animation and focus tracking for the next item.
   * @param event - The render event.
   */
  protected configureForNextItem(event: RenderEvent) {
    this.currentTime = 0;
    if (this.targetIndex === this.startIndex || this.targetIndex < 0) {
      this.timeToNextItem = 0;
      this.timeToTargetItem = 0;
      this.isAnimating = false;
      this.isNextItemAtTargetPosition = false;
      return;
    }


    if (!this.isAnimating) {

      this.direction = this.determineDirection(this.startIndex, this.targetIndex);
      this.isAnimating = true;
      // Calculate buffer cells for smooth horizontal animation
      this.layout.calculateVisibleCells(this.layout.virtualPosition, this.lastRenderedY, true);
    }
    // Default invalid indexes to -1 (illegal index sentinel)
    // focusedIndex and direction are always numbers, but if somehow invalid, default to -1
    const calculatedNextIndex = this.focusedIndex + this.direction;
    this.nextItemIndex = calculatedNextIndex != null ? Math.floor(calculatedNextIndex) : -1;

    this.focusAnimationStrategy.configureForNextItem(event, this.nextItemIndex);

    this.timeToNextItem = this.getTimeToNextItem();

    this.isNextItemAtTargetPosition = this.focusAnimationStrategy.isNextItemAtTargetPosition(this.nextItemIndex);


    const nextFocusInfo = this.getFocusInfo(this.nextItemIndex);
    const targetTranslation = nextFocusInfo.targetTranslation;
    if (targetTranslation !== undefined && event.position !== undefined) {
      targetTranslation[1] = event.position + this.headerHeight;
    }
    this.focusManager.setNextFocusInfo(nextFocusInfo);
  }

  /*******************************************************************
   * Scrolling
   *******************************************************************/

  /**
   * Animates between indexes using time-based interpolation.
   * @param event - The render event.
   */
  animateBetweenIndexesUsingTime(event: RenderEvent) {
    if (this.targetIndex === this.startIndex || this.targetIndex < 0) {
      // No need to animate if indices are the same
      // console.info(" BAILING at index", this.targetIndex);
      return;
    }

    const layout = this.layout as BaseCollectionViewLayout;
    this.currentTime += event.delta;
    let percentToNextItem = 1.0;
    if (this.timeToNextItem > 0 && isFinite(this.timeToNextItem)) {
      percentToNextItem = clamp(this.currentTime / this.timeToNextItem, 0, 1.0);
    }

    const virtualPosition = this.focusAnimationStrategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(percentToNextItem);

    // A full-viewport row may need a negative offset so its leading or trailing logical
    // cell can rest at the interaction-safe edge. RTL rows travel toward negative X as
    // their logical index increases, so their valid minimum is the final item's
    // right-anchored position rather than the LTR safe-left inset.
    const itemCount = layout.numberOfItems;
    const minimumIndex = this.horizontalDirectionMultiplier === -1 && itemCount > 0
      ? itemCount - 1
      : 0;
    const minimumTargetX = this.horizontalDirectionMultiplier === -1 && itemCount > 0
      ? this.getFocusAreaRight() - this.getCellWidthForIndex(minimumIndex)
      : this.getFocusAreaLeft();
    const minVirtualPosition = itemCount > 0
      ? layout.getHorizontalVirtualPositionForIndex(minimumIndex) + this.xOffset - minimumTargetX
      : this.xOffset - this.getFocusAreaLeft();
    layout.virtualPosition = Math.max(virtualPosition, minVirtualPosition);
    // Focus handlers can synchronously append a page and move the RTL origin.
    // Publish the final offset so this frame cannot undo that adjustment.
    this.updateFocusTracker(percentToNextItem);
    event.virtualX = layout.virtualPosition;

    if (percentToNextItem === 1) {
      layout.calculateVisibleCells(layout.virtualPosition, this.lastRenderedY, true);

      if (!this.isNextItemAtTargetPosition) {
        layout.render(event);
      }

      this.configureForNextItem(event);

      if (this.targetIndex === this.focusedIndex) {
        this.startIndex = this.targetIndex;
        this.isAnimating = false;
        this.parent?.updateFocusedCellXPosition();
      }
      return;
    }

    if (!this.isNextItemAtTargetPosition) {
      layout.render(event);
    }
  }

  /**
   * Gets the time required to move to the next item.
   * @returns The time in milliseconds.
   */
  getTimeToNextItem() {
    const baseTime = this.isFastScroll ? this.fastScrollDuration : this.baseAnimationDuration;
    console.debug('getTimeToNextItem - baseTime', baseTime);
    return baseTime;
  }


  /**
   * Gets the total time required to move to the target item.
   * @returns The time in milliseconds.
   */
  getTimeToTargetItem() {
    if (this.targetIndex === this.startIndex || this.targetIndex < 0) {
      return 0;
    }
    return this.getTimeToNextItem() * Math.abs(this.startIndex - this.targetIndex);
  }

  /*******************************************************************
   * Focus Management
   *******************************************************************/

  /**
   * Updates the focus tracker and focus manager as the animation progresses.
   * @param percentToNextItem - The percent completion to the next item.
   */
  protected updateFocusTracker(percentToNextItem: number) {
    const outgoingItemIndex = this.focusedIndex;
    // The next line of code updates the focus indicator poster's appearance based on the progress between items
    // AND sets the CollectionView's focusedIndices and current row focusedIndex to the correct value
    this.focusManager.renderWhileMovingBetweenItems(percentToNextItem);

    if (
      this.shouldDispatchHighFidelityItemFocusEvents &&
      percentToNextItem > 0 &&
      outgoingItemIndex >= 0 &&
      this.nextItemIndex >= 0 &&
      outgoingItemIndex !== this.nextItemIndex
    ) {
      const direction = this.nextItemIndex > outgoingItemIndex
        ? CollectionViewDirection.Forward
        : CollectionViewDirection.Backward;
      this.parent.dispatchItemFocusProgressEvent?.(
        CollectionEventType.ItemBlurring,
        this.index,
        outgoingItemIndex,
        percentToNextItem,
        direction
      );
      this.parent.dispatchItemFocusProgressEvent?.(
        CollectionEventType.ItemFocusing,
        this.index,
        this.nextItemIndex,
        percentToNextItem,
        direction
      );
    }

    // Only emit two discrete events for intra-row moves: ItemBlurred at start, ItemFocused at completion
    // Valid for the case of long presses that move between items in the same row (e.g.itemBlurred/itemFocused will not be emitted for each frame of the animation)
    if (!this._didEmitItemBlurForAnimation && percentToNextItem > 0) {
      this.parent.dispatchItemFocusEvent?.(
        CollectionEventType.ItemBlurred,
        this.index,
        this.startIndex,
        1,
        CollectionViewDirection.None
      );
      //itemBlurred was emitted for this animation so we can emmit itemFocused later
      this._didEmitItemBlurForAnimation = true;
      this._didEmitItemFocusForAnimation = false;
    }

    if (percentToNextItem >= 1 && !this._didEmitItemFocusForAnimation && this.nextItemIndex === this.targetIndex) {
      this.updateFocusTrackingFields();
      this.focusManager.setNextFocusInfo(this.getFocusInfo(this.nextItemIndex));
      this.parent.dispatchItemFocusEvent?.(
        CollectionEventType.ItemFocused,
        this.index,
        this.focusedIndex,
        1,
        CollectionViewDirection.None
      );
      //itemFocused was emitted for this animation so we can not emmit it again until next animation
      this._didEmitItemFocusForAnimation = true;
      this._didEmitItemBlurForAnimation = false;
    }
  }

  protected determineDirection(startIndex: number, targetIndex: number): number {
    if (startIndex > targetIndex) {
      return -1;
    } else {
      return 1;
    }
  }

  /**
   * Updates internal fields for focus tracking after reaching a new item.
   */
  private updateFocusTrackingFields() {
    console.debug('Update Focus Tracking Fields');
    this.lastFocusedVirtualPosition = this.layout.virtualPosition;
    this.nextVirtualPosition = this.layout.getHorizontalVirtualPositionForIndex(this.nextItemIndex);
    this.distanceToTravel = Math.abs(this.nextVirtualPosition - this.lastFocusedVirtualPosition);
  }

  /**
   * Gets the percent completion of focus movement between items.
   * @returns The focus percent (0 to 1).
   */
  getFocusPercent() {
    if (this.distanceToTravel === 0 || this.nextVirtualPosition === -1 || this.lastFocusedVirtualPosition === -1) {
      // console.info(" BAIL GET PERCENT ", this.distanceToTravel, this.nextVirtualPosition, this.lastFocusedVirtualPosition);
      //TODO not sure if this shoudl return 0
      return 1;
    }

    const virtualPosition = this.layout.virtualPosition;

    // Calculate the remaining distance to travel based on current scroll position
    let remainingDistanceToTravel = 0;
    if (this.direction > 0) {
      // Scrolling down/right
      remainingDistanceToTravel = this.nextVirtualPosition - virtualPosition;
    } else if (this.direction < 0) {
      // Scrolling up/left
      remainingDistanceToTravel = virtualPosition - this.nextVirtualPosition;
    }

    let focusPercent = 1.0 - remainingDistanceToTravel / this.distanceToTravel;
    focusPercent = clamp(focusPercent, 0, 1.0);
    // console.info("ROW FOCUS  PERCENT", focusPercent);
    return focusPercent;
  }

  /**
   * Updates the view status of cells when focus changes.
   * @param prevIndex - The previously focused index.
   * @param newIndex - The newly focused index.
   */
  updateCellsViewStatus(prevIndex: number, newIndex: number): void {
    // Reset the previously focused cell
    if (prevIndex !== -1 && prevIndex !== newIndex) {
      const prevCell = this.getCellForIndex(prevIndex);
      if (prevCell) {
        prevCell.applyViewStatus(ViewStatus.Normal);
      }
    }
    // Focus the new cell
    if (newIndex !== -1) {
      const newCell = this.getCellForIndex(newIndex);
      if (newCell) {
        newCell.applyViewStatus(ViewStatus.Focused);
      }
    }
  }

  /*******************************************************************
   * IReusable Implementation
   *******************************************************************/

  /**
   * Called before the row is released back to the pool.
   * Cleans up layout and clears upward and helper back-references without allocating fresh helpers.
   */
  onWillRelease() {
    this.layout.onWillRelease();
    this.shouldDispatchHighFidelityItemFocusEvents = false;
    this.content = undefined as unknown as ICollectionViewDataSourceRow;
    this.parent = undefined as unknown as ICollectionView;
    this.container = undefined as unknown as ISGNGroup;
    this.overlaysContainer = undefined as unknown as ISGNGroup;
    this.focusManager = undefined as unknown as ICollectionViewFocusManager;
    this.headerSettings = undefined as unknown as ICollectionViewHeaderSettings;
    this.footerSettings = undefined as unknown as ICollectionViewFooterSettings;
    this.focusSettings = undefined as unknown as ICollectionViewFocusSettings;
    this.focusTarget = undefined;
    this.renderedListPosition = 0;
    this.focusAnimationStrategy = undefined as unknown as IHorizontalFocusAnimationStrategy;
  }

  /**
   * Called before the row is reused from the pool.
   * Resets layout state, animation state, and layout-related properties so
   * reused rows do not retain stale values from their previous content.
   * configure() uses ?? this.oldValue for many properties; resetting these
   * ensures we use class defaults when content.settings omits them.
   */
  onWillReuse(): void {
    this.layout.onWillReuse();
    this.shouldDispatchHighFidelityItemFocusEvents = false;
    this.isSticky = false;
    this.isAnimating = false;
    this.focusedIndex = 0;
    this.startIndex = -1;
    this.targetIndex = 0;
    this.currentTime = 0;
    this.timeToNextItem = 0;
    this.timeToTargetItem = 0;
    this.direction = 0;
    this.isFastScroll = false;
    this.viewportWidth = 1920;
    this.floatingFocusAreaWidth = 1920;
    this.readingDirection = CollectionViewReadingDirection.LeftToRight;
    this.horizontalDirectionMultiplier = 1;
    this.cellSize = [640, 480];
    this.cellPadding = 0;
    this.xOffset = 0;
    this.headerHeight = 0;
    this.footerHeight = 0;
    this.screenYPosition = 0;
    this.headerSettings = {};
    this.footerSettings = {};
    this.focusSettings = {};
    this.useMixedCellStyleKeys = false;
    this.useMixedFocusSettings = false;
    this.isFocusable = true;
    this.focusAnimationStrategy = new HorizontalFixedFocusAnimationStrategy(this, this.layout);
  }

  /**
 * Ease-in-out cubic function.
 * Starts slow, speeds up in the middle, and slows at the end.
 * @param t - Current time (0..duration)
 * @param b - Start value
 * @param c - Change in value
 * @param d - Duration
 */
  protected easeInOutCubic(t: number, b: number, c: number, d: number): number {
    t /= d / 2;
    if (t < 1) return (c / 2) * t * t * t + b;
    t -= 2;
    return (c / 2) * (t * t * t + 2) + b;
  }

  //FIXME: move this to another place
  /**
   * Loads remote data for this row based on its datasource configuration.
   * Uses DataSourceRowLoadingManager to handle the loading.
   * @param content - The row content with datasource configuration.
   */
  protected loadRemoteData(
    content: ICollectionViewDataSourceRow,
  ): void {
    // Prevent duplicate loads (use data source row state)
    if (content.dataSourceState?.itemState === DataSourceItemState.Loaded) {
      return;
    }

    const hasDynamicDataSource =
      content.dataSourceConfig?.type === CollectionViewDataSourceType.Dynamic;
    const hasLegacyUrl = !!content.remoteItemsUrl;

    // If we have neither a dynamic datasource nor a legacy URL, bail out
    if (!hasDynamicDataSource && !hasLegacyUrl) {
      return;
    }

    // Check if URL is available (either from datasource or old remoteItemsUrl for backward compat)
    const url =
      (hasDynamicDataSource ? content.dataSourceConfig?.url : undefined) ||
      content.remoteItemsUrl;

    if (!url) {
      console.warn(`Row ${content.id} has dynamic datasource but no URL specified`);
      return;
    }

    const dataSource = this.parent!.getDataSource()!;

    this.parent?.dispatchRequestRowLoadEvent(
      dataSource,
      content,
      this.index,
    );
  }

  /**
   * Invokes callbacks for the row based on its style key.
   * Supports 'onMount' and 'onContentReady' callbacks for rows.
   * @param callbackType - The type of callback to invoke.
   * @param content - The row content data.
   */
  public invokeRowCallbacks(callbackType: RowCallbackType, content: ICollectionViewDataSourceRow) {
    // Get callbacks for this row from RowCallbacksProvider
    const callbacks = this.parent?.rowCallbacksProvider?.getCallbacksForRow(content);
    if (!callbacks) {
      console.debug(`Row ${content.id} has no callbacks defined`);
      return;
    }

    // Get the callbacks for the specified type
    const handlers = callbacks[callbackType];
    if (!handlers || !Array.isArray(handlers) || handlers.length === 0) {
      console.debug(`Row ${content.id} has no ${callbackType} callbacks defined`);
      return;
    }

    console.debug(`Invoking ${callbackType} callbacks for row ${content.id}`);

    // Invoke each callback handler
    for (const handler of handlers) {
      handler(this, content);
    }
  }
}
