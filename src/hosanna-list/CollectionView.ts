// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewViewStruct, CollectionView } from '@hs-generated/hosanna-list/CollectionView-generated-struct';

import { Key, type Direction as NavigationDirection, type IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';

export { CollectionViewViewStruct, CollectionView }
import { KeyState } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { IFocusable, INextFocusResolutionEvent, HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { HsInputEventType } from '@hs-src/hosanna-ui/lib/input/input-api';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { CollectionViewCellFactory, ICollectionView, RenderEvent, RenderEventReason, ApplyChangesRenderEvent, ICollectionViewDataSourceRow, IDataSourceChange, ICollectionViewFocusManager, CollectionEventType, CollectionViewDirection, CollectionViewReadingDirection, CollectionViewSupplementaryKind, IBaseCollectionViewRow, IFocusInfo, DataSourceChangeType, ICollectionViewFocusIndicatorAppearance, ICollectionViewCell, IRowCallbacksProvider, IRowConfigurationData, RowCallbackType, VerticalFocusAnimationType, CollectionViewItemBounds, CollectionViewVisibleItem, CollectionViewSettledVisibilityOptions, CollectionViewVisibleRow, CollectionViewScrollInsets, CollectionViewSafeAreaBehavior, CollectionViewFocusIndicatorTransitionType } from './CollectionViewAPI';

import { CollectionViewFocusManager } from './CollectionViewFocusManager';
import { CollectionViewInteractions, CollectionViewInteractionType, type ICollectionInteraction } from './CollectionViewInteractions';
import { clamp } from './ListUtil';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ITickable, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { scrollJankDuration, scrollJankLog, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { getUniqueViewId, IHosannaView, NextViewFocus, ViewEvent, ViewEventHandler, ViewState, FocusChildChangeEvent } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { Direction, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { CollectionViewEventDispatcher } from './CollectionViewEventDispatcher';
import { CollectionViewFocusEventStateManager } from './CollectionViewFocusEventStateManager';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { DynamicCell } from './DynamicCell';
import { DSLTriggerType, ICollectionViewDSLManager } from './CollectionViewDSLManagerAPI';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { HorizontalRow } from './HorizontalRow';
import { INotificationClient, toggleNotificationSubscription } from '@hs-src/hosanna-ui/lib/notification-api';
import { IVerticalFocusAnimationStrategy } from './focusStrategies/VerticalBaseFocusAnimationStrategy';
import { VerticalFixedFocusAnimationStrategy } from './focusStrategies/VerticalFixedFocusAnimationStrategy';
import { VerticalHybridFocusAnimationStrategy } from './focusStrategies/VerticalHybridFocusAnimationStrategy';
import { VerticalFloatingFocusAnimationStrategy } from './focusStrategies/VerticalFloatingFocusAnimationStrategy';
import { findNode } from '@hs-src/hosanna-ui/views/lib/utils';


/**
 * CollectionViewEvent extends ViewEvent for collection view-specific events.
 */
export interface CollectionViewEvent extends ViewEvent<CollectionViewView> {
  /** The type of collection event. */
  type: CollectionEventType;
  /** The row index involved in the event. */
  rowIndex: number;
  /** The item index involved in the event, if any. */
  itemIndex?: number;
  /** The percent completion for the event, if applicable. */
  percent?: number;
  /** The direction of the event, if applicable. */
  direction?: CollectionViewDirection;
  /** The datasource associated with the event (for rowLoadFailed events). */
  dataSource?: CollectionViewDataSource;
  /** The row associated with the event (for rowLoadFailed events). */
  row?: ICollectionViewDataSourceRow;
}

export interface CollectionViewLayoutSettledEvent extends ViewEvent<CollectionViewView> {
  type: CollectionEventType.LayoutSettled;
  firstVisibleRow: number;
  lastVisibleRow: number;
  reason?: string;
}

export interface CollectionViewSupplementarySelectionEvent extends ViewEvent<CollectionViewView> {
  type: 'supplementarySelected';
  kind: CollectionViewSupplementaryKind;
  rowIndex: number;
}

export type CollectionViewPointerAxis = 'horizontal' | 'vertical';
export type CollectionViewPointerNavigationSource = 'mouseWheel' | 'trackpad';
/**
 */
export type CollectionViewScrollExtentStrategy = 'hard-stop' | 'overscroll';
export type CollectionViewPointerFocusIndicatorMode = 'committedFocus' | 'hover' | 'press' | 'hidden';

type RowItemBatch = { count: number; firstShift?: number; removed?: boolean; prepared?: boolean };

type TabSelectionManager = ICollectionViewDSLManager & { selectedRowsByTabGroup?: Map<string, string> };
type CollectionParent = IHosannaView<ViewState> & { getChildIndex?(child: IHosannaView<ViewState>): number };

const COLLECTION_VIEW_RENDERER_HOLDER_ID = '__hosannaCollectionViewRendererHolder';

export interface CollectionViewPointerPoint {
  x: number;
  y: number;
}

export interface CollectionViewPointerScrollDelta {
  deltaX: number;
  deltaY: number;
  totalDeltaX: number;
  totalDeltaY: number;
  axis?: CollectionViewPointerAxis;
  extentStrategy?: CollectionViewScrollExtentStrategy;
}

export interface CollectionViewPointerTarget {
  rowIndex: number;
  itemIndex: number;
  canHandleHorizontalWheel: boolean;
  supplementaryKind?: CollectionViewSupplementaryKind;
}

export interface CollectionViewPointerRowTarget {
  rowIndex: number;
  itemIndex: number;
  canHandleHorizontalScroll: boolean;
}

export interface CollectionViewPointerScrollSessionInfo {
  point: CollectionViewPointerPoint;
  localPoint: CollectionViewPointerPoint;
  pointerRowTarget?: CollectionViewPointerRowTarget;
  fallback: 'pointerRowTarget' | 'nearestPointerRow' | 'pointerIndicator' | 'focusedIndices';
  startRowIndex: number;
  startItemIndex: number;
  startRowVirtualX: number;
  canHandleHorizontalScroll: boolean;
  virtualY: number;
  minScrollOffset: number;
  maxScrollOffset: number;
  rowTop?: number;
  rowBottom?: number;
}

export interface CollectionViewPointerFocusOptions {
  mode?: CollectionViewPointerFocusIndicatorMode;
  commit?: boolean;
}

interface CollectionViewHorizontalScrollMetrics {
  currentOffset: number;
  minScrollOffset: number;
  maxScrollOffset: number;
}

/**
 * State interface for CollectionViewView.
 */
export interface CollectionViewState extends ViewState {
  /** The data source for the collection view. */
  dataSource?: CollectionViewDataSource;
  cellFactory?: CollectionViewCellFactory;
  /** Handler for row focus events. */
  onRowFocus?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for item focus events. */
  onItemFocus?: ViewEventHandler<CollectionViewEvent>;
  /** Opt-in, per-frame handler for an item gaining focus during horizontal motion. */
  onItemFocusing?: ViewEventHandler<CollectionViewEvent>;
  /** Opt-in, per-frame handler for an item losing focus during horizontal motion. */
  onItemBlurring?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for settled layout events. */
  onLayoutSettled?: ViewEventHandler<CollectionViewLayoutSettledEvent>;
  /** Handler for item selected events. */
  onItemSelected?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for selected row supplementaries. */
  onSupplementarySelected?: ViewEventHandler<CollectionViewSupplementarySelectionEvent>;
  /** Handler for item long press selected events. */
  onItemLongPressSelected?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for item options key pressed events. */
  onOptionsKeyPressed?: ViewEventHandler<CollectionViewEvent>;
  /** Spacing between rows in the collection view. */
  rowSpacing?: number;
  /** Default horizontal reading order inherited by rows. */
  readingDirection?: CollectionViewReadingDirection;
  /** The appearance of the focus indicator. */
  focusIndicatorAppearance?: ICollectionViewFocusIndicatorAppearance;
  /** Default transition used by the shared focus indicator. */
  focusIndicatorTransitionType?: CollectionViewFocusIndicatorTransitionType;
  /** The type of vertical focus animation. */
  verticalFocusAnimationType?: VerticalFocusAnimationType
  /** The height of the floating focus area. */
  floatingFocusAreaHeight?: number;
  /** Additional vertical scroll extent around collection content. */
  scrollInsets?: CollectionViewScrollInsets;
  /** Opt-in edge-to-edge drawing with interaction-safe focus/rest positions. */
  safeAreaBehavior?: CollectionViewSafeAreaBehavior;
  /** The vertical viewport height used by virtualization and pointer/wheel scroll bounds. */
  viewportHeight?: number;
  /** Horizontal viewport width used by edge-to-edge focus boundaries. */
  viewportWidth?: number;
  /**
   * When true, a pointer focus commit restores the focused
   * item to its authored focus-rest position. Defaults to false so ordinary
   * touch scrolling retains its free-scroll pixel offset.
   */
  pointerScrollSnapToFocus?: boolean;
  /** Delay in milliseconds before the layout-settled callback fires. */
  layoutSettledDelayMs?: number;
  /** Minimum visible area ratio required for settled layout entries. */
  layoutSettledVisibilityThreshold?: number;
  /** Duration for ordinary vertical and horizontal focus moves. */
  baseAnimationDuration?: number;
  /** Duration for accelerated vertical and horizontal focus moves. */
  fastScrollDuration?: number;
}

/**
 * CollectionViewView is the main Hosanna collection view implementation.
 * Handles row and item rendering, focus management, data source changes, and input events.
 * It is highly optimized for performance and supports virtualized rendering.
 * It is designed to handle large data sets efficiently and can handle different sets of
 * cards, rows and is very flexible in terms of layout and rendering.
 **/
@view('CollectionView')
export class CollectionViewView extends BaseView<CollectionViewState, ISGNGroup> implements ICollectionView, ITickable {

  protected override defaultStyleKey = 'collectionViews.default';

  /*******************************************************************
   * Public Fields
   *******************************************************************/

  /** The data source for the collection view. */
  @state dataSource?: CollectionViewDataSource;
  @state cellFactory?: CollectionViewCellFactory;
  @state focusIndicatorTranslation?: [number, number] = [251, 51];
  /** Handler for row focus events. */
  @state onRowFocus?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for item focus events. */
  @state onItemFocus?: ViewEventHandler<CollectionViewEvent>;
  /** Opt-in, per-frame handler for an item gaining focus during horizontal motion. */
  @state onItemFocusing?: ViewEventHandler<CollectionViewEvent>;
  /** Opt-in, per-frame handler for an item losing focus during horizontal motion. */
  @state onItemBlurring?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for settled layout events. */
  @state onLayoutSettled?: ViewEventHandler<CollectionViewLayoutSettledEvent>;
  /** Handler for item selected events. */
  @state onItemSelected?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for selected row supplementaries. */
  @state onSupplementarySelected?: ViewEventHandler<CollectionViewSupplementarySelectionEvent>;
  /** Handler for item long press selected events. */
  @state onItemLongPressSelected?: ViewEventHandler<CollectionViewEvent>;
  /** Handler for item options key pressed events. */
  @state onOptionsKeyPressed?: ViewEventHandler<CollectionViewEvent>;
  /** Spacing between rows in the collection view. */
  @state rowSpacing = 21;
  /** Default horizontal reading order inherited by rows. */
  @state readingDirection = CollectionViewReadingDirection.LeftToRight;
  /** Last direction propagated to mounted rows; avoids relayout for unrelated state updates. */
  private appliedReadingDirection = CollectionViewReadingDirection.LeftToRight;
  /** The height of the floating focus area. */
  @state floatingFocusAreaHeight = 1080;
  /** Additional vertical scroll extent around collection content. */
  @state scrollInsets: CollectionViewScrollInsets = { top: 0, bottom: 0 };
  /** Native interaction-safe behavior for a collection that fills the viewport. */
  @state safeAreaBehavior = CollectionViewSafeAreaBehavior.None;
  /** The type of vertical focus animation. */
  @state verticalFocusAnimationType: VerticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
  /** The height of the viewport. */
  @state viewportHeight = 1080;
  /** The width of the viewport. */
  @state viewportWidth = 1920;
  /**
   * When true, renderVisibleRows() skips rows whose current on-screen position is fully outside
   * the viewport. Rows warmed up below the fold (see the virtualY<=0 warmup in
   * calculateFirstVisibleRowForVirtualY) are still configured via onEnterScreen, but are not
   * re-rendered every frame — they render when they actually scroll into view. Enabled for the EPG,
   * whose timeline (horizontal) scroll calls refreshVisibleRows every frame and would otherwise
   * re-render ~2x the on-screen rows. Left off elsewhere to preserve existing behavior.
   */
  protected renderOnlyOnscreenRows = false;
  /** Opt-in page-style landing for pointer scroll focus commits. */
  @state pointerScrollSnapToFocus = false;
  @state layoutSettledDelayMs = 200;
  @state layoutSettledVisibilityThreshold = 0.5;
  /** The appearance of the focus indicator. */
  @state focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance = ICollectionViewFocusIndicatorAppearance.OnTop;
  /** Default transition used when the focused row/item does not override it. */
  @state focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Continuous;
  pointerFocusIndicatorMode: CollectionViewPointerFocusIndicatorMode = 'committedFocus';
  /** The exact cell receiving a touch/pointer press visual, plus its original location. */
  private pointerInteraction: {
    rowIndex: number;
    itemIndex: number;
    cell: ICollectionViewCell;
  } | undefined;
  private pointerIndicatorIndices: [number, number] | undefined;
  private focusedSupplementary: { kind: CollectionViewSupplementaryKind; rowIndex: number } | undefined;
  /** Whether DSL is enabled for the collection view. */
  @state dslManagerEnabled = true;

  /** Currently selected row and item indices. */
  selectedIndices = [-1, -1];

  /** Event dispatcher for handling collection view events. */
  private readonly eventDispatcher: CollectionViewEventDispatcher;

  /** State manager for focus event tracking. */
  private readonly focusEventStateManager: CollectionViewFocusEventStateManager;

  /** The vertical focus animation strategy. */
  protected verticalFocusAnimationStrategy: IVerticalFocusAnimationStrategy = new VerticalFixedFocusAnimationStrategy(this);

  /** Last key pressed on a row. */
  lastRowKeyPress = Key.None;
  scrollSpeedIndex = 0;

  /** Whether the collection view is currently animating. */
  isAnimating = false;

  private blockInputEvents = false;
  private pointerScrollSession:
    | {
      startPoint: CollectionViewPointerPoint;
      startLocalPoint: CollectionViewPointerPoint;
      startOffsetY: number;
      startRowIndex: number;
      startItemIndex: number;
      startRowVirtualX: number;
      canHandleHorizontalScroll: boolean;
      axis?: CollectionViewPointerAxis;
    }
    | undefined;

  /** Render events for the collection view. We maintain a pool of render events to avoid creating new ones for each render.*/
  private cachedRenderEvents: RenderEvent[] = [{
    delta: 0,
    reason: RenderEventReason.None,
    isForced: false,
    virtualX: undefined,
    virtualY: undefined,
    position: undefined,
  }];

  /** Interaction queue manager for handling queued key presses during animations. */
  public readonly interactions: CollectionViewInteractions;

  /** Guard flag to prevent duplicate calls to onInteractionComplete for the same animation completion. */
  private hasCalledOnInteractionComplete = false;
  /** Queued interaction replay deferred until the next tick to avoid input re-entrancy during render completion. */
  private pendingInteractionReplay: ICollectionInteraction | undefined;
  private layoutSettledTimerId: ReturnType<typeof setTimeout> | undefined;
  private lastLayoutSettledReason = '';

  /** Re-entrancy guard: true while processing data source changes. Changes that arrive during processing are queued. */
  private _isProcessingChanges = false;
  /** Queued changes to process after the current batch completes (avoids onContentReady -> appendRows re-entrancy). */
  private _pendingChanges: IDataSourceChange[] = [];
  /** The exact bound handler registered with the current data source, kept so it can be unregistered on detach. */
  private _boundOnDataSourceChanged?: (changes: IDataSourceChange[]) => void;
  /** True after {@link hibernateVisibleRows} until {@link wakeVisibleRows}. */
  private _visibleRowsHibernated = false;
  /** Maximum drain iterations to prevent infinite loops from misbehaving onContentReady handlers. */
  private static readonly MAX_DRAIN_ITERATIONS = 100;

  /**
   * Constructor initializes the event dispatcher and state manager.
   */
  constructor() {
    super();
    this.eventDispatcher = new CollectionViewEventDispatcher(this);
    this.focusEventStateManager = new CollectionViewFocusEventStateManager();
    this.interactions = new CollectionViewInteractions();
  }

  /**
   * Gets the item focus event handler.
   */
  get onItemFocusHandler(): ViewEventHandler<CollectionViewEvent> | undefined {
    return this.state.onItemFocus;
  }

  /** Gets the opt-in high-fidelity item-focusing handler. */
  get onItemFocusingHandler(): ViewEventHandler<CollectionViewEvent> | undefined {
    return this.state.onItemFocusing;
  }

  /** Gets the opt-in high-fidelity item-blurring handler. */
  get onItemBlurringHandler(): ViewEventHandler<CollectionViewEvent> | undefined {
    return this.state.onItemBlurring;
  }

  /**
   * Rows cache this result when they are mounted. Keeping the test out of their
   * render loop avoids constructing and dispatching progress events unless the
   * collection explicitly opted into them.
   */
  hasHighFidelityItemFocusHandlers(): boolean {
    return !!this.onItemFocusingHandler || !!this.onItemBlurringHandler;
  }

  /**
   * Gets the row focus event handler.
   */
  get onRowFocusHandler(): ViewEventHandler<CollectionViewEvent> | undefined {
    return this.state.onRowFocus;
  }

  private clearLayoutSettledTimer(): void {
    if (this.layoutSettledTimerId !== undefined) {
      clearTimeout(this.layoutSettledTimerId);
      this.layoutSettledTimerId = undefined;
    }
  }

  private scheduleLayoutSettled(reason: string): void {
    if (!this.onLayoutSettled) {
      return;
    }

    this.clearLayoutSettledTimer();
    this.lastLayoutSettledReason = reason;
    const delay = Math.max(0, this.layoutSettledDelayMs ?? 200);
    this.layoutSettledTimerId = setTimeout(() => {
      this.dispatchLayoutSettled(this.lastLayoutSettledReason);
    }, delay);
  }

  private dispatchLayoutSettled(reason: string): void {
    this.layoutSettledTimerId = undefined;
    if (!this.onLayoutSettled) {
      return;
    }

    if (this.isAnimating || this.interactions.isInteracting || this.pendingInteractionReplay) {
      this.scheduleLayoutSettled(`${reason}:rescheduled`);
      return;
    }

    const visibleRowRange = this.getSettledVisibleRowRange();
    this.eventDispatcher.dispatchLayoutSettled(visibleRowRange.firstVisibleRow, visibleRowRange.lastVisibleRow, reason);
  }

  /*******************************************************************
   * Lifecycle
   *******************************************************************/

  override onWillReuse(): void {
    this.endPointerInteraction();
    this.clearLayoutSettledTimer();

    if (this.id) {
      this.timerService.unregisterTickable(this, this.id);
    }


    for (const row of this.stickyRows) {
      row.isSticky = false;
    }
    this.stickyRows = [];
    this.hasStickyRows = false;

    for (const row of this.rows) {
      if (row.isOnScreen) {
        row.onExitScreen();
      }
      this.instancePool.release(row);
    }
    this.rows = [];

    this.virtualY = 0;
    this.targetVirtualY = 0;
    this.firstVisibleRow = 0;
    this.lastVisibleRow = 0;
    this.isRendered = false;

    this.focusedIndices = [0, 0];
    this.selectedIndices = [-1, -1];
    this.nextItemIndices = [0, 0];
    this.focusedCellXPosition = 0;
    this.startIndices = [-1, -1];
    this.targetIndices = [-1, -1];
    this.isInternalRefocusing = false;

    this.isAnimating = false;
    this.scrollSpeedIndex = 0;
    this.currentTimeToNextRow = 0;
    this.cachedFocusedRowVirtualY = 0;
    this.cachedNextRowVirtualY = 0;
    this.timeToTargetRow = 0;
    this.timeToNextRow = 0;
    this.timeLeftFromPreviousAnimation = 0;

    this.lastRowKeyPress = Key.None;
    this.direction = 1;
    this.isLongPress = false;
    this.activeLongPressDirectionKey = Key.None;
    this.isRapidPressFocusTransitionActive = false;
    this.requestedDirectionToMove = Direction.Vertical;
    this.blockInputEvents = false;

    this.isContentSet = false;
    this.numberOfItems = 0;

    this.interactions.reset();
    this.eventDispatcher?.attach?.(this);
    this.collectionViewFocusManager?.reattach?.(this);
    this.collectionViewFocusManager.reset();
    this._pendingChanges = [];
    this._isProcessingChanges = false;
    this.hasCalledOnInteractionComplete = false;
    this.pendingInteractionReplay = undefined;
    this.lastLayoutSettledReason = '';
    this._visibleRowsHibernated = false;
    this.appliedReadingDirection = CollectionViewReadingDirection.LeftToRight;

    this.detachFromDataSource();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this._dataSource = undefined as any;

    super.onWillReuse();
    this.updateVerticalFocusAnimationStrategy();
  }

  /**
   * Applies state changes, including updating the data source if changed.
   * @param state - The new state to apply.
   */
  override applyStateChanges(state?: CollectionViewState): void {
    const viewportChanged = this.pendingState.viewportWidth !== undefined
      || this.pendingState.viewportHeight !== undefined;
    const nextReadingDirection = this.pendingState.readingDirection;
    const readingDirectionChanged = nextReadingDirection !== undefined
      && nextReadingDirection !== this.appliedReadingDirection;
    const dataSourceReplaced = this.pendingState.dataSource !== undefined
      && this.pendingState.dataSource.id !== this._dataSource?.id;
    if (nextReadingDirection !== undefined) {
      this.readingDirection = nextReadingDirection;
    }
    if (this.pendingState.dataSource) {
      this.setDataSource(this.pendingState.dataSource);
      if (dataSourceReplaced && readingDirectionChanged) {
        this.appliedReadingDirection = nextReadingDirection;
      }
    }
    if (this.pendingState.rowSpacing !== undefined) {
      this.handleRowSpacingChange();
    }
    if (this.pendingState.focusIndicatorAppearance !== undefined) {
      this.handleFocusIndicatorAppearanceChange();
    }
    if (this.pendingState.verticalFocusAnimationType !== undefined) {
      this.handleVerticalFocusAnimationTypeChange();
    }
    if (readingDirectionChanged && !dataSourceReplaced) {
      this.handleReadingDirectionChange(nextReadingDirection);
      this.appliedReadingDirection = nextReadingDirection;
    }
    super.applyStateChanges(state);
    if (viewportChanged && this.isRendered && !this.focusedSupplementary) {
      // Row data can be replaced before the resized viewport is committed. Its
      // focus info then uses the previous viewport's bounds; resolve it again
      // against the committed size without changing the focused item.
      this.syncFocusIndicatorToFocusedItem();
    }
  }

  private handleReadingDirectionChange(readingDirection: CollectionViewReadingDirection): void {
    for (const row of this.rows) {
      if (row.content.settings?.readingDirection !== undefined) {
        continue;
      }
      row.updateConfiguration({ readingDirection: readingDirection });
      row.layout.refreshHorizontalReadingDirection(readingDirection);
      if (row.canHandleHorizontalPointerScroll?.()) {
        row.layout.virtualPosition = row.getFocusAnimationStrategy().getVirtualPositionAtJumpTo(row.focusedIndex);
        if (row.isOnScreen) {
          row.layout.calculateVisibleCells(row.layout.virtualPosition, row.lastRenderedY, true);
        }
      }
    }
    if (this.isRendered) {
      this.renderVisibleRows();
      if (this.stickyRows.length > 0) {
        const stickyEvent = this.getRenderEvent();
        stickyEvent.delta = 0;
        stickyEvent.isForced = true;
        stickyEvent.virtualX = undefined;
        stickyEvent.source = this.lastRowKeyPress;
        stickyEvent.reason = RenderEventReason.None;
        for (const stickyRow of this.stickyRows) {
          if (!stickyRow.isHidden && stickyRow.layout.numberOfItems !== 0) {
            stickyEvent.position = stickyRow.lastRenderedY;
            stickyRow.render(stickyEvent);
          }
        }
        this.releaseRenderEvent(stickyEvent);
      }
      if (!this.focusedSupplementary) {
        this.syncFocusIndicatorToFocusedItem();
      }
    }
    this.updateFocusedCellXPosition();
  }

  /**
   * Finds the next focusable element based on the focus event.
   * @param event - The next focus resolution event.
   * @returns The next focusable element or undefined.
   */
  override findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    const view = event.originView as IHosannaView<ViewState>;
    if ((view as BaseView<ViewState>).isDescendantOf(this)) {
      console.debug('getting a key press from one of our own views');
      if (event.sourceInputEvent) {
        if (event.sourceInputEvent.keyState === KeyState.LongPressUpdate) {
          this.handleLongPressUpdateForFocusResolution(event.sourceInputEvent);
        } else {
          this.onInputEvent(event.sourceInputEvent);
        }
        if (event.sourceInputEvent!.preventDefault) {
          // CollectionView handled the descendant's input without choosing a new focus target.
          return NextViewFocus.Maintain;
        } else {
          return super.findNextFocusable(event);
        }
      }
    }
  }

  /*******************************************************************
   * Views
   *******************************************************************/

  /** The root container group for the collection view. */
  container!: ISGNGroup;
  /** The container for sticky rows. */
  stickyRowsContainer!: ISGNGroup;
  /** Stack of sticky rows for nested header support. */
  stickyRows: BaseCollectionViewRow<BaseCollectionViewLayout>[] = [];
  /** Whether any row in the collection can participate in sticky-row behavior. */
  hasStickyRows = false;
  /** The container for overlays like left fade effect, etc. */
  overlaysContainer!: ISGNGroup;
  /** Renderer children parked while this CollectionView is hibernated or pooled. */
  private parkedRendererChildren: ISGNNode[] = [];

  //! Deprecated, This props are no longer used, but we're keeping it here for now.
  //! Use baseAnimationDuration, fastScrollDuration instead.
  /** Animation speed for row transitions. */
  @state scrollSpeed = 1.5; // in pixels/millisecond
  @state fastScrollSpeed = 3; // in pixels/millisecond
  @state fastestScrollSpeed = 6; // in pixels/millisecond

  /** Base animation duration for normal scrolling (in milliseconds). */
  @state baseAnimationDuration = 200;
  /** Duration for fast scrolling animations (in milliseconds). */
  @state fastScrollDuration = 100;

  /** Current time for animations to the next row. */
  protected currentTimeToNextRow = 0;
  /** Cached virtual Y position for the focused row. */
  private cachedFocusedRowVirtualY = 0;
  /** Cached virtual Y position for the next row. */
  private cachedNextRowVirtualY = 0;

  /** Time-based animation fields */
  /** Time to reach the target row during animation (in milliseconds). */
  private timeToTargetRow = 0;
  /** Time to reach the next intermediate row during animation (in milliseconds). */
  private timeToNextRow = 0;
  /** Time left from previous animation when animation is interrupted. */
  private timeLeftFromPreviousAnimation = 0;

  /** Focus manager for the collection view. */
  collectionViewFocusManager: CollectionViewFocusManager = new CollectionViewFocusManager(this);
  /** Direction of navigation (1 for down/right, -1 for up/left). */
  direction = 1;

  private isLongPress = false;
  /** Direction key for an in-flight long press handled by this collection view (Key.None if none). */
  private activeLongPressDirectionKey: Key = Key.None;
  /** Ordinary directional presses overlapped; destination strategies are notified until the queue settles. */
  private isRapidPressFocusTransitionActive = false;

  protected requestedDirectionToMove: Direction = Direction.Vertical;

  /*******************************************************************
   * Index tracking
   *******************************************************************/

  /** The indices of the currently focused row and item. */
  focusedIndices: [number, number] = [0, 0];
  /** The X position of the currently focused cell's center for FocusOnClosestItem strategy. */
  private focusedCellXPosition: number = 0;

  /** Gets the X position of the currently focused cell's center for FocusOnClosestItem strategy. */
  getFocusedCellXPosition(): number {
    return this.focusedCellXPosition;
  }

  /** Updates the focused cell X position based on the current focused indices. */
  updateFocusedCellXPosition(): void {
    const focusInfo = this.getFocusInfo(this.focusedIndices[0], this.focusedIndices[1]);
    if (focusInfo) {
      this.focusedCellXPosition = focusInfo.targetTranslation[0] + focusInfo.size[0] / 2;
    }
  }
  /** Start indices for animations: [rowIndex, itemIndex]. */
  startIndices: [number, number] = [-1, -1];
  /** Target indices for animations: [rowIndex, itemIndex]. */
  private targetIndices: [number, number] = [-1, -1];

  /** The index of the item to animate to when going to a specific row. */
  private pendingHorizontalItemIndex: number | undefined = undefined;
  /**
   * Whether the focus switch (refocusing) is internal.
   * This is used to prevent the focus event from being dispatched when the collection view is "fake blurred" or "fake focused" coz CustomRow gets focus
   */
  private isInternalRefocusing = false;

  /*******************************************************************
   * Data Source
   *******************************************************************/

  /** Array of row instances. */
  protected rows: BaseCollectionViewRow<BaseCollectionViewLayout>[] = [];

  /** The current data source instance. */
  private _dataSource!: CollectionViewDataSource;
  /** Whether content has been set. */
  private isContentSet = false;
  /** Whether a data source change was skipped because the renderer was released. */
  private _dataSourceChangePending = false;
  /** Number of items (rows) in the collection view. */
  private numberOfItems = 0;

  /*******************************************************************
   * Focus Tracking
   *******************************************************************/

  /**
   * The index of the next row to be processed or rendered.
   * This is used to keep track of the current position in the collection view.
   * @private
  */
  private nextItemIndices: [number, number] = [0, 0];


  /** Injected instance pool for row reuse. */
  @inject({ eager: true }) instancePool!: InstancePool;
  /** Injected timer service for tick events. */
  @inject({ eager: true }) protected timerService!: TimerService;
  /** Injected collection view DSL manager. */
  @inject({ eager: true }) collectionViewDSLManager!: ICollectionViewDSLManager;
  /** Injected row callbacks provider. */
  @inject({ eager: true }) rowCallbacksProvider!: IRowCallbacksProvider;
  /** Native display metrics used by the opt-in safe-focus policy. */
  @inject('hosannaDevice', { eager: true }) private safeAreaDevice!: IHosannaDevice;
  /*******************************************************************
   * Rendering
   *******************************************************************/

  /**
   * Creates the renderer for this view.
   * @returns The root group node for rendering.
   */
  protected override createRenderer(): ISGNGroup {
    const renderer = this.reserveRenderer('Group') as ISGNGroup;

    if (this.parkedRendererChildren.length > 0) {
      for (const child of this.parkedRendererChildren) {
        renderer.appendChild(child);
      }
      this.parkedRendererChildren = [];
    } else {
      const container = CreateObject<ISGNGroup>('roSGNode', 'Group');
      container.id = `collection_view_container_${getUniqueViewId()}`;
      renderer.appendChild(container);
      this.container = container;

      const stickyRowsContainer = CreateObject<ISGNGroup>('roSGNode', 'Group');
      stickyRowsContainer.id = `sticky_rows_container_${getUniqueViewId()}`;
      renderer.appendChild(stickyRowsContainer);
      this.stickyRowsContainer = stickyRowsContainer;

      const overlaysContainer = CreateObject<ISGNGroup>('roSGNode', 'Group');
      overlaysContainer.id = `overlays_container_${getUniqueViewId()}`;
      renderer.appendChild(overlaysContainer);
      this.overlaysContainer = overlaysContainer;

    }

    // If a data source change was skipped while the renderer was released,
    // re-initialize now that the container is available.
    if (this._dataSourceChangePending && this._dataSource) {
      this._dataSourceChangePending = false;
      this.initializeWithDataSource(this._dataSource);
    }

    return renderer;
  }

  protected override onReleaseRenderer(renderer: ISGNGroup): void {
    this.clearLayoutSettledTimer();

    // Keep the complete CollectionView renderer bundle under one invisible
    // owner while returning the now-empty root Group to NodePool. Detaching
    // these raw children makes them independent SceneGraph roots on Roku.
    const holder = this.getRendererHolder(renderer);
    const childCount = renderer.getChildCount();
    this.parkedRendererChildren = [];
    for (let i = 0; i < childCount; i++) {
      const child = renderer.getChild(0) as ISGNNode;
      this.parkedRendererChildren.push(child);
      holder.appendChild(child);
    }

  }

  private getRendererHolder(renderer: ISGNGroup): ISGNGroup {
    const scene = renderer.getScene();
    let holder = findNode<ISGNGroup>(scene, COLLECTION_VIEW_RENDERER_HOLDER_ID);
    if (!holder) {
      holder = CreateObject<ISGNGroup>('roSGNode', 'Group');
      holder.id = COLLECTION_VIEW_RENDERER_HOLDER_ID;
      holder.visible = false;
      scene.appendChild(holder);
    }
    return holder;
  }

  /** Whether the collection view has been rendered. */
  private isRendered = false;
  /** The current virtual Y position (scroll offset). */
  virtualY = 0;
  /** The target virtual Y position for animations. */
  private targetVirtualY = 0;

  /** The index of the first visible row. */
  private firstVisibleRow = 0;
  /** The index of the last visible row. */
  private lastVisibleRow = 0;

  /**
   * An event object that describes the changes to be rendered in the collection view.
   */
  private renderChangeEvent: ApplyChangesRenderEvent = {
    reason: RenderEventReason.None,
    isLayoutRequiredAfterChange: false,
    delta: 0,
    isForced: false,
    changes: [],
  };

  /*******************************************************************
   * Initialization
   *******************************************************************/

  /**
   * Gets the focus manager for the collection view.
   * @returns The collection view focus manager.
   */
  getFocusManager(): ICollectionViewFocusManager {
    return this.collectionViewFocusManager;
  }

  /**
   * Invalidates the current layout starting from the specified row index.
   * Recalculates renderedListPosition for each row and triggers rendering if needed.
   * @param firstRowIndex - The index of the first row to start invalidating from.
   * @param skipInitialRender - When true, skip the initial render block (caller will jump/render).
   */
  private invalidateRowLayout(firstRowIndex = 0, skipInitialRender = false) {
    console.debug('invalidating layout');
    if (!this.rows || this.rows.length === 0) {
      console.warn('No rows to invalidate layout');
      return;
    }

    {
      let y = 0;
      if (firstRowIndex > 0) {
        const previousRow = this.rows[firstRowIndex - 1];
        const rowHeight = previousRow.getHeight();

        let peekShift = 0;
        const currentRow = this.rows[firstRowIndex];
        if (currentRow.peekAheadHeight > 0) {
          console.debug(`current row ${currentRow.index} can peek ahead, check previous row`);
          const previousValidRowIndex = this.getNextValidRowIndex(firstRowIndex, -1);
          if (previousValidRowIndex !== firstRowIndex) {
            console.debug('previous valid row index found', previousValidRowIndex);
            const previousValidRow = this.rows[previousValidRowIndex];
            if (previousValidRow.canPeekInto) {
              peekShift = currentRow.peekAheadHeight;
            }
          }
        }

        y = rowHeight > 0 ? previousRow.renderedListPosition + rowHeight + this.rowSpacing : previousRow.renderedListPosition;
        y -= peekShift;
      }

      if (isNaN(y) || y === undefined) {
        console.error('Invalid layout start Y value at index', firstRowIndex);
      }

      for (let i = firstRowIndex; i < this.rows.length; i++) {
        const row = this.rows[i];
        row.renderedListPosition = y;
        let rowHeight = row.getHeight();

        if (row.canPeekInto) {
          const nextValidRowIndex = this.getNextValidRowIndex(i, 1);
          if (nextValidRowIndex !== i) {
            const nextRow = this.rows[nextValidRowIndex];
            if (nextRow.peekAheadHeight) {
              rowHeight -= nextRow.peekAheadHeight;
            }
          }
        }

        if (rowHeight > 0) {
          y += rowHeight + this.rowSpacing;
        }
      }

      // we ensure here that the first row starts at its defined screen position, if any
      // if vertical floating focus is enabled, the first row starts at the top of the viewport
      if (firstRowIndex === 0) {
        this.virtualY = this.verticalFocusAnimationStrategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(0);
      }

      if (!this.isRendered && !skipInitialRender) {
        this.updateRowVisibility();
        console.debug('Collection view was not rendered after load: rendering now');
        const rowIndex = this.getFirstFocusableRowIndex();
        if (rowIndex !== -1) {
          this.focusedIndices = [rowIndex, 0];
          const focusedRow = this.getRowForIndex(rowIndex);
          if (focusedRow) {
            focusedRow.focusedIndex = 0;
          }
          this.cachedFocusedRowVirtualY = this.virtualY;
          this.cachedNextRowVirtualY = this.virtualY;
          this.collectionViewFocusManager.setAndRenderFocusInfo(this.getFocusInfo(rowIndex, 0));
          this.collectionViewFocusManager.applyFocusToRow(this.isInFocusChain());
        }
        this.renderVisibleRows();
        this.isRendered = true;
        this.scheduleLayoutSettled('initialRender');
      }
    }
    this.verticalFocusAnimationStrategy.onLayoutInvalidatedComplete();
  }

  /*******************************************************************
   * DataSource Methods
   *******************************************************************/

  /**
   * Sets the content of the collection view with the provided rows.
   * @param rows - The rows to use as the data source.
   */
  setContent(rows: ICollectionViewDataSourceRow[]) {
    console.debug('content has been set');
    this.setDataSource(new CollectionViewDataSource(rows));
  }

  /**
   * Sets the data source for the collection view.
   * @param dataSource - The data source instance.
   */
  private setDataSource(dataSource: CollectionViewDataSource) {
    if (dataSource?.id === this._dataSource?.id) {
      return;
    }
    // Detach from any previous data source first so we never leave a stale callback
    // behind (the data source can outlive this view when the view is pooled/reused).
    this.detachFromDataSource();
    dataSource.setCollectionView(this);
    this._dataSource = dataSource;
    this._boundOnDataSourceChanged = this.onDataSourceChanged.bind(this);
    this._dataSource.onDataSourceChanged(this._boundOnDataSourceChanged);
    this.initializeWithDataSource(dataSource);
  }

  /**
   * Unregisters this view's change callback from the current data source.
   *
   * The data source often outlives the CollectionView bound to it (screens keep one data
   * source while their pooled CollectionView is reused). Failing to unregister accumulates
   * duplicate callbacks, so a single change is delivered to this view multiple times and
   * gets re-queued via the re-entrancy guard — producing duplicate rows.
   */
  private detachFromDataSource() {
    if (this._dataSource) {
      if (this._boundOnDataSourceChanged) {
        this._dataSource.removeOnDataSourceChanged(this._boundOnDataSourceChanged);
      }
      this._dataSource.clearCollectionView?.(this);
    }
    this._boundOnDataSourceChanged = undefined;
  }

  resetDataSource() {
    this.initializeWithDataSource(this._dataSource);
  }

  /**
   * Initializes the collection view with the given data source.
   * @param dataSource - The data source instance.
   * @param restoreIndices - Optional [rowIndex, itemIndex] to restore scroll/focus (from replaceAllRows).
   */
  private initializeWithDataSource(dataSource: CollectionViewDataSource, restoreIndices?: [number, number]) {

    const wasContentSet = this.isContentSet;
    this.clearExistingRows();
    this.isContentSet = true;
    if (dataSource.getRows().length === 0) {
      console.warn('No rows in data source');
      return;
    }

    this.createRows();

    // Initialize tab groups - ensure only default/current tabs are visible
    // If this is a fresh initialization (wasContentSet = false), clear selectedRowsByTabGroup
    // to reset to defaults. Otherwise, preserve user's tab selection during the session.
    if (!wasContentSet && this.collectionViewDSLManager) {
      const dslManager: TabSelectionManager = this.collectionViewDSLManager;
      if (dslManager.selectedRowsByTabGroup && dslManager.selectedRowsByTabGroup instanceof Map) {
        dslManager.selectedRowsByTabGroup.clear();
      }
    }
    this.initializeTabGroups();

    this.numberOfItems = dataSource.getRows().length;
    this.invalidateRowLayout(0, !!restoreIndices);

    if (restoreIndices && this.rows.length > 0) {
      const rows = dataSource.getRows();
      const targetRow = restoreIndices[0] >= 0 && restoreIndices[0] < rows.length ? restoreIndices[0] : 0;
      const targetItem = targetRow < rows.length
        ? Math.min(restoreIndices[1], Math.max(0, (rows[targetRow].items?.length ?? 1) - 1))
        : 0;
      this.jumpToRow(targetRow, targetItem, true);
    } else {
      // The replacement rows may have a different screenPosition. Use their
      // laid-out scroll origin for focus geometry before rendering the indicator.
      this.cachedFocusedRowVirtualY = this.virtualY;
      this.cachedNextRowVirtualY = this.virtualY;
      // clearExistingRows() reset first/lastVisibleRow to 0, so renderVisibleRows()
      // would paint only that default [0..0] range for the new data until the next
      // scroll tick recomputed visibility. refreshVisibleRows() runs the
      // updateRowVisibility → renderVisibleRows sequence, keeping that ordering
      // consistent with other callsites in the class.
      this.refreshVisibleRows();
      this.correctFocusedIndices();
      this.collectionViewFocusManager.setAndRenderFocusInfo(this.getFocusInfo(this.focusedIndices[0], this.focusedIndices[1]));
      this.collectionViewFocusManager.applyFocusToRow(this.isInFocusChain());
    }
    this.isRendered = true;
  }

  /**
   * Handles changes to the data source and updates rows/layout accordingly.
   * Uses a re-entrancy guard so that changes triggered during processing (e.g. from onContentReady
   * handlers that append rows) are queued and processed in a drain loop instead of recursing.
   * @param changes - The list of data source changes.
   */
  private onDataSourceChanged(changes: IDataSourceChange[]) {
    // Guard: skip if the view's renderer has been released (container is gone).
    // This can happen when skeleton mode replaces the view but the data source
    // still holds a stale callback reference to the old CollectionView instance.
    // The pending flag ensures we re-initialize when the container comes back.
    if (!this.container) {
      this._dataSourceChangePending = true;
      return;
    }
    if (this._isProcessingChanges) {
      this._pendingChanges.push(...changes);
      return;
    }

    this._isProcessingChanges = true;
    try {
      this.processDataSourceChanges(changes);

      let drainIterations = 0;
      while (this._pendingChanges.length > 0) {
        if (drainIterations >= CollectionViewView.MAX_DRAIN_ITERATIONS) {
          console.error(
            'CollectionView: Data source change drain loop exceeded maximum iterations (',
            CollectionViewView.MAX_DRAIN_ITERATIONS,
            '). Likely an onContentReady handler is unconditionally calling appendRows on every invocation. ' +
            'This causes an infinite loop instead of a stack overflow. Fix the handler to add rows only when needed. ' +
            'Dropping',
            this._pendingChanges.length,
            'queued changes.'
          );
          this._pendingChanges = [];
          break;
        }
        drainIterations++;
        const queued = this._pendingChanges;
        this._pendingChanges = [];
        this.processDataSourceChanges(queued);
      }
    } finally {
      this._isProcessingChanges = false;
    }
  }

  /**
   * Processes a batch of data source changes. Called by onDataSourceChanged.
   * @param changes - The list of data source changes to process.
   */
  private processDataSourceChanges(changes: IDataSourceChange[]) {
    // Payloads may contain SceneGraph nodes with circular parent/observer references.
    console.debug('data source changed; batch size:', changes.length);

    // Handle initial data setup
    if (changes.length === 1 && changes[0].changeType === DataSourceChangeType.SetInitialData) {
      const restoreIndices = (changes[0].newData as { restoreIndices?: [number, number] })?.restoreIndices;
      this.initializeWithDataSource(this._dataSource, restoreIndices);
      return;
    }

    // Track if layout needs invalidation and the first affected row
    let needsLayoutInvalidation = false;
    let newlyInsertedRowIndices: number[] = [];
    let firstAffectedRowIndex = this.rows.length; // Start with max value

    const batches = changes.length > 1 ? this.collectItemBatches(changes) : undefined;
    const changeEvent = this.renderChangeEvent;
    for (const change of changes) {
      changeEvent.isLayoutRequiredAfterChange = false;
      changeEvent.reason = RenderEventReason.ApplyContentChanges;
      changeEvent.delta = 0;
      changeEvent.isForced = true;
      changeEvent.changes = [change];

      switch (change.changeType) {
        case DataSourceChangeType.Clear: {
          this.clearAll();
          // Reset tracking state after clear — previous changes in this batch are moot.
          // Continue processing remaining changes (e.g. a SetInitialData that follows).
          needsLayoutInvalidation = false;
          newlyInsertedRowIndices = [];
          firstAffectedRowIndex = 0;
          continue;
        }

        case DataSourceChangeType.SetInitialData: {
          const restoreIndices = (change.newData as { restoreIndices?: [number, number] })?.restoreIndices;
          this.initializeWithDataSource(this._dataSource, restoreIndices);
          return;
        }

        case DataSourceChangeType.AddRow: {
          const newRowData = change.newData as ICollectionViewDataSourceRow;
          const rowClazz = newRowData.settings?.rowType || 'HorizontalRow';
          const newRow = this.instancePool.get<BaseCollectionViewRow<BaseCollectionViewLayout>>(rowClazz);
          newRow.mount(this, newRowData);
          const insertIndex = change.index !== undefined ? change.index : this.rows.length;
          newRow.index = insertIndex;
          this.rows.splice(insertIndex, 0, newRow);
          if (newRow.sectionHeader) {
            this.hasStickyRows = true;
          }
          for (let i = insertIndex + 1; i < this.rows.length; i++) {
            this.rows[i].index = i;
          }
          newlyInsertedRowIndices.push(insertIndex);
          needsLayoutInvalidation = true;
          firstAffectedRowIndex = Math.min(firstAffectedRowIndex, insertIndex);
          this.numberOfItems = this._dataSource.getRows().length;
          const focusedRowIndex = this.focusedIndices[0];
          if (insertIndex <= focusedRowIndex) {
            this.focusedIndices[0] = focusedRowIndex + 1;
          }
          if (this.focusedSupplementary && insertIndex <= this.focusedSupplementary.rowIndex) {
            this.focusedSupplementary.rowIndex++;
          }
          break;
        }

        case DataSourceChangeType.AddItemsToRow: { // New case for adding items
          const rowId = change.rowId;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          if (rowIndex !== -1) {
            const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
            if (row) {
              if (!batches || !this.prepareItemBatch(row, batches)) {
                this.reconfigureVariableWidthRowWithNewItemsIfNeeded(row, (change.newData?.items ?? []) as IIdentifiable[]);
              }
              row.prepareForItemsChange?.();
              if (row.isSticky) {
                changeEvent.position = row.screenYPosition;
              } else {
                changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
              }
              this.handleRowHeightChange(row, changeEvent, undefined, change.newData?.wasEmptyBefore ?? false);
              row.render(changeEvent);
              if (row.isSticky) {
                //TODO - this is a workaround to ensure the sticky row is rendered correctly when new items are added
                // we should find a better way to do this (new added cells/viewFragments should be parented to the correct container)
                this.setStickyRow(row, true);
              }
              if (changeEvent.isLayoutRequiredAfterChange) {
                needsLayoutInvalidation = true;
                firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
              }
            }
          }
          break;
        }

        case DataSourceChangeType.InsertItemsToRow: {
          const rowId = change.rowId;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          if (rowIndex !== -1) {
            const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
            if (row) {
              if ((!batches || !this.prepareItemBatch(row, batches)) && (row as HorizontalRow).isVariableWidth === true) {
                this.measurePage(row, change.newData?.items as IIdentifiable[], change.newData?.startIndex as number);
              }
              row.prepareForItemsChange?.();
              changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
              this.handleRowHeightChange(row, changeEvent, undefined, change.newData?.wasEmptyBefore ?? false);
              row.render(changeEvent);
              if (changeEvent.isLayoutRequiredAfterChange) {
                needsLayoutInvalidation = true;
                firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
              }
            }
          }
          break;
        }

        case DataSourceChangeType.AddLoadedItemsToRow: { // New case for adding loaded items
          const rowId = change.rowId;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          if (rowIndex !== -1) {
            const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
            if (row) {
              changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
              if ((!batches || !this.prepareItemBatch(row, batches)) && (row as HorizontalRow).isVariableWidth === true) {
                this.measurePage(row, change.newData as IIdentifiable[]);
              }
              row.layout.invalidateLoadingCells?.();
              row.prepareForItemsChange?.();
              this.handleRowHeightChange(row, changeEvent);
              row.render(changeEvent);

              const lastIndex = row.layout.numberOfItems - 1;
              const willRelayout = needsLayoutInvalidation || changeEvent.isLayoutRequiredAfterChange;
              if (lastIndex >= 0 && row.focusedIndex > lastIndex) {
                this.clampFocusAfterRemoval(row, rowIndex, lastIndex, willRelayout);
              } else if ((row as HorizontalRow).isVariableWidth === true && !willRelayout && rowIndex === this.focusedIndices[0]
                && !this.isAnimating && !row.isAnimating && !this.focusedSupplementary && !row.isHidden && lastIndex >= 0) {
                const index = this.focusedIndices[1];
                if (this.collectionViewFocusManager.getCurrentTransitionFocusInfo().size[0] !== row.getCellWidthForIndex(index)) {
                  this.updateFocusedCellXPosition();
                  this.collectionViewFocusManager.setAndRenderFocusInfo(row.getFocusInfo(index));
                }
              }
              if (changeEvent.isLayoutRequiredAfterChange) {
                needsLayoutInvalidation = true;
                firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
              }
            }
          }
          break;
        }

        case DataSourceChangeType.RemoveRow: {
          const rowId = change.rowId;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          if (rowIndex !== -1) {
            const removedIndex = this.removeRowByIndex(rowIndex);
            needsLayoutInvalidation = true;
            firstAffectedRowIndex = Math.min(firstAffectedRowIndex, removedIndex);
          }
          break;
        }

        case DataSourceChangeType.ChangeRowHidden: {
          const rowId = change.rowId;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          if (rowIndex !== -1) {
            const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
            if (row) {
              if (row.isHidden !== change.newData?.isHidden) {
                row.isHidden = change.newData?.isHidden;
                firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
                changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
                row.render(changeEvent);
                needsLayoutInvalidation = true;
                firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
              }
            }
          }
          break;
        }

        case DataSourceChangeType.RemoveItemsFromRow: {
          const rowId = change.rowId;
          // const { startIndex, endIndex } = change.newData;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          if (rowIndex !== -1) {
            const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
            changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
            if (!batches || !this.prepareItemBatch(row, batches)) {
              this.reconfigureVariableWidthRowWhenRemoveItemsIfNeeded(row, change.newData?.startIndex as number, change.newData?.endIndex as number);
            }
            row.prepareForItemsChange?.();
            this.handleRowHeightChange(row, changeEvent);
            row.render(changeEvent);
            this.clampFocusAfterRemoval(row, rowIndex, row.layout.numberOfItems - 1, needsLayoutInvalidation || changeEvent.isLayoutRequiredAfterChange);
            if (changeEvent.isLayoutRequiredAfterChange) {
              needsLayoutInvalidation = true;
              firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
            }
          }
          break;
        }

        case DataSourceChangeType.UpdateItem: {
          const { rowId, newData } = change;
          const { itemIndex, newItem } = newData as { itemIndex: number; newItem: IIdentifiable };
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          console.debug(`Processing UpdateItem: rowId=${rowId}, itemIndex=${itemIndex}, newItem=`, newItem);
          if (rowIndex !== -1) {
            const row = this.rows[rowIndex];
            if (!batches || !this.prepareItemBatch(row, batches)) {
              this.reconfigureVariableWidthRowWhenUpdateItemIfNeeded(row, itemIndex, newItem);
            }
            row.prepareForItemsChange?.();
            changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
            this.handleRowHeightChange(row, changeEvent);
            row.render(changeEvent);
            row.jumpToItemIndex(clamp(row.focusedIndex, 0, row.layout.numberOfItems - 1));
            if (changeEvent.isLayoutRequiredAfterChange) {
              needsLayoutInvalidation = true;
              firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
            }
          } else {
            console.error(`Row with id ${rowId} not found for item update`);
          }
          break;
        }

        case DataSourceChangeType.UpdateRowConfiguration: {
          const { rowId, newData } = change;
          const rowIndex = this.rows.findIndex(row => row.content.id === rowId);
          console.debug('Processing UpdateRowSettings: rowId=', rowId, 'newData=', newData);
          if (rowIndex !== -1) {
            const row = this.rows[rowIndex];

            changeEvent.position = row.layout.getVerticalCorrectedPositionForItemIndex(0) - this.virtualY + row.screenYPosition;
            // row configuration changes are handled by the handleRowHeightChange method
            row.prepareForItemsChange?.();
            this.handleRowHeightChange(row, changeEvent, newData);
            if (newData?.sectionHeader !== undefined) {
              this.updateHasStickyRows();
            }
            row.render(changeEvent);

            if (changeEvent.isLayoutRequiredAfterChange) {
              needsLayoutInvalidation = true;
              firstAffectedRowIndex = Math.min(firstAffectedRowIndex, rowIndex);
            }
          } else {
            console.error(`Row with id ${rowId} not found for item update`);
          }
          break;
        }

        case DataSourceChangeType.OnContentReady: {
          const { rowIndex, items } = change.newData as { rowIndex: number; items: IIdentifiable[] };
          const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
          if (row) {
            // At this point items aren't a part of content, so we need to create a new virtual row data object with the items for calculations
            const virtualContent = { ...row.content, items: items as IIdentifiable[] };
            row.invokeRowCallbacks(RowCallbackType.OnContentReady, virtualContent);
            // A page alone cannot replace the geometry of an existing row. HorizontalRow.mount
            // measures initial content and AddLoadedItemsToRow sees the committed order.
            if (row.constructor.name === 'HorizontalRow' && (row as HorizontalRow).isVariableWidth === true
              && row.horizontalDirectionMultiplier !== -1 && !row.content.items?.length && items.length > 0) {
              (row as HorizontalRow).invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, virtualContent);
            }
          }
          break;
        }
      }
    }

    // Only invalidate layout if necessary, starting from the first affected row
    if (needsLayoutInvalidation) {
      console.debug(`Invalidating layout from row ${firstAffectedRowIndex}`);
      this.clearAllStickyRows();
      this.invalidateRowLayout(firstAffectedRowIndex);
      console.debug(`Force jump to row ${this.focusedIndices[0]}`);
      this.jumpToRow(this.focusedIndices[0], this.focusedIndices[1], true);
    }
    this.validateFocusedSupplementary();
  }

  private collectItemBatches(changes: IDataSourceChange[]): Map<string, RowItemBatch> {
    const batches = new Map<string, RowItemBatch>();
    for (const change of changes) {
      const kind = change.changeType;
      const id = change.rowId;
      if (id === undefined || (kind !== DataSourceChangeType.AddItemsToRow && kind !== DataSourceChangeType.InsertItemsToRow
        && kind !== DataSourceChangeType.AddLoadedItemsToRow && kind !== DataSourceChangeType.RemoveItemsFromRow
        && kind !== DataSourceChangeType.UpdateItem)) continue;

      let batch = batches.get(id);
      if (!batch) {
        batch = { count: 0 };
        batches.set(id, batch);
      }
      batch.count++;
      if (kind === DataSourceChangeType.RemoveItemsFromRow || kind === DataSourceChangeType.InsertItemsToRow) {
        const start = change.newData?.startIndex as number;
        if (batch.firstShift === undefined || start < batch.firstShift) batch.firstShift = start;
        if (kind === DataSourceChangeType.RemoveItemsFromRow) batch.removed = true;
      }
    }
    return batches;
  }

  // Data source callbacks see the final item order, even for the first change in a batch.
  // Replaying later deltas against those widths would apply some edits twice.
  private prepareItemBatch(row: BaseCollectionViewRow<BaseCollectionViewLayout>, batches: Map<string, RowItemBatch>): boolean {
    const batch = batches.get(row.content.id);
    if (!batch || batch.count < 2) return false;
    if (!batch.prepared) {
      batch.prepared = true;
      if (batch.removed) row.layout.invalidateRemovedCells?.(batch.firstShift ?? 0);
      if ((row as HorizontalRow).isVariableWidth === true) {
        row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, row.content);
      }
    }
    return true;
  }

  private clampFocusAfterRemoval(row: BaseCollectionViewRow<BaseCollectionViewLayout>, rowIndex: number, lastIndex: number, willRelayout: boolean): void {
    row.jumpToItemIndex(clamp(row.focusedIndex, 0, lastIndex));
    if (rowIndex === this.focusedIndices[0] && this.focusedIndices[1] > lastIndex && lastIndex >= 0
      && !willRelayout && !this.isAnimating && !this.focusedSupplementary && !row.isHidden) {
      // Without a layout pass the collection still points to the removed item.
      const index = row.focusedIndex;
      this.focusedIndices = [rowIndex, index];
      this.startIndices = [rowIndex, index];
      this.targetIndices = [rowIndex, index];
      this.updateFocusedCellXPosition();
      this.collectionViewFocusManager.setAndRenderFocusInfo(this.getFocusInfo(rowIndex, index));
    }
  }

  private removeRowByIndex(rowIndex: number) {
    const row = this.getRowForIndex(rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
    if (this.focusedSupplementary?.rowIndex === rowIndex) {
      this.clearSupplementaryFocus(false);
    } else if (this.focusedSupplementary && this.focusedSupplementary.rowIndex > rowIndex) {
      this.focusedSupplementary.rowIndex--;
    }
    if (row.isOnScreen) {
      row.onExitScreen();
    }
    this.instancePool.release(row);

    this.rows.splice(rowIndex, 1);
    if (row.sectionHeader) {
      this.updateHasStickyRows();
    }
    for (let i = rowIndex; i < this.rows.length; i++) {
      this.rows[i].index = i;
    }

    // Adjust focus if necessary
    if (this.focusedIndices[0] === rowIndex) {
      this.focusedIndices[0] = Math.min(rowIndex, this.rows.length - 1);
      if (this.focusedIndices[0] >= 0) {
        this.collectionViewFocusManager.setAndRenderFocusInfo(this.getFocusInfo(this.focusedIndices[0]));
      } else {
        this.focusedIndices[0] = 0;
      }
    } else if (this.focusedIndices[0] > rowIndex) {
      this.focusedIndices[0]--;
    }

    this.numberOfItems = this._dataSource.getRows().length;
    return rowIndex;
  }

  private updateHasStickyRows(): void {
    this.hasStickyRows = this.rows.some(row => row.sectionHeader);
  }

  /**
   * Creates row instances from the data source.
   */
  private createRows() {
    console.debug('CREATING ROWS');
    //TODO this should be done as a result of changes in the data source
    const rows = this._dataSource.getRows();

    for (let i = 0; i < rows.length; i++) {
      const rowContent = rows[i];
      const rowClazz = rowContent.settings?.rowType || 'HorizontalRow';
      const row = this.instancePool.get<BaseCollectionViewRow<BaseCollectionViewLayout>>(rowClazz);
      row.mount(this, rowContent);
      row.index = i;
      this.rows.push(row);
      if (row.sectionHeader) {
        this.hasStickyRows = true;
      }
    }
  }

  /**
   * Clears all existing rows from the collection view.
   */
  private clearExistingRows() {
    this.clearLayoutSettledTimer();
    this.clearSupplementaryFocus(false);

    for (const row of this.rows) {
      if (row.isOnScreen) {
        row.onExitScreen();
      }
      this.instancePool.release(row);
    }
    this.rows = [];
    this.hasStickyRows = false;
    this.firstVisibleRow = 0;
    this.lastVisibleRow = 0;
  }

  /**
   * Comprehensive reset that releases all rows to the pool and resets all tracking state.
   * Used for DataSourceChangeType.Clear so the CollectionView is ready for fresh data
   * (e.g. after login/logout). Does NOT unregister tickable or clear _dataSource.
   */
  private clearAll() {
    this.clearLayoutSettledTimer();
    this.clearAllStickyRows();
    this.clearSupplementaryFocus(false);

    for (const row of this.rows) {
      if (row.isOnScreen) {
        row.onExitScreen();
      }
      this.instancePool.release(row);
    }
    this.rows = [];
    this.hasStickyRows = false;

    this.virtualY = 0;
    this.targetVirtualY = 0;
    this.firstVisibleRow = 0;
    this.lastVisibleRow = 0;
    this.isRendered = false;

    this.focusedIndices = [0, 0];
    this.selectedIndices = [-1, -1];
    this.nextItemIndices = [0, 0];
    this.focusedCellXPosition = 0;
    this.startIndices = [-1, -1];
    this.targetIndices = [-1, -1];
    this.pendingHorizontalItemIndex = undefined;
    this.isInternalRefocusing = false;

    this.isAnimating = false;
    this.scrollSpeedIndex = 0;
    this.currentTimeToNextRow = 0;
    this.cachedFocusedRowVirtualY = 0;
    this.cachedNextRowVirtualY = 0;
    this.timeToTargetRow = 0;
    this.timeToNextRow = 0;
    this.timeLeftFromPreviousAnimation = 0;

    this.lastRowKeyPress = Key.None;
    this.direction = 1;
    this.isLongPress = false;
    this.activeLongPressDirectionKey = Key.None;
    this.isRapidPressFocusTransitionActive = false;
    this.requestedDirectionToMove = Direction.Vertical;

    this.isContentSet = false;
    this.numberOfItems = 0;

    this.interactions.reset();
    this.collectionViewFocusManager.reset();
    this._pendingChanges = [];
    this.hasCalledOnInteractionComplete = false;
    this.pendingInteractionReplay = undefined;
    this._visibleRowsHibernated = false;

    if (this.container) {
      this.updateContainerClippingRect();
    }
  }

  /*******************************************************************
   * Public Methods
   *******************************************************************/

  /**
   * Retrieves the focus information for a specific row and item index.
   * @param rowIndex - The row index.
   * @param itemIndex - The item index (default: -1).
   * @returns The focus info object, or undefined if not found.
   */
  //FIXME - this should take argument of itemIndices
  getFocusInfo(rowIndex: number, itemIndex: number = -1): IFocusInfo | undefined {
    const row = this.getRowForIndex(rowIndex);
    if (row !== undefined) {
      return row.getFocusInfo(itemIndex);
    } else {
      return undefined;
    }
  }

  private correctFocusedIndices() {
    const currentRowIndex = this.focusedIndices[0];
    const focusedRow = this.getRowForIndex(currentRowIndex);
    if (focusedRow && focusedRow.isFocusable && !focusedRow.isHidden) {
      console.debug('Focused row is focusable, no need to correct indices');
      return;
    }

    let nextFocusableRowIndex = this.getNextFocusableRowIndex(currentRowIndex, 1);
    if (nextFocusableRowIndex === -1) {
      nextFocusableRowIndex = this.getNextFocusableRowIndex(currentRowIndex, -1);
    }

    if (nextFocusableRowIndex !== -1) {
      console.debug('Found next focusable row, correcting indices to', nextFocusableRowIndex);
      this.focusedIndices[0] = nextFocusableRowIndex;
      const focusedRow = this.getRowForIndex(nextFocusableRowIndex);
      this.focusedIndices[1] = focusedRow?.focusedIndex ?? 0;
      return;
    }

    console.warn('NO FOCUSABLE ROW FOUND, KEEPING INDICES AS IS');
    console.warn('THIS SHOULD NOT HAPPEN, AS WE SHOULD ALWAYS HAVE A FOCUSABLE ROW');
    console.warn('THIS MEANS THAT FOCUS IS STUCK ON A ROW THAT IS NOT FOCUSABLE', this.focusedIndices);
  }

  private getPointerFocusInfo(rowIndex: number, itemIndex = -1): IFocusInfo | undefined {
    const row = this.getRowForIndex(rowIndex);
    const focusInfo = row?.getFocusInfo(itemIndex);
    if (!row || !focusInfo) return focusInfo;

    // Use the row's LIVE on-screen Y (renderedListPosition - virtualY), not the static
    // screenYPosition. During pointer/touch free-scroll the row is rarely at its focus-rest
    // position, so using screenYPosition would leave the indicator pinned to a stale Y while
    // the cells scroll away (focus indicator "goes off" / floats). This mirrors the keyboard
    // path (getFocusInfo with rowYPosition) and syncFocusIndicatorToFocusedItem.
    const liveRowY = row.renderedListPosition - this.virtualY;
    const targetTranslation = row.layout.getScreenPositionForIndex(itemIndex, [row.xOffset, liveRowY + row.headerHeight]);
    if (targetTranslation) {
      focusInfo.targetTranslation = targetTranslation;
    }
    return focusInfo;
  }

  /** Gets the cached virtual Y position for the next row. */
  getCachedNextRowVirtualY() {
    return this.cachedNextRowVirtualY;
  }

  /** Gets the vertical focus animation strategy instance. */
  getVerticalFocusAnimationStrategy(): IVerticalFocusAnimationStrategy {
    return this.verticalFocusAnimationStrategy;
  }

  /**
   * Gets the data source row for a given index.
   * @param rowIndex - The row index.
   * @returns The data source row, or undefined.
   */
  getDataSourceRowForIndex(rowIndex: number): ICollectionViewDataSourceRow | undefined {
    return this._dataSource.getRow(rowIndex);
  }

  getCellFactory(): CollectionViewCellFactory | undefined {
    return this.cellFactory;
  }

  /**
   * Gets the data source instance.
   * @returns The data source instance, or undefined.
   */
  getDataSource(): CollectionViewDataSource | undefined {
    return this._dataSource;
  }

  /**
   * Gets the row instance for a given index.
   * @param rowIndex - The row index.
   * @returns The row instance, or undefined.
   */
  getRowForIndex(rowIndex: number): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    return this.rows[rowIndex];
  }

  /**
   * Gets the sticky rows.
   * @returns The sticky rows.
   */
  getStickyRows(): BaseCollectionViewRow<BaseCollectionViewLayout>[] {
    return this.stickyRows;
  }

  /**
   * Gets the currently focused data source row.
   * @returns The focused data source row, or undefined.
   */
  getFocusedDataSourceRow(): ICollectionViewDataSourceRow | undefined {
    return this._dataSource.getRow(this.focusedIndices[0]);
  }

  /**
   * Gets the currently focused row instance.
   * @returns The focused row, or undefined.
   */
  getFocusedRow(): IBaseCollectionViewRow | undefined {
    return this.rows[this.focusedIndices[0]];
  }

  /**
   * Gets the Hosanna view for the currently focused row, if any.
   * @returns The focused Hosanna view, or undefined.
   */
  getHosannaViewForFocusedRow(): IHosannaView<ViewState> | undefined {
    const targetRow = this.getFocusedRow()!;
    return targetRow?.canReceiveFocus ? targetRow.focusTarget : undefined;
  }

  /**
   * Gets the currently focused data source item.
   * @returns The focused item, or undefined.
   */
  getFocusedDataSourceItem(): IIdentifiable | undefined {
    return this.getDataSourceItemForIndex(this.focusedIndices[0], this.focusedIndices[1])
  }

  /**
   * Gets the cell for a given row and item index.
   * @param rowIndex - The row index.
   * @param itemIndex - The item index.
   * @returns The cell, or undefined.
   */
  getCellForIndex(rowIndex: number, itemIndex: number): ICollectionViewCell | undefined {
    const row = this.getRowForIndex(rowIndex);
    return row?.getCellForIndex(itemIndex);
  }

  /**
   * Gets the data source item for a given row and item index.
   * @param rowIndex - The row index.
   * @param itemIndex - The item index.
   * @returns The item, or undefined.
   */
  getDataSourceItemForIndex(rowIndex: number, itemIndex: number): (IIdentifiable & JsonData) | undefined {
    const row = this._dataSource.getRow(rowIndex);
    return row?.items[itemIndex] as (IIdentifiable & JsonData) | undefined;
  }

  /**
   * Gets the row instance for a given data source row.
   * @param row - The data source row.
   * @returns The row instance, or undefined.
   */
  getRowForDataSourceRow(row: ICollectionViewDataSourceRow): IBaseCollectionViewRow | undefined {
    return row.index ? this.rows[row.index] : undefined;
  }

  /**
   * Gets all row instances.
   * @returns The array of rows.
   */
  getRows() {
    return this.rows;
  }

  /**
   * Gets rendered item cells whose visible area meets the settled visibility threshold.
   * This inspects only the currently visible row window and each row's rendered cells.
   */
  getSettledVisibleItems(options: CollectionViewSettledVisibilityOptions = {}): CollectionViewVisibleItem[] {
    const visibleItems: CollectionViewVisibleItem[] = [];
    const visibleRowRange = this.getSettledVisibleRowRange();
    if (visibleRowRange.firstVisibleRow === -1) {
      return visibleItems;
    }

    for (let rowIndex = visibleRowRange.firstVisibleRow; rowIndex <= visibleRowRange.lastVisibleRow; rowIndex++) {
      const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
      if (!row || !row.isOnScreen || row.isHidden || row.layout.numberOfItems <= 0) {
        continue;
      }

      for (const cell of row.layout.renderedCells) {
        const visibleItem = this.getSettledVisibleItemForCell(rowIndex, row, cell, options);
        if (visibleItem) {
          visibleItems.push(visibleItem);
        }
      }
    }

    return visibleItems;
  }

  /**
   * Gets one rendered item cell if its visible area meets the settled visibility threshold.
   */
  getSettledVisibleItem(rowIndex: number, itemIndex: number, options: CollectionViewSettledVisibilityOptions = {}): CollectionViewVisibleItem | undefined {
    const visibleRowRange = this.getSettledVisibleRowRange();
    if (rowIndex < visibleRowRange.firstVisibleRow || rowIndex > visibleRowRange.lastVisibleRow) {
      return undefined;
    }

    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || !row.isOnScreen || row.isHidden || row.layout.numberOfItems <= 0) {
      return undefined;
    }

    const cell = this.getRenderedCellForIndex(row, itemIndex);
    if (!cell) {
      return undefined;
    }

    return this.getSettledVisibleItemForCell(rowIndex, row, cell, options);
  }

  /**
   * Returns whether one rendered item cell meets the settled visibility threshold.
   */
  isSettledVisibleItem(rowIndex: number, itemIndex: number, options: CollectionViewSettledVisibilityOptions = {}): boolean {
    return this.getSettledVisibleItem(rowIndex, itemIndex, options) !== undefined;
  }

  /**
   * Gets rendered rows that contain at least one settled visible item.
   */
  getSettledVisibleRows(options: CollectionViewSettledVisibilityOptions = {}): CollectionViewVisibleRow[] {
    const visibleRows: CollectionViewVisibleRow[] = [];
    const visibleRowRange = this.getSettledVisibleRowRange();
    if (visibleRowRange.firstVisibleRow === -1) {
      return visibleRows;
    }

    for (let rowIndex = visibleRowRange.firstVisibleRow; rowIndex <= visibleRowRange.lastVisibleRow; rowIndex++) {
      const visibleRow = this.getSettledVisibleRow(rowIndex, options);
      if (visibleRow) {
        visibleRows.push(visibleRow);
      }
    }

    return visibleRows;
  }

  /**
   * Gets one rendered row if it contains at least one settled visible item.
   */
  getSettledVisibleRow(rowIndex: number, options: CollectionViewSettledVisibilityOptions = {}): CollectionViewVisibleRow | undefined {
    const visibleRowRange = this.getSettledVisibleRowRange();
    if (rowIndex < visibleRowRange.firstVisibleRow || rowIndex > visibleRowRange.lastVisibleRow) {
      return undefined;
    }

    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || !row.isOnScreen || row.isHidden || row.layout.numberOfItems <= 0) {
      return undefined;
    }

    for (const cell of row.layout.renderedCells) {
      const visibleItem = this.getSettledVisibleItemForCell(rowIndex, row, cell, options);
      if (visibleItem) {
        return {
          rowIndex,
          row: row.content,
          rowView: row,
          firstSettledVisibleItem: visibleItem,
        };
      }
    }

    return undefined;
  }

  /**
   * Returns whether one rendered row contains at least one settled visible item.
   */
  isSettledVisibleRow(rowIndex: number, options: CollectionViewSettledVisibilityOptions = {}): boolean {
    return this.getSettledVisibleRow(rowIndex, options) !== undefined;
  }

  private getSettledVisibleItemForCell(
    rowIndex: number,
    row: BaseCollectionViewRow<BaseCollectionViewLayout>,
    cell: ICollectionViewCell,
    options: CollectionViewSettledVisibilityOptions
  ): CollectionViewVisibleItem | undefined {
    const itemIndex = cell.index;
    const item = row.content.items[itemIndex] as IIdentifiable | undefined;
    const bounds = row.layout.getItemBoundsForIndex(itemIndex);
    if (!item || !bounds) {
      return undefined;
    }

    const visibleBounds = this.getVisibleIntersection(bounds, row);
    const visibilityRatio = this.getVisibilityRatio(bounds, visibleBounds);
    if (visibilityRatio < this.getSettledVisibilityThreshold(options.visibilityThreshold)) {
      return undefined;
    }

    return {
      rowIndex,
      itemIndex,
      row: row.content,
      item,
      cell,
      bounds,
      visibleBounds,
      visibilityRatio,
    };
  }

  private getSettledVisibleRowRange(): { firstVisibleRow: number; lastVisibleRow: number } {
    const rowsLength = this.rows.length;
    if (rowsLength === 0) {
      return { firstVisibleRow: -1, lastVisibleRow: -1 };
    }

    const firstVisibleRow = clamp(this.firstVisibleRow, 0, rowsLength - 1);
    return {
      firstVisibleRow,
      lastVisibleRow: clamp(this.lastVisibleRow, firstVisibleRow, rowsLength - 1),
    };
  }

  private getSettledVisibilityThreshold(visibilityThreshold?: number): number {
    return clamp(visibilityThreshold ?? this.layoutSettledVisibilityThreshold ?? 0.5, 0, 1);
  }

  private getRenderedCellForIndex(row: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number): ICollectionViewCell | undefined {
    const renderedCells = row.layout.renderedCells;
    for (let i = 0; i < renderedCells.length; i++) {
      const cell = renderedCells[i];
      if (cell.index === itemIndex) {
        return cell;
      }
    }

    return undefined;
  }

  private getVisibleIntersection(bounds: CollectionViewItemBounds, row: IBaseCollectionViewRow): CollectionViewItemBounds {
    const viewportRight = row.viewportWidth || this.getBoundsInApp().width || 1920;
    const viewportBottom = this.viewportHeight;
    const left = Math.max(bounds.x, 0);
    const top = Math.max(bounds.y, 0);
    const right = Math.min(bounds.x + bounds.width, viewportRight);
    const bottom = Math.min(bounds.y + bounds.height, viewportBottom);

    return {
      x: left,
      y: top,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    };
  }

  private getVisibilityRatio(bounds: CollectionViewItemBounds, visibleBounds: CollectionViewItemBounds): number {
    const area = bounds.width * bounds.height;
    if (area <= 0) {
      return 0;
    }

    return (visibleBounds.width * visibleBounds.height) / area;
  }

  /**
   * Gets the next item indices.
   * @returns The next item indices.
   */
  getNextItemIndices(): [number, number] {
    return [this.nextItemIndices[0], this.nextItemIndices[1]];
  }

  /**
 * Instantly jumps to the specified row index without animation.
 * Updates virtualY, focus, and row visibility immediately.
 * @param rowIndex - The target row index.
 * @param rowItemIndex - Optional target item index within the row.
 */
  jumpToRow(rowIndex: number, rowItemIndex?: number, force = false): void {
    console.debug(`Request to jump instantly to row ${rowIndex}, item ${rowItemIndex}`);
    const clampedIndices = this.determineClampedIndicesWhenGoTo(rowIndex, rowItemIndex);
    if (clampedIndices[0] === -1 || clampedIndices[1] === -1) {
      console.warn('Cannot jump to row - invalid indices determined');
      return;
    }
    this.jumpToIndices(clampedIndices[0], clampedIndices[1], force);
  }

  /**
   * Renders the collection view for the specified indices. Returns true if the rendering was successful, false otherwise.
   * @param clampedRowIndex - The clamped row index.
   * @param clampedItemIndex - The clamped item index.
   * @returns True if the rendering was successful, false otherwise.
   */
  renderForIndices(clampedRowIndex: number, clampedItemIndex: number): boolean {
    console.debug(`Rendering CollectionView for indices [${clampedRowIndex}, ${clampedItemIndex}]`);
    const targetRow = this.rows[clampedRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
    if (!targetRow) return false;

    if ((clampedRowIndex === this.focusedIndices[0] && clampedItemIndex === this.focusedIndices[1] && this.rows.length === 0)) {
      console.debug('Already at target indices, no jump needed');
      return false;
    }

    this.updateDirectionForNavigationTarget(clampedRowIndex, clampedItemIndex);

    // Register jump interaction to clear any queued key presses
    this.interactions.addInteraction({ type: CollectionViewInteractionType.jump });

    this.isAnimating = false;

    // For sticky rows, don't change virtualY to prevent the view from scrolling
    if (!this.stickyRows.includes(targetRow)) {
      // Compute absolute virtualY: row base + relative y for item within the row
      this.virtualY = this.verticalFocusAnimationStrategy.getTargetVirtualYPosition(targetRow, clampedRowIndex, clampedItemIndex, this.direction);
    }

    // jump to new position vertically
    this.targetVirtualY = this.virtualY;
    this.cachedFocusedRowVirtualY = this.virtualY;
    this.cachedNextRowVirtualY = this.virtualY;
    this.timeToTargetRow = 0;
    this.currentTimeToNextRow = 0;
    this.timeLeftFromPreviousAnimation = 0;
    this.updateRowVisibility();
    this.renderVisibleRows();

    // Ensure CustomViewRow at row 0 (hero) is visible when targeting it - on device it can be excluded
    // from the visible range if it has 0 height during layout, or due to timing.
    if (clampedRowIndex === 0 && this.rows[0] && this.rows[0].content?.settings?.rowType === 'CustomViewRow') {
      const row0 = this.rows[0] as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (!row0.isOnScreen) {
        row0.onEnterScreen();
      }
      const renderEvent = this.getRenderEvent();
      renderEvent.position = row0.renderedListPosition - this.virtualY;
      renderEvent.delta = 0;
      renderEvent.isForced = true;
      renderEvent.virtualX = undefined;
      renderEvent.source = this.lastRowKeyPress;
      renderEvent.reason = RenderEventReason.ApplyContentChanges;
      row0.render(renderEvent);
      this.releaseRenderEvent(renderEvent);
    }

    // jump to new position horizontally
    targetRow.jumpToItemIndex(clampedItemIndex);

    console.debug(`Jumped instantly to indices [${clampedRowIndex}, ${clampedItemIndex}] at virtualY=${this.virtualY}`);
    // Reset guard flag before calling onInteractionComplete
    this.hasCalledOnInteractionComplete = false;
    this.onInteractionComplete('jumpToIndices');

    return true;
  }

  private updateDirectionForNavigationTarget(targetRowIndex: number, targetItemIndex: number): void {
    const currentRowIndex = this.focusedIndices[0];
    const currentItemIndex = this.focusedIndices[1];
    if (targetRowIndex !== currentRowIndex) {
      this.requestedDirectionToMove = Direction.Vertical;
      this.direction = targetRowIndex > currentRowIndex ? 1 : -1;
      return;
    }
    if (targetItemIndex !== currentItemIndex) {
      this.requestedDirectionToMove = Direction.Horizontal;
      this.direction = targetItemIndex > currentItemIndex ? 1 : -1;
    }
  }

  /**
   * Returns the index of the first visible row that can receive focus
   * (a CustomViewRow or a row with content items). Returns -1 if none found or empty.
   */
  getFirstFocusableRowIndex(): number {
    if (this.numberOfItems <= 0) {
      console.warn('No items in collection view to find first focusable row');
      return -1;
    }
    for (let i = 0; i < this.rows.length; i++) {
      if (this.isRowFocusable(i)) return i;
    }
    return -1;
  }


  /**
   * Finds the first focusable row: from startIndex to end, then from startIndex - 1 down to 0.
   * Uses the same focusable criteria as getFirstFocusableRowIndex. Returns -1 if none found.
   */
  findFirstFocusableRowFrom(startIndex: number): number {
    if (this.rows.length <= 0) return -1;
    const clampedStartIndex = clamp(startIndex, 0, this.rows.length - 1);
    for (let i = clampedStartIndex; i < this.rows.length; i++) {
      if (this.isRowFocusable(i)) return i;
    }
    for (let j = clampedStartIndex - 1; j >= 0; j--) {
      if (this.isRowFocusable(j)) return j;
    }
    return -1;
  }

  /**
   * Checks if a row is focusable.
   * @param rowIndex - The row index.
   * @returns True if the row is focusable, false otherwise.
   */
  isRowFocusable(rowIndex: number): boolean {
    const row = this.rows[rowIndex];
    if (!row || row.isHidden || !row.isFocusable) return false;
    const isCustomRow = row.content?.settings?.rowType === 'CustomViewRow';
    if (isCustomRow) return true;
    return !!(row.content?.items && row.content.items.length > 0);
  }

  /**
   * Instantly jumps to the specified [row,item] without animation.
   */
  private jumpToIndices(clampedRowIndex: number, clampedItemIndex: number, force = false): void {
    if (this.renderForIndices(clampedRowIndex, clampedItemIndex)) {
      // Unfocus the current item before moving. Only leave a focus footprint
      // when leaving the row; moving horizontally within the same row must
      // clear the previous cell back to normal.
      const prevRow = this.focusedIndices[0];
      const prevItem = this.focusedIndices[1];
      if (prevRow !== clampedRowIndex || prevItem !== clampedItemIndex) {
        this.collectionViewFocusManager.applyCellViewStatus(prevRow, prevItem, false, prevRow !== clampedRowIndex);
        if (this.isInFocusChain()) {
          this.dispatchRowItemFocusEventForFocus(false);
        }
      }

      // Update indexes
      this.focusedIndices = [clampedRowIndex, clampedItemIndex];
      this.startIndices = [clampedRowIndex, clampedItemIndex];
      this.targetIndices = [clampedRowIndex, clampedItemIndex];

      // Update focused cell X position for FocusOnClosestItem strategy
      this.updateFocusedCellXPosition();

      // Apply focus to the new row and render focus info
      this.collectionViewFocusManager.applyFocusToRow(this.isInFocusChain());
      this.collectionViewFocusManager.setAndRenderFocusInfo(this.getFocusInfo(clampedRowIndex, clampedItemIndex));
      if (this.isInFocusChain()) {
        this.dispatchRowItemFocusEventForFocus(true);
      }

      //TODO - this is a workaround to ensure the sticky row is rendered correctly after data source changes
      // the issue can appear, for example, when a sticky row loses focus (because it has no items, change of isHidden prop, etc) but still has sticky flag set. As a result CollectionView will not render the row correctly. We need to decide when to set the sticky flag to false/true (during different dataSource manipulations, and taking into account batch operations).
      const row = this.getRowForIndex(clampedRowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (row) {
        this.handleHeaderRowsIfNeeded(row);
      }
    }
  }


  /**
  * Instantly jumps to the specified row index without animation.
  * Updates virtualY, focus, and row visibility immediately.
  * @param rowIndex - The target row index.
  * @param itemIndex - Optional target item index within the row.
  */
  scrollToRow(rowIndex: number, itemIndex?: number, force = false): void {
    //TODO!: The current implementation of scrollToRow has an issue that can be observed when scrollToRow is called for a GridRow in certain cases.
    if (this.blockInputEvents) {
      console.warn('Currently animating another request - ignoring request to go to row with animation');
      return;
    }
    console.debug(`Request to jump with animation to row ${rowIndex}, item ${itemIndex}`);
    const clampedIndices = this.determineClampedIndicesWhenGoTo(rowIndex, itemIndex);
    if (clampedIndices[0] === -1 || clampedIndices[1] === -1) {
      console.warn('Cannot animate to row - invalid indices determined');
      return;
    }
    this.scrollToIndices(clampedIndices[0], clampedIndices[1], force);
  }

  /**
   * Instantly animates to the specified [row,item].
   */
  private scrollToIndices(clampedRowIndex: number, clampedItemIndex: number, force = false): void {
    if (this.rows.length === 0) {
      console.warn('No rows in collection view to jump to');
      return;
    };

    const targetRow = this.rows[clampedRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
    if (!targetRow) {
      console.warn('No target row found to jump for index', clampedRowIndex);
      return;
    };

    if ((clampedRowIndex === this.focusedIndices[0] && clampedItemIndex === this.focusedIndices[1]) && !force) {
      console.warn('Already at target indices, no jump needed');
      return;
    }

    // Register animateTo interaction to clear any queued key presses
    this.interactions.addInteraction({ type: CollectionViewInteractionType.animation });

    if (this.focusedIndices[0] === clampedRowIndex) {
      this.requestedDirectionToMove = Direction.Horizontal;
      this.direction = clampedItemIndex > this.focusedIndices[1] ? 1 : -1;
    } else {
      this.requestedDirectionToMove = Direction.Vertical;
      this.direction = clampedRowIndex > this.focusedIndices[0] ? 1 : -1;
      const targetRowFocusedIndex = clamp(targetRow.focusedIndex, 0, targetRow.layout.numberOfItems - 1);
      if (clampedItemIndex !== targetRowFocusedIndex) {
        console.info('Clamped item index is not the same as the target row focused index, will use the target row focused index', clampedItemIndex, targetRowFocusedIndex);
        const itemIndexScrollTo = targetRow.layout.getItemIndexWhileScrollToIndices(clampedItemIndex);
        if (itemIndexScrollTo !== clampedItemIndex) {
          this.pendingHorizontalItemIndex = clampedItemIndex;
          clampedItemIndex = targetRowFocusedIndex;
        }
      }
    }

    this.blockInputEvents = true;
    // Here we set this.isLongPress = true which allow us to use longpress animations logic when scroll to row is called
    this.isLongPress = true;
    this.startAnimatingBetweenIndices(clampedRowIndex, clampedItemIndex, 1);
  }

  private determineClampedIndicesWhenGoTo(rowIndex: number, itemIndex?: number): [number, number] {
    if (this.numberOfItems <= 0) {
      console.warn('No items in collection view to jump to');
      return [-1, -1];
    }
    const clampedRowIndex = clamp(rowIndex, 0, this.numberOfItems - 1);
    let validRowIndex = clampedRowIndex;
    const targetRow = this.rows[clampedRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
    if (!targetRow) {
      console.warn('No target row found to jump for index', clampedRowIndex);
      return [-1, -1];
    }
    if (targetRow.isHidden || !targetRow.isFocusable) {
      // Try next rows toward the end
      let found = false;
      for (let i = clampedRowIndex + 1; i < this.numberOfItems; i++) {
        const row = this.rows[i] as BaseCollectionViewRow<BaseCollectionViewLayout>;
        if (row && !row.isHidden && row.isFocusable) {
          validRowIndex = i;
          found = true;
          break;
        }
      }
      if (!found) {
        // Try previous rows toward the beginning
        for (let i = clampedRowIndex - 1; i >= 0; i--) {
          const row = this.rows[i] as BaseCollectionViewRow<BaseCollectionViewLayout>;
          if (row && !row.isHidden && row.isFocusable) {
            validRowIndex = i;
            found = true;
            break;
          }
        }
      }
      if (!found) {
        console.warn('No valid row found to jump to');
        return [-1, -1];
      }
    }
    const finalRow = this.rows[validRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
    let clampedItemIndex: number;
    const numItems = finalRow.layout.numberOfItems;
    if (itemIndex !== undefined) {
      clampedItemIndex = clamp(itemIndex, 0, Math.max(0, numItems - 1));
    } else {
      clampedItemIndex = clamp(finalRow.focusedIndex, 0, Math.max(0, numItems - 1));
    }
    return [validRowIndex, clampedItemIndex];
  }
  /*******************************************************************
   * Event Loops
   *******************************************************************/
  /**
   * Animates to a specific row and item index combination.
   */
  protected startAnimatingBetweenIndices(targetRowIndex: number, targetItemIndex: number, scrollSpeedIndex = 0, isLongPressEnd = false) {

    // If interrupting an existing animation, calculate remaining time for smooth transitions
    if (this.isAnimating) {
      if (scrollSpeedIndex === 0) {
        console.warn('Single row animation in progress, ignoring request to animate to indices', targetRowIndex, targetItemIndex);
        return;
      } else {
        // For fast/long press animations, capture remaining time from interrupted animation
        const remainingTime = Math.max(0, this.timeToNextRow - this.currentTimeToNextRow);
        this.timeLeftFromPreviousAnimation = remainingTime;
        console.debug('Interrupted animation, remaining time:', remainingTime);
      }
    } else {
      // Reset time left when starting a fresh animation
      this.timeLeftFromPreviousAnimation = 0;
    }

    // Don't animate if target is the same as current position
    if (targetRowIndex === this.focusedIndices[0] && targetItemIndex === this.focusedIndices[1]) {
      console.debug('Target indices are the same as current, no animation needed');
      return;
    }

    const targetRow = this.rows[targetRowIndex];
    if (!targetRow) return;

    this.isAnimating = true;
    this.timerService.frameClock?.requestFrame();
    // Reset guard flag when starting a new animation
    this.hasCalledOnInteractionComplete = false;
    this.startIndices = [this.focusedIndices[0], this.focusedIndices[1]];
    this.targetIndices = [targetRowIndex, targetItemIndex];
    this.scrollSpeedIndex = scrollSpeedIndex;
    this.timeToTargetRow = this.getTimeToTargetRow();

    this.targetVirtualY = this.verticalFocusAnimationStrategy.getTargetVirtualYPosition(targetRow, targetRowIndex, targetItemIndex, this.direction);
    this.cachedFocusedRowVirtualY = this.verticalFocusAnimationStrategy.getCachedFocusedRowVirtualY(targetRow, targetRowIndex, targetItemIndex, this.direction);

    // we need to set the next row virtual Y to the same as the focused row virtual Y initially because of logic in setNextFocusTrackingFieldsWhenLeavingRow()
    this.cachedNextRowVirtualY = this.cachedFocusedRowVirtualY;

    if (this.requestedDirectionToMove === Direction.Horizontal) {
      this.startAnimatingRowToItemIndex(targetItemIndex, scrollSpeedIndex > 0, targetRowIndex);
    }

    this.setNextFocusTrackingFieldsWhenLeavingRow(isLongPressEnd);

    // When ending longpress vertical scroll: continue the interrupted animation using remaining time
    // so the first frame interpolates to current position without jumping.
    if (isLongPressEnd && this.requestedDirectionToMove === Direction.Vertical) {
      this.timeToNextRow = this.fastScrollDuration;
      this.timeToTargetRow = this.fastScrollDuration;
      this.currentTimeToNextRow = this.timeToNextRow - this.timeLeftFromPreviousAnimation;
    }
  }

  /**
   * Animates the view to the specified item index within the specified row.
   * @param index - The item index.
   * @param fast - Whether to animate quickly.
   * @param rowIndex - The row index, if not provided, the currently focused row will be used.
   */
  private startAnimatingRowToItemIndex(index: number, fast = false, rowIndex?: number) {
    const targetRowIndex = rowIndex ?? this.focusedIndices[0];
    const row = this.rows[targetRowIndex];
    console.debug('Animating to row ', row.index, ' item ', index, ' fast:', fast);
    if (row !== undefined) {
      row.prepareForAnimationToItemIndex(index, fast);
    }
  }

  readonly ticksOnDemand = true;

  /**
   * Handles the tick event, processes the input, and updates the view accordingly.
   * @param delta - The time delta since the last tick.
   */
  _tick(delta: number): void {
    // this.processInput(event);
    this.processPendingInteractionReplay();

    if (this.isContentSet) {
      //what will make animate?
      //1. targetIndices[0] !== startIndices[0]
      //2. subIndexes have changed
      //   a. grid or list - needs to move list - this might not be true though
      //   b. BUT horizontal row.. needs to animate it's children.. but we don't care about that now.
      if (this.targetIndices[0] !== this.startIndices[0] || this.targetIndices[1] !== this.startIndices[1]) {
        this.animateBetweenIndices(delta);
        // A final tick clears the input guard and runs any queued replay.
        this.timerService.frameClock?.requestFrame();
      } else {
        this.blockInputEvents = false;
      }
    }
  }

  /*******************************************************************
   * Rendering
   *******************************************************************/

  /**
   * Renders the currently focused row in the collection view.
   * @param delta - The time delta since the last render.
   */
  private renderCurrentRow(delta: number) {
    const row = this.getFocusedRow() as BaseCollectionViewRow<BaseCollectionViewLayout>;

    if (row !== undefined) {
      // Sticky rows have been reparented into the pinned layer. Reusing their list-space Y while
      // horizontally scrolling moves both the row cells and the pooled focus target off the pin.
      const rowY = row.isSticky ? row.screenYPosition : row.renderedListPosition - this.virtualY;
      const renderEvent = this.getRenderEvent();
      renderEvent.delta = delta;
      renderEvent.position = rowY;
      renderEvent.isForced = false;
      renderEvent.virtualX = undefined;
      renderEvent.source = this.lastRowKeyPress;
      row.render(renderEvent);
      this.releaseRenderEvent(renderEvent);
      if (!row.isAnimating) {
        this.isAnimating = false;
        this.timeLeftFromPreviousAnimation = 0;
        this.startIndices = [this.targetIndices[0], this.targetIndices[1]];
        this.focusedIndices[0] = this.targetIndices[0];
        this.focusedIndices[1] = this.targetIndices[1];
        this.collectionViewFocusManager.setNextFocusInfo(this.getFocusInfo(this.focusedIndices[0], this.focusedIndices[1]));
        if (!this.collectionViewFocusManager.completeLongPressFocusTransition?.()) {
          this.collectionViewFocusManager.renderNextFocusInfo();
        }
        console.debug('finished animation, VY', this.virtualY, 'indices', this.startIndices, 'vy', this.virtualY);
        this.onInteractionComplete('renderCurrentRow');
      }
    }
  }


  private getRenderEvent(): RenderEvent {
    let renderEvent = this.cachedRenderEvents.pop();
    if (!renderEvent) {
      console.warn('No render event available, creating a new one');
      renderEvent = {} as RenderEvent;
    }
    return renderEvent;
  }

  private releaseRenderEvent(renderEvent: RenderEvent) {
    this.cachedRenderEvents.push(renderEvent);
  }

  private schedulePendingInteractionReplay(nextInteraction: ICollectionInteraction): void {
    if (
      nextInteraction.type !== CollectionViewInteractionType.press &&
      nextInteraction.type !== CollectionViewInteractionType.longPress
    ) {
      console.debug('CollectionViewInteractions: Skipping replay of API-initiated interaction:', nextInteraction.type);
      if (this.interactions.nextActions.length === 0) {
        this.completeRapidPressFocusTransition();
        this.interactions.reset();
        this.hasCalledOnInteractionComplete = false;
      }
      return;
    }

    if (!nextInteraction.key) {
      console.warn('CollectionViewInteractions: Cannot replay interaction - missing key:', nextInteraction);
      if (this.interactions.nextActions.length === 0) {
        this.completeRapidPressFocusTransition();
        this.interactions.reset();
        this.hasCalledOnInteractionComplete = false;
      }
      return;
    }

    console.debug('CollectionViewInteractions: Interaction complete, scheduling queued interaction replay:', nextInteraction);
    this.pendingInteractionReplay = nextInteraction;
    this.timerService.frameClock?.requestFrame();
  }

  private processPendingInteractionReplay(): void {
    const nextInteraction = this.pendingInteractionReplay;
    if (!nextInteraction) return;
    this.pendingInteractionReplay = undefined;

    if (!nextInteraction.key) {
      console.warn('CollectionViewInteractions: Cannot replay interaction - missing key:', nextInteraction);
      if (this.interactions.nextActions.length === 0) {
        this.completeRapidPressFocusTransition();
        this.interactions.reset();
        this.hasCalledOnInteractionComplete = false;
      }
      return;
    }

    const syntheticInputEvent: HsInputEvent & { isReplayed?: boolean } = {
      view: this,
      type: HsInputEventType.Key,
      key: nextInteraction.key,
      keyState: nextInteraction.type === CollectionViewInteractionType.longPress ? KeyState.LongPress : KeyState.Press,
      timestamp: HsDate.now(),
      sourceAdapter: 'collectionView',
      sceneX: 0,
      sceneY: 0,
      consumed: false,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      direction: this.getDirectionFromKey(nextInteraction.key) as any,
      preventDefault: false,
      isReplayed: true,
    };

    console.debug('CollectionViewInteractions: Replaying interaction as keypress:', syntheticInputEvent.key, syntheticInputEvent.keyState);

    const wasAnimating = this.isAnimating;
    this.onInputEvent(syntheticInputEvent);

    if (!this.isAnimating && !wasAnimating) {
      const followingInteraction = this.interactions.popInteraction();
      if (followingInteraction) {
        console.debug('CollectionViewInteractions: Replayed interaction could not be completed, scheduling next queued interaction');
        this.schedulePendingInteractionReplay(followingInteraction);
      } else {
        console.debug('CollectionViewInteractions: Replayed interaction could not be completed and queue is empty, resetting interaction state');
        this.completeRapidPressFocusTransition();
        this.interactions.reset();
        this.hasCalledOnInteractionComplete = false;
      }
    } else if (this.isAnimating) {
      this.hasCalledOnInteractionComplete = false;
      this.interactions.isInteracting = true;
      console.debug('CollectionViewInteractions: Replayed interaction started animation, keeping isInteracting = true');
    }
  }

  /** Reveals the settled endpoint once an overlapping ordinary-press queue is exhausted. */
  private completeRapidPressFocusTransition(): void {
    if (!this.isRapidPressFocusTransitionActive) {
      return;
    }
    this.collectionViewFocusManager.completeRapidPressFocusTransition?.();
    this.isRapidPressFocusTransitionActive = false;
  }

  /**
   * Called when an interaction (animation or jump) completes.
   * Pops the next queued interaction and replays it as a keypress if it's a press/longPress interaction.
   */
  private onInteractionComplete(reason: string): void {
    console.debug('CollectionViewInteractions: onInteractionComplete. Reason: ', reason);
    // Prevent duplicate calls from multiple sources (renderCurrentRow + animateBetweenIndices fallback)
    if (this.hasCalledOnInteractionComplete) {
      console.debug('CollectionViewInteractions: onInteractionComplete already called for this animation, skipping duplicate call');
      return;
    }
    this.hasCalledOnInteractionComplete = true;

    console.debug('CollectionViewInteractions: onInteractionComplete', this.interactions.nextActions.length);

    const nextInteraction = this.interactions.popInteraction();
    if (nextInteraction) {
      this.schedulePendingInteractionReplay(nextInteraction);
    } else {
      console.debug('CollectionViewInteractions: Interaction complete, no queued interactions');
      // No more interactions in queue - reset interaction state if we're not animating
      if (!this.isAnimating) {
        this.interactions.isInteracting = false;
        this.completeRapidPressFocusTransition();
      }
      this.scheduleLayoutSettled(reason);
      this.hasCalledOnInteractionComplete = false;
    }
  }

  /**
   * Gets the Direction enum value from a Key (using bridge-lib Direction for HsInputEvent).
   * @param key - The key to get direction for.
   * @returns The Direction value corresponding to the key.
   */
  private getDirectionFromKey(key: Key): string {
    switch (key) {
      case Key.Up:
        return 'up';
      case Key.Down:
        return 'down';
      case Key.Left:
        return 'left';
      case Key.Right:
        return 'right';
      default:
        return 'none';
    }
  }

  /**
   * Animates the view between the start index and the target index.
   * @param delta - The time delta since the last animation step.
   */
  private animateBetweenIndices(delta: number) {
    let scrollJankStartMs = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('animate-start', `delta=${delta} startRow=${this.startIndices[0]} startCell=${this.startIndices[1]} focusedRow=${this.focusedIndices[0]} focusedCell=${this.focusedIndices[1]} targetRow=${this.targetIndices[0]} targetCell=${this.targetIndices[1]} nextRow=${this.nextItemIndices[0]} nextCell=${this.nextItemIndices[1]} virtualY=${this.virtualY} targetY=${this.targetVirtualY} direction=${this.direction}`);
    }
    // Early returns before tracing
    if (this.targetIndices[0] < 0) {
      console.debug('indexes are the same or out of range - not animating S:', this.startIndices, 'T:', this.targetIndices);
      this.isAnimating = false;
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('animate-end', `reason=invalid-target durationMs=${scrollJankDuration(scrollJankStartMs)} focusedRow=${this.focusedIndices[0]} targetRow=${this.targetIndices[0]} virtualY=${this.virtualY}`);
      }
      return;
    }

    if (this.targetIndices[0] >= this.numberOfItems) {
      console.warn('Attempt to animate past last item - not animating');
      this.targetIndices[0] = this.numberOfItems - 1;
    }

    if (this.requestedDirectionToMove === Direction.Horizontal) {
      console.debug('already at targetY, will animate current row only');
      const wasAnimating = this.isAnimating;
      this.renderCurrentRow(delta);

      // TODO: Check if horizontal animation completed - we might move this logic later
      // This handles horizontal/grid row animation completion since we return early and never reach
      // the completion check at the end of animateBetweenIndices()
      // renderCurrentRow() calls onInteractionComplete when row.isAnimating becomes false,
      // but we also check here in case the row animation completed but renderCurrentRow()
      // didn't catch it (e.g., if row.isAnimating was already false before renderCurrentRow() was called)
      const row = this.getFocusedRow() as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (row && !row.isAnimating && wasAnimating && !this.isAnimating) {
        // Animation just completed - renderCurrentRow() should have handled it, but call it here as fallback
        this.onInteractionComplete('animateBetweenIndices - horizontal animation completed');
      }

      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('animate-end', `reason=horizontal durationMs=${scrollJankDuration(scrollJankStartMs)} focusedRow=${this.focusedIndices[0]} focusedCell=${this.focusedIndices[1]} targetRow=${this.targetIndices[0]} targetCell=${this.targetIndices[1]} virtualY=${this.virtualY}`);
      }
      return;
    }

    console.debug('AAAA animateBetweenIndices', 'targetIndices', this.targetIndices, 'startIndices', this.startIndices, 'focusedIndices', this.focusedIndices, 'nextIndices', this.nextItemIndices);

    const targetY = this.targetVirtualY;

    this.currentTimeToNextRow += delta;

    let percentToNextRow = 0;
    if (this.timeToNextRow > 0) {
      percentToNextRow = clamp(this.currentTimeToNextRow / this.timeToNextRow, 0, 1);
    } else if (this.isAnimating) {
      // Complete an instant move without treating initial focus placement as a completed scroll.
      percentToNextRow = 1;
      this.timeToTargetRow = 0;
    }
    if (this.scrollSpeedIndex === 0) {
      percentToNextRow = 1 - (1 - percentToNextRow) ** 2.5;
    }
    if (percentToNextRow === 1) {
      this.timeToTargetRow -= this.timeToNextRow;
    }


    this.virtualY = this.cachedFocusedRowVirtualY + (this.cachedNextRowVirtualY - this.cachedFocusedRowVirtualY) * percentToNextRow;

    if (this.timeToTargetRow <= 0) {
      this.isAnimating = false;
      this.virtualY = targetY;

      const targetRowIndex = this.targetIndices[0];
      const targetRow = this.rows[targetRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (targetRow) {
        const targetCellIndex = this.targetIndices[1];
        const nextItemIndex = this.nextItemIndices[1];
        const targetItemIndex = this.pendingHorizontalItemIndex !== undefined ? this.pendingHorizontalItemIndex : targetCellIndex;
        if (nextItemIndex !== targetItemIndex) {
          console.debug('Also need to animate within the target row to item ', targetCellIndex);
          this.startIndices = [targetRowIndex, nextItemIndex];
          this.focusedIndices = [targetRowIndex, nextItemIndex];
          this.requestedDirectionToMove = Direction.Horizontal;
          this.targetIndices[1] = targetItemIndex;
          this.direction = targetItemIndex > nextItemIndex ? 1 : -1;
          this.pendingHorizontalItemIndex = undefined;
          this.startAnimatingRowToItemIndex(targetItemIndex, this.scrollSpeedIndex > 0, targetRowIndex);
        } else {
          console.debug('No need to animate within the target row, already at item ', targetCellIndex);
          this.startIndices = [targetRowIndex, targetCellIndex];
          this.focusedIndices = [targetRowIndex, targetCellIndex];
          if (this.focusedSupplementary && this.focusedSupplementary.rowIndex !== this.focusedIndices[0]) {
            this.clearSupplementaryFocus(true);
          }
          this.collectionViewFocusManager.setNextFocusInfo(this.getFocusInfo(this.focusedIndices[0], this.focusedIndices[1]));
        }
      }
    }

    this.updateFocusTracker(percentToNextRow);
    console.debug('AAAA animateBetweenIndices', 'percentToNextRow', percentToNextRow, 'targetY', targetY, 'virtualY', this.virtualY);
    if (percentToNextRow >= 1) {
      console.debug(`AA FP completed focus on item ${this.cachedNextRowVirtualY}`);
      if (this.virtualY !== targetY || this.timeToTargetRow > 0) {
        console.debug('AA FP but not at targetY or timeToTargetRow > 0, will continue animating');
        this.setNextFocusTrackingFieldsWhenLeavingRow();
      }
      const focusedRow = this.getFocusedRow() as BaseCollectionViewRow<BaseCollectionViewLayout>;
      // When moving up (direction -1) with focus on a section header row, skip
      // handleHeaderRowsIfNeeded so we do not immediately re-stick that header after
      // releaseStickyWhenMovingVerticallyTowardListStart removed it.
      const deferStickyReconcile =
        this.requestedDirectionToMove === Direction.Vertical &&
        this.direction === -1 &&
        focusedRow?.sectionHeader;
      if (!deferStickyReconcile && focusedRow) {
        this.handleHeaderRowsIfNeeded(focusedRow);
      }
      this.updateRowVisibility();
    }


    this.renderVisibleRows(RenderEventReason.VerticalScroll);

    // Let the active strategy finalize any state deferred until destination row geometry has
    // actually rendered. This occurs after focus completion for tall/custom row transitions.
    if (percentToNextRow >= 1 && !this.isAnimating && this.virtualY === targetY) {
      this.collectionViewFocusManager.onFocusIndicatorLayoutSettled?.();
    }

    // Call onInteractionComplete at the end if we're at target and animation is complete
    if (percentToNextRow >= 1 && !this.isAnimating && this.virtualY === targetY && this.requestedDirectionToMove !== Direction.Horizontal) {
      this.onInteractionComplete('animateBetweenIndices');
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('animate-end', `reason=vertical durationMs=${scrollJankDuration(scrollJankStartMs)} percent=${percentToNextRow} focusedRow=${this.focusedIndices[0]} focusedCell=${this.focusedIndices[1]} targetRow=${this.targetIndices[0]} targetCell=${this.targetIndices[1]} virtualY=${this.virtualY} targetY=${targetY} isAnimating=${this.isAnimating}`);
    }
  }

  /**
   * Easing function for smooth animation.
   * @param currentTime - The current animation time.
   * @param startValue - The starting value.
   * @param changeInValue - The change in value.
   * @param duration - The duration of the animation.
   * @returns The eased value.
   */
  private easeOutCubic(currentTime: number, startValue: number, changeInValue: number, duration: number) {
    currentTime = currentTime / duration - 1;
    return changeInValue * (currentTime * currentTime * currentTime + 1) + startValue;
  }

  /**
   * Gets the time required to move to the next row.
   * @returns The time in milliseconds.
   */
  private getTimeToNextRow(): number {
    const baseTime = this.scrollSpeedIndex > 0 ? this.fastScrollDuration : this.baseAnimationDuration;

    if (baseTime <= 0) return 0;
    if (this.timeLeftFromPreviousAnimation > 0) {
      const percentDone = 1 - (this.timeLeftFromPreviousAnimation / baseTime);
      const remainingPercent = clamp(1 - percentDone, 0.1, 1);
      console.debug('getTimeToNextRow - percentDone', percentDone, 'remainingPercent', remainingPercent, 'baseTime', baseTime);
      return remainingPercent * baseTime;
    }
    console.debug('getTimeToNextRow - baseTime', baseTime);
    return baseTime;
  }

  /**
   * Gets the total time required to move to the target row.
   * @returns The time in milliseconds.
   */
  private getTimeToTargetRow(): number {
    if ((this.targetIndices[0] === this.startIndices[0] && this.targetIndices[1] === this.startIndices[1]) || this.targetIndices[0] < 0) {
      return 0;
    }
    const virtualRowsCount = this.getVirtualRowsCountToMove(this.startIndices, this.targetIndices);
    console.info('getTimeToTargetRow', 'virtualRowsCount: ', virtualRowsCount, 'result time: ', this.timeLeftFromPreviousAnimation + this.getTimeToNextRow() * virtualRowsCount);
    return this.timeLeftFromPreviousAnimation + this.getTimeToNextRow() * virtualRowsCount;
  }

  private getVirtualRowsCountToMove(startIndices: number[], endIndices: number[]): number {
    const startRowIndex = startIndices[0];
    const endRowIndex = endIndices[0];

    const direction = this.direction;
    if (startRowIndex === endRowIndex) {
      console.debug('getVirtualRowsCountToMove - same row', startIndices, endIndices, direction);
      const row = this.rows[startRowIndex];
      if (row.isHidden) {
        return 0;
      }
      return Math.abs(row.layout.getVirtualRowIndex(startIndices[1]) - row.layout.getVirtualRowIndex(endIndices[1]));
    }
    console.debug('getVirtualRowsCountToMove - different rows', startIndices, endIndices, direction);

    let count = 0;
    //TODO: FIXTRASPILER
    for (let i = startRowIndex; startRowIndex <= endRowIndex ? i <= endRowIndex : i >= endRowIndex; i += direction) {
      const row = this.rows[i];
      if (row.isHidden || !row.isFocusable) {
        continue;
      }
      if (i === startRowIndex) {
        const virtualRowIndex = row.layout.getVirtualRowIndex(startIndices[1]);
        const rowCount = row.layout.getVirtualRowsCount();
        // FIX: TRASPILER
        // count += direction === 1 ? rowCount - virtualRowIndex : virtualRowIndex + 1;
        if (direction === 1) {
          count += rowCount - virtualRowIndex;
        } else {
          count += virtualRowIndex + 1;
        }
      } else if (i === endRowIndex) {
        const virtualRowIndex = row.layout.getVirtualRowIndex(endIndices[1]);
        const rowCount = row.layout.getVirtualRowsCount();
        // FIX: TRASPILER
        // count += direction === 1 ? virtualRowIndex + 1 : rowCount - virtualRowIndex;
        if (direction === 1) {
          count += virtualRowIndex + 1;
        } else {
          count += rowCount - virtualRowIndex;
        }
      } else {
        const virtualRowsCount = row.layout.getVirtualRowsCount();
        count += virtualRowsCount;
      }
    }
    return count > 0 ? count - 1 : 0;
  }

  /**
   * Renders the rows that are currently visible within the viewport.
   *
   * This method calculates the first and last visible rows based on the current
   * vertical scroll position (`virtualY`) and the height of the viewport (`viewportHeight`).
   * It then iterates through the rows, rendering only those that are visible.
   *
   * The method performs the following steps:
   * 1. Determines the first visible row by finding the row at the current scroll position.
   * 2. Iterates through the rows to determine the last visible row based on the viewport height.
   * 3. Clears the `visibleRows` array.
   * 4. Renders each row that is within the visible range.
   *
   * @private
   */
  private renderVisibleRows(reason: RenderEventReason = RenderEventReason.None) {
    // console.info('AA renderVisibleRows [2]', 'FIRST', firstVisibleRow, 'LAST', lastVisibleRow, currentY, this.virtualY, this.viewportHeight, this.rows.length, this.numberOfItems)

    const renderEvent = this.getRenderEvent();
    renderEvent.delta = 0;
    renderEvent.isForced = true;
    renderEvent.virtualX = undefined;
    renderEvent.source = this.lastRowKeyPress;
    renderEvent.reason = reason;
    const firstRow = this.firstVisibleRow;
    const lastRow = this.lastVisibleRow;
    const virtualY = this.virtualY;
    const renderOnlyOnscreenRows = this.renderOnlyOnscreenRows;
    const viewportHeight = this.viewportHeight;
    const rows = this.rows;
    const rowsLength = rows.length;

    for (let i = firstRow; i <= lastRow; i++) {
      if (i >= 0 && i < rowsLength) {
        const row = rows[i];
        if (!row.isSticky && row.layout.numberOfItems !== 0) {
          const rowY = row.renderedListPosition - virtualY;
          if (renderOnlyOnscreenRows && (rowY >= viewportHeight || rowY + row.getHeight() <= 0)) {
            // Off-screen (e.g. warmup) row — skip the per-frame re-render; it renders when scrolled into view.
            continue;
          }
          renderEvent.position = rowY;
          row.render(renderEvent);
        }
      }
    }
    this.releaseRenderEvent(renderEvent);
  }

  /**
   * Finds the index of the first visible row based on the given virtual Y position.
   * This method uses a binary search algorithm to efficiently locate the row.
   *
   * @param virtualY - The virtual Y position to find the first visible row for.
   * @returns The index of the first visible row, clamped between 0 and the number of items minus one.
   */
  private findFirstVisibleRow(virtualY: number) {
    //TODO: Need to investigated this logic later
    // const filteredRows = this.rows.filter(row => row.getHeight() > 0);
    const filteredRows = this.rows;
    let low = 0;
    let high = filteredRows.length - 1;

    while (low <= high) {
      const mid = low + Math.floor((high - low) / 2);
      const row = filteredRows[mid];
      const rowBottomY = row.renderedListPosition + row.getHeight();

      if (rowBottomY > virtualY) {
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }

    return clamp(low, 0, filteredRows.length - 1);
  }

  /**
   * Updates the visibility of rows in the collection view.
   *
   * This method calculates the currently visible rows and updates the `currentIndex`
   * to the first visible row. It then iterates through all rows and triggers the
   * `onEnterScreen` method for rows that have become visible and the `onExitScreen`
   * method for rows that have gone off-screen.
   *
   */
  private updateRowVisibility() {
    const visibleRows = this.calculateVisibleRows();
    this.firstVisibleRow = visibleRows.firstVisible;
    this.lastVisibleRow = visibleRows.lastVisible;

    console.debug('AA updateRowVisibility', 'FIRST: ', this.firstVisibleRow, 'LAST: ', this.lastVisibleRow);

    this.updateRowFocusabilityWithinRange(this.firstVisibleRow, this.lastVisibleRow);
  }

  private updateRowFocusabilityWithinRange(firstVisible: number, lastVisible: number) {
    console.debug('AA updateRowFocusabilityWithinRange', 'FIRST: ', firstVisible, 'LAST: ', lastVisible);

    const rows = this.rows;
    const rowsLength = rows.length;

    for (let rowIndex = 0; rowIndex < rowsLength; rowIndex++) {
      const row = rows[rowIndex];

      if (rowIndex >= firstVisible && rowIndex <= lastVisible) {
        if (!row.isOnScreen && !row.isHidden) {
          row.lastRenderedY = row.renderedListPosition - this.virtualY;
          row.onEnterScreen();
        }
      } else {
        if (row.isOnScreen && !row.isSticky) {
          row.onExitScreen();
        }
      }
    }
  }

  /**
   * Calculates the range of visible rows within the viewport.
   *
   * Uses each row's {@link IBaseCollectionViewRow.renderedListPosition} (same stacking contract as
   * {@link invalidateRowLayout}, including peek-ahead / peek-into reductions between rows)
   * plus {@link getHeight} for the row's painted extent — mirroring {@link findFirstVisibleRow}.
   * Accumulating raw heights without rendered positions was incorrect when rows peek/overlap.
   *
   * @returns An object containing:
   * - `firstVisible`: The index of the first visible row.
   * - `lastVisible`: The index of the last visible row, clamped between 0 and the total number of items.
   */
  private calculateVisibleRows() {
    return this.calculateFirstVisibleRowForVirtualY(this.virtualY);
  }

  public refreshVisibleRows() {
    this.updateRowVisibility();
    this.renderVisibleRows();
    this.scheduleLayoutSettled('refreshVisibleRows');
  }

  private calculateFirstVisibleRowForVirtualY(virtualY: number) {
    const rows = this.rows;
    const rowsLength = rows.length;
    if (rowsLength === 0) {
      return { firstVisible: 0, lastVisible: 0 };
    }
    let firstVisibleRow = Math.max(this.findFirstVisibleRow(virtualY) - 1, 0);
    let lastVisibleRow = firstVisibleRow;

    const viewportBottom = virtualY + this.viewportHeight;
    const numberOfItems = this.numberOfItems;
    const direction = this.direction;

    if (firstVisibleRow >= rowsLength) {
      firstVisibleRow = rowsLength - 1;
      lastVisibleRow = firstVisibleRow;
    }

    let rowScanIndex = firstVisibleRow;

    while (rowScanIndex < rowsLength) {
      const row = rows[rowScanIndex];
      const rowHeight = row.getHeight();
      if (rowHeight === 0) {
        rowScanIndex += 1;
        continue;
      }

      const rowTop = row.renderedListPosition;
      const rowBottom = rowTop + rowHeight;

      // Half-open viewport [virtualY, viewportBottom): intersects iff top < bottom_edge && bottom > top_edge.
      // Do not use rowBottom > virtualY alone — a row fully below the viewport can still satisfy that.
      if (rowBottom > virtualY && rowTop < viewportBottom) {
        lastVisibleRow = rowScanIndex;
      }

      // renderedListPosition is non-decreasing with row index (invalidateRowLayout); once this row starts
      // at or below the viewport bottom, no later row can intersect [virtualY, viewportBottom).
      if (rowTop >= viewportBottom) {
        break;
      }

      rowScanIndex += 1;
    }

    lastVisibleRow++;
    if (direction < 0) {
      lastVisibleRow = clamp(lastVisibleRow, 0, numberOfItems - 1);
      firstVisibleRow = clamp(firstVisibleRow - 1, 0, numberOfItems - 1);
    } else {
      lastVisibleRow = clamp(lastVisibleRow + 1, 0, numberOfItems - 1);
      firstVisibleRow = clamp(firstVisibleRow, 0, numberOfItems - 1);
    }

    if (virtualY <= 0) {
      const warmupBottom = viewportBottom + this.viewportHeight;
      const maxRowIndex = Math.min(rowsLength, numberOfItems) - 1;
      while (lastVisibleRow < maxRowIndex) {
        const nextRow = rows[lastVisibleRow + 1];
        if (nextRow.getHeight() !== 0 && nextRow.renderedListPosition >= warmupBottom) {
          break;
        }
        lastVisibleRow++;
      }
    }

    return { firstVisible: firstVisibleRow, lastVisible: lastVisibleRow };
  }

  /*******************************************************************
   * External scroll API — used by scroll controllers (touch/mouse)
   *******************************************************************/

  /**
   * Sets the scroll offset directly for external scroll (touch drag, mouse wheel).
   * Only takes effect when no index animation is in progress.
   * Clamps to valid bounds and refreshes visible rows.
   * @returns true if the offset was applied, false if an animation is in progress.
   */
  setExternalScrollOffset(offsetY: number, extentStrategy: CollectionViewScrollExtentStrategy = 'hard-stop'): boolean {
    if (this.isAnimating) return false;
    if (!this.rows || this.rows.length === 0) return false;

    const bounds = this.getContentMetrics();
    const previousVirtualY = this.virtualY;
    const nextVirtualY = this.applyScrollExtentStrategy(offsetY, bounds.minScrollOffset, bounds.maxScrollOffset, extentStrategy);
    if (nextVirtualY === previousVirtualY && offsetY !== previousVirtualY) {
      return false;
    }
    this.virtualY = nextVirtualY;
    this.refreshVisibleRows();
    return true;
  }

  /**
   * Given a virtualY offset, returns the nearest row index using binary search.
   * Pure lookup — no side effects.
   */
  getNearestRowIndexForOffset(offsetY: number): number {
    if (!this.rows || this.rows.length === 0) return -1;
    return this.findFirstVisibleRow(offsetY);
  }

  /**
   * Returns the current scroll metrics for the collection view.
   * Used by scroll controllers to clamp deltas and compute momentum.
   */
  getContentMetrics(): { totalHeight: number; viewportHeight: number; currentOffset: number; minScrollOffset: number; maxScrollOffset: number } {
    if (!this.rows || this.rows.length === 0) {
      return { totalHeight: 0, viewportHeight: this.viewportHeight, currentOffset: 0, minScrollOffset: 0, maxScrollOffset: 0 };
    }
    const lastRow = this.getLastVisibleRow();
    if (lastRow === undefined) {
      return { totalHeight: 0, viewportHeight: this.viewportHeight, currentOffset: 0, minScrollOffset: 0, maxScrollOffset: 0 };
    }

    const totalHeight = lastRow.renderedListPosition + lastRow.getHeight();
    const minScrollOffset = this.getMinScrollOffset();
    const scrollInsetTop = this.getScrollInsetTop();
    const scrollInsetBottom = this.getScrollInsetBottom();
    // Preserve the established focus-area bound for every existing caller.
    // Opted-in inset scrolling instead uses the drawable viewport so a phone
    // collection can underlay navigation and still scroll its final row clear.
    const scrollViewportHeight = scrollInsetTop > 0 || scrollInsetBottom > 0
      ? this.viewportHeight
      : this.floatingFocusAreaHeight;
    const maxScrollOffset = Math.max(minScrollOffset, totalHeight - scrollViewportHeight + scrollInsetBottom);
    return {
      totalHeight,
      viewportHeight: this.viewportHeight,
      currentOffset: this.virtualY,
      minScrollOffset,
      maxScrollOffset,
    };
  }

  private getMinScrollOffset(): number {
    const scrollInsetTop = this.getScrollInsetTop();
    if (this.verticalFocusAnimationType === VerticalFocusAnimationType.Floating || !this.rows || this.rows.length === 0) return -scrollInsetTop;
    const firstRow = this.rows[0];
    return Math.min(0, (firstRow.renderedListPosition || 0) - (firstRow.screenYPosition || 0)) - scrollInsetTop;
  }

  getScrollInsetTop(): number {
    return Math.max(
      this.normalizeScrollInset(this.scrollInsets?.top),
      this.getInteractionSafeAreaInset('top')
    );
  }

  getScrollInsetBottom(): number {
    return Math.max(
      this.normalizeScrollInset(this.scrollInsets?.bottom),
      this.getInteractionSafeAreaInset('bottom')
    );
  }

  getScrollInsetLeft(): number {
    return Math.max(
      this.normalizeScrollInset(this.scrollInsets?.left),
      this.getInteractionSafeAreaInset('left')
    );
  }

  getScrollInsetRight(): number {
    return Math.max(
      this.normalizeScrollInset(this.scrollInsets?.right),
      this.getInteractionSafeAreaInset('right')
    );
  }

  getFocusAreaTop(): number {
    return Math.min(this.viewportHeight, this.getScrollInsetTop());
  }

  getFocusAreaBottom(): number {
    if (this.getScrollInsetTop() === 0 && this.getScrollInsetBottom() === 0) {
      return this.floatingFocusAreaHeight;
    }
    const unobstructedViewportBottom = Math.max(0, this.viewportHeight - this.getScrollInsetBottom());
    return Math.max(this.getFocusAreaTop(), Math.min(this.floatingFocusAreaHeight, unobstructedViewportBottom));
  }

  getFocusAreaLeft(): number {
    return Math.min(this.viewportWidth, this.getScrollInsetLeft());
  }

  getFocusAreaRight(): number {
    return Math.max(
      this.getFocusAreaLeft(),
      this.viewportWidth - this.getScrollInsetRight()
    );
  }

  private normalizeScrollInset(value: number | undefined): number {
    return Number.isFinite(value) ? Math.max(0, value as number) : 0;
  }

  private getInteractionSafeAreaInset(edge: 'top' | 'right' | 'bottom' | 'left'): number {
    if (this.safeAreaBehavior !== CollectionViewSafeAreaBehavior.FullViewportSafeFocus) {
      return 0;
    }
    const screenInfo = this.safeAreaDevice?.screenInfo;
    const insets = screenInfo?.interactionInsets ?? screenInfo?.safeAreaInsets;
    return this.normalizeScrollInset(insets?.[edge]);
  }

  handlePointerNavigationIntent(key: Key, source: CollectionViewPointerNavigationSource, keyState: KeyState = KeyState.Press): boolean {
    console.debug('CollectionView pointer navigation intent', key, source, keyState);
    return this.handleCollectionInputKey(key, keyState, false);
  }

  beginPointerScrollSession(point: CollectionViewPointerPoint): CollectionViewPointerScrollSessionInfo {
    const pointerRowTarget = this.resolvePointerRowTarget(point);
    const scrollRowTarget = pointerRowTarget ?? this.resolveNearestPointerRowTarget(point);
    const localPoint = this.getPointInLocalCoordinates(point);
    const metrics = this.getContentMetrics();
    const fallback = pointerRowTarget
      ? 'pointerRowTarget'
      : scrollRowTarget
        ? 'nearestPointerRow'
        : this.pointerIndicatorIndices
          ? 'pointerIndicator'
          : 'focusedIndices';
    const rowIndex = scrollRowTarget?.rowIndex ?? this.pointerIndicatorIndices?.[0] ?? this.focusedIndices[0];
    const itemIndex = scrollRowTarget?.itemIndex ?? this.pointerIndicatorIndices?.[1] ?? this.focusedIndices[1];
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    this.pointerScrollSession = {
      startPoint: point,
      startLocalPoint: localPoint,
      startOffsetY: this.virtualY,
      startRowIndex: rowIndex,
      startItemIndex: itemIndex,
      startRowVirtualX: row?.layout.virtualPosition ?? 0,
      canHandleHorizontalScroll: pointerRowTarget?.canHandleHorizontalScroll ?? this.isHorizontalPointerScrollableRow(row),
    };
    return {
      point,
      localPoint,
      pointerRowTarget,
      fallback,
      startRowIndex: rowIndex,
      startItemIndex: itemIndex,
      startRowVirtualX: row?.layout.virtualPosition ?? 0,
      canHandleHorizontalScroll: this.pointerScrollSession.canHandleHorizontalScroll,
      virtualY: this.virtualY,
      minScrollOffset: metrics.minScrollOffset,
      maxScrollOffset: metrics.maxScrollOffset,
      rowTop: row ? row.renderedListPosition - this.virtualY : undefined,
      rowBottom: row ? row.renderedListPosition - this.virtualY + row.getHeight() : undefined,
    };
  }

  updatePointerScrollSession(delta: CollectionViewPointerScrollDelta): boolean {
    if (!this.pointerScrollSession) {
      this.beginPointerScrollSession({ x: 0, y: 0 });
    }

    const localDelta = this.getPointerScrollDeltaInLocalCoordinates(delta);
    const axis = delta.axis ?? (Math.abs(localDelta.totalDeltaX) > Math.abs(localDelta.totalDeltaY) ? 'horizontal' : 'vertical');
    if (this.pointerScrollSession) {
      this.pointerScrollSession.axis = axis;
    }

    if (axis === 'horizontal') {
      if (!this.pointerScrollSession?.canHandleHorizontalScroll) return false;
      return this.applyPointerHorizontalDelta(localDelta.deltaX, localDelta.extentStrategy);
    }

    return this.setExternalScrollOffset(this.virtualY - localDelta.deltaY, localDelta.extentStrategy);
  }

  private getPointerScrollDeltaInLocalCoordinates(delta: CollectionViewPointerScrollDelta): CollectionViewPointerScrollDelta {
    const session = this.pointerScrollSession;
    if (!session) return delta;

    const frameEndPoint = {
      x: session.startPoint.x + delta.totalDeltaX,
      y: session.startPoint.y + delta.totalDeltaY,
    };
    const frameStartPoint = {
      x: frameEndPoint.x - delta.deltaX,
      y: frameEndPoint.y - delta.deltaY,
    };
    const localFrameStartPoint = this.getPointInLocalCoordinates(frameStartPoint);
    const localFrameEndPoint = this.getPointInLocalCoordinates(frameEndPoint);

    return {
      ...delta,
      deltaX: localFrameEndPoint.x - localFrameStartPoint.x,
      deltaY: localFrameEndPoint.y - localFrameStartPoint.y,
      totalDeltaX: localFrameEndPoint.x - session.startLocalPoint.x,
      totalDeltaY: localFrameEndPoint.y - session.startLocalPoint.y,
    };
  }

  endPointerScrollSession(point?: CollectionViewPointerPoint): boolean {
    const session = this.pointerScrollSession;
    this.pointerScrollSession = undefined;

    if (!session) return false;
    this.setPointerFocusIndicatorMode('committedFocus');

    if (session.axis === 'horizontal') {
      const rowIndex = clamp(session.startRowIndex, 0, Math.max(0, this.rows.length - 1));
      const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
      if (!row) return false;
      const itemIndex = this.getNearestItemIndexForRow(row);
      return this.commitHorizontalPointerScrollFocus(rowIndex, itemIndex);
    }

    if (session.axis === 'vertical') {
      const nearestRow = this.getNearestPointerFocusRowIndexForOffset(this.virtualY);
      if (nearestRow < 0) return false;
      const row = this.rows[nearestRow] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
      const itemIndex = row ? clamp(row.focusedIndex ?? 0, 0, Math.max(0, row.layout.numberOfItems - 1)) : 0;
      return this.commitPointerScrollFocus(nearestRow, itemIndex);
    }

    const pointerTarget = point ? this.resolvePointerTarget(point) : undefined;
    if (!pointerTarget) return false;
    this.scrollToRow(pointerTarget.rowIndex, pointerTarget.itemIndex);
    return true;
  }

  cancelPointerScrollSession(): void {
    this.pointerScrollSession = undefined;
    this.setPointerFocusIndicatorMode('committedFocus');
  }

  setPointerFocusIndicatorMode(mode: CollectionViewPointerFocusIndicatorMode): void {
    this.pointerFocusIndicatorMode = mode;
    if (mode === 'hidden') {
      this.suppressPointerFocusIndicator();
      return;
    }
    this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(false);
  }

  private exitPointerFocusModeForKeyboard(): void {
    if (this.pointerIndicatorIndices) {
      if (this.pointerIndicatorIndices[0] === this.focusedIndices[0] && this.pointerIndicatorIndices[1] === this.focusedIndices[1]) {
        this.pointerIndicatorIndices = undefined;
      } else {
        this.clearPointerIndicatorCellStatus(this.focusedIndices[0], this.focusedIndices[1]);
      }
    }
    this.pointerFocusIndicatorMode = 'committedFocus';
    this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(false);
  }

  suppressPointerFocusIndicator(): void {
    this.pointerFocusIndicatorMode = 'hidden';
    this.clearPointerIndicatorCellStatus(undefined, undefined, true);
    this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(true);
  }

  restorePointerFocusIndicatorAtPoint(point: CollectionViewPointerPoint): boolean {
    return this.focusItemAtPoint(point, { mode: 'hover', commit: true });
  }

  focusItemAtPoint(point: CollectionViewPointerPoint, options: CollectionViewPointerFocusOptions = { mode: 'hover', commit: true }): boolean {
    const target = this.resolvePointerTarget(point);
    if (!target) return false;
    const mode = options.mode ?? 'hover';
    const shouldCommit = options.commit ?? true;
    this.pointerFocusIndicatorMode = mode;
    if (target.supplementaryKind) {
      return this.focusSupplementary(target.rowIndex, target.supplementaryKind);
    }
    this.clearSupplementaryFocus(false);
    // Press-mode is the touch adapter path. It retains logical focus for selection,
    // accessibility and navigation, but must never paint the TV focus indicator.
    this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(mode === 'press');
    if (shouldCommit) {
      this.clearPointerIndicatorCellStatus();
      this.setPointerFocusToIndices(target.rowIndex, target.itemIndex);
      this.pointerIndicatorIndices = [target.rowIndex, target.itemIndex];
      return true;
    }

    this.setTransientPointerFocusToIndices(target.rowIndex, target.itemIndex);
    return true;
  }

  resolvePointerTarget(point: CollectionViewPointerPoint): CollectionViewPointerTarget | undefined {
    return this.resolvePointerTargetForPoint(point);
  }

  /**
   * Begins the short-lived interaction status for the fragment-backed cell at a
   * pointer point. CollectionView owns the status so pooled cells cannot retain
   * a press appearance after the touch finishes or the cell is recycled.
   */
  beginPointerInteractionAtPoint(point: CollectionViewPointerPoint): boolean {
    const target = this.resolvePointerTarget(point);
    if (!target || target.supplementaryKind) return false;
    const row = this.rows[target.rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    const cell = row ? this.findCellByIndex(row, target.itemIndex) : undefined;
    if (!cell) return false;

    this.endPointerInteraction();
    this.pointerInteraction = {
      rowIndex: target.rowIndex,
      itemIndex: target.itemIndex,
      cell,
    };
    cell.applyViewStatus(ViewStatus.Interacted);
    return true;
  }

  /** Ends the active pointer interaction and restores the cell's logical status. */
  endPointerInteraction(): void {
    const active = this.pointerInteraction;
    this.pointerInteraction = undefined;
    if (!active) return;
    const originalRow = this.rows[active.rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    const originalCell = originalRow ? this.findCellByIndex(originalRow, active.itemIndex) : undefined;
    if (originalCell?._hid === active.cell._hid) {
      this.collectionViewFocusManager.applyCellViewStatus(
        active.rowIndex,
        active.itemIndex,
        this.isInFocusChain(),
        false,
      );
      return;
    }

    // Virtualization may have released and reused the pressed instance at a new
    // index. Clear the exact instance instead of mutating whichever cell now
    // occupies its old indices. Pool reuse normally restores logical status
    // first, so only an instance still wearing Interacted needs this fallback.
    if (active.cell.viewStatus === ViewStatus.Interacted) {
      active.cell.applyViewStatus(ViewStatus.Normal);
    }
  }

  resolvePointerRowTarget(point: CollectionViewPointerPoint): CollectionViewPointerRowTarget | undefined {
    return this.resolvePointerRowTargetForPoint(point);
  }

  private setTransientPointerFocusToIndices(rowIndex: number, itemIndex: number): void {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden || row.layout.numberOfItems <= 0) return;

    const clampedItemIndex = clamp(itemIndex, 0, row.layout.numberOfItems - 1);
    this.clearPointerIndicatorCellStatus(rowIndex, clampedItemIndex);
    this.pointerIndicatorIndices = [rowIndex, clampedItemIndex];
    this.collectionViewFocusManager.setAndRenderFocusInfo(this.getPointerFocusInfo(rowIndex, clampedItemIndex));
  }

  private clearPointerIndicatorCellStatus(nextRowIndex?: number, nextItemIndex?: number, forceClearCommittedFocus = false): void {
    const previous = this.pointerIndicatorIndices;
    this.pointerIndicatorIndices = undefined;
    if (!previous) return;
    const [rowIndex, itemIndex] = previous;
    if (rowIndex === nextRowIndex && itemIndex === nextItemIndex) return;
    const isCommittedFocus = this.focusedIndices[0] === rowIndex && this.focusedIndices[1] === itemIndex;
    if (forceClearCommittedFocus || !isCommittedFocus) {
      this.collectionViewFocusManager.applyCellViewStatus(rowIndex, itemIndex, false, false);
    }
  }

  private setPointerFocusToIndices(rowIndex: number, itemIndex: number): void {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden || row.layout.numberOfItems <= 0) return;

    this.cancelAnimationForPointerFocus();

    const clampedItemIndex = clamp(itemIndex, 0, row.layout.numberOfItems - 1);
    if (this.focusedIndices[0] === rowIndex && this.focusedIndices[1] === clampedItemIndex) {
      this.collectionViewFocusManager.setAndRenderFocusInfo(this.getPointerFocusInfo(rowIndex, clampedItemIndex));
      return;
    }

    const prevRow = this.focusedIndices[0];
    const prevItem = this.focusedIndices[1];
    this.collectionViewFocusManager.applyCellViewStatus(prevRow, prevItem, false, prevRow !== rowIndex);
    if (this.isInFocusChain()) {
      this.dispatchRowItemFocusEventForFocus(false);
    }

    row.focusedIndex = clampedItemIndex;
    row.startIndex = clampedItemIndex;
    row.targetIndex = clampedItemIndex;
    row.isAnimating = false;
    this.focusedIndices = [rowIndex, clampedItemIndex];
    this.startIndices = [rowIndex, clampedItemIndex];
    this.targetIndices = [rowIndex, clampedItemIndex];
    this.updateFocusedCellXPosition();
    this.collectionViewFocusManager.applyFocusToRow(this.isInFocusChain());
    this.collectionViewFocusManager.setAndRenderFocusInfo(this.getPointerFocusInfo(rowIndex, clampedItemIndex));
    if (this.isInFocusChain()) {
      this.dispatchRowItemFocusEventForFocus(true);
    }
    this.handleHeaderRowsIfNeeded(row);
  }

  private cancelAnimationForPointerFocus(): void {
    if (!this.isAnimating && !this.interactions.isInteracting) return;
    this.isAnimating = false;
    this.blockInputEvents = false;
    this.timeToTargetRow = 0;
    this.currentTimeToNextRow = 0;
    this.timeLeftFromPreviousAnimation = 0;
    this.hasCalledOnInteractionComplete = false;
    this.pendingInteractionReplay = undefined;
    this.interactions.reset();
  }

  private commitPointerScrollFocus(rowIndex: number, itemIndex: number): boolean {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden || row.layout.numberOfItems <= 0) return false;

    const clampedItemIndex = clamp(itemIndex, 0, row.layout.numberOfItems - 1);
    this.setPointerFocusToIndices(rowIndex, clampedItemIndex);
    this.pointerIndicatorIndices = [rowIndex, clampedItemIndex];
    if (this.pointerScrollSnapToFocus) {
      // Reuse the authored focus positioning logic for both axes so page-style layouts
      // settle exactly where keyboard/remote navigation would place them.
      this.jumpToRow(rowIndex, clampedItemIndex, true);
    } else {
      this.targetVirtualY = this.virtualY;
      this.cachedFocusedRowVirtualY = this.virtualY;
      this.cachedNextRowVirtualY = this.virtualY;
    }
    this.scheduleLayoutSettled('pointerScrollCommit');
    return true;
  }

  private commitHorizontalPointerScrollFocus(rowIndex: number, itemIndex: number): boolean {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden || row.layout.numberOfItems <= 0 || !this.isHorizontalPointerScrollableRow(row)) return false;

    const clampedItemIndex = clamp(itemIndex, 0, row.layout.numberOfItems - 1);
    return this.commitPointerScrollFocus(rowIndex, clampedItemIndex);
  }

  private applyPointerHorizontalDelta(deltaX: number, extentStrategy: CollectionViewScrollExtentStrategy = 'hard-stop'): boolean {
    const rowIndex = this.pointerScrollSession?.startRowIndex ?? this.focusedIndices[0];
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    const previousVirtualPosition = row?.layout.virtualPosition ?? 0;
    return this.applyHorizontalRowScrollOffset(rowIndex, previousVirtualPosition - deltaX, extentStrategy);
  }

  private applyHorizontalRowScrollOffset(rowIndex: number, offsetX: number, extentStrategy: CollectionViewScrollExtentStrategy = 'hard-stop'): boolean {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.layout.numberOfItems <= 0 || !this.isHorizontalPointerScrollableRow(row)) return false;

    const metrics = this.getHorizontalRowScrollMetrics(row);
    const previousVirtualPosition = row.layout.virtualPosition;
    const nextVirtualPosition = this.applyScrollExtentStrategy(
      offsetX,
      metrics.minScrollOffset,
      metrics.maxScrollOffset,
      extentStrategy
    );
    if (nextVirtualPosition === previousVirtualPosition && offsetX !== previousVirtualPosition) return false;
    row.layout.virtualPosition = nextVirtualPosition;
    row.layout.calculateVisibleCells(nextVirtualPosition, row.lastRenderedY, true);

    const renderEvent = this.getRenderEvent();
    renderEvent.position = row.lastRenderedY;
    renderEvent.virtualX = row.layout.virtualPosition;
    renderEvent.virtualY = undefined;
    renderEvent.delta = 0;
    renderEvent.isForced = true;
    renderEvent.reason = RenderEventReason.None;
    row.layout.render(renderEvent);
    this.releaseRenderEvent(renderEvent);
    this.refreshPointerFocusIndicatorForPixelScrolledRow(rowIndex);
    return true;
  }

  private refreshPointerFocusIndicatorForPixelScrolledRow(rowIndex: number): void {
    if (this.pointerFocusIndicatorMode === 'hidden') return;

    const pointerIndices = this.pointerIndicatorIndices;
    if (pointerIndices?.[0] === rowIndex) {
      this.collectionViewFocusManager.setAndRenderFocusInfo(this.getPointerFocusInfo(rowIndex, pointerIndices[1]));
      return;
    }

    if (this.focusedIndices[0] === rowIndex) {
      this.collectionViewFocusManager.setAndRenderFocusInfo(this.getPointerFocusInfo(rowIndex, this.focusedIndices[1]));
    }
  }

  private applyScrollExtentStrategy(value: number, min: number, max: number, extentStrategy: CollectionViewScrollExtentStrategy): number {
    if (extentStrategy === 'overscroll') {
      if (value < min) return min + (value - min) * 0.35;
      if (value > max) return max + (value - max) * 0.35;
      return value;
    }
    return clamp(value, min, max);
  }

  private getNearestItemIndexForRow(row: BaseCollectionViewRow<BaseCollectionViewLayout>): number {
    const layout = row.layout;
    const itemCount = layout.numberOfItems;
    if (itemCount <= 0) return 0;
    const virtualPosition = layout.virtualPosition;
    const visibleEdgeIndex = clamp(layout.getCellIndexAtVirtualPosition(virtualPosition), 0, itemCount - 1);
    const visibleEdgeItemPosition = layout.getHorizontalVirtualPositionForIndex(visibleEdgeIndex);
    if (visibleEdgeItemPosition >= virtualPosition) return visibleEdgeIndex;

    const nextPhysicalIndex = clamp(
      row.getPhysicalIndexForLogicalIndex(visibleEdgeIndex, itemCount) + 1,
      0,
      itemCount - 1,
    );
    return row.getLogicalIndexForPhysicalIndex(nextPhysicalIndex, itemCount);
  }

  private getNearestPointerFocusRowIndexForOffset(offsetY: number): number {
    const firstVisible = this.getNearestRowIndexForOffset(offsetY);
    if (firstVisible < 0) return -1;

    for (let rowIndex = firstVisible; rowIndex < this.rows.length; rowIndex++) {
      const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
      if (!row || row.isHidden || row.layout.numberOfItems <= 0) continue;
      if (row.renderedListPosition >= offsetY) return rowIndex;
    }

    return firstVisible;
  }

  private isHorizontalPointerScrollableRow(row: BaseCollectionViewRow<BaseCollectionViewLayout> | undefined): boolean {
    if (!row) return false;
    return row.canHandleHorizontalPointerScroll?.() === true;
  }

  private isScrolledToBottom(): boolean {
    const metrics = this.getContentMetrics();
    return metrics.maxScrollOffset - metrics.currentOffset <= 2;
  }

  private getHorizontalRowMaxScrollOffset(row: BaseCollectionViewRow<BaseCollectionViewLayout>): number {
    return this.getHorizontalRowScrollMetrics(row).maxScrollOffset;
  }

  private getHorizontalRowScrollMetrics(row: BaseCollectionViewRow<BaseCollectionViewLayout>): CollectionViewHorizontalScrollMetrics {
    const itemCount = row.layout.numberOfItems;
    if (itemCount <= 0) {
      return { currentOffset: row.layout.virtualPosition, minScrollOffset: 0, maxScrollOffset: 0 };
    }

    const viewportRight = row.viewportWidth || this.getBoundsInApp().width || 0;
    const resolvedFocusAreaLeft = row.getFocusAreaLeft?.();
    const resolvedFocusAreaRight = row.getFocusAreaRight?.();
    const focusAreaLeft = Number.isFinite(resolvedFocusAreaLeft) ? resolvedFocusAreaLeft as number : row.xOffset;
    const focusAreaRight = Number.isFinite(resolvedFocusAreaRight) ? resolvedFocusAreaRight as number : viewportRight;
    const leadingIndex = 0;
    const trailingIndex = itemCount - 1;
    const leadingItemPosition = row.layout.getHorizontalVirtualPositionForIndex(leadingIndex);
    const trailingItemPosition = row.layout.getHorizontalVirtualPositionForIndex(trailingIndex);
    const leadingItemWidth = row.getCellWidthForIndex?.(leadingIndex)
      ?? row.layout.getCellWidth(leadingIndex);
    const trailingItemWidth = row.getCellWidthForIndex?.(trailingIndex)
      ?? row.layout.getCellWidth(trailingIndex);
    const isRightToLeft = row.horizontalDirectionMultiplier === -1;

    const leadingScrollOffset = leadingItemPosition
      + row.xOffset
      - (isRightToLeft ? focusAreaRight - leadingItemWidth : focusAreaLeft);
    const trailingScrollOffset = trailingItemPosition
      + row.xOffset
      - (isRightToLeft ? focusAreaLeft : focusAreaRight - trailingItemWidth);

    // If all content fits inside the safe focus width, both ends cannot be
    // anchored simultaneously. Collapse the range at logical item zero's
    // safe-leading rest position instead of exposing unsafe blank-edge travel.
    const minScrollOffset = isRightToLeft
      ? Math.min(leadingScrollOffset, trailingScrollOffset)
      : leadingScrollOffset;
    const maxScrollOffset = isRightToLeft
      ? leadingScrollOffset
      : Math.max(leadingScrollOffset, trailingScrollOffset);

    return {
      currentOffset: row.layout.virtualPosition,
      minScrollOffset,
      maxScrollOffset,
    };
  }

  private resolvePointerRowTargetForPoint(point: CollectionViewPointerPoint): CollectionViewPointerRowTarget | undefined {
    if (!this.rows || this.rows.length === 0) return undefined;

    const localPoint = this.getPointInLocalCoordinates(point);
    const localX = localPoint.x;
    const localY = localPoint.y;
    if (localX < 0 || localY < 0) {
      return undefined;
    }

    const rowIndex = this.getPointerRowIndexAtLocalY(localY);
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden || row.layout.numberOfItems <= 0) return undefined;

    const rowTop = row.renderedListPosition - this.virtualY;
    const rowBottom = rowTop + row.getHeight();
    if (localY < rowTop || localY > rowBottom) return undefined;

    return {
      rowIndex,
      itemIndex: this.getPointerItemIndexForRow(row, localX, localY, rowTop),
      canHandleHorizontalScroll: this.isHorizontalPointerScrollableRow(row),
    };
  }

  private resolvePointerTargetForPoint(point: CollectionViewPointerPoint): CollectionViewPointerTarget | undefined {
    const rowTarget = this.resolvePointerRowTargetForPoint(point);
    if (!rowTarget) return undefined;
    const header = this.getSupplementaryView(rowTarget.rowIndex, 'header');
    if (header) {
      const localPoint = this.getPointInLocalCoordinates(point);
      const bounds = header.getInteractionBounds();
      if (
        localPoint.x >= bounds.x
        && localPoint.x <= bounds.x + bounds.width
        && localPoint.y >= bounds.y
        && localPoint.y <= bounds.y + bounds.height
      ) {
        if (!header.canReceiveFocus()) {
          return undefined;
        }
        return {
          rowIndex: rowTarget.rowIndex,
          itemIndex: rowTarget.itemIndex,
          canHandleHorizontalWheel: false,
          supplementaryKind: 'header',
        };
      }
    }
    return {
      rowIndex: rowTarget.rowIndex,
      itemIndex: rowTarget.itemIndex,
      canHandleHorizontalWheel: rowTarget.canHandleHorizontalScroll,
    };
  }

  private getPointerItemIndexForRow(row: BaseCollectionViewRow<BaseCollectionViewLayout>, localX: number, localY: number, rowTop: number): number {
    if (row.layout.numberOfItems <= 0) return 0;
    const delegatedIndex = row.getPointerItemIndex?.(localX, localY, rowTop);
    if (delegatedIndex !== undefined) return delegatedIndex;
    const virtualXAtPoint = localX - row.xOffset + row.layout.virtualPosition;
    return row.layout.getCellIndexAtVirtualPosition(virtualXAtPoint);
  }

  private resolveNearestPointerRowTarget(point: CollectionViewPointerPoint): CollectionViewPointerRowTarget | undefined {
    if (!this.rows || this.rows.length === 0) return undefined;

    const localPoint = this.getPointInLocalCoordinates(point);
    const localX = localPoint.x;
    const localY = localPoint.y;
    if (localX < 0 || localY < 0) {
      return undefined;
    }

    let nearestRowIndex = -1;
    // -1 sentinel rather than Number.MAX_SAFE_INTEGER (not available on Roku/BrightScript); seed
    // from the first eligible row via the nearestRowIndex === -1 check below.
    let nearestDistance = -1;
    for (let rowIndex = 0; rowIndex < this.rows.length; rowIndex++) {
      const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
      if (!row || row.isHidden || row.layout.numberOfItems <= 0) continue;

      const rowTop = row.renderedListPosition - this.virtualY;
      const rowBottom = rowTop + row.getHeight();
      const distance = localY < rowTop
        ? rowTop - localY
        : localY > rowBottom
          ? localY - rowBottom
          : 0;
      if (nearestRowIndex === -1 || distance < nearestDistance) {
        nearestDistance = distance;
        nearestRowIndex = rowIndex;
      }
    }

    const row = this.rows[nearestRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden || row.layout.numberOfItems <= 0) return undefined;
    const rowTop = row.renderedListPosition - this.virtualY;
    return {
      rowIndex: nearestRowIndex,
      itemIndex: this.getPointerItemIndexForRow(row, localX, localY, rowTop),
      canHandleHorizontalScroll: this.isHorizontalPointerScrollableRow(row),
    };
  }

  private getPointerRowIndexAtLocalY(localY: number): number {
    for (let rowIndex = this.rows.length - 1; rowIndex >= 0; rowIndex--) {
      const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
      if (!row || row.isHidden) continue;

      const rowTop = row.renderedListPosition - this.virtualY;
      const rowBottom = rowTop + row.getHeight();
      if (localY >= rowTop && localY <= rowBottom) {
        return rowIndex;
      }
    }

    return -1;
  }

  /**
   * Updates the focus tracker based on the percentage of movement to the next row.
   *
   * This method renders the focus manager while moving between items and updates
   * the focus tracking fields when the movement to the next row is complete.
   *
   * @param percentToNextRow - A number representing the percentage of movement to the next row.
   *                           When this value is 1 or greater, the focus tracking fields are updated
   *                           and the focus manager is set to the next focus information.
  */
  private updateFocusTracker(percentToNextRow: number) {
    if (this.onRowFocusHandler) {
      const currentRowIndex = this.focusedIndices[0];
      const nextRowIndex = this.nextItemIndices[0];
      if (
        currentRowIndex !== nextRowIndex &&
        percentToNextRow > 0 &&
        percentToNextRow < 1
      ) {
        this.eventDispatcher.dispatchRowFocus(
          CollectionEventType.RowFocusing,
          nextRowIndex,
          percentToNextRow,
          nextRowIndex > currentRowIndex
            ? CollectionViewDirection.Forward
            : CollectionViewDirection.Backward
        );
      }
    }

    this.collectionViewFocusManager.renderWhileMovingBetweenItems(percentToNextRow);

    // Handle focus transitions during animation
    this.handleAnimationFocusEvents(percentToNextRow);
  }

  /**
   * Handles focus event dispatching during animations.
   */
  private handleAnimationFocusEvents(percentToNextRow: number): void {
    const focusedRowIndex = this.focusedIndices[0];
    const focusedItemIndex = this.focusedIndices[1];
    const focusEventStateManager = this.focusEventStateManager;
    const isSameRow = focusedRowIndex === this.nextItemIndices[0];
    // Emit blur events when starting to leave current position
    if (focusEventStateManager.shouldEmitRowBlurForAnimation(percentToNextRow, focusedRowIndex, isSameRow)) {
      this.eventDispatcher.dispatchItemFocus(CollectionEventType.ItemBlurred, focusedRowIndex, focusedItemIndex);
      this.eventDispatcher.dispatchRowFocus(CollectionEventType.RowBlurred, focusedRowIndex);
      this.focusEventStateManager.markRowBlurEmittedForAnimation(focusedRowIndex, focusedItemIndex);
    } else if (focusEventStateManager.shouldEmitItemBlurForAnimation(percentToNextRow, focusedItemIndex)) {
      this.eventDispatcher.dispatchItemFocus(CollectionEventType.ItemBlurred, focusedRowIndex, focusedItemIndex);
      this.focusEventStateManager.markItemBlurEmittedForAnimation(focusedItemIndex);
    }

    const targetRowIndex = this.targetIndices[0];
    const targetItemIndex = this.targetIndices[1];
    if (targetRowIndex !== focusedRowIndex || targetItemIndex !== focusedItemIndex) {
      // This prevent focus event dispatching for intermediate indices when long press is used
      // This logic is also used when long press is used within the same row
      console.debug('Don\'t reach the target indices, so don\'t dispatch focus events');
      return;
    }
    // Emit focus events when animation completes
    if (focusEventStateManager.shouldEmitRowFocusForAnimation(percentToNextRow, focusedRowIndex, targetRowIndex)) {
      console.debug('Animation complete - dispatching focus events for:', focusedRowIndex, focusedItemIndex);
      this.eventDispatcher.dispatchRowFocus(CollectionEventType.RowFocused, focusedRowIndex);
      this.eventDispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, focusedRowIndex, focusedItemIndex);
      this.focusEventStateManager.markRowFocusEmittedForAnimation(focusedRowIndex, focusedItemIndex);
    } else if (focusEventStateManager.shouldEmitItemFocusForAnimation(percentToNextRow, focusedItemIndex, targetItemIndex)) {
      this.eventDispatcher.dispatchItemFocus(CollectionEventType.ItemFocused, focusedRowIndex, focusedItemIndex);
      this.focusEventStateManager.markItemFocusEmittedForAnimation(focusedItemIndex);
    }
  }

  /**
   * This method calculates and updates several properties related to the focus tracking of rows in the collection view.
   * It ensures that the focus is within the valid range of rows and calculates the time to reach the next row for focus tracking.
   *
   * @remarks
   * - If there are no rows, a warning is logged and the method returns early.
   * - If the next row index is out of bounds, a warning is logged and the method returns early.
   *
   * @private
   */
  private setNextFocusTrackingFieldsWhenLeavingRow(isLongPressEnd = false) {
    if (this.rows.length === 0) {
      console.warn('cannot track: no rows');
      return;
    }

    const previousNextIndices = this.nextItemIndices;
    this.determineNextItemIndices();

    console.info('next item indices', this.nextItemIndices, this.focusedIndices);

    if (this.nextItemIndices[0] === this.focusedIndices[0] && this.nextItemIndices[1] === this.focusedIndices[1]) {
      console.warn('cannot track: next indices are the same as focused indices', this.nextItemIndices);
      return;
    }

    const nextRow = this.rows[this.nextItemIndices[0]];
    if (nextRow === undefined) {
      console.warn('cannot track: no row for index', this.nextItemIndices);
      return;
    }

    // Programmatic scrollToRow owns its explicit destination and blocks D-pad input.
    if (!this.blockInputEvents && this.requestedDirectionToMove === Direction.Vertical
      && nextRow.index !== this.focusedIndices[0] && nextRow.usesLeadingEdgeItemOnEntry) {
      const itemIndex = isLongPressEnd && previousNextIndices[0] === nextRow.index
        ? previousNextIndices[1]
        : nextRow.resolveVerticalEntryItemIndex(this.nextItemIndices[1]);
      this.nextItemIndices[1] = itemIndex;
      if (this.targetIndices[0] === nextRow.index) {
        this.targetIndices[1] = itemIndex;
      }
    }

    // This shoulb be always 1, but we need to keep the logic for the future
    // const rowsToMove = this.getVirtualRowsCountToMove(this.focusedIndices, this.nextItemIndices);
    const rowsToMove = 1;

    // Calculate timeToNextRow based on number of rows, not distance
    this.timeToNextRow = this.getTimeToNextRow() * rowsToMove;
    this.currentTimeToNextRow = 0;

    this.cachedFocusedRowVirtualY = this.cachedNextRowVirtualY;

    this.cachedNextRowVirtualY = this.verticalFocusAnimationStrategy.getTargetVirtualYPosition(nextRow, this.nextItemIndices[0], this.nextItemIndices[1], this.direction);
    this.collectionViewFocusManager.setNextFocusInfo(this.getFocusInfo(this.nextItemIndices[0], this.nextItemIndices[1]));
    console.debug('AA FP got tracking fields', this.nextItemIndices, 'TTNR', this.timeToNextRow, 'rowsToMove', rowsToMove);
  }

  /**
   * When scrolling vertically toward the start of the list (direction -1), release sticky if the
   * row we have just moved to (nextItemIndices before recompute === segment destination) is sticky.
   */
  private releaseStickyWhenMovingVerticallyTowardListStart(currentRowIndex: number): void {
    if (this.direction !== -1 || this.requestedDirectionToMove !== Direction.Vertical) {
      return;
    }
    const currentRow = this.getRowForIndex(currentRowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (currentRow === undefined) {
      return;
    }
    const stickyIndex = this.stickyRows.indexOf(currentRow);
    if (stickyIndex < 0) {
      return;
    }

    const rootHeader = this.findRootHeaderForSection(currentRow.parentSectionName || currentRow.sectionName);
    if (rootHeader !== undefined && rootHeader._hid !== currentRow._hid) {
      console.info('Root header found for section, not releasing sticky row:', rootHeader);
      return;
    }

    this.clearAllStickyRows();
    this.updateContainerClippingRect();
  }

  private determineNextItemIndices() {
    if (this.requestedDirectionToMove === Direction.Horizontal) {
      const focusedRowIndex = this.focusedIndices[0];
      const focusedRow = this.rows[focusedRowIndex];
      if (focusedRow) {
        this.nextItemIndices = [focusedRowIndex, focusedRow.
          getNextItemIndexWhenMovingHorizontallyWithinRow(this.direction)];
      }
    } else if (this.requestedDirectionToMove === Direction.Vertical) {
      const currentRowIndex = this.nextItemIndices[0];
      this.nextItemIndices = this.getNextItemIndicesWhenMovingVertically(this.direction);
      if (currentRowIndex !== this.nextItemIndices[0]) {
        // Only release sticky rows when the current row index has changed,
        // indicating that we are moving to a different row vertically.
        this.releaseStickyWhenMovingVerticallyTowardListStart(currentRowIndex);
      }

      const nextRowIndex = this.nextItemIndices[0];
      if (nextRowIndex < this.firstVisibleRow || nextRowIndex > this.lastVisibleRow) {
        const nextRow = this.getRowForIndex(nextRowIndex);
        if (nextRow) {
          const { firstVisible, lastVisible } = this.calculateFirstVisibleRowForVirtualY(nextRow.renderedListPosition)
          this.firstVisibleRow = Math.min(firstVisible, this.firstVisibleRow);
          this.lastVisibleRow = Math.max(lastVisible, this.lastVisibleRow);
        } else {
          if (nextRowIndex < this.firstVisibleRow) {
            this.firstVisibleRow = nextRowIndex;
          } else if (nextRowIndex > this.lastVisibleRow) {
            this.lastVisibleRow = nextRowIndex;
          }
        }
        this.updateRowFocusabilityWithinRange(this.firstVisibleRow, this.lastVisibleRow);
        this.renderVisibleRows();
      }
    }
  }

  /**
   * Finds the header row for a given section name
   */
  private findHeaderForSection(sectionName: string): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    return this.rows.find(row => row.sectionName === sectionName && row.sectionHeader);
  }

  /**
   * Finds the root header row for a given section name
   */
  private findRootHeaderForSection(parentSectionName: string): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    let rootHeader = undefined;
    let currentParentSectionName = parentSectionName;
    while (currentParentSectionName) {
      const currentHeader = this.findHeaderForSection(currentParentSectionName);
      if (currentHeader && !currentHeader.isHidden) {
        rootHeader = currentHeader;
        currentParentSectionName = currentHeader.parentSectionName;
      } else {
        break;
      }
    }
    return rootHeader;
  }

  /**
   * Builds the expected header chain for a given row based on parentSectionName hierarchy
   */
  buildExpectedHeaderChain(row: BaseCollectionViewRow<BaseCollectionViewLayout>): BaseCollectionViewRow<BaseCollectionViewLayout>[] {
    const chain: BaseCollectionViewRow<BaseCollectionViewLayout>[] = [];
    if (row.isHidden) {
      console.debug('Row is hidden, skipping header chain', row.index);
      return chain;
    }

    const rootHeader = this.findRootHeaderForSection(row.parentSectionName || row.sectionName);
    if (rootHeader === undefined) {
      return chain;
    }
    chain.push(rootHeader);
    let currentSectionName = rootHeader.sectionName;
    let dependentRow = this.rows.find(r => r.parentSectionName === currentSectionName && !r.isHidden);
    while (dependentRow !== undefined && dependentRow.tabGroupSelector) {
      chain.push(dependentRow);
      currentSectionName = dependentRow.sectionName;
      dependentRow = this.rows.find(r => r.parentSectionName === currentSectionName && !r.isHidden);
    }

    return chain;
  }

  /**
   * Reconciles the sticky rows stack with the expected header chain
   */
  private reconcileStickyRows(expectedChain: BaseCollectionViewRow<BaseCollectionViewLayout>[]) {
    // Remove sticky rows that are no longer in the expected chain
    const rowsToKeep = new Set(expectedChain);
    for (let i = this.stickyRows.length - 1; i >= 0; i--) {
      if (!rowsToKeep.has(this.stickyRows[i])) {
        this.removeStickyRowAtIndex(i);
      }
    }

    // Add new sticky rows that are in the expected chain but not in the current stack
    for (const expectedRow of expectedChain) {
      if (!this.stickyRows.includes(expectedRow)) {
        this.pushStickyRow(expectedRow);
      }
    }
  }

  /**
   * Pushes a new sticky row onto the stack
   */
  private pushStickyRow(row: BaseCollectionViewRow<BaseCollectionViewLayout>) {
    if (!row.isOnScreen) {
      row.onEnterScreen();
    }
    this.stickyRows.push(row);
    this.setStickyRow(row, true);

    const renderEvent: RenderEvent = {
      delta: 0,
      position: row.screenYPosition,
      isForced: true,
      virtualX: undefined,
      source: this.lastRowKeyPress,
      reason: RenderEventReason.None
    };
    row.render(renderEvent);
    // Re-attach cells after rendering to ensure newly rendered cells are attached to sticky container
    // This is necessary because cells may not be rendered when setStickyRow is first called
    this.setStickyRow(row, true);
  }

  /**
   * Pops the top sticky row from the stack
   */
  private popStickyRow(): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    const rowToRemove = this.stickyRows.pop();
    if (rowToRemove) {
      this.setStickyRow(rowToRemove, false);

      const renderEvent: RenderEvent = {
        delta: 0,
        position: rowToRemove.renderedListPosition - this.virtualY,
        isForced: true,
        virtualX: undefined,
        source: this.lastRowKeyPress,
        reason: RenderEventReason.None
      };
      rowToRemove.render(renderEvent);
    }
    return rowToRemove;
  }

  /**
   * Removes a sticky row at a specific index from the stack
   */
  private removeStickyRowAtIndex(index: number): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    if (index < 0 || index >= this.stickyRows.length) {
      return undefined;
    }
    const rowToRemove = this.stickyRows.splice(index, 1)[0];
    if (rowToRemove) {
      this.setStickyRow(rowToRemove, false);

      const renderEvent: RenderEvent = {
        delta: 0,
        position: rowToRemove.renderedListPosition - this.virtualY,
        isForced: true,
        virtualX: undefined,
        source: this.lastRowKeyPress,
        reason: RenderEventReason.None
      };
      rowToRemove.render(renderEvent);
    }
    return rowToRemove;
  }

  private handleHeaderRowsIfNeeded(row: BaseCollectionViewRow<BaseCollectionViewLayout>) {
    // Build the expected header chain based on the row's section hierarchy
    const expectedChain = this.buildExpectedHeaderChain(row);

    if (row.sectionHeader) {
      // This row is a section header - ensure it's properly positioned in the sticky stack
      // expectedChain.push(row); // Add this header to the chain
    }


    // Reconcile sticky rows with the expected chain
    // This handles both rows with sectionName and rows that only have parentSectionName
    this.reconcileStickyRows(expectedChain);
    this.updateContainerClippingRect();

    // A newly pinned focused header is rendered at screenYPosition, independent of the
    // scrolling list's cached virtual Y. Refresh the pooled indicator after reparenting so
    // it follows the pinned cells instead of retaining the pre-sticky transition geometry.
    if (!this.isAnimating
      && row.sectionHeader
      && this.stickyRows.includes(row)
      && this.focusedIndices[0] === row.index) {
      this.syncFocusIndicatorToFocusedItem();
    }
  }

  /**
   * Clears all sticky rows
   */
  private clearAllStickyRows() {
    while (this.stickyRows.length > 0) {
      this.popStickyRow();
    }
  }

  /**
   * Updates container clipping rect based on current sticky rows
   */
  protected updateContainerClippingRect(): void {
    if (this.stickyRows.length > 0) {
      const focusedRowIndex = this.focusedIndices[0];
      if (focusedRowIndex >= 0 && focusedRowIndex < this.rows.length) {
        const focusedRow = this.rows[focusedRowIndex];
        if (focusedRow) {
          this.container.clippingRect = focusedRow.clippingRect;
          return;
        }
      }
    }
    this.container.clippingRect = [-1000, -1000, 3000000, 3000000];
  }

  /**
   * Initializes tab groups during data source setup - ensures only default/current tabs are visible
   */
  private initializeTabGroups() {
    // Find all unique tab group names
    const tabGroupNames = new Set<string>();
    for (const row of this.rows) {
      if (row.tabGroupSelector && row.tabGroupName) {
        tabGroupNames.add(row.tabGroupName);
      }
    }

    // For each tab group, ensure only the default/current tab is visible
    for (const tabGroupName of tabGroupNames) {
      this.initializeTabGroup(tabGroupName);
    }
  }

  /**
   * Initializes a single tab group - hides all content rows except the default/current one
   */
  initializeTabGroup(tabGroupName: string): void {
    // Find the tab selector row first, before modifying any rows
    const selectorRow = this.rows.find(row => row.tabGroupSelector && row.tabGroupName === tabGroupName);
    if (!selectorRow) {
      console.debug('No selector row found for tab group', tabGroupName);
      return;
    }

    // Always hide all content rows in this tab group first, even if selector row is hidden
    // This ensures content rows are hidden when isHidden wasn't set in the data
    for (const row of this.rows) {
      if (row.parentTabGroupName === tabGroupName) {
        row.isHidden = true;
      }
    }

    // If selector row is hidden, skip showing the selected tab (content rows are already hidden)
    if (selectorRow.isHidden) {
      console.debug('Selector row is hidden, skipping tab group initialization', tabGroupName);
      return;
    }

    // Determine which tab should be visible
    // First check DSL manager's selectedRowsByTabGroup (most authoritative source)
    let selectedTabId: string | undefined;
    if (this.collectionViewDSLManager) {
      const dslManager: TabSelectionManager = this.collectionViewDSLManager;
      if (dslManager.selectedRowsByTabGroup && dslManager.selectedRowsByTabGroup instanceof Map) {
        selectedTabId = dslManager.selectedRowsByTabGroup.get(tabGroupName);
      }
    }

    // If not found in DSL manager, check selector row's currentSelectedTab
    if (!selectedTabId) {
      selectedTabId = selectorRow.currentSelectedTab;
    }

    if (!selectedTabId) {
      // Fall back to default selected tab from settings
      selectedTabId = selectorRow.content.settings?.defaultSelectedTab;
    }
    // Show the selected tab content (could be any row, not just tab group content)
    if (selectedTabId) {
      const selectedRow = this.rows.find(row => row.content?.id === selectedTabId);
      if (selectedRow) {
        selectedRow.isHidden = false;
        // Update DSL manager tracking
        if (this.collectionViewDSLManager) {
          selectorRow.currentSelectedTab = selectedTabId;
        }
      }
    }
  }

  getNextItemIndicesWhenMovingVertically(direction: number): [number, number] {
    if (!this.isLongPress) {
      console.debug('Not long press, returning target indices', this.targetIndices);
      return [this.targetIndices[0], this.targetIndices[1]];
    }

    const currentRowIndex = this.focusedIndices[0];

    // Prefer moving within the current row first (e.g. multi-row grids).
    const itemIndexWithinRow = this.getNextItemIndexWhenMovingVerticallyWithinRow(currentRowIndex, direction);
    if (itemIndexWithinRow !== -1) {
      return [currentRowIndex, itemIndexWithinRow];
    }

    // No intra-row move left; step to the next focusable row in this direction.
    const nextRowIndex = this.getNextValidRowIndex(currentRowIndex, direction);
    if (nextRowIndex === currentRowIndex) {
      // No further focusable row in this direction; stay where we are.
      return [currentRowIndex, this.focusedIndices[1]];
    }

    // getNextValidRowIndex only ever returns the start index or the index of a
    // defined, focusable row, so this lookup is guaranteed to be defined here.
    const nextRow = this.rows[nextRowIndex];
    return [nextRowIndex, nextRow.getItemIndexWhenEnteringRowVertically(direction)];
  }

  getNextItemIndexWhenMovingVerticallyWithinRow(rowIndex: number, direction: number): number {
    //we know the direction, we need to ask the row for the next item index, and if not, move to next row
    const row = this.rows[rowIndex];
    if (row === undefined) {
      console.warn('cannot track: no row for index', rowIndex);
      return -1;
    }
    return row.layout.getNextItemIndexWhenMovingVerticallyWithinRow(direction);
  }


  // Returns the next valid row index in the specified direction, skipping rows with zero height and non-focusable rows.
  // If no valid row is found, returns the original startRowIndex.
  protected getNextValidRowIndex(startRowIndex: number, direction: number): number {
    let nextRowIndex = startRowIndex + direction;
    while (nextRowIndex >= 0 && nextRowIndex < this.rows.length) {
      const row = this.rows[nextRowIndex];
      if (row === undefined) {
        console.warn('cannot track: no row for index', nextRowIndex);
        return startRowIndex;
      } else if (row.getHeight() > 0 && row.isFocusable) {
        return nextRowIndex;
      }
      nextRowIndex += direction;
    }
    return startRowIndex;
  }

  // Returns the index of the first valid row with height > 0, or -1 if none found.
  private getFirstValidRow(): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      if (row !== undefined && row.getHeight() > 0) {
        return row;
      }
    }
    return undefined;
  }

  /*******************************************************************
   * LifeCycle Methods
   *******************************************************************/

  /**
   * Called when the view is mounted.
   * @param parent - The parent view or app.
   * @param childIndex - The child index.
   */
  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.addFocusIndicatorRenderer();
    this.timerService.registerTickable(this, this.id);
  }

  /**
   * Called when the view is unmounted.
   */
  onUnmount(): void {
    this.clearLayoutSettledTimer();
    super.onUnmount();
    this.timerService.unregisterTickable(this, this.id);
  }

  /**
   * Hibernates the CollectionView and its visible rows.
   * Overrides BaseView.hibernateView() to also hibernate the rows (which are stored
   * in this.rows[], not this.children[]).
   */
  override hibernateView(): void {
    this.hibernateVisibleRows();
    this.viewPhase = ViewPhase.Hibernating;
    if (this.renderer) {
      this.storePartialRendererHibernatedState(this.renderer);
      this.releaseRenderer();
    }
  }

  /**
   * Wakes up the CollectionView and restores its visible rows.
   * Overrides BaseView.wakeView() to also wake the rows (which are stored
   * in this.rows[], not this.children[]).
   */
  override wakeView(): void {
    if (this.viewPhase !== ViewPhase.Hibernating) {
      return;
    }
    this.viewPhase = ViewPhase.Mounted;
    this.renderer = this.createRenderer();
    if (this.renderer) {
      const parent: CollectionParent | undefined = this.parent;
      let childIndex: number = -1;
      if (parent) {
        if (!parent.getChildIndex) throw new Error('Collection parent does not implement getChildIndex');
        childIndex = parent.getChildIndex(this);
      }
      this.addRendererToParentViewRenderer(parent, childIndex);
    }

    for (const row of this.rows) {
      row.container = this.container;
      row.overlaysContainer = this.overlaysContainer;
    }

    // Keep the actual pin order: a focused section header can be deliberately unpinned.
    // Re-enter and paint retained headers even when they lie outside the scrolling window.
    const pinnedRows = this.stickyRows;
    if (pinnedRows.length > 0) {
      this.stickyRows = [];
      for (const row of pinnedRows) {
        if (!row.isSticky || this.rows[row.index]?._hid !== row._hid) continue;
        if (row.isHidden) {
          this.setStickyRow(row, false);
        } else {
          this.pushStickyRow(row);
        }
      }
      this.updateContainerClippingRect();
    }

    this.addFocusIndicatorRenderer();

    this.isDirty = true;
    this.isWaking = true;
    this.viewManager.invalidateViewState(this);
    this.wakeVisibleRows();

    this.isWaking = false;
  }
  /**
   * Call when the hosting screen is covered by another (e.g. NavController push after transition).
   * Runs {@link BaseCollectionViewRow.onExitScreen} on each row whose index lies within the CollectionView's
   * current render/visibility buffer (from {@link firstVisibleRow} through {@link lastVisibleRow}, inclusive),
   * as computed by {@link calculateVisibleRows}. This buffer may extend slightly beyond the strictly
   * screen-visible rows. Indices with no row instance are skipped. Does not clear the data source or
   * return rows to the pool (unlike {@link cleanup}). Idempotent while already hibernated.
   */
  hibernateVisibleRows(): void {
    if (this._visibleRowsHibernated) {
      return;
    }
    const rows = this.rows;
    const firstRow = this.firstVisibleRow;
    const lastRow = this.lastVisibleRow;
    for (let i = firstRow; i <= lastRow; i++) {
      const row = rows[i];
      if (row) {
        row.onExitScreen();
      }
    }
    this._visibleRowsHibernated = true;
  }

  //TODO: Following methods can be used for hibarnation/wakening of rows, but not implemented yet correctly
  //TODO: sticky rows are not hibernated/wakened correctly
  //TODO: CustomRows are not hibernated/wakened correctly
  /**
   * Call when the hosting screen becomes visible again (for example after a NavController pop).
   * Delegates to {@link refreshVisibleRows} so row visibility is updated and visible rows are rendered.
   *
   * @remarks
   * {@link updateRowVisibility} alone is insufficient here: it runs {@link BaseCollectionViewRow.onEnterScreen}
   * but does not run {@link renderVisibleRows}. Skipping that render pass can leave cell views mis-positioned
   * or stale until the user scrolls. {@link refreshVisibleRows} performs both steps.
   *
   * No-op if {@link hibernateVisibleRows} was not applied.
   */
  wakeVisibleRows(): void {
    if (!this._visibleRowsHibernated) {
      return;
    }
    this._visibleRowsHibernated = false;
    if (this.rows.length === 0) {
      return;
    }
    this.refreshVisibleRows();
  }


  /**
   * Comprehensive cleanup method that releases all rows, cells, and resets state.
   * This ensures proper resource management when the CollectionView is removed or hidden.
   *
   * The cleanup process:
   * 1. Delegates to clearAll() for row release and state reset
   * 2. Unregisters tickable and clears datasource reference
   */
  cleanup(): void {
    console.debug('[CollectionView] Starting cleanup for', this.id);
    this.clearLayoutSettledTimer();
    this.timerService.unregisterTickable(this, this.id);
    this.clearAll();

    if (this._dataSource) {
      this.detachFromDataSource();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this._dataSource = undefined as any;
    }

    console.debug('[CollectionView] Cleanup complete for', this.id);
  }

  /*******************************************************************
   * Input Handling
   *******************************************************************/

  /**
   * Processes the input event based on the key state and key type.
   * @param event - The key event to process.
   */
  override onInputEvent(event: HsInputEvent): void {
    console.debug('CollectionViewInteractions onInputEvent', event.key, 'state', event.keyState);
    if (event.keyState === KeyState.LongPressUpdate) {
      // FocusManager calls findNextFocusable only for repeat updates that pass its global
      // navigation throttle. Leave an eligible, settled update unresolved here so that path
      // can either adopt a hold that entered the collection or continue an owned hold.
      // CollectionView decides whether to hand off through an explicit nextFocusMap only
      // after its internal traversal reaches the boundary. Updates received while it is
      // still moving remain contained exactly as before.
      event.preventDefault = event.isNavigationFocusResolution !== true ||
        !this.canResolveLongPressUpdateThroughFocus(event.key);
      return;
    }
    event.preventDefault = this.handleCollectionInputKey(
      event.key,
      event.keyState,
      (event as HsInputEvent & { isReplayed?: boolean }).isReplayed === true
    );
  }

  /**
   * Handles one globally paced LongPressUpdate while FocusManager is resolving focus.
   * An unowned update means the physical hold entered CollectionView from regular controls;
   * replay it through CollectionView's existing long-press traversal. An owned, settled
   * update gets the same treatment so internal movement wins before an explicit focus-map
   * boundary is allowed to resolve.
   */
  private handleLongPressUpdateForFocusResolution(event: HsInputEvent): void {
    if (!this.canResolveLongPressUpdateThroughFocus(event.key)) {
      event.preventDefault = true;
      return;
    }
    event.preventDefault = this.handleCollectionInputKey(event.key, KeyState.LongPress, false);
  }

  private canResolveLongPressUpdateThroughFocus(key: Key): boolean {
    const isDirectionalKey = key === Key.Up || key === Key.Down || key === Key.Left || key === Key.Right;
    if (!isDirectionalKey || this.blockInputEvents || this.rows.length === 0 ||
      this.isAnimating || this.interactions.isInteracting || this.pendingInteractionReplay) {
      return false;
    }

    if (this.activeLongPressDirectionKey === Key.None) {
      return true;
    }

    if (this.activeLongPressDirectionKey !== key) return false;

    // Continue resolving the owned hold while CollectionView still has somewhere to go.
    // Once it reaches its internal boundary, only an explicit external edge may admit
    // another update; otherwise repeated ticks would re-run row/DSL boundary callbacks.
    return !this.isAtLongPressTraversalBoundary(key) || this.hasExplicitLongPressFocusHandoff(key);
  }

  private isAtLongPressTraversalBoundary(key: Key): boolean {
    if (key === Key.Up || key === Key.Down) {
      const direction = key === Key.Up ? -1 : 1;
      const targetIndices = this.getVerticalBoundaryTargetIndices(direction);
      return targetIndices[0] === -1 || (
        targetIndices[0] === this.focusedIndices[0] &&
        targetIndices[1] === this.focusedIndices[1]
      );
    }

    if (key === Key.Left || key === Key.Right) {
      if (this.focusedSupplementary) return true;
      const row = this.rows[this.focusedIndices[0]];
      if (!row) return true;
      const direction = key === Key.Left ? -1 : 1;
      const targetItemIndex = row.layout.getTargetItemIndexInHorizontalDirection(direction, true);
      return targetItemIndex === -1 || targetItemIndex === row.focusedIndex;
    }

    return true;
  }

  /**
   * nextFocusMap is the opt-in boundary contract. Missing, invisible, maintained, self, and
   * collection-internal targets retain the legacy behavior of containing the held direction.
   */
  private hasExplicitLongPressFocusHandoff(key: Key): boolean {
    const direction = this.getDirectionFromKey(key) as NavigationDirection;
    if (direction === 'none') return false;

    const target = this.findNextFocusableUsingFocusMap(direction);
    if (!target || typeof target !== 'object') return false;
    if (target === this || this.containsChild(target as IHosannaView<ViewState>)) return false;
    return true;
  }

  private handleCollectionInputKey(key: Key, keyState: KeyState, isReplayed: boolean): boolean {
    if (this.blockInputEvents) {
      console.warn('CollectionViewInteractions is handle scrollToRow(), blocking key event');
      return true;
    }
    const rowLength = this.rows.length;
    if (rowLength === 0) {
      console.warn('No rows, no need to handle key event');
      return false;
    }
    let isHandled = false;

    //The following block handles the key press, including long press and long press end states. Including long press end allows us to handle the end of a long press. In this case the callback handlers will behave the same as in the case of a normal key press. This means that CollectionView will be animated to the next or previous row to the one that is currently focused, or to the next or previous item in the row.
    const isLongPress = keyState === KeyState.LongPress;
    const isLongPressEnd = keyState === KeyState.LongPressEnd;
    this.isLongPress = isLongPress;
    if (keyState === KeyState.Press || isLongPress || isLongPressEnd) {
      //TODO check if this is a correct place to define lastRowKeyPress
      this.lastRowKeyPress = key;
      const isDirectionalKey = key === Key.Up || key === Key.Down || key === Key.Left || key === Key.Right;
      if (isDirectionalKey) {
        this.exitPointerFocusModeForKeyboard();
      }

      // Handle long press end. Only continue navigation when this view received the matching
      // LongPress (in-collection scroll) and a scroll animation is still running. If the user
      // already stopped (or pagination refreshed layout mid-hold), swallow release — no extra step.
      if (isLongPressEnd && isDirectionalKey) {
        const wasHandlingLongPress = this.activeLongPressDirectionKey === key;
        this.activeLongPressDirectionKey = Key.None;
        console.debug(
          'CollectionViewInteractions: Long press end detected, wasHandlingLongPress=',
          wasHandlingLongPress,
          'isAnimating=',
          this.isAnimating
        );
        this.pendingInteractionReplay = undefined;
        this.interactions.reset();
        if (!wasHandlingLongPress) {
          return true;
        }
        this.collectionViewFocusManager.endLongPressFocusTransition?.();
        if (!this.isAnimating) {
          this.collectionViewFocusManager.completeLongPressFocusTransition?.();
          return true;
        }
      }

      // Register interaction for directional key presses (non-long press)
      // Skip registration if this is a replayed event to prevent infinite loops
      if (isDirectionalKey) {
        if (this.interactions.isInteracting && !isReplayed && !isLongPressEnd) {
          console.debug('CollectionViewInteractions: CollectionView is interacting, queing event:', key, 'state', keyState);
          if (keyState === KeyState.Press) {
            // A second ordinary press arrived before the first animation settled. Track the queue
            // lifecycle independently from the current row's strategy: a later replay can resolve
            // to a row with a different transition and must notify that newly selected strategy.
            this.isRapidPressFocusTransitionActive = true;
            this.collectionViewFocusManager.beginRapidPressFocusTransition?.();
          } else if (isLongPress) {
            this.activeLongPressDirectionKey = key;
          }
          this.interactions.addInteraction({
            type: isLongPress
              ? CollectionViewInteractionType.longPress
              : CollectionViewInteractionType.press,
            key,
          });
          return true;
        }

        if (!isReplayed && !isLongPressEnd) {
          if (isLongPress) {
            this.activeLongPressDirectionKey = key;
            this.interactions.addInteraction({ type: CollectionViewInteractionType.longPress, key });
            console.debug('CollectionViewInteractions: Registered long press interaction', key);
          } else if (keyState === KeyState.Press) {
            // Only register regular presses, not long press end events
            this.interactions.addInteraction({ type: CollectionViewInteractionType.press, key });
            console.debug('CollectionViewInteractions: Registered press interaction:', key);
          }
        } else {
          console.debug('CollectionViewInteractions: Skipping registration of replayed interaction:', key);
        }
      }

      console.debug(`CollectionViewInteractions: Applying key ${key} to CollectionView - # pending interactions ${this.interactions.nextActions.length}`);
      // Reset internal refocusing flag for each new key event; it will be set to true only for keys that trigger internal navigation.
      this.isInternalRefocusing = false;
      const supplementaryFocusBeforeKey = this.focusedSupplementary;
      switch (key) {
        case Key.Up:
          isHandled = this.onKeyPressUp(isLongPress, isLongPressEnd);
          this.isInternalRefocusing = isHandled;
          break;
        case Key.Down:
          isHandled = this.onKeyPressDown(isLongPress, isLongPressEnd);
          this.isInternalRefocusing = isHandled;
          break;
        case Key.Right:
          isHandled = this.onKeyPressRight(isLongPress, isLongPressEnd);
          this.isInternalRefocusing = isHandled;
          break;
        case Key.Left:
          isHandled = this.onKeyPressLeft(isLongPress, isLongPressEnd);
          this.isInternalRefocusing = isHandled;
          break;
        case Key.Ok:
          isHandled = this.onKeyPressOK(isLongPress);
          break;
        case Key.FastForward:
          isHandled = this.onKeyPressFastForward();
          this.isInternalRefocusing = isHandled;
          break;
        case Key.Rewind:
          isHandled = this.onKeyPressRewind();
          this.isInternalRefocusing = isHandled;
          break;
        case Key.Options:
          isHandled = this.onKeyPressOptions();
          break;
      }

      if (isDirectionalKey
        && keyState === KeyState.Press
        && isReplayed
        && isHandled
        && this.isRapidPressFocusTransitionActive) {
        // setNextFocusInfo has resolved the replay destination's row override. Notify its selected
        // strategy even when the queue began on a strategy that did not render rapid traversal.
        this.collectionViewFocusManager.beginRapidPressFocusTransition?.();
      }

      if (isLongPress && isDirectionalKey && !isReplayed) {
        if (isHandled) {
          // Start after navigation accepts the move so the destination strategy has been selected.
          this.isRapidPressFocusTransitionActive = false;
          this.collectionViewFocusManager.beginLongPressFocusTransition?.();
        } else {
          // A held direction can reach the first/last item before key-up. Let the active strategy
          // finalize immediately at that boundary for the rest of the hold.
          const shouldHandoffFocus = this.hasExplicitLongPressFocusHandoff(key);
          if (shouldHandoffFocus) {
            this.collectionViewFocusManager.endLongPressFocusTransition?.();
          }
          this.collectionViewFocusManager.completeLongPressFocusTransition?.(true);
          this.pendingInteractionReplay = undefined;
          this.interactions.reset();
          if (shouldHandoffFocus) {
            // The physical gesture remains active in the input adapter. Clear only CollectionView's
            // ownership before FocusManager resolves the explicit external target, so subsequent
            // paced updates continue through the ordinary focus graph.
            this.activeLongPressDirectionKey = Key.None;
            this.isLongPress = false;
            this.isRapidPressFocusTransitionActive = false;
            this.isInternalRefocusing = false;
          } else {
            // Without an authored external edge, preserve the legacy contained-boundary behavior.
            isHandled = true;
            this.isInternalRefocusing = true;
          }
        }
      }

      let supplementaryFocusChanged = false;
      if (supplementaryFocusBeforeKey && !this.focusedSupplementary) {
        supplementaryFocusChanged = true;
      } else if (!supplementaryFocusBeforeKey && this.focusedSupplementary) {
        supplementaryFocusChanged = true;
      } else if (supplementaryFocusBeforeKey && this.focusedSupplementary) {
        supplementaryFocusChanged = supplementaryFocusBeforeKey.kind !== this.focusedSupplementary.kind
          || supplementaryFocusBeforeKey.rowIndex !== this.focusedSupplementary.rowIndex;
      }
      if (isDirectionalKey && isHandled && supplementaryFocusChanged && !this.isAnimating) {
        this.isInternalRefocusing = false;
        if (!isReplayed) {
          this.onInteractionComplete('supplementary focus transition');
        }
      }

      // If a new (non-replayed) interaction couldn't be completed and queue is empty, reset interaction state
      // This handles the case where we're at the end of a row/column and can't move
      if (!isHandled && !isReplayed && (key === Key.Up || key === Key.Down || key === Key.Left || key === Key.Right)) {
        if (this.interactions.nextActions.length === 0) {
          console.debug('CollectionViewInteractions: New interaction could not be completed and queue is empty, resetting interaction state');
          this.pendingInteractionReplay = undefined;
          this.interactions.reset();
        }
      }
    }
    return isHandled;
  }


  /**
   * Handles the Up key press.
   * @returns True if handled, false otherwise.
   */
  onKeyPressUp(isLongPress: boolean, isLongPressEnd: boolean): boolean {
    console.debug('Pressed Up - checking previous row index');
    if (this.focusedSupplementary) {
      const previous = this.focusedSupplementary;
      this.clearSupplementaryFocus(true);
      const moved = this.handleVerticalKeyPress(-1, isLongPress, isLongPressEnd);
      if (!moved) {
        this.focusSupplementary(previous.rowIndex, previous.kind);
      }
      return moved;
    }
    // Long press travels through the collection and must not stop on the
    // current row's header. Short Up takes the header only at the row's top
    // boundary; GridRow and ListRow must consume their interior Up moves first.
    if (!isLongPress && !isLongPressEnd) {
      const currentRowIndex = this.focusedIndices[0];
      const nextItemIndex = this.getNextItemIndexWhenMovingVerticallyWithinRow(currentRowIndex, -1);
      if (nextItemIndex === -1) {
        const headerHandled = this.focusSupplementary(currentRowIndex, 'header');
        if (headerHandled) {
          return true;
        }
      }
    }
    let isHandled = this.handleKeyPressByDSL(DSLTriggerType.UpKey);
    if (!isHandled) {
      isHandled = this.handleVerticalKeyPress(-1, isLongPress, isLongPressEnd);
    }
    return isHandled;
  }

  protected getVerticalBoundaryTargetIndices(direction: number): [number, number] {
    let targetRowIndex: number;
    if (direction > 0) {
      targetRowIndex = this.getNextFocusableRowIndex(this.rows.length - 1, -direction);
    } else if (direction < 0) {
      targetRowIndex = this.getNextFocusableRowIndex(0, -direction);
    } else {
      console.warn('This should never happens, getVerticalBoundaryTargetIndices called with direction 0');
      return [-1, -1];
    }

    while (targetRowIndex >= 0 && targetRowIndex < this.rows.length) {
      const row = this.rows[targetRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (row && !row.isHidden && row.getHeight() > 0) {
        // A row's entry strategy can pick another column even when there is no vertical step left.
        if (targetRowIndex === this.focusedIndices[0] && row.layout.getNextItemIndexWhenMovingVerticallyWithinRow(direction) === -1) {
          return [targetRowIndex, this.focusedIndices[1]];
        }
        const itemIndex = row.getBoundaryItemIndexWhenMovingVertically(direction);
        return [targetRowIndex, itemIndex];
      }
      if (this.focusedIndices[0] === targetRowIndex) {
        return [-1, -1]; // Previous focusable row was reached, no need to continue searching
      }
      targetRowIndex -= direction;
    }
    return [-1, -1]; // No focusable row found in the given direction
  }

  private getNextFocusableRowIndex(startIndex: number, direction: number): number {
    let targetRowIndex = startIndex;
    while (targetRowIndex >= 0 && targetRowIndex < this.rows.length) {
      const row = this.rows[targetRowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (row && !row.isHidden && row.isFocusable) {
        return targetRowIndex;
      }
      targetRowIndex += direction;
    }
    return -1; // No focusable row found in the given direction
  }

  /**
   * Returns the last visible (not hidden) row in the collection view.
   * @returns The last visible row or undefined if no visible rows exist.
   */
  private getLastVisibleRow(): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    for (let i = this.rows.length - 1; i >= 0; i--) {
      const row = this.rows[i] as BaseCollectionViewRow<BaseCollectionViewLayout>;
      if (row && !row.isHidden) {
        return row;
      }
    }
    return undefined;
  }

  private getSupplementaryView(
    rowIndex: number,
    kind: CollectionViewSupplementaryKind,
  ) {
    const row = this.rows[rowIndex] as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || row.isHidden) return undefined;
    return kind === 'header'
      ? row.layout.headerSupplementaryView
      : row.layout.footerSupplementaryView;
  }

  private focusSupplementary(rowIndex: number, kind: CollectionViewSupplementaryKind): boolean {
    const supplementary = this.getSupplementaryView(rowIndex, kind);
    if (!supplementary?.canReceiveFocus()) return false;

    if (this.focusedSupplementary) {
      this.clearSupplementaryFocus(false);
    }
    this.focusedSupplementary = { kind, rowIndex };
    this.collectionViewFocusManager.setFocusPercentSupplementary?.(rowIndex);
    supplementary.setFocused(true);
    this.collectionViewFocusManager.applyCellViewStatus(
      this.focusedIndices[0],
      this.focusedIndices[1],
      false,
      false,
    );
    this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(true);
    this.collectionViewFocusManager.speakSupplementaryAudioGuideItem(supplementary.getAudioGuideItem());
    return true;
  }

  private clearSupplementaryFocus(restoreCellGraphics: boolean): void {
    const focused = this.focusedSupplementary;
    this.focusedSupplementary = undefined;
    this.collectionViewFocusManager.setFocusPercentSupplementary?.();
    if (focused) {
      this.getSupplementaryView(focused.rowIndex, focused.kind)?.setFocused(false);
    }
    this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(false);
    if (restoreCellGraphics && this.isInFocusChain()) {
      this.collectionViewFocusManager.applyCellViewStatus(
        this.focusedIndices[0],
        this.focusedIndices[1],
        true,
        false,
      );
    }
  }

  private validateFocusedSupplementary(): void {
    const focused = this.focusedSupplementary;
    if (!focused) return;
    if (!this.getSupplementaryView(focused.rowIndex, focused.kind)?.canReceiveFocus()) {
      this.clearSupplementaryFocus(true);
    }
  }

  /**
   * Handles the FastForward key press (increases speed).
   * @returns True if handled, false otherwise.
   */
  onKeyPressFastForward(): boolean {
    return this.animateToNextPageItemHorizontally(1);
  }

  /**
   * Handles the Rewind key press (decreases speed).
   * @returns True if handled, false otherwise.
   */
  onKeyPressRewind(): boolean {
    return this.animateToNextPageItemHorizontally(-1);
  }

  private animateToNextPageItemHorizontally(direction: number) {
    const row = this.rows[this.focusedIndices[0]];
    if (!row) return false;
    this.requestedDirectionToMove = Direction.Horizontal;
    this.direction = direction;
    const itemIndex = row.layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(direction);
    if (itemIndex === this.focusedIndices[1] || itemIndex === -1) return false;
    this.startAnimatingBetweenIndices(this.focusedIndices[0], itemIndex, 1);
    return true;
  }

  /**
   * Handles the Right key press.
   * @returns True if handled, false otherwise.
   */
  onKeyPressRight(isLongPress: boolean, isLongPressEnd: boolean): boolean {
    console.debug('Pressed Right - checking next item index');
    if (this.focusedSupplementary) return false;
    let isHandled = this.handleKeyPressByDSL(DSLTriggerType.RightKey);
    if (!isHandled) {
      isHandled = this.handleHorizontalKeyPress(1, isLongPress, isLongPressEnd);
    }
    return isHandled;
  }

  /**
   * Handles the Left key press.
   * @returns True if handled, false otherwise.
   */
  onKeyPressLeft(isLongPress: boolean, isLongPressEnd: boolean): boolean {
    console.debug('Pressed Left - checking previous item index');
    if (this.focusedSupplementary) return false;
    let isHandled = this.handleKeyPressByDSL(DSLTriggerType.LeftKey);
    if (!isHandled) {
      isHandled = this.handleHorizontalKeyPress(-1, isLongPress, isLongPressEnd);
    }
    return isHandled;
  }

  /**
   * Handles a row key press event.
   * @param key - The key pressed.
   * @param isLongPress - Whether the key press is a long press.
   * @returns True if handled, false otherwise.
   */
  private handleHorizontalKeyPress(direction: number, isLongPress: boolean, isLongPressEnd: boolean): boolean {
    this.requestedDirectionToMove = Direction.Horizontal;
    this.direction = direction;

    const focusedRowIndex = this.focusedIndices[0];
    const row = this.rows[focusedRowIndex];
    if (row === undefined) {
      console.warn('No row found at focusedRowIndex', this.focusedIndices[0]);
      return false;
    }

    const targetItemIndex = row.layout.getTargetItemIndexInHorizontalDirection(direction, isLongPress);
    if (targetItemIndex !== -1 && targetItemIndex !== row.focusedIndex) {
      console.debug('Moving focus within row', focusedRowIndex, 'from item', this.focusedIndices[1], 'to item', targetItemIndex);
      this.startAnimatingBetweenIndices(focusedRowIndex, targetItemIndex, isLongPress || isLongPressEnd ? 1 : 0);
      return true;
    } else {
      console.debug('No movement needed within row', focusedRowIndex, 'for direction', direction);
      return false;
    }
  }

  /**
   * Handles the Down key press.
   * @returns True if handled, false otherwise.
   */
  onKeyPressDown(isLongPress: boolean, isLongPressEnd: boolean): boolean {
    console.debug('Pressed Down - checking next row index');
    if (this.focusedSupplementary) {
      const headerRowIndex = this.focusedSupplementary.rowIndex;
      this.clearSupplementaryFocus(true);
      // Short Down leaves the current row's header on its remembered cell.
      // A stale header from long-press travel must not swallow the next move.
      if (!isLongPress && !isLongPressEnd && headerRowIndex === this.focusedIndices[0]) {
        return true;
      }
    }
    let isHandled = this.handleKeyPressByDSL(DSLTriggerType.DownKey);
    if (!isHandled) {
      isHandled = this.handleVerticalKeyPress(1, isLongPress, isLongPressEnd);
    }
    return isHandled;
  }

  protected handleVerticalKeyPress(direction: number, isLongPress: boolean, isLongPressEnd: boolean): boolean {
    this.requestedDirectionToMove = Direction.Vertical;
    this.direction = direction;
    let targetIndices: [number, number];
    if (isLongPress) {
      console.debug('Long press - CollectionView is handling DOWN key press');
      targetIndices = this.getVerticalBoundaryTargetIndices(direction);
    } else {
      console.debug('Short press - checking if Row is handling DOWN key press');
      // Check if the current row can handle the Down key press
      // If it can, let it handle the key press
      // If not, we will move to the next row
      const currentRowIndex = this.focusedIndices[0];
      const nextItemIndex = this.getNextItemIndexWhenMovingVerticallyWithinRow(currentRowIndex, direction);
      if (nextItemIndex !== -1) {
        console.debug(`Row ${currentRowIndex} can handle DOWN key press, moving to next item index ${nextItemIndex}`);
        targetIndices = [currentRowIndex, nextItemIndex];
      } else {
        console.debug(`Row ${currentRowIndex} cannot handle DOWN key press, moving to next row`);
        const nextRowIndex = this.getNextValidRowIndex(currentRowIndex, direction);
        if (nextRowIndex === currentRowIndex) {
          console.debug('Next row index is the same as the current row index, no need to move');
          return false;
        }
        const nextRow = this.rows[nextRowIndex];
        const nextItemIndex = nextRow.getRowTargetItemIndexForVerticalSingleMove(direction);
        targetIndices = [nextRowIndex, nextItemIndex];
      }
    }

    const isSameRow = targetIndices[0] === this.focusedIndices[0];
    const isSameItem = targetIndices[1] === this.focusedIndices[1];
    const isInvalidRow = targetIndices[0] === -1;
    const isInvalidItem = targetIndices[1] === -1;
    if ((isSameRow && isSameItem) || isInvalidRow || isInvalidItem) {
      //! Here we can also define some additional flag to indicate globally that we don't need to move (like this.needToAnimate = false)
      // It could be useful for _tick to know that we don't need to move
      console.debug('No movement needed or invalid target indices', targetIndices);
      return false;
    }
    // Treat a selectable header as the first focus stop when entering its row
    // from above. Up already visits the current row's header before leaving it;
    // without this matching Down behavior, headers could only be reached while
    // navigating backwards through the collection.
    if (direction > 0 && !isLongPress && !isLongPressEnd && !isSameRow) {
      this.focusSupplementary(targetIndices[0], 'header');
    }
    // We have valid target indices and they are different from the current focus
    const speedIndex = isLongPress || isLongPressEnd ? 1 : 0;
    this.startAnimatingBetweenIndices(targetIndices[0], targetIndices[1], speedIndex, isLongPressEnd);
    return true;
  }

  /**
   * Handles the OK key press (selects the current item).
   * @returns True if handled, false otherwise.
   */
  onKeyPressOK(isLongPress: boolean): boolean {
    if (this.focusedSupplementary) {
      const event: CollectionViewSupplementarySelectionEvent = {
        type: 'supplementarySelected',
        view: this,
        kind: this.focusedSupplementary.kind,
        rowIndex: this.focusedSupplementary.rowIndex,
      };
      this.onSupplementarySelected?.(event);
      return true;
    }
    console.debug('selected item');
    this.selectedIndices = [this.focusedIndices[0], this.focusedIndices[1]];
    this.handleCellSelectionIfNeeded();
    this.dispatchItemSelectedEvent(this.selectedIndices[0], this.selectedIndices[1], isLongPress);
    return true;
  }

  private handleCellSelectionIfNeeded() {
    const focusedRow = this.rows[this.focusedIndices[0]];
    if (!focusedRow) {
      console.debug('No focused row found, skipping cell selection');
      return;
    }

    const currentFocusedIndex = this.focusedIndices[1];
    const previousSelectedIndex = focusedRow.selectedIndex;
    focusedRow.selectedIndex = currentFocusedIndex;
    if (!focusedRow?.showSelectedStyles) {
      console.debug('Row does not apply selected styles, skipping cell selection');
      return;
    }


    if (previousSelectedIndex !== -1 && previousSelectedIndex !== currentFocusedIndex) {
      const previousCell = this.findCellByIndex(focusedRow, previousSelectedIndex);
      previousCell?.applyViewStatus(ViewStatus.Normal);
    }

    if (previousSelectedIndex !== currentFocusedIndex) {
      const currentCell = this.findCellByIndex(focusedRow, currentFocusedIndex);
      currentCell?.applyViewStatus(ViewStatus.FocusSelected);
    }
  }

  private findCellByIndex(row: BaseCollectionViewRow<BaseCollectionViewLayout>, index: number) {
    return row.layout.renderedCells.find(cell => cell.index === index);
  }

  /**
   * Handles the Options key press.
   * @returns True if handled, false otherwise.
   */
  onKeyPressOptions(): boolean {
    console.debug('Options key pressed');
    this.dispatchItemOptionsKeyPressedEvent(this.focusedIndices[0], this.focusedIndices[1]);
    return true;
  }

  /**
   * Dispatches an item selected event.
   * @param rowIndex - The row index.
   * @param itemIndex - The item index.
   * @param isLongPress - Whether the key press is a long press.
   */
  private dispatchItemSelectedEvent(rowIndex: number, itemIndex?: number, isLongPress?: boolean) {
    this.eventDispatcher.dispatchItemSelected(rowIndex, itemIndex, isLongPress);
  }

  /**
   * Dispatches an options key pressed event.
   * @param rowIndex - The row index.
   * @param itemIndex - The item index.
   */
  private dispatchItemOptionsKeyPressedEvent(rowIndex: number, itemIndex?: number) {
    this.eventDispatcher.dispatchItemOptionsKeyPressed(rowIndex, itemIndex);
  }

  /**
   * Dispatches an item focus event.
   * @param rowType - The type of row event.
   * @param rowIndex - The row index.
   * @param percent - The percent completion.
   * @param direction - The direction of focus.
   */
  public dispatchItemFocusEvent(
    eventType: CollectionEventType.ItemFocused | CollectionEventType.ItemBlurred | CollectionEventType.ItemFocusing | CollectionEventType.ItemBlurring,
    rowIndex: number,
    itemIndex?: number,
    percent: number = 1,
    direction: CollectionViewDirection = CollectionViewDirection.None
  ) {
    this.eventDispatcher.dispatchItemFocus(eventType, rowIndex, itemIndex, percent, direction);
  }

  /** Dispatches an opt-in per-frame horizontal item focus event. */
  public dispatchItemFocusProgressEvent(
    eventType: CollectionEventType.ItemFocusing | CollectionEventType.ItemBlurring,
    rowIndex: number,
    itemIndex: number,
    percent: number,
    direction: CollectionViewDirection
  ): void {
    this.eventDispatcher.dispatchItemFocusProgress(
      eventType,
      rowIndex,
      itemIndex,
      percent,
      direction
    );
  }

  public dispatchRowLoadFailedEvent(rowIndex: number, datasource?: CollectionViewDataSource, rowDataSource?: ICollectionViewDataSourceRow) {
    this.eventDispatcher.dispatchRowLoadFailed(rowIndex, datasource, rowDataSource);
  }

  public dispatchRequestRowLoadEvent(dataSource: CollectionViewDataSource, rowDataSource: ICollectionViewDataSourceRow, rowIndex: number) {
    this.eventDispatcher.dispatchRequestRowLoad(dataSource, rowDataSource, rowIndex);
  }
  /*******************************************************************
   * Hosanna View integration
   *******************************************************************/

  /**
   * Determines if the given child is contained within this collection view.
   * @param child - The child view to check.
   * @returns True if the child is a descendant, false otherwise.
   */
  override containsChild(child: IHosannaView<ViewState>): boolean {
    if ((child as BaseView<ViewState>).isDescendantOf(this)) {
      return true;
    }
    //report if the child is a child of one of our rows!
    // if (this.rows.find(row => row.id === child.id)) {
    //   return true;
    // }
    return false;
  }

  /**
   * Positions the focus indicator on the currently focused row/item.
   * Uses the same vertical math as {@link jumpToRow} so grid rows scrolled within
   * the collection stay aligned after blur/focus or aggregate reappear.
   */
  private syncFocusIndicatorToFocusedItem(preserveFocusPercentTransition = false): void {
    const rowIndex = clamp(this.focusedIndices[0], 0, this.rows.length - 1);
    const focusedRow = this.rows[rowIndex];
    if (!focusedRow) {
      return;
    }
    const itemIndex = clamp(this.focusedIndices[1], 0, focusedRow.layout.numberOfItems - 1);
    this.collectionViewFocusManager.setAndRenderFocusInfo(this.getFocusInfo(rowIndex, itemIndex), preserveFocusPercentTransition);
  }

  override notifyOnFocusedChildChange(event: FocusChildChangeEvent): void {
    this.collectionViewFocusManager.syncFocusPercentFocusChain?.();
    super.notifyOnFocusedChildChange(event);
  }

  /**
   * Called when the collection view receives focus.
   */
  override onFocus(): void {
    this.collectionViewFocusManager.syncFocusPercentFocusChain?.();
    if (this.isInternalRefocusing) {
      console.debug('CollectionView is internal refocusing, skipping focus');
      return;
    }
    super.onFocus();
    this.correctFocusedIndices();
    this.validateFocusedSupplementary();
    if (this.focusedSupplementary) {
      const supplementary = this.getSupplementaryView(
        this.focusedSupplementary.rowIndex,
        this.focusedSupplementary.kind,
      );
      supplementary?.setFocused(true);
      this.collectionViewFocusManager.setFocusIndicatorSuppressed?.(true);
      this.collectionViewFocusManager.speakSupplementaryAudioGuideItem(supplementary?.getAudioGuideItem());
      return;
    }
    const focusedRow = this.rows[this.focusedIndices[0]];
    if (focusedRow) {
      console.debug('Setting focus info for focused row', this.focusedIndices[0]);
      this.syncFocusIndicatorToFocusedItem(true);
    } else {
      console.debug('No focused row found, setting focus info for first row');
    };
    this.collectionViewFocusManager.speakAudioGuideItemForCurrentFocus(true);
    this.collectionViewFocusManager.applyFocusToRow(true);
    this.dispatchRowItemFocusEventForFocus(true);
  }

  /**
   * Called when the collection view loses focus.
   */
  override onBlur(): void {
    this.collectionViewFocusManager.syncFocusPercentFocusChain?.();
    if (this.isInternalRefocusing) {
      // Clear so that when we leave the screen (e.g. press OK to navigate), the next onFocus runs. Key release
      // may be handled by the new screen, so we might never get a chance to set this to false.
      this.isInternalRefocusing = false;
      console.debug('CollectionView is internal refocusing, skipping blur');
      return;
    }
    this.endPointerInteraction();
    super.onBlur();
    if (this.focusedSupplementary) {
      this.getSupplementaryView(
        this.focusedSupplementary.rowIndex,
        this.focusedSupplementary.kind,
      )?.setFocused(false);
      return;
    }
    this.syncFocusIndicatorToFocusedItem(true);
    this.collectionViewFocusManager.applyFocusToRow(false);
    this.dispatchRowItemFocusEventForFocus(false);
    this.focusEventStateManager.resetDirectChangeFlags();
  }

  setFocusToRow(row: BaseCollectionViewRow<BaseCollectionViewLayout>) {
    const focusedRow = this.getFocusedRow();
    // hs:disable-next-line HS-1054
    if (focusedRow === row || row.isHidden) {
      console.debug('Row is already focused or hidden, skipping focus');
      return;
    }
    this.collectionViewFocusManager.applyCellViewStatus(this.focusedIndices[0], this.focusedIndices[1], false, true);
    this.dispatchRowItemFocusEventForFocus(false);

    this.focusedIndices = [row.index, row.focusedIndex];
    this.syncFocusIndicatorToFocusedItem();
    this.collectionViewFocusManager.applyFocusToRow(true);
    this.dispatchRowItemFocusEventForFocus(true);
  }

  private dispatchRowItemFocusEventForFocus(isFocused: boolean) {
    if (!this._dataSource) {
      console.debug('CollectionView has no data source, skipping focus event');
      return;
    }

    const currentRowIndex = this.focusedIndices[0];
    if (this.focusEventStateManager.shouldEmitFocusForDirectChange(isFocused, currentRowIndex)) {
      this.eventDispatcher.dispatchFocusEvents(isFocused, currentRowIndex, this.focusedIndices[1]);
      this.focusEventStateManager.markFocusEmittedForDirectChange(isFocused, currentRowIndex);
    }
  }

  /**
   * Handles reparenting of sticky rows when they gain focus.
   * @param rowIndex - The index of the row that gained focus.
   */
  setStickyRow(row: BaseCollectionViewRow<BaseCollectionViewLayout>, isSticky: boolean): void {
    if (row) {
      row.isSticky = isSticky;
      const container = isSticky ? this.stickyRowsContainer : this.container;
      // Retarget the row's container so subsequent cell renders (e.g. after tab switches
      // call ChangeRowHidden and invalidate layout) append fragments into the sticky
      // container. Without this, DynamicCell.applyDataMapAndConfigure sees a parent-id
      // mismatch and moves cells back to the scrolling container where they draw offscreen.
      row.container = container;
      const rowHeader = row.layout.headerFragment?.view ?? row.layout.headerLabel;
      if (rowHeader) {
        container.appendChild(rowHeader);
      }
      const cells = row.layout.renderedCells as DynamicCell[];
      for (const cell of cells) {
        const cellView = cell.viewFragment?.view ?? cell.getFocusHolder?.();
        if (cellView) {
          container.appendChild(cellView);
        }
      }
    }
  }

  private handleRowSpacingChange() {
    this.isAnimating = false;
    this.invalidateRowLayout();
    this.jumpToRow(this.focusedIndices[0], this.focusedIndices[1], true);
  }

  private handleVerticalFocusAnimationTypeChange() {
    this.isAnimating = false;
    this.updateVerticalFocusAnimationStrategy();
    this.invalidateRowLayout();
    this.jumpToRow(this.focusedIndices[0], this.focusedIndices[1], true);
  }

  private handleFocusIndicatorAppearanceChange() {
    this.addFocusIndicatorRenderer();
  }

  private updateVerticalFocusAnimationStrategy() {
    const animationType = this.verticalFocusAnimationType ?? VerticalFocusAnimationType.Fixed;
    switch (animationType) {
      case VerticalFocusAnimationType.Fixed:
        this.verticalFocusAnimationStrategy = new VerticalFixedFocusAnimationStrategy(this);
        break;
      case VerticalFocusAnimationType.Floating:
        this.verticalFocusAnimationStrategy = new VerticalFloatingFocusAnimationStrategy(this);
        break;
      case VerticalFocusAnimationType.Hybrid:
        this.verticalFocusAnimationStrategy = new VerticalHybridFocusAnimationStrategy(this);
        break;
      default:
        console.warn('Unknown vertical focus animation type, defaulting to Fixed');
        this.verticalFocusAnimationStrategy = new VerticalFixedFocusAnimationStrategy(this);
        break;
    }
  }

  private addFocusIndicatorRenderer() {
    if (this.collectionViewFocusManager.focusIndicatorPoster && this.renderer) {
      switch (this.focusIndicatorAppearance) {
        case ICollectionViewFocusIndicatorAppearance.OnTop:
          this.renderer.appendChild(this.collectionViewFocusManager.focusIndicatorPoster);
          this.collectionViewFocusManager.focusIndicatorPoster.visible = true;
          break;
        case ICollectionViewFocusIndicatorAppearance.Behind:
          this.renderer.insertChild(this.collectionViewFocusManager.focusIndicatorPoster, 0);
          this.collectionViewFocusManager.focusIndicatorPoster.visible = true;
          break;
        case ICollectionViewFocusIndicatorAppearance.None:
          this.renderer.insertChild(this.collectionViewFocusManager.focusIndicatorPoster, 0);
          this.collectionViewFocusManager.focusIndicatorPoster.visible = false;
          break;
        default:
          console.warn('Unknown focusIndicatorAppearance value, defaulting to OnTop');
          this.renderer.appendChild(this.collectionViewFocusManager.focusIndicatorPoster);
          this.collectionViewFocusManager.focusIndicatorPoster.visible = true;
          break;
      }
    }
  }

  private handleRowHeightChange(row: BaseCollectionViewRow<BaseCollectionViewLayout>, changeEvent: ApplyChangesRenderEvent, configurationChanges: Partial<IRowConfigurationData> = {}, wasEmptyBefore: boolean = false) {
    if (!row) return;
    const oldHeight = row.getHeight();
    const oldPeekAhead = row.peekAheadHeight;
    if (Object.keys(configurationChanges).length > 0) {
      console.debug('Updating row configuration:', configurationChanges);
      row.updateConfiguration(configurationChanges);
    }
    row.updateLayoutConstants?.();
    const items = row.content?.items ?? [];
    const newHeight = row.getHeight();
    const peekAheadChanged =
      configurationChanges.peekAheadHeight !== undefined &&
      row.peekAheadHeight !== oldPeekAhead;
    if (oldHeight !== newHeight || wasEmptyBefore || items.length === 0 || peekAheadChanged) {
      changeEvent.isLayoutRequiredAfterChange = true;
    }
  }

  private handleKeyPressByDSL(triggerType: DSLTriggerType): boolean {
    const handled = this.eventDispatcher.dispatchInputEvent(triggerType, this.focusedIndices[0], this.focusedIndices[1]) ?? false;
    if (handled) {
      this.onInteractionComplete('DSL successfully handled key press');
    }
    return handled;
  }

  private measurePage(row: BaseCollectionViewRow<BaseCollectionViewLayout>, page?: IIdentifiable[], startIndex?: number): void {
    if (row.constructor.name !== 'HorizontalRow') return;

    const measured = (row as HorizontalRow).layout.getCellWidths().length;
    if (measured > 0 && page !== undefined && measured + page.length === row.layout.numberOfItems
      && (startIndex === undefined || startIndex === measured)) {
      this.reconfigureVariableWidthRowWithNewItemsIfNeeded(row, page);
    } else {
      // Loading cells may have been removed anywhere in the row. Measure the committed order.
      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, row.content);
    }
  }

  private reconfigureVariableWidthRowWithNewItemsIfNeeded(row: IBaseCollectionViewRow, items: IIdentifiable[]): void {
    if (!row || !(row.constructor.name === 'HorizontalRow') || !((row as HorizontalRow).isVariableWidth)) {
      console.warn('Cannot reconfigure variable width row with new items if needed, row is not found');
      return;
    }
    // Get the callback handler from rowCallbacksProvider
    const callbacks = this.rowCallbacksProvider?.getCallbacksForRow(row.content);
    if (!callbacks || !callbacks.onVariableWidthContentReady) {
      console.info(`Row ${row.id} has no OnVariableWidthContentReady callback defined`);
      return;
    }

    const handler = callbacks.onVariableWidthContentReady;
    if (typeof handler !== 'function') {
      console.info(`Row ${row.id} has no OnVariableWidthContentReady callback defined`);
      return;
    }

    // Create a temporary content object with only the new items for the callback
    const tempContent: ICollectionViewDataSourceRow = {
      ...row.content,
      items: items,
    };
    // Invoke the callback handler to get widths and positions for the new items
    console.debug(`Invoking OnVariableWidthContentReady callback for new items in row ${row.id}`);
    const { widths: newWidths, positions: newPositions } = handler(row, tempContent);

    const existingWidths = (row as HorizontalRow).layout.getCellWidths();
    const existingPositions = (row as HorizontalRow).layout.getCellPositions();

    // Calculate the offset for new positions based on the last existing position and width
    let positionOffset = 0;
    if (existingPositions.length > 0 && existingWidths.length > 0) {
      const lastIndex = existingPositions.length - 1;
      const lastPosition = existingPositions[lastIndex];
      const lastWidth = existingWidths[lastIndex];
      positionOffset = lastPosition + lastWidth + row.cellPadding;
    }

    // Append new widths to existing widths
    const combinedWidths = [...existingWidths, ...newWidths];

    // Append new positions to existing positions, adjusting for the offset
    const combinedPositions = [
      ...existingPositions,
      ...newPositions.map(position => position + positionOffset),
    ];

    // Set the combined widths and positions back to the layout
    (row as HorizontalRow).layout.setCellWidthsAndPositions(combinedWidths, combinedPositions);
  }

  private reconfigureVariableWidthRowWhenRemoveItemsIfNeeded(row: IBaseCollectionViewRow, startIndex: number, endIndex: number): void {
    if (!row || !(row.constructor.name === 'HorizontalRow') || !((row as HorizontalRow).isVariableWidth)) {
      console.warn('Cannot reconfigure variable width row when removing items if needed, row is not found');
      return;
    }

    // Get existing widths and positions from the layout
    const existingWidths = (row as HorizontalRow).layout.getCellWidths();
    const existingPositions = (row as HorizontalRow).layout.getCellPositions();

    // Validate indices against existing arrays
    if (startIndex < 0 || endIndex < startIndex || startIndex >= existingWidths.length || endIndex >= existingWidths.length) {
      console.warn(`Invalid range [${startIndex}, ${endIndex}] for removing widths/positions. Array length: ${existingWidths.length}`);
      return;
    }

    // Calculate the number of items to remove
    const itemsToRemove = endIndex - startIndex + 1;

    // Calculate the shift amount: sum of removed items widths plus cellPadding
    let shiftAmount = 0;
    for (let i = startIndex; i <= endIndex; i++) {
      shiftAmount += existingWidths[i];
    }
    shiftAmount += (row as HorizontalRow).cellPadding * itemsToRemove;

    // Remove widths and positions for the removed items
    const updatedWidths = [...existingWidths];
    const updatedPositions = [...existingPositions];
    updatedWidths.splice(startIndex, itemsToRemove);
    updatedPositions.splice(startIndex, itemsToRemove);

    // Adjust positions for items that come after the removed items
    for (let i = startIndex; i < updatedPositions.length; i++) {
      updatedPositions[i] -= shiftAmount;
    }

    // Set the updated widths and positions back to the layout
    (row as HorizontalRow).layout.setCellWidthsAndPositions(updatedWidths, updatedPositions);
    console.debug(`Removed ${itemsToRemove} widths and positions from row ${row.content.id} at indices [${startIndex}, ${endIndex}], shifted subsequent positions by ${shiftAmount}`);
  }

  private reconfigureVariableWidthRowWhenUpdateItemIfNeeded(row: IBaseCollectionViewRow, itemIndex: number, newItem: IIdentifiable): void {
    if (!row || !(row.constructor.name === 'HorizontalRow') || !((row as HorizontalRow).isVariableWidth)) {
      console.warn('Cannot reconfigure variable width row when updating item if needed, row is not found');
      return;
    }

    // Get the callback handler from rowCallbacksProvider
    const callbacks = this.rowCallbacksProvider?.getCallbacksForRow(row.content);
    if (!callbacks || !callbacks.onVariableWidthContentReady) {
      console.info(`Row ${row.id} has no OnVariableWidthContentReady callback defined`);
      return;
    }

    const handler = callbacks.onVariableWidthContentReady;
    if (typeof handler !== 'function') {
      console.info(`Row ${row.id} has no OnVariableWidthContentReady callback defined`);
      return;
    }

    // Get existing widths and positions from the layout
    const existingWidths = (row as HorizontalRow).layout.getCellWidths();
    const existingPositions = (row as HorizontalRow).layout.getCellPositions();

    // Validate index against existing arrays
    if (itemIndex < 0 || itemIndex >= existingWidths.length) {
      console.warn(`Invalid index ${itemIndex} for updating width/position. Array length: ${existingWidths.length}`);
      return;
    }

    const { widths: newWidths } = handler(row, { ...row.content, items: [newItem] });

    const oldWidth = existingWidths[itemIndex];
    existingWidths[itemIndex] = newWidths[0];
    const widthDifference = newWidths[0] - oldWidth;

    // Adjust positions for items that come after the updated item
    if (widthDifference !== 0) {
      for (let i = itemIndex + 1; i < existingPositions.length; i++) {
        existingPositions[i] += widthDifference;
      }
    }

    // Set the updated widths and positions back to the layout
    (row as HorizontalRow).layout.setCellWidthsAndPositions(existingWidths, existingPositions);
    console.debug(`Updated width and position for item ${itemIndex} in row ${row.content.id}, shifted subsequent positions by ${widthDifference}`);
  }

  /**
   * Unlike {@link BaseView.release}, does not call `child.release()` on subviews: list rows are
   * torn down and released by dedicated CollectionView paths, so iterating children here would
   * be redundant or unsafe.
   */
  override release() {
    if (this.viewPhase === ViewPhase.Unmounted) {
      return;
    }
    this.endPointerInteraction();
    console.debug(`Releasing view: ${this.constructor.name} ${this.id} VP: ${this.viewPhase}`);
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, false);
    }

    this.cleanup();
    this.onUnmount();
    this.subViews = [];
    this.subViewsById = {};
    this.children = [];
    this.childrenById = {};
    this.unobserveObservableObjects();
    this.verticalFocusAnimationStrategy?.release?.();
    this.verticalFocusAnimationStrategy = undefined as unknown as IVerticalFocusAnimationStrategy;
    this.eventDispatcher?.release?.();
    this.collectionViewFocusManager?.release?.();
    this.clearReleasedReferences();
    this.viewBuilder.release(this);
  }
}
