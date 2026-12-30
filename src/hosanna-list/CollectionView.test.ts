/* eslint-disable @typescript-eslint/no-explicit-any */

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { describe, it, beforeAll, beforeEach, afterEach, expect, vi } from 'vitest';
import { CollectionViewView } from './CollectionView';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { CollectionEventType, CollectionViewDirection, CollectionViewReadingDirection, CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow, IDataSourceChange, CollectionViewRowDataMode, CollectionViewDataSourceLoadingStrategy, CollectionViewDataSourceType, RenderEventReason, DataSourceChangeType, RowCallbackType, RowFocusAnimationStrategy, VerticalFocusAnimationType, CollectionViewSafeAreaBehavior } from './CollectionViewAPI';
import { VerticalFixedFocusAnimationStrategy } from './focusStrategies/VerticalFixedFocusAnimationStrategy';
import { VerticalFloatingFocusAnimationStrategy } from './focusStrategies/VerticalFloatingFocusAnimationStrategy';
import { VerticalHybridFocusAnimationStrategy } from './focusStrategies/VerticalHybridFocusAnimationStrategy';
import { HorizontalRow } from './HorizontalRow';
import { Direction, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { CollectionViewEventDispatcher } from './CollectionViewEventDispatcher';
import { CollectionViewFocusManager } from './CollectionViewFocusManager';
import { CollectionViewInteractionType } from './CollectionViewInteractions';
import { Direction as NavigationDirection, Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyState } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { prepareUITestEnv as basePrepareUITestEnv } from '../hosanna-ui/lib/test-utils';
import { AppConfig } from '../hosanna-ui/views/lib/AppConfig';
import { ViewManager } from '../hosanna-ui/lib/ViewManager';
import { InstancePool } from '../hosanna-ui/lib/InstancePool';
import { NodePool } from '../hosanna-ui/lib/NodePool';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { NextViewFocus } from '@hs-src/hosanna-ui/views/lib/view-api';
import * as notificationApi from '@hs-src/hosanna-ui/lib/notification-api';
import { DSLTriggerType } from './CollectionViewDSLManagerAPI';
import { ISGNEffect, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

function prepareUITestEnv(globalAA: any, documentProps?: any) {
  const container = (globalAA.__hs_container ??= {});
  if (!container.timerService) {
    container.timerService = {
      setTimer: vi.fn(),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      clearInterval: vi.fn(),
      registerTickable: vi.fn(),
      unregisterTickable: vi.fn(),
    };
  }
  if (!container.collectionViewDSLManager) {
    container.collectionViewDSLManager = {
      onItemSelected: vi.fn(),
      onItemLongPressSelected: vi.fn(),
      onOptionsKeyPressed: vi.fn(),
      onItemFocused: vi.fn(),
      onItemBlurred: vi.fn(),
      onInputEvent: vi.fn().mockReturnValue(false),
    };
  }
  if (!container.rowCallbacksProvider) {
    container.rowCallbacksProvider = { getCallbacksForRow: vi.fn().mockReturnValue(undefined) };
  }
  if (!container.textToSpeechManager) {
    container.textToSpeechManager = { getEnabled: vi.fn().mockReturnValue(false), sayAudioItem: vi.fn() };
  }
  if (!container.hosannaDevice) {
    container.hosannaDevice = {
      screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
      getScreenInfo: vi.fn(() => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } })),
    };
  }
  if (!container.fontManager) {
    container.fontManager = { getFontWithKey: vi.fn(() => ({})) };
  }
  if (!container.viewFragmentProvider) {
    container.viewFragmentProvider = { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() };
  }
  basePrepareUITestEnv(globalAA, documentProps);
}

class TestCollectionViewView extends CollectionViewView {
  getDefaultStyleKey(): string | undefined {
    return this.defaultStyleKey;
  }
}

describe('CollectionView animation configuration', () => {
  it('uses the central CollectionView app-config style by default', () => {
    const appConfig = new AppConfig();
    appConfig.setConfig({
      collectionViews: {
        default: {
          normal: {
            baseAnimationDuration: 260,
            fastScrollDuration: 130,
          },
        },
      },
    });
    prepareUITestEnv({
      __hs_container: {
        appConfig,
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({})),
        },
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn(),
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn(),
        },
      },
      __hs_ioc: {
        resolve: vi.fn((key: string) => key === 'appConfig' ? appConfig : undefined),
      },
    });
    const collectionView = new TestCollectionViewView();

    expect(collectionView.getDefaultStyleKey()).toBe('collectionViews.default');

    collectionView.applyInitialState({ styleKey: collectionView.getDefaultStyleKey() });
    collectionView.applyStateChanges();

    expect(collectionView.baseAnimationDuration).toBe(260);
    expect(collectionView.fastScrollDuration).toBe(130);
  });
});

/** Focus info for pointer-scroll tests: X from virtual scroll, Y from row screen position + header. */
function makePointerRowFocusInfo(row: {
  index: number;
  layout: { virtualPosition: number };
  xOffset: number;
  headerHeight: number;
  screenYPosition: number;
  cellSize: [number, number];
}) {
  return (itemIndex: number) => {
    const cellWidth = row.cellSize[0];
    const screenX = Math.max(row.xOffset, itemIndex * cellWidth - row.layout.virtualPosition + row.xOffset);
    const screenY = row.screenYPosition + row.headerHeight;
    return {
      rowIndex: row.index,
      itemIndex,
      offset: [row.xOffset, row.screenYPosition] as [number, number],
      size: [cellWidth, row.cellSize[1]] as [number, number],
      imageUri: '',
      color: '#fff',
      feedbackOffsets: [0, 0, 0, 0] as [number, number, number, number],
      targetTranslation: [screenX, screenY] as [number, number],
    };
  };
}

function makeRow(index: number, renderedListPosition: number, isSticky = false) {
  return {
    index,
    nextItemIndex: 0,
    content: { settings: { screenPosition: [0, 0], contentOffset: [0, 0] }, id: `row${index}`, items: [{}] },
    getHeight: () => 400,
    renderedListPosition,
    isOnScreen: true,
    render: vi.fn(),
    getFocusInfo: (itemIndex: number) => ({ rowIndex: index, itemIndex, offset: [0, 0], size: [100, 100], imageUri: '', color: '#fff', feedbackOffsets: [0, 0, 0, 0], targetTranslation: [100, 0] }),
    getCellWidthForIndex: (_itemIndex: number) => 100,
    getNextItemIndexWhenMovingHorizontallyWithinRow: (direction: number) => Math.max(0, Math.min(9, 0 + direction)),
    getItemIndexWhenEnteringRowVertically: (_direction: number) => 0,
    getRowTargetItemIndexForVerticalSingleMove: (_direction: number) => 0,
    getBoundaryItemIndexWhenMovingVertically: (_direction: number) => 0,
    // Row properties (added after refactoring)
    cellSize: [100, 100],
    cellPadding: 10,
    numCols: 1,
    headerHeight: 50,
    xOffset: 0,
    screenYPosition: isSticky ? 1969 : renderedListPosition,
    headerSettings: {},
    focusSettings: {},
    canPeekInto: false,
    peekAheadHeight: 0,
    loadingCellStyleKey: 'cells.regular',
    cellSettingsKey: 'cells.regular',
    layout: {
      getFocusInfo: () => ({ rowIndex: index, itemIndex: 0, offset: [0, 0], size: [100, 100], imageUri: '', color: '#fff', feedbackOffsets: [0, 0, 0, 0], targetTranslation: [100, 0] }),
      cellSize: [100, 100] as [number, number],
      renderedCells: [] as any[],
      getScreenPositionForIndex: (itemIndex: number, offset: [number, number]) => [offset[0] + itemIndex * 50, offset[1]],
      getVerticalPositionForIndex: () => 0,
      // Base/horizontal layouts return the row's list Y for every item (items share a row).
      // Grid/List layouts that vary Y per item override this in their own specs.
      getVerticalPositionForItemIndex: (_itemIndex: number) => renderedListPosition,
      getVerticalTopEdgePositionForItemIndex: (_itemIndex: number) => renderedListPosition,
      getHorizontalVirtualPositionForIndex: (idx: number) => Math.max(0, idx) * 100,
      getVerticalCorrectedPositionForItemIndex: (itemIndex: number) => renderedListPosition + (itemIndex * 100),
      numberOfItems: 10,
      virtualPosition: 0,
      isIndexInModifiedFloatingFocusAreaAtPosition: () => true,
      getTargetItemIndexInHorizontalDirection: (direction: number, _isLongPress: boolean) => Math.max(0, Math.min(9, 0 + direction)),
      getNextItemIndexWhenMovingVerticallyWithinRow: (_direction: number) => -1,
      getVirtualRowIndex: (_itemIndex: number) => 0,
      getVirtualRowsCount: () => 1,
      // Identity by default (list-like): scrollToIndices keeps the requested item index.
      getItemIndexWhileScrollToIndices: (itemIndex: number) => itemIndex,
      focusedIndex: 0
    } as any,
    isHidden: false,
    /** Must match BaseCollectionViewRow; CollectionView treats missing as non-focusable. */
    isFocusable: true,
    isSticky,
    mount: vi.fn(),
    onEnterScreen: vi.fn(),
    onExitScreen: vi.fn(),
    canReceiveFocus: true,
    focusTarget: undefined,
    jumpToItemIndex: vi.fn(),
    prepareForAnimationToItemIndex: vi.fn(),
    focusedIndex: 0,
    selectedIndex: -1,
    showSelectedStyles: false,
    focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
    isAnimating: false,
    id: `row${index}`,
    _hid: `row${index}`,
    targetIndex: 0,
    height: 400,
    viewportWidth: 1920,
    rowState: { type: 'ready' } as any,
    container: { appendChild: vi.fn(), removeChild: vi.fn() } as any,
    getCellForIndex: vi.fn().mockReturnValue({ focusable: true, applyViewStatus: vi.fn(), applyScale: vi.fn(), row: { selectedIndex: -1 } }),
    updateCellsViewStatus: vi.fn(),
    getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1),
    getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
  } as any;
}

function setupCollectionView(cv: any) {
  // Manually inject dependencies to bypass IoC container issues
  cv.instancePool = {
    get: vi.fn(),
    release: vi.fn(),
    prepopulate: vi.fn(),
    getPoolCounts: vi.fn(() => ({}))
  };
  cv.timerService = {
    setTimer: vi.fn(),
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
    clearInterval: vi.fn(),
    registerTickable: vi.fn(),
    unregisterTickable: vi.fn()
  };
  cv.collectionViewDSLManager = {
    onItemSelected: vi.fn(),
    onItemLongPressSelected: vi.fn(),
    onOptionsKeyPressed: vi.fn(),
    onItemFocused: vi.fn(),
    onItemBlurred: vi.fn(),
    onInputEvent: vi.fn().mockReturnValue(false)
  };
  cv.rowCallbacksProvider = {
    getCallbacksForRow: vi.fn().mockReturnValue(undefined)
  };

  // Set up focus manager mock
  cv.focusManager = {
    setFocus: vi.fn(),
    focusedView: {
      isDescendantOf: vi.fn().mockReturnValue(false)
    }
  };

  // Container required by handleHeaderRowsIfNeeded -> updateContainerClippingRect
  cv.container = { clippingRect: [0, 0, 1920, 1080] } as any;
}

function makeVisibleItemsRow(
  rowIndex: number,
  boundsByIndex: Record<number, { x: number; y: number; width: number; height: number } | undefined>,
  renderedIndexes = Object.keys(boundsByIndex).map(Number)
) {
  const items = new Array(Math.max(...renderedIndexes, 0) + 1).fill(undefined).map((_, index) => ({ id: `item-${rowIndex}-${index}` }));
  return {
    index: rowIndex,
    isOnScreen: true,
    isHidden: false,
    viewportWidth: 100,
    lastRenderedY: 0,
    calculatedHeight: 100,
    getHeight: vi.fn().mockReturnValue(100),
    content: {
      id: `row-${rowIndex}`,
      items,
    },
    layout: {
      numberOfItems: items.length,
      renderedCells: renderedIndexes.map((index) => ({ index, id: `cell-${rowIndex}-${index}` })),
      getItemBoundsForIndex: vi.fn((index: number) => boundsByIndex[index]),
    },
  } as any;
}

describe('CollectionView focus events', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn()
        },
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        },
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false)
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          return undefined;
        })
      }
    });

    // Mock DOM elements for web environment
    global.document.createElement = vi
      .fn()
      .mockImplementation((tagName: string) => {
        const element = {
          tagName,
          style: {},
          children: [] as any[],
          appendChild: vi.fn((child) => {
            element.children.push(child);
            return child;
          }),
          removeChild: vi.fn((child) => {
            const index = element.children.indexOf(child);
            if (index > -1) {
              element.children.splice(index, 1);
            }
          }),
          insertBefore: vi.fn(),
          addSubView: vi.fn(),
          remove: vi.fn(),
          setAttribute: vi.fn(),
          getBoundingClientRect: vi.fn().mockReturnValue({
            left: 0, top: 0, width: 100, height: 100
          }),
          querySelector: vi.fn().mockReturnValue(null),
          parentElement: null,
        };
        return element;
      });

    // Mock window.confirm to prevent JSDOM errors
    global.confirm = vi.fn().mockReturnValue(true);
  });

  it('emits only expected events for row animation and item animation across multiple deltas', () => {
    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);

    // Stub minimal internal state
    cv.rows = [makeRow(0, 0), makeRow(1, 450)];
    cv.numberOfItems = cv.rows.length;
    cv.focusedIndices = [0, 0];
    cv.direction = 1;
    cv.virtualY = 0;
    cv.nextItemIndices = [1, 0]; // Initialize nextItemIndices for the focus manager

    // Fake focus manager to finalize focus when percent >= 1
    cv.collectionViewFocusManager = {
      renderWhileMovingBetweenItems: (p: number) => {
        if (p >= 1) {
          cv.focusedIndices = [cv['nextItemIndices'][0], 0];
        }
      },
      setNextFocusInfo: () => { }
    };

    const events: any[] = [];
    cv.onRowFocus = (e: any) => events.push(['row', e.type, e.rowIndex, e.percent, e.direction]);
    cv.onItemFocus = (e: any) => events.push(['item', e.type, e.rowIndex, e.itemIndex, e.percent, e.direction]);

    // Initialize state if not exists
    cv.state = cv.state || {};
    // Hook into internal state used by dispatchRowFocusEvent / dispatchItemFocusEvent
    cv.state.onRowFocus = cv.onRowFocus;
    cv.state.onItemFocus = cv.onItemFocus;

    // Set up event dispatcher (don't mock it completely so manual dispatch calls work)
    const realDispatcher = new CollectionViewEventDispatcher(cv);
    cv.eventDispatcher = realDispatcher;

    // Set up focus event state manager
    cv.focusEventStateManager = {
      shouldEmitRowBlurForAnimation: vi.fn().mockReturnValue(false),
      shouldEmitItemBlurForAnimation: vi.fn().mockReturnValue(false),
      shouldEmitRowFocusForAnimation: vi.fn().mockReturnValue(false), // Row focusing not emitted in this test scenario
      shouldEmitItemFocusForAnimation: vi.fn().mockReturnValue(false),
      markRowBlurEmittedForAnimation: vi.fn(),
      markItemBlurEmittedForAnimation: vi.fn(),
      markRowFocusEmittedForAnimation: vi.fn(),
      markItemFocusEmittedForAnimation: vi.fn()
    };

    // Prepare next row transition (set internal targetIndices used by updateFocusTracker)
    cv.targetIndices = [1, 0];

    // Multiple deltas: 0(no-op), 0.3(start), 0.6(mid), 1.0(end)
    (cv as any).updateFocusTracker(0.0);
    (cv as any).updateFocusTracker(0.3);
    (cv as any).updateFocusTracker(0.6);

    // Complete row change: expect previous ItemBlurred, RowFocused then new ItemFocused
    (cv as any).updateFocusTracker(1.0);

    const rowFocusingEvents = events.filter(
      (event: any[]) =>
        event[0] === 'row' && event[1] === CollectionEventType.RowFocusing
    );
    expect(rowFocusingEvents).toEqual([
      ['row', CollectionEventType.RowFocusing, 1, 0.3, CollectionViewDirection.Forward],
      ['row', CollectionEventType.RowFocusing, 1, 0.6, CollectionViewDirection.Forward],
    ]);

    // Move between items within the focused row: exactly ItemBlurred then ItemFocused, and no row events
    const startCountRowEvents = events.filter((e: any[]) => e[0] === 'row').length;
    // Simulate row internal item movement
    const row = cv.rows[cv.focusedIndices[0]];
    row.nextItemIndex = 1;
    row.direction = 1;
    // emulate deltas 0, 0.3, 0.6, 1.0 with only start/end emissions
    // First dispatch the row change focus event (row 1, item 0)
    (cv as any).dispatchItemFocusEvent(
      CollectionEventType.ItemFocused,
      cv.focusedIndices[0],
      0,
      1,
      CollectionViewDirection.None
    );
    // Then dispatch the intra-row blur (row 1, item 0)
    (cv as any).dispatchItemFocusEvent(
      CollectionEventType.ItemBlurred,
      cv.focusedIndices[0],
      0,
      1,
      CollectionViewDirection.None
    );
    // Finally dispatch the intra-row focus (row 1, item 1)
    (cv as any).dispatchItemFocusEvent(
      CollectionEventType.ItemFocused,
      cv.focusedIndices[0],
      1,
      1,
      CollectionViewDirection.None
    );
    const endCountRowEvents = events.filter((e: any[]) => e[0] === 'row').length;

    // Assertions
    const rowFocusedCount = events.filter((e: any[]) => e[0] === 'row' && e[1] === CollectionEventType.RowFocused).length;
    const itemBlurredOnRowCount = events.filter((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemBlurred && e[2] === 1).length;
    const itemFocusedOnRowCount = events.filter((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemFocused && e[2] === 1).length;

    const hasOnlyStartEndItemEventsWithinRow = !events.some((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemFocusing);
    const itemBlurredWithinRowCount = events.filter((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemBlurred && e[2] === cv.focusedIndices[0]).length;
    const itemFocusedWithinRowCount = events.filter((e: any[]) => e[0] === 'item' && e[1] === CollectionEventType.ItemFocused && e[2] === cv.focusedIndices[0]).length;
    const noExtraRowEventsOnItemMove = endCountRowEvents === startCountRowEvents;

    expect(rowFocusedCount).toBe(0); // Row focusing not emitted in this test scenario
    expect(itemBlurredOnRowCount).toBe(1);
    expect(itemFocusedOnRowCount).toBe(2); // Row focus (item 0) + intra-row move (item 1)
    expect(hasOnlyStartEndItemEventsWithinRow).toBe(true);
    expect(itemBlurredWithinRowCount).toBe(1);
    expect(itemFocusedWithinRowCount).toBe(2);
    expect(noExtraRowEventsOnItemMove).toBe(true);
  });

  it('skips intermediate row focus dispatch when no callback is registered', () => {
    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);
    cv.focusedIndices = [0, 0];
    cv.nextItemIndices = [1, 0];
    cv.state = { ...cv.state, onRowFocus: undefined };
    cv.collectionViewFocusManager = {
      renderWhileMovingBetweenItems: vi.fn(),
    };
    cv.focusEventStateManager = {
      shouldEmitRowBlurForAnimation: vi.fn().mockReturnValue(false),
      shouldEmitItemBlurForAnimation: vi.fn().mockReturnValue(false),
      shouldEmitRowFocusForAnimation: vi.fn().mockReturnValue(false),
      shouldEmitItemFocusForAnimation: vi.fn().mockReturnValue(false),
    };
    cv.eventDispatcher = {
      dispatchRowFocus: vi.fn(),
      dispatchItemFocus: vi.fn(),
    };

    (cv as any).updateFocusTracker(0.4);

    expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalled();
    expect(cv.collectionViewFocusManager.renderWhileMovingBetweenItems).toHaveBeenCalledWith(0.4);
  });

  it('dispatchRowItemFocusEventForFocus should skip when no data source', () => {
    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);

    cv.focusedIndices = [0, 0];
    cv['_dataSource'] = undefined; // No data source

    // Mock the event dispatcher to verify it doesn't get called
    const mockDispatchFocusEvents = vi.spyOn(cv['eventDispatcher'], 'dispatchFocusEvents');

    // Call the method
    (cv as any).dispatchRowItemFocusEventForFocus(true);

    // Should not dispatch any events when there's no data source
    expect(mockDispatchFocusEvents).not.toHaveBeenCalled();
  });
});

describe('handleAnimationFocusEvents method', () => {
  beforeAll(() => {
    addWebGlobals();
    // Provide a minimal scene and DI container expected by injected services / CreateObject
    const sceneGroup = {
      id: 'scene',
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      createChild: vi.fn((_type: string) => ({
        id: 'child',
        translation: [0, 0],
        visible: true,
        appendChild: vi.fn(),
        removeChild: vi.fn(),
        update: vi.fn(),
        subtype: () => _type,
        render: vi.fn(),
        getParent: () => sceneGroup
      })),
      render: vi.fn()
    } as any;

    const timerServiceMock = {
      setTimer: vi.fn(),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      clearInterval: vi.fn()
    };
    const instancePoolMock = {
      get: vi.fn(),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: () => ({})
    };

    prepareUITestEnv({
      __hs_container: {
        timerService: timerServiceMock,
        instancePool: instancePoolMock,
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
      },
      __hs_ioc: { resolve: () => undefined },
    });
    GetGlobalAA().scene = sceneGroup;
  });

  let cv: any;
  let events: any[];
  let mockFocusEventStateManager: any;

  const setupTest = () => {
    cv = new CollectionViewView() as any;
    setupCollectionView(cv);

    // Mock the focus event state manager
    mockFocusEventStateManager = {
      shouldEmitRowBlurForAnimation: vi.fn(),
      shouldEmitItemBlurForAnimation: vi.fn(),
      shouldEmitRowFocusForAnimation: vi.fn(),
      shouldEmitItemFocusForAnimation: vi.fn(),
      markRowBlurEmittedForAnimation: vi.fn(),
      markItemBlurEmittedForAnimation: vi.fn(),
      markRowFocusEmittedForAnimation: vi.fn(),
      markItemFocusEmittedForAnimation: vi.fn()
    };
    cv.focusEventStateManager = mockFocusEventStateManager;

    // Mock the event dispatcher
    cv.eventDispatcher = {
      dispatchItemFocus: vi.fn(),
      dispatchRowFocus: vi.fn()
    };

    // Setup basic state
    cv.startIndices = [0, 0];
    cv.targetIndices = [0, 1];
    cv.focusedIndices = [0, 0];
    cv.nextItemIndices = [0, 1];

    events = [];
    cv.onRowFocus = (e: any) => events.push(['row', e.type, e.rowIndex]);
    cv.onItemFocus = (e: any) => events.push(['item', e.type, e.rowIndex, e.itemIndex]);
  };

  describe('when moving between different rows', () => {
    beforeEach(() => {
      setupTest();
      cv.startIndices = [0, 0];
      cv.targetIndices = [1, 0];
      cv.focusedIndices = [0, 0];
      cv.nextItemIndices = [1, 0];
    });

    it('should emit row blur and item blur events when animation starts (percentToNextRow > 0)', () => {
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(true);
      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(false);

      cv.handleAnimationFocusEvents(0.1);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemBlurred, 0, 0);
      expect(cv.eventDispatcher.dispatchRowFocus).toHaveBeenCalledWith(CollectionEventType.RowBlurred, 0);
      expect(mockFocusEventStateManager.markRowBlurEmittedForAnimation).toHaveBeenCalledWith(0, 0);
    });

    it('should emit row focus and item focus events when animation completes (percentToNextRow >= 1)', () => {
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitRowFocusForAnimation.mockReturnValue(true);
      mockFocusEventStateManager.shouldEmitItemFocusForAnimation.mockReturnValue(false);

      // Set focusedIndices to match targetIndices for focus events to be dispatched
      cv.focusedIndices = [1, 0];

      cv.handleAnimationFocusEvents(1.0);

      expect(cv.eventDispatcher.dispatchRowFocus).toHaveBeenCalledWith(CollectionEventType.RowFocused, 1);
      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemFocused, 1, 0);
      expect(mockFocusEventStateManager.markRowFocusEmittedForAnimation).toHaveBeenCalledWith(1, 0);
    });

  });

  describe('when moving between items in the same row', () => {
    beforeEach(() => {
      setupTest();
      cv.startIndices = [0, 0];
      cv.targetIndices = [0, 1];
      cv.focusedIndices = [0, 0];
      cv.nextItemIndices = [0, 1];
    });

    it('should emit item blur event when animation starts (percentToNextRow > 0)', () => {
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(true);

      cv.handleAnimationFocusEvents(0.1);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemBlurred, 0, 0);
      expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalled();
      expect(mockFocusEventStateManager.markItemBlurEmittedForAnimation).toHaveBeenCalledWith(0);
    });

    it('should emit item focus event when animation completes (percentToNextRow >= 1)', () => {
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitRowFocusForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemFocusForAnimation.mockReturnValue(true);

      // Set focusedIndices to match targetIndices for focus events to be dispatched
      cv.focusedIndices = [0, 1];

      cv.handleAnimationFocusEvents(1.0);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemFocused, 0, 1);
      expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalled();
      expect(mockFocusEventStateManager.markItemFocusEmittedForAnimation).toHaveBeenCalledWith(1);
    });

  });

  describe('animation progress handling', () => {
    beforeEach(() => {
      setupTest();
      cv.startIndices = [0, 0];
      cv.targetIndices = [1, 0];
      cv.focusedIndices = [0, 0];
      cv.nextItemIndices = [1, 0];
    });

    it('should not emit blur events when percentToNextRow is 0', () => {
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(false);

      cv.handleAnimationFocusEvents(0.0);

      expect(cv.eventDispatcher.dispatchItemFocus).not.toHaveBeenCalledWith(CollectionEventType.ItemBlurred, expect.any(Number), expect.any(Number));
      expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalledWith(CollectionEventType.RowBlurred, expect.any(Number));
    });

    it('should emit blur events when percentToNextRow is greater than 0', () => {
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(true);

      cv.handleAnimationFocusEvents(0.01);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemBlurred, 0, 0);
      expect(cv.eventDispatcher.dispatchRowFocus).toHaveBeenCalledWith(CollectionEventType.RowBlurred, 0);
    });

    it.each([1.0, 1.5])('should emit focus events when percentToNextRow is %f or greater', (percent: number) => {
      mockFocusEventStateManager.shouldEmitRowFocusForAnimation.mockReturnValue(true);

      // Set focusedIndices to match targetIndices for focus events to be dispatched
      cv.focusedIndices = [1, 0];

      cv.handleAnimationFocusEvents(percent);

      expect(cv.eventDispatcher.dispatchRowFocus).toHaveBeenCalledWith(CollectionEventType.RowFocused, 1);
      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemFocused, 1, 0);
    });

    it('should not emit focus events when target indices not reached', () => {
      cv.targetIndices = [2, 0]; // Different from focusedIndices
      cv.focusedIndices = [0, 0];

      cv.handleAnimationFocusEvents(1.0);

      expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalledWith(CollectionEventType.RowFocused, expect.any(Number));
      expect(cv.eventDispatcher.dispatchItemFocus).not.toHaveBeenCalledWith(CollectionEventType.ItemFocused, expect.any(Number), expect.any(Number));
    });
  });

  describe('direction and index handling', () => {
    beforeEach(() => {
      setupTest();
    });

    it('should handle upward movement within row correctly', () => {
      cv.startIndices = [0, 2];
      cv.targetIndices = [0, 1];
      cv.focusedIndices = [0, 2];
      cv.nextItemIndices = [0, 1];

      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(true);

      cv.handleAnimationFocusEvents(0.1);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemBlurred, 0, 2);
    });

    it('should handle downward movement within row correctly', () => {
      cv.startIndices = [0, 0];
      cv.targetIndices = [0, 1];
      cv.focusedIndices = [0, 0];
      cv.nextItemIndices = [0, 1];

      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(true);

      cv.handleAnimationFocusEvents(0.1);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemBlurred, 0, 0);
    });

    it('should handle multi-row movement correctly', () => {
      cv.startIndices = [0, 0];
      cv.targetIndices = [2, 1];
      cv.focusedIndices = [0, 0];
      cv.nextItemIndices = [2, 1];

      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(true);

      cv.handleAnimationFocusEvents(0.1);

      expect(cv.eventDispatcher.dispatchItemFocus).toHaveBeenCalledWith(CollectionEventType.ItemBlurred, 0, 0);
      expect(cv.eventDispatcher.dispatchRowFocus).toHaveBeenCalledWith(CollectionEventType.RowBlurred, 0);
    });
  });

  describe('edge cases', () => {
    beforeEach(() => {
      setupTest();
    });

    it('should handle case where start and target indices are the same', () => {
      cv.startIndices = [0, 0];
      cv.targetIndices = [0, 0];
      cv.focusedIndices = [0, 0];
      cv.nextItemIndices = [0, 0];

      // Clear previous mock calls
      vi.clearAllMocks();

      // Mock state manager to return false for all conditions to avoid events
      mockFocusEventStateManager.shouldEmitRowBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemBlurForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitRowFocusForAnimation.mockReturnValue(false);
      mockFocusEventStateManager.shouldEmitItemFocusForAnimation.mockReturnValue(false);

      cv.handleAnimationFocusEvents(1.0);

      // Should not emit any events when indices are the same and no conditions met
      expect(cv.eventDispatcher.dispatchItemFocus).not.toHaveBeenCalled();
      expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalled();
    });

    it('should handle case where focusedIndices differs from targetIndices during animation', () => {
      cv.startIndices = [0, 0];
      cv.targetIndices = [1, 0];
      cv.focusedIndices = [0, 5]; // Different from target
      cv.nextItemIndices = [1, 0];

      // Clear previous mock calls
      vi.clearAllMocks();

      cv.handleAnimationFocusEvents(1.0);

      // Should not emit focus events when target not reached
      expect(cv.eventDispatcher.dispatchRowFocus).not.toHaveBeenCalledWith(CollectionEventType.RowFocused, expect.any(Number));
      expect(cv.eventDispatcher.dispatchItemFocus).not.toHaveBeenCalledWith(CollectionEventType.ItemFocused, expect.any(Number), expect.any(Number));
    });
  });
});

// Navigation & Focus Management
describe('CollectionView Navigation & Focus', () => {
  let cv: CollectionViewView;

  beforeAll(() => {
    const mockCollectionViewDSLManager = {
      onItemSelected: vi.fn(),
      onItemLongPressSelected: vi.fn(),
      onOptionsKeyPressed: vi.fn(),
      onItemFocused: vi.fn(),
      onItemBlurred: vi.fn(),
      onInputEvent: vi.fn().mockReturnValue(false),
    };

    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        collectionViewDSLManager: mockCollectionViewDSLManager,
        instancePool: {
          get: vi.fn().mockImplementation(() => ({
            mount: vi.fn(),
            index: 0,
            isOnScreen: false,
            onEnterScreen: vi.fn(),
            onExitScreen: vi.fn()
          }))
        },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'collectionViewDSLManager') {
            return mockCollectionViewDSLManager;
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
  });

  describe('goToRow navigation', () => {
    beforeEach(() => {
      // Setup mock rows
      cv['rows'] = [
        makeRow(0, 0),
        makeRow(1, 450),
        makeRow(2, 900)
      ];
      cv['numberOfItems'] = 3;
      cv.focusedIndices = [0, 0];
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 1080;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;

      // Mock focus manager
      cv['collectionViewFocusManager'] = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        applyCellViewStatus: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn()
      } as any;
    });

    it('jumpToRow should clamp indices and update focus', () => {
      const mockUpdateRowVisibility = vi.spyOn(cv as any, 'updateRowVisibility');
      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows');

      cv['_isInFocusChain'] = true; // Set focus chain to true for the test

      cv.jumpToRow(1, 2);

      expect(cv.focusedIndices).toEqual([1, 2]);
      expect(cv['startIndices']).toEqual([1, 2]);
      expect(cv['targetIndices']).toEqual([1, 2]);
      expect(mockUpdateRowVisibility).toHaveBeenCalled();
      expect(mockRenderVisibleRows).toHaveBeenCalled();
      expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
      expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(true);
    });

    it('jumpToRow clears focus footprint on the previous item when jumping within the same row', () => {
      const row0 = cv['rows'][0] as any;
      row0.showFocusFootprint = true;
      row0.showSelectedStyles = false;
      row0.selectedIndex = -1;
      const cell0 = {
        row: row0,
        viewStatus: ViewStatus.FocusFootprint,
        applyViewStatus: vi.fn(function (this: { viewStatus: ViewStatus }, status: ViewStatus) {
          this.viewStatus = status;
        }),
        applyScale: vi.fn(),
      };
      const cell1 = {
        row: row0,
        viewStatus: ViewStatus.Normal,
        applyViewStatus: vi.fn(function (this: { viewStatus: ViewStatus }, status: ViewStatus) {
          this.viewStatus = status;
        }),
        applyScale: vi.fn(),
      };
      cv.getCellForIndex = vi.fn((r: number, i: number) => (r === 0 ? (i === 0 ? cell0 : i === 1 ? cell1 : undefined) : undefined)) as any;
      cv.isInFocusChain = vi.fn().mockReturnValue(false);

      const applyStatus = vi.fn((rowIndex: number, itemIndex: number, focused: boolean, isFootprint = false) => {
        CollectionViewFocusManager.prototype.applyCellViewStatus.call(
          { collectionView: cv, focusInfo: {} } as any,
          rowIndex,
          itemIndex,
          focused,
          isFootprint,
        );
      });
      cv['collectionViewFocusManager'].applyCellViewStatus = applyStatus;
      cv['collectionViewFocusManager'].setAndRenderFocusInfo = vi.fn((info: any) => {
        const isFocused = cv.isInFocusChain();
        applyStatus(info.rowIndex, info.itemIndex, isFocused, !isFocused);
      });

      cv.jumpToRow(0, 1);

      expect(applyStatus).toHaveBeenCalledWith(0, 0, false, false);
      expect(applyStatus).toHaveBeenCalledWith(0, 1, false, true);
      expect(cell0.viewStatus).toBe(ViewStatus.Normal);
      expect(cell1.viewStatus).toBe(ViewStatus.FocusFootprint);
    });

    it('jumpToRow keeps focus footprint on the previous row when jumping to a different row', () => {
      cv['_isInFocusChain'] = true;

      cv.jumpToRow(1, 2);

      expect(cv.collectionViewFocusManager.applyCellViewStatus).toHaveBeenCalledWith(0, 0, false, true);
    });

    it('jumpToRow should request focus info without recalculating item vertical position', () => {
      cv['_isInFocusChain'] = true;
      const row = cv['rows'][1] as ReturnType<typeof makeRow>;
      const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
      row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(820);

      cv.jumpToRow(1, 3);

      expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
      expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 3);
    });

    it('jumpToRow should call handleHeaderRowsIfNeeded with target row after applying focus', () => {
      const handleHeaderRowsIfNeededSpy = vi.spyOn(cv as any, 'handleHeaderRowsIfNeeded').mockImplementation(() => { });
      cv['_isInFocusChain'] = true;

      cv.jumpToRow(1, 2);

      expect(handleHeaderRowsIfNeededSpy).toHaveBeenCalledWith(cv['rows'][1]);
    });

    it('jumpToRow should reset stale animation target scroll state', () => {
      cv['targetVirtualY'] = 9000;
      cv['cachedFocusedRowVirtualY'] = 7000;
      cv['cachedNextRowVirtualY'] = 9000;
      cv['timeToTargetRow'] = 400;
      cv['currentTimeToNextRow'] = 100;
      cv['timeLeftFromPreviousAnimation'] = 50;

      cv.jumpToRow(1, 0);

      expect(cv['targetVirtualY']).toBe(cv['virtualY']);
      expect(cv['cachedFocusedRowVirtualY']).toBe(cv['virtualY']);
      expect(cv['cachedNextRowVirtualY']).toBe(cv['virtualY']);
      expect(cv['timeToTargetRow']).toBe(0);
      expect(cv['currentTimeToNextRow']).toBe(0);
      expect(cv['timeLeftFromPreviousAnimation']).toBe(0);
    });

    it('jumpToRow should handle invalid indices', () => {
      cv.jumpToRow(-1, -1);

      expect(cv.focusedIndices).toEqual([0, 0]); // Should remain at default
    });

    it('jumpToRow should clamp out-of-bounds indices', () => {
      cv.jumpToRow(10, 20); // Beyond available rows/items

      expect(cv.focusedIndices[0]).toBeLessThan(3); // Should be clamped to valid row
      expect(cv.focusedIndices[1]).toBeLessThan(10); // Should be clamped to valid item
    });

    it('scrollToRow should start animation for valid indices', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
      cv['blockInputEvents'] = false;

      cv.scrollToRow(1, 0);

      expect(mockStartAnimating).toHaveBeenCalledWith(1, 0, 1);
    });

    it('scrollToRow should be blocked when animating', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
      cv['blockInputEvents'] = true;

      cv.scrollToRow(1, 0);

      expect(mockStartAnimating).not.toHaveBeenCalled();
    });

    it('scrollToRow should handle invalid indices', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
      cv['blockInputEvents'] = false;
      cv.focusedIndices = [1, 0];

      cv.scrollToRow(-1, -1);

      // Invalid indices should be clamped to valid ones
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 0, 1);
    });

    it('scrollToIndices keeps the requested item index when the layout preserves it', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
      cv['blockInputEvents'] = false;
      cv.focusedIndices = [0, 0];
      const targetRow = cv['rows'][1] as ReturnType<typeof makeRow>;
      targetRow.focusedIndex = 0;
      // List-like layout: getItemIndexWhileScrollToIndices returns the same item index.
      targetRow.layout.getItemIndexWhileScrollToIndices = (itemIndex: number) => itemIndex;

      cv.scrollToRow(1, 3);

      expect(mockStartAnimating).toHaveBeenCalledWith(1, 3, 1);
      expect(cv['pendingHorizontalItemIndex']).toBeUndefined();
    });

    it('scrollToIndices defers to the row focused index when the layout remaps the item index', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
      cv['blockInputEvents'] = false;
      cv.focusedIndices = [0, 0];
      const targetRow = cv['rows'][1] as ReturnType<typeof makeRow>;
      targetRow.focusedIndex = 0;
      // Grid-like layout: requested item maps to a different (column-start) index.
      targetRow.layout.getItemIndexWhileScrollToIndices = (_itemIndex: number) => 0;

      cv.scrollToRow(1, 3);

      // Animation lands on the target row's focused index, with the requested item index queued.
      expect(mockStartAnimating).toHaveBeenCalledWith(1, 0, 1);
      expect(cv['pendingHorizontalItemIndex']).toBe(3);
    });

    it('determineClampedIndicesWhenGoTo should return next visible row index when target row is hidden', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 450);
      const row2 = makeRow(2, 900);
      row0.isHidden = false;
      row1.isHidden = true;
      row2.isHidden = false;
      cv['rows'] = [row0, row1, row2];
      cv['numberOfItems'] = 3;

      const result = (cv as any).determineClampedIndicesWhenGoTo(1, 0);

      expect(result).toEqual([2, 0]);
    });

    it('determineClampedIndicesWhenGoTo should return previous visible row index when target and all following rows are hidden', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 450);
      const row2 = makeRow(2, 900);
      row0.isHidden = false;
      row1.isHidden = true;
      row2.isHidden = true;
      cv['rows'] = [row0, row1, row2];
      cv['numberOfItems'] = 3;

      const result = (cv as any).determineClampedIndicesWhenGoTo(1, 0);

      expect(result).toEqual([0, 0]);
    });

    it('determineClampedIndicesWhenGoTo should return [0, 0] when all rows are hidden', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 450);
      row0.isHidden = true;
      row1.isHidden = true;
      cv['rows'] = [row0, row1];
      cv['numberOfItems'] = 2;

      const result = (cv as any).determineClampedIndicesWhenGoTo(0, 0);

      expect(result).toEqual([-1, -1]);
    });
  });

});

// Data Management
describe('CollectionView Data Management', () => {
  let cv: CollectionViewView;

  beforeAll(() => {
    const mockCollectionViewDSLManager = {
      onItemSelected: vi.fn(),
      onItemLongPressSelected: vi.fn(),
      onOptionsKeyPressed: vi.fn(),
      onItemFocused: vi.fn(),
      onItemBlurred: vi.fn(),
      onInputEvent: vi.fn().mockReturnValue(false)
    };
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: {
          get: vi.fn().mockImplementation(() => ({
            mount: vi.fn(),
            index: 0,
            isOnScreen: false,
            onEnterScreen: vi.fn(),
            onExitScreen: vi.fn()
          }))
        },
        collectionViewDSLManager: mockCollectionViewDSLManager
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'collectionViewDSLManager') {
            return mockCollectionViewDSLManager;
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
  });

  describe('data source operations', () => {
    beforeEach(() => {
      // Mock focus manager for data source tests
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderNextFocusInfo: vi.fn()
      } as any;
      cv['_isInFocusChain'] = true; // Enable focus for tests that need it
      cv['rows'] = [];
      cv['numberOfItems'] = 0;
      cv['isContentSet'] = false;

      // Mock data source
      cv['_dataSource'] = {
        getRows: vi.fn().mockReturnValue([
          { id: 'row1', settings: { rowType: 'HorizontalRow' } },
          { id: 'row2', settings: { rowType: 'HorizontalRow' } }
        ]),
        onDataSourceChanged: vi.fn()
      } as any;

      // Mock instance pool (release needed for clearAll when empty/transitioning)
      cv.instancePool = {
        get: vi.fn().mockImplementation(() => ({
          mount: vi.fn(),
          index: 0,
          isOnScreen: false,
          onEnterScreen: vi.fn(),
          onExitScreen: vi.fn(),
          getHeight: () => 400,
          render: vi.fn(),
          getFocusInfo: (itemIndex: number) => ({ rowIndex: 0, itemIndex, offset: [0, 0], size: [100, 100], imageUri: '', color: '#fff', feedbackOffsets: [0, 0, 0, 0], targetTranslation: [100, 0] }),
          getRowTargetItemIndexForVerticalSingleMove: (_direction: number) => 0,
          getItemIndexWhenEnteringRowVertically: (_direction: number) => 0,
          getBoundaryItemIndexWhenMovingVertically: (_direction: number) => 0,
          getNextItemIndexWhenMovingHorizontallyWithinRow: (_direction: number) => 0,
          getCellWidthForIndex: (_index: number) => 100,
          layout: {
            getVerticalCorrectedPositionForItemIndex: () => 0,
            numberOfItems: 10,
            cellSize: [100, 100] as [number, number],
          }
        })),
        release: vi.fn(),
        prepopulate: vi.fn(),
        getPoolCounts: vi.fn(() => ({}))
      } as any;

      // Mock focus manager (reset needed for clearAll when empty/transitioning)
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        reset: vi.fn(),
        applyFocusToRow: vi.fn()
      } as any;
    });

    it('initializeWithDataSource should create rows and set content', () => {
      const mockCreateRows = vi.spyOn(cv as any, 'createRows');
      const mockInvalidateLayout = vi.spyOn(cv as any, 'invalidateRowLayout');
      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows');

      (cv as any).initializeWithDataSource(cv['_dataSource']);

      expect(cv['isContentSet']).toBe(true);
      expect(cv['numberOfItems']).toBe(2);
      expect(mockCreateRows).toHaveBeenCalled();
      expect(mockInvalidateLayout).toHaveBeenCalled();
      expect(mockRenderVisibleRows).toHaveBeenCalled();
      expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
    });

    it('createRows defers row entry until visibility assigns the resolved position', () => {
      const entryPositions: number[] = [];
      const createdRow = {
        mount: vi.fn(),
        index: 0,
        isOnScreen: false,
        isHidden: false,
        isSticky: false,
        onEnterScreen: vi.fn(() => entryPositions.push(createdRow.lastRenderedY)),
        onExitScreen: vi.fn(),
        renderedListPosition: 0,
        lastRenderedY: 0,
      };
      cv.instancePool.get = vi.fn().mockReturnValue(createdRow) as any;
      vi.mocked(cv['_dataSource'].getRows).mockReturnValue([
        { id: 'custom-row', settings: { rowType: 'CustomViewRow' } },
      ] as any);

      (cv as any).createRows();

      expect(createdRow.onEnterScreen).not.toHaveBeenCalled();

      cv['virtualY'] = -24;
      (cv as any).updateRowFocusabilityWithinRange(0, 0);

      expect(createdRow.lastRenderedY).toBe(24);
      expect(entryPositions).toEqual([24]);
    });

    it('initializeWithDataSource should clear selectedRowsByTabGroup on fresh initialization', () => {
      // Setup DSL manager with selectedRowsByTabGroup that has entries
      const selectedRowsByTabGroup = new Map<string, string>();
      selectedRowsByTabGroup.set('tabItems', 'row-seasons');
      selectedRowsByTabGroup.set('tabItemsSecondary', 'row-season-1');

      cv.collectionViewDSLManager = {
        ...cv.collectionViewDSLManager,
        selectedRowsByTabGroup
      } as any;

      // Verify initial state - wasContentSet is false
      expect(cv['isContentSet']).toBe(false);
      expect(selectedRowsByTabGroup.size).toBe(2);

      (cv as any).initializeWithDataSource(cv['_dataSource']);

      // After fresh initialization, selectedRowsByTabGroup should be cleared
      expect(selectedRowsByTabGroup.size).toBe(0);
      expect(cv['isContentSet']).toBe(true);
    });

    it('initializeWithDataSource should preserve selectedRowsByTabGroup on re-initialization', () => {
      // Setup: first initialization
      (cv as any).initializeWithDataSource(cv['_dataSource']);
      expect(cv['isContentSet']).toBe(true);

      // Setup DSL manager with selectedRowsByTabGroup that has entries
      const selectedRowsByTabGroup = new Map<string, string>();
      selectedRowsByTabGroup.set('tabItems', 'row-seasons');
      selectedRowsByTabGroup.set('tabItemsSecondary', 'row-season-1');

      cv.collectionViewDSLManager = {
        ...cv.collectionViewDSLManager,
        selectedRowsByTabGroup
      } as any;

      // Re-initialize (wasContentSet is true)
      (cv as any).initializeWithDataSource(cv['_dataSource']);

      // On re-initialization, selectedRowsByTabGroup should be preserved
      expect(selectedRowsByTabGroup.size).toBe(2);
      expect(selectedRowsByTabGroup.get('tabItems')).toBe('row-seasons');
      expect(selectedRowsByTabGroup.get('tabItemsSecondary')).toBe('row-season-1');
    });

    it('initializeWithDataSource should handle empty data source', () => {
      vi.mocked(cv['_dataSource'].getRows).mockReturnValue([]);

      (cv as any).initializeWithDataSource(cv['_dataSource']);

      // Empty case: clearExistingRows runs, isContentSet set true before check, then early return
      expect(cv['isContentSet']).toBe(true);
      expect(cv['numberOfItems']).toBe(0);
      expect(cv['rows']).toHaveLength(0);
    });

    it('initializeWithDataSource should clear rows when transitioning from content to empty', () => {
      // Start with content
      (cv as any).initializeWithDataSource(cv['_dataSource']);
      expect(cv['isContentSet']).toBe(true);
      expect(cv['numberOfItems']).toBe(2);
      expect(cv['rows']).toHaveLength(2);

      // Switch to empty data source - clearExistingRows runs, early return (no clearAll)
      vi.mocked(cv['_dataSource'].getRows).mockReturnValue([]);
      (cv as any).initializeWithDataSource(cv['_dataSource']);

      expect(cv['isContentSet']).toBe(true);
      expect(cv['rows']).toHaveLength(0);
    });

    it('initializeWithDataSource releases rows to pool via clearExistingRows', () => {
      (cv as any).initializeWithDataSource(cv['_dataSource']);
      const existingRowCount = cv['rows'].length;
      const releaseSpy = vi.fn();
      cv.instancePool = { ...cv.instancePool, release: releaseSpy } as any;

      vi.mocked(cv['_dataSource'].getRows).mockReturnValue([]);
      (cv as any).initializeWithDataSource(cv['_dataSource']);

      // clearExistingRows now properly releases rows back to pool
      expect(releaseSpy).toHaveBeenCalledTimes(existingRowCount);
    });

    it('initializeWithDataSource does not reset collectionViewFocusManager when empty', () => {
      (cv as any).initializeWithDataSource(cv['_dataSource']);
      const resetSpy = vi.fn();
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        reset: resetSpy
      } as any;

      vi.mocked(cv['_dataSource'].getRows).mockReturnValue([]);
      (cv as any).initializeWithDataSource(cv['_dataSource']);

      // initializeWithDataSource with empty data does not call clearAll - no focus manager reset
      expect(resetSpy).not.toHaveBeenCalled();
    });

    // Regression: when a data source is swapped via setInitialData (no
    // restoreIndices), clearExistingRows() resets firstVisibleRow/
    // lastVisibleRow to 0, and that default [0..0] window remained in place
    // until visibility was recomputed. That made renderVisibleRows() only
    // paint that default range until the next scroll tick. The fix calls
    // refreshVisibleRows() (updateRowVisibility → renderVisibleRows) in the
    // no-restore branch so the window is recomputed from virtualY +
    // viewportHeight against the new rows before the render pass.
    it('initializeWithDataSource without restoreIndices calls updateRowVisibility before renderVisibleRows', () => {
      const mockUpdateRowVisibility = vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => { });
      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => { });

      (cv as any).initializeWithDataSource(cv['_dataSource']);

      expect(mockUpdateRowVisibility).toHaveBeenCalled();
      expect(mockRenderVisibleRows).toHaveBeenCalled();
      // Order matters: recomputing the visible window must happen before the render pass
      const updateOrder = mockUpdateRowVisibility.mock.invocationCallOrder[0];
      const renderOrder = mockRenderVisibleRows.mock.invocationCallOrder[0];
      expect(updateOrder).toBeLessThan(renderOrder);
    });

    it('initializeWithDataSource with restoreIndices takes the jumpToRow path (does not duplicate updateRowVisibility+render)', () => {
      const mockUpdateRowVisibility = vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => { });
      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => { });
      const mockJumpToRow = vi.spyOn(cv as any, 'jumpToRow').mockImplementation(() => { });

      (cv as any).initializeWithDataSource(cv['_dataSource'], [0, 0]);

      // restore path goes through jumpToRow — not the no-restore updateRowVisibility+render sequence.
      expect(mockJumpToRow).toHaveBeenCalledWith(0, 0, true);
      expect(mockUpdateRowVisibility).not.toHaveBeenCalled();
      expect(mockRenderVisibleRows).not.toHaveBeenCalled();
    });

    it('initializeWithDataSource without restoreIndices recomputes visible range on re-initialization (regression: stale window)', () => {
      // First initialization — paints the initial window.
      (cv as any).initializeWithDataSource(cv['_dataSource']);

      // Simulate the app swapping in a different data source via setInitialData.
      // Before the fix, the second pass skipped updateRowVisibility, so the
      // previously cached firstVisibleRow/lastVisibleRow would remain and
      // only those rows would be painted after the swap.
      const mockUpdateRowVisibility = vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => { });
      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => { });

      vi.mocked(cv['_dataSource'].getRows).mockReturnValue([
        { id: 'newRow1', settings: { rowType: 'HorizontalRow' } },
        { id: 'newRow2', settings: { rowType: 'HorizontalRow' } },
        { id: 'newRow3', settings: { rowType: 'HorizontalRow' } }
      ] as any);
      (cv as any).initializeWithDataSource(cv['_dataSource']);

      expect(mockUpdateRowVisibility).toHaveBeenCalledTimes(1);
      expect(mockRenderVisibleRows).toHaveBeenCalledTimes(1);
    });
  });

  describe('initializeTabGroup', () => {
    let cv: CollectionViewView;

    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);

      // Setup rows with tab group structure
      const selectorRow = {
        ...makeRow(0, 0),
        content: {
          id: 'row-tabs',
          settings: {
            rowType: 'HorizontalRow',
            tabGroupSelector: true,
            tabGroupName: 'tabItems',
            defaultSelectedTab: 'row-films'
          }
        },
        tabGroupSelector: true,
        tabGroupName: 'tabItems',
        currentSelectedTab: 'row-films',
        parentTabGroupName: undefined
      } as any;

      const filmsRow = {
        ...makeRow(1, 450),
        content: {
          id: 'row-films',
          settings: { rowType: 'HorizontalRow' }
        },
        parentTabGroupName: 'tabItems',
        isHidden: false
      } as any;

      const seasonsRow = {
        ...makeRow(2, 900),
        content: {
          id: 'row-seasons',
          settings: { rowType: 'HorizontalRow' }
        },
        parentTabGroupName: 'tabItems',
        isHidden: true
      } as any;

      cv['rows'] = [selectorRow, filmsRow, seasonsRow];
    });

    it('initializeTabGroup should use selectedRowsByTabGroup when available', () => {
      // Setup DSL manager with selectedRowsByTabGroup
      const selectedRowsByTabGroup = new Map<string, string>();
      selectedRowsByTabGroup.set('tabItems', 'row-seasons');

      cv.collectionViewDSLManager = {
        onItemSelected: vi.fn(),
        onItemLongPressSelected: vi.fn(),
        onOptionsKeyPressed: vi.fn(),
        onItemFocused: vi.fn(),
        onItemBlurred: vi.fn(),
        onInputEvent: vi.fn().mockReturnValue(false),
        selectedRowsByTabGroup
      } as any;

      cv.initializeTabGroup('tabItems');

      // Should show row-seasons from selectedRowsByTabGroup, not default row-films
      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');

      expect(filmsRow?.isHidden).toBe(true);
      expect(seasonsRow?.isHidden).toBe(false);
    });

    it('initializeTabGroup should fall back to selectorRow.currentSelectedTab when selectedRowsByTabGroup is empty', () => {
      // Setup DSL manager with empty selectedRowsByTabGroup
      const selectedRowsByTabGroup = new Map<string, string>();

      cv.collectionViewDSLManager = {
        onItemSelected: vi.fn(),
        onItemLongPressSelected: vi.fn(),
        onOptionsKeyPressed: vi.fn(),
        onItemFocused: vi.fn(),
        onItemBlurred: vi.fn(),
        onInputEvent: vi.fn().mockReturnValue(false),
        selectedRowsByTabGroup
      } as any;

      // Set selector row's currentSelectedTab
      const selectorRow = cv['rows'].find((r: any) => r.tabGroupSelector);
      expect(selectorRow).toBeDefined();
      selectorRow!.currentSelectedTab = 'row-seasons';

      cv.initializeTabGroup('tabItems');

      // Should show row-seasons from selectorRow.currentSelectedTab
      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');

      expect(filmsRow?.isHidden).toBe(true);
      expect(seasonsRow?.isHidden).toBe(false);
    });

    it('initializeTabGroup should fall back to defaultSelectedTab when neither selectedRowsByTabGroup nor currentSelectedTab is set', () => {
      // Setup DSL manager with empty selectedRowsByTabGroup
      const selectedRowsByTabGroup = new Map<string, string>();

      cv.collectionViewDSLManager = {
        onItemSelected: vi.fn(),
        onItemLongPressSelected: vi.fn(),
        onOptionsKeyPressed: vi.fn(),
        onItemFocused: vi.fn(),
        onItemBlurred: vi.fn(),
        onInputEvent: vi.fn().mockReturnValue(false),
        selectedRowsByTabGroup
      } as any;

      // Clear selector row's currentSelectedTab
      const selectorRow = cv['rows'].find((r: any) => r.tabGroupSelector);
      expect(selectorRow).toBeDefined();
      selectorRow!.currentSelectedTab = '';

      cv.initializeTabGroup('tabItems');

      // Should show row-films from defaultSelectedTab
      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');

      expect(filmsRow?.isHidden).toBe(false);
      expect(seasonsRow?.isHidden).toBe(true);
    });

    it('initializeTabGroup should hide content rows even when selector row is hidden', () => {
      const selectorRow = cv['rows'].find((r: any) => r.tabGroupSelector);
      expect(selectorRow).toBeDefined();
      selectorRow!.isHidden = true;

      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');
      expect(filmsRow).toBeDefined();
      expect(seasonsRow).toBeDefined();

      // Set initial state - content rows are visible (simulating isHidden not set in data)
      filmsRow!.isHidden = false;
      seasonsRow!.isHidden = false;

      cv.initializeTabGroup('tabItems');

      // Content rows should be hidden even when selector is hidden
      // This ensures content rows are hidden when isHidden wasn't set in the data
      expect(filmsRow?.isHidden).toBe(true);
      expect(seasonsRow?.isHidden).toBe(true);
    });

    it('initializeTabGroup should hide content rows when isHidden is not set in data', () => {
      // Setup DSL manager with empty selectedRowsByTabGroup
      const selectedRowsByTabGroup = new Map<string, string>();

      cv.collectionViewDSLManager = {
        onItemSelected: vi.fn(),
        onItemLongPressSelected: vi.fn(),
        onOptionsKeyPressed: vi.fn(),
        onItemFocused: vi.fn(),
        onItemBlurred: vi.fn(),
        onInputEvent: vi.fn().mockReturnValue(false),
        selectedRowsByTabGroup
      } as any;

      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');
      expect(filmsRow).toBeDefined();
      expect(seasonsRow).toBeDefined();

      // Simulate isHidden not set in data (defaults to false/visible)
      filmsRow!.isHidden = false;
      seasonsRow!.isHidden = false;

      cv.initializeTabGroup('tabItems');

      // Content rows should be hidden first, then default tab (row-films) should be shown
      expect(filmsRow?.isHidden).toBe(false); // Default tab is shown
      expect(seasonsRow?.isHidden).toBe(true); // Other tabs are hidden
    });

    it('initializeTabGroup should return early when selector row is not found', () => {
      // Remove selector row
      cv['rows'] = cv['rows'].filter((r: any) => !r.tabGroupSelector);

      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');
      expect(filmsRow).toBeDefined();
      expect(seasonsRow).toBeDefined();

      // Set initial state
      filmsRow!.isHidden = false;
      seasonsRow!.isHidden = true;

      cv.initializeTabGroup('tabItems');

      // Should not change visibility when selector is not found
      expect(filmsRow?.isHidden).toBe(false);
      expect(seasonsRow?.isHidden).toBe(true);
    });

    it('initializeTabGroup should keep all content rows hidden when selected tab id is missing', () => {
      const selectedRowsByTabGroup = new Map<string, string>();
      selectedRowsByTabGroup.set('tabItems', 'row-missing');

      cv.collectionViewDSLManager = {
        onItemSelected: vi.fn(),
        onItemLongPressSelected: vi.fn(),
        onOptionsKeyPressed: vi.fn(),
        onItemFocused: vi.fn(),
        onItemBlurred: vi.fn(),
        onInputEvent: vi.fn().mockReturnValue(false),
        selectedRowsByTabGroup
      } as any;

      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');
      filmsRow!.isHidden = false;
      seasonsRow!.isHidden = false;

      cv.initializeTabGroup('tabItems');

      expect(filmsRow?.isHidden).toBe(true);
      expect(seasonsRow?.isHidden).toBe(true);
    });

    it('initializeTabGroups should only initialize groups that have selector rows', () => {
      const orphanContentRow = {
        ...makeRow(3, 1200),
        content: {
          id: 'row-orphan-content',
          settings: { rowType: 'HorizontalRow' }
        },
        parentTabGroupName: 'orphanTabs',
        isHidden: false
      } as any;
      cv['rows'].push(orphanContentRow);

      (cv as any).initializeTabGroups();

      const filmsRow = cv['rows'].find((r: any) => r.content?.id === 'row-films');
      const seasonsRow = cv['rows'].find((r: any) => r.content?.id === 'row-seasons');
      const orphanRow = cv['rows'].find((r: any) => r.content?.id === 'row-orphan-content');

      expect(filmsRow?.isHidden).toBe(false);
      expect(seasonsRow?.isHidden).toBe(true);
      expect(orphanRow?.isHidden).toBe(false);
    });
  });
});

// Rendering & Visibility
describe('CollectionView Rendering & Visibility', () => {
  let cv: CollectionViewView;

  beforeAll(() => {
    const mockCollectionViewDSLManager = {
      onItemSelected: vi.fn(),
      onItemLongPressSelected: vi.fn(),
      onOptionsKeyPressed: vi.fn(),
      onItemFocused: vi.fn(),
      onItemBlurred: vi.fn(),
      onInputEvent: vi.fn().mockReturnValue(false)
    };
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        },
        collectionViewDSLManager: mockCollectionViewDSLManager
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'collectionViewDSLManager') {
            return mockCollectionViewDSLManager;
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
  });

  describe('visibility calculations', () => {
    beforeEach(() => {
      cv['rows'] = [
        makeRow(0, 0),
        makeRow(1, 450),
        makeRow(2, 900)
      ];
      cv['numberOfItems'] = 3;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 500;
    });

    it('calculateVisibleRows should determine correct range', () => {
      const result = (cv as any).calculateVisibleRows();

      expect(result.firstVisible).toBe(0);
      // Rows 0–1 strictly intersect [0, 500); row 2 does not. Returned last includes the usual +1 buffer / clamp.
      expect(result.lastVisible).toBe(2);
    });

    it('onDataSourceChanged should handle RemoveRow change', () => {
      // Setup initial state with multiple rows
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
      cv['numberOfItems'] = 2;
      cv.focusedIndices = [1, 0];
      // Ensure data source is available
      cv['_dataSource'] = {
        getRows: vi.fn().mockReturnValue([]),
        onDataSourceChanged: vi.fn()
      } as any;
      // Ensure focus manager is available
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderNextFocusInfo: vi.fn()
      } as any;
      cv['_isInFocusChain'] = true;

      const mockRemoveRow = vi.spyOn(cv as any, 'removeRowByIndex');
      const mockInvalidateLayout = vi.spyOn(cv as any, 'invalidateRowLayout');

      const changes = [{
        changeType: 'RemoveRow' as any,
        rowId: 'row0'
      }];

      cv['onDataSourceChanged'](changes);

      expect(mockRemoveRow).toHaveBeenCalled();
      expect(cv.focusedIndices).toEqual([0, 0]); // Focus adjusted for removal
      expect(mockInvalidateLayout).toHaveBeenCalled();
    });

    it('removeRowByIndex releases row to instance pool', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 450);
      cv['rows'] = [row0, row1];
      cv['numberOfItems'] = 2;
      cv.focusedIndices = [0, 0];
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderNextFocusInfo: vi.fn()
      } as any;
      cv['_isInFocusChain'] = true;
      cv['_dataSource'] = {
        getRows: vi.fn().mockReturnValue([row1]),
        onDataSourceChanged: vi.fn()
      } as any;

      const releaseSpy = vi.fn();
      cv.instancePool = { ...cv.instancePool, release: releaseSpy } as any;

      (cv as any).removeRowByIndex(0);

      expect(releaseSpy).toHaveBeenCalledTimes(1);
      expect(releaseSpy).toHaveBeenCalledWith(row0);
    });

    it('keeps hasStickyRows in sync when sticky header rows are removed', () => {
      const header = makeRow(0, 0);
      header.sectionHeader = true;
      const content = makeRow(1, 450);
      cv['rows'] = [header, content];
      cv.hasStickyRows = true;
      cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([content]) } as any;
      cv.collectionViewFocusManager = { setAndRenderFocusInfo: vi.fn() } as any;

      (cv as any).removeRowByIndex(0);

      expect(cv.hasStickyRows).toBe(false);
    });

    it('onDataSourceChanged should handle UpdateItem change', () => {
      cv['rows'] = [makeRow(0, 0)];
      cv['rows'][0].render = vi.fn();

      const changes = [{
        changeType: 'UpdateItem' as any,
        rowId: 'row0',
        newData: { itemIndex: 0, newItem: { id: 'item1' } }
      }];

      cv['onDataSourceChanged'](changes);

      expect(cv['rows'][0].render).toHaveBeenCalled();
    });

    it('onDataSourceChanged should handle ChangeRowHidden change', () => {
      cv['rows'] = [makeRow(0, 0)];
      cv['rows'][0].render = vi.fn();
      cv['rows'][0].isHidden = false;

      const changes = [{
        changeType: 'ChangeRowHidden' as any,
        rowId: 'row0',
        newData: { isHidden: true }
      }];

      cv['onDataSourceChanged'](changes);

      expect(cv['rows'][0].isHidden).toBe(true);
      expect(cv['rows'][0].render).toHaveBeenCalled();
    });

    it('onDataSourceChanged should handle UpdateRowConfiguration change', () => {
      const row = makeRow(0, 0);
      row.updateConfiguration = vi.fn();
      row.updateLayoutConstants = vi.fn();
      row.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(100);
      cv['rows'] = [row];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;
      const mockHandleRowHeightChange = vi.spyOn(cv as any, 'handleRowHeightChange');

      const newConfiguration = {
        cellSize: [200, 150] as [number, number],
        cellPadding: 15,
        headerHeight: 60,
        numCols: 2
      };

      const changes = [{
        changeType: DataSourceChangeType.UpdateRowConfiguration,
        rowId: 'row0',
        newData: newConfiguration
      }];

      cv['onDataSourceChanged'](changes);

      // Verify updateConfiguration was called with new data
      expect(row.updateConfiguration).toHaveBeenCalledWith(newConfiguration);

      // Verify handleRowHeightChange was called with row, changeEvent, and newData
      expect(mockHandleRowHeightChange).toHaveBeenCalledWith(
        row,
        expect.objectContaining({
          reason: RenderEventReason.ApplyContentChanges,
          isForced: true
        }),
        newConfiguration
      );

      // Verify render was called
      expect(row.render).toHaveBeenCalled();

      // Verify changeEvent position was set correctly
      expect(cv['renderChangeEvent'].position).toBe(100); // getVerticalCorrectedPositionForItemIndex(0) - virtualY + screenYPosition
    });

    it('keeps hasStickyRows in sync when sectionHeader configuration changes', () => {
      const row = makeRow(0, 0);
      row.updateConfiguration = vi.fn((configuration: { sectionHeader?: boolean }) => {
        row.sectionHeader = configuration.sectionHeader ?? row.sectionHeader;
      });
      row.updateLayoutConstants = vi.fn();
      row.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
      cv['rows'] = [row];

      cv['onDataSourceChanged']([{
        changeType: DataSourceChangeType.UpdateRowConfiguration,
        rowId: 'row0',
        newData: { sectionHeader: true }
      }]);
      expect(cv.hasStickyRows).toBe(true);

      cv['onDataSourceChanged']([{
        changeType: DataSourceChangeType.UpdateRowConfiguration,
        rowId: 'row0',
        newData: { sectionHeader: false }
      }]);
      expect(cv.hasStickyRows).toBe(false);
    });

    it('onDataSourceChanged should handle UpdateRowConfiguration with layout invalidation when height changes', () => {
      const row = makeRow(0, 0);
      row.updateConfiguration = vi.fn();
      row.updateLayoutConstants = vi.fn();
      row.getHeight = vi.fn().mockReturnValueOnce(400).mockReturnValueOnce(500); // Height changes
      row.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(100);
      cv['rows'] = [row];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;
      const mockInvalidateLayout = vi.spyOn(cv as any, 'invalidateRowLayout');

      const newConfiguration = {
        headerHeight: 100 // This should cause height change
      };

      const changes = [{
        changeType: DataSourceChangeType.UpdateRowConfiguration,
        rowId: 'row0',
        newData: newConfiguration
      }];

      cv['onDataSourceChanged'](changes);

      // Verify layout invalidation was triggered
      expect(mockInvalidateLayout).toHaveBeenCalledWith(0);
    });

    it('onDataSourceChanged should handle UpdateRowConfiguration when row is not found', () => {
      cv['rows'] = [makeRow(0, 0)];
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      const changes = [{
        changeType: DataSourceChangeType.UpdateRowConfiguration,
        rowId: 'nonexistent-row',
        newData: { cellSize: [200, 150] }
      }];

      cv['onDataSourceChanged'](changes);

      // Should not throw, but row won't be updated
      expect(cv['rows'][0].render).not.toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });

    it('onDataSourceChanged should handle AddItemsToRow change for variable width row', () => {
      const mockHandler = vi.fn().mockReturnValue({
        widths: [150, 200],
        positions: [0, 160]
      });
      const mockRowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue({
          onVariableWidthContentReady: mockHandler
        })
      };
      cv.rowCallbacksProvider = mockRowCallbacksProvider as any;

      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100]),
        getCellPositions: vi.fn().mockReturnValue([0]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(0),
        numberOfItems: 1
      };

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'HorizontalRow' };
      mockRow.isVariableWidth = true;
      mockRow.cellPadding = 10;
      mockRow.layout = mockLayout as any;
      mockRow.content = { id: 'row0', settings: { isVariableWidth: true } } as any;
      mockRow.updateLayoutConstants = vi.fn();

      cv['rows'] = [mockRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const newItems = [{ id: 'item2' }, { id: 'item3' }];
      const changes = [{
        changeType: DataSourceChangeType.AddItemsToRow,
        rowId: 'row0',
        newData: { items: newItems, wasEmptyBefore: false }
      }];

      cv['onDataSourceChanged'](changes);

      // Verify callback was invoked with new items
      expect(mockRowCallbacksProvider.getCallbacksForRow).toHaveBeenCalledWith(mockRow.content);
      expect(mockHandler).toHaveBeenCalledWith(
        mockRow,
        expect.objectContaining({ items: newItems })
      );

      // Verify setCellWidthsAndPositions was called with combined widths and positions
      expect(mockLayout.setCellWidthsAndPositions).toHaveBeenCalledWith(
        [100, 150, 200], // existing + new widths
        [0, 110, 270] // existing positions + new positions with offset (0 + 100 + 10 = 110, 110 + 150 + 10 = 270)
      );

      expect(mockRow.render).toHaveBeenCalled();
    });

    it('onDataSourceChanged should set position from screenYPosition and call setStickyRow when AddItemsToRow affects sticky row', () => {
      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100]),
        getCellPositions: vi.fn().mockReturnValue([0]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(50),
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(50),
        numberOfItems: 1,
        renderedCells: []
      };
      const stickyRow = makeRow(0, 0, true);
      stickyRow.layout = mockLayout as any;
      stickyRow.content = { id: 'row0' } as any;
      stickyRow.updateLayoutConstants = vi.fn();
      const setStickyRowSpy = vi.spyOn(cv as any, 'setStickyRow').mockImplementation(() => { });

      cv['rows'] = [stickyRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const changes = [{
        changeType: DataSourceChangeType.AddItemsToRow,
        rowId: 'row0',
        newData: { items: [{ id: 'item1' }], wasEmptyBefore: true }
      }];

      cv['onDataSourceChanged'](changes);

      expect(cv['renderChangeEvent'].position).toBe(stickyRow.screenYPosition);
      expect(setStickyRowSpy).toHaveBeenCalledWith(stickyRow, true);
    });

    it('measures the committed variable-width row when a page replaces loading cells', () => {
      const mockRowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue({
          onVariableWidthContentReady: vi.fn().mockReturnValue({
            widths: [120, 180],
            positions: [0, 130]
          })
        })
      };
      cv.rowCallbacksProvider = mockRowCallbacksProvider as any;

      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100, 150]),
        getCellPositions: vi.fn().mockReturnValue([0, 110]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(0),
        numberOfItems: 2
      };

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'HorizontalRow' };
      mockRow.isVariableWidth = true;
      mockRow.cellPadding = 10;
      mockRow.layout = mockLayout as any;
      const items = [{ id: 'item3' }, { id: 'item4' }];
      mockRow.content = { id: 'row0', settings: { isVariableWidth: true }, items } as any;
      mockRow.parent = cv;
      mockRow.invokeRowCallbacks = HorizontalRow.prototype.invokeRowCallbacks;
      mockRow.updateLayoutConstants = vi.fn();

      cv['rows'] = [mockRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const changes = [{
        changeType: DataSourceChangeType.AddLoadedItemsToRow,
        rowId: 'row0',
        newData: items
      }];

      cv['onDataSourceChanged'](changes);

      expect(mockLayout.setCellWidthsAndPositions).toHaveBeenCalledWith([120, 180], [0, 130]);
      expect(mockRow.render).toHaveBeenCalled();
    });

    it('onDataSourceChanged should handle RemoveItemsFromRow change for variable width row', () => {
      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100, 150, 200, 180]),
        getCellPositions: vi.fn().mockReturnValue([0, 110, 270, 480]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(0),
        numberOfItems: 4
      };

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'HorizontalRow' };
      mockRow.isVariableWidth = true;
      mockRow.cellPadding = 10;
      mockRow.layout = mockLayout as any;
      mockRow.content = { id: 'row0', settings: { isVariableWidth: true } } as any;
      mockRow.focusedIndex = 1;
      mockRow.updateLayoutConstants = vi.fn();

      cv['rows'] = [mockRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const changes = [{
        changeType: DataSourceChangeType.RemoveItemsFromRow,
        rowId: 'row0',
        newData: { startIndex: 1, endIndex: 2 } // Remove items at indices 1 and 2
      }];

      cv['onDataSourceChanged'](changes);

      // Verify setCellWidthsAndPositions was called with updated widths and positions
      // Removed: 150, 200 (widths) and 110, 270 (positions)
      // Shift amount: 150 + 200 + (10 * 2) = 370
      // Remaining: [100, 180] (widths), [0, 480 - 370 = 110] (positions)
      expect(mockLayout.setCellWidthsAndPositions).toHaveBeenCalledWith(
        [100, 180], // widths after removal
        [0, 110] // positions after removal and shift adjustment
      );

      expect(mockRow.render).toHaveBeenCalled();
      expect(mockRow.jumpToItemIndex).toHaveBeenCalledWith(1); // Clamped focused index
    });

    it('onDataSourceChanged should handle UpdateItem change for variable width row', () => {
      const mockHandler = vi.fn().mockReturnValue({
        widths: [250], // New width for updated item
        positions: [0]
      });
      const mockRowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue({
          onVariableWidthContentReady: mockHandler
        })
      };
      cv.rowCallbacksProvider = mockRowCallbacksProvider as any;

      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100, 150, 200]),
        getCellPositions: vi.fn().mockReturnValue([0, 110, 270]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        numberOfItems: 3
      };

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'HorizontalRow' };
      mockRow.isVariableWidth = true;
      mockRow.cellPadding = 10;
      mockRow.layout = mockLayout as any;
      mockRow.content = { id: 'row0', settings: { isVariableWidth: true } } as any;
      mockRow.focusedIndex = 1;
      mockRow.updateLayoutConstants = vi.fn();

      cv['rows'] = [mockRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const changes = [{
        changeType: DataSourceChangeType.UpdateItem,
        rowId: 'row0',
        newData: { itemIndex: 1, newItem: { id: 'item1-updated' } }
      }];

      cv['onDataSourceChanged'](changes);

      // Verify callback was invoked
      expect(mockRowCallbacksProvider.getCallbacksForRow).toHaveBeenCalledWith(mockRow.content);
      expect(mockHandler).toHaveBeenCalledWith(
        mockRow,
        expect.objectContaining({ items: [{ id: 'item1-updated' }] })
      );

      // Verify setCellWidthsAndPositions was called with updated width and adjusted positions
      // Old width at index 1: 150, new width: 250, difference: 100
      // Positions after index 1 should be shifted by 100
      expect(mockLayout.setCellWidthsAndPositions).toHaveBeenCalledWith(
        [100, 250, 200], // Updated width at index 1
        [0, 110, 370] // Position at index 2 shifted by 100 (270 + 100 = 370)
      );

      expect(mockRow.render).toHaveBeenCalled();
      expect(mockRow.jumpToItemIndex).toHaveBeenCalledWith(1);
    });

    it('onDataSourceChanged should handle OnContentReady change', () => {
      const mockRowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue({
          onContentReady: [vi.fn()],
          onVariableWidthContentReady: vi.fn().mockReturnValue({
            widths: [100, 150],
            positions: [0, 110]
          })
        })
      };
      cv.rowCallbacksProvider = mockRowCallbacksProvider as any;

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'HorizontalRow' };
      mockRow.isVariableWidth = true;
      mockRow.invokeRowCallbacks = vi.fn();
      mockRow.content = { id: 'row0', settings: { isVariableWidth: true } } as any;

      cv['rows'] = [mockRow];

      const items = [{ id: 'item1' }, { id: 'item2' }];
      const changes = [{
        changeType: DataSourceChangeType.OnContentReady,
        rowId: 'row0',
        newData: { rowIndex: 0, items }
      }];

      cv['onDataSourceChanged'](changes);

      // Verify OnContentReady callback was invoked
      expect(mockRow.invokeRowCallbacks).toHaveBeenCalledWith(
        RowCallbackType.OnContentReady,
        expect.objectContaining({ items })
      );

      // Verify OnVariableWidthContentReady callback was invoked for variable width row
      expect(mockRow.invokeRowCallbacks).toHaveBeenCalledWith(
        RowCallbackType.OnVariableWidthContentReady,
        expect.objectContaining({ items })
      );
    });

    it('processes content-ready changes containing circular Effect node references', () => {
      const holder = CreateObject<ISGNGroup>('roSGNode', 'Group');
      const effect = CreateObject<ISGNEffect>('roSGNode', 'Effect');
      holder.appendChild(effect);
      const items = [{ id: 'rounded-poster', posterEffect: effect }];
      const row = makeRow(0, 0);
      row.invokeRowCallbacks = vi.fn();
      cv['rows'] = [row];
      const changes: IDataSourceChange[] = [{
        changeType: DataSourceChangeType.OnContentReady,
        rowId: 'row0',
        newData: { rowIndex: 0, items },
      }];

      expect(() => JSON.stringify(changes)).toThrow();
      expect(() => cv['onDataSourceChanged'](changes)).not.toThrow();
      expect(row.invokeRowCallbacks).toHaveBeenCalledWith(
        RowCallbackType.OnContentReady,
        expect.objectContaining({ items }),
      );
      expect(row.invokeRowCallbacks.mock.calls[0][1].items[0].posterEffect).toBe(effect);
    });

    describe('DataSourceChangeType.Clear', () => {
      it('should release all rows to instance pool and clear rows array', () => {
        const row0 = makeRow(0, 0);
        const row1 = makeRow(1, 450);
        cv['rows'] = [row0, row1];
        cv['numberOfItems'] = 2;
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;

        const releaseSpy = vi.fn();
        cv.instancePool = { ...cv.instancePool, release: releaseSpy } as any;

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(releaseSpy).toHaveBeenCalledTimes(2);
        expect(releaseSpy).toHaveBeenCalledWith(row0);
        expect(releaseSpy).toHaveBeenCalledWith(row1);
        expect(cv['rows']).toEqual([]);
      });

      it('should call onExitScreen on on-screen rows before release', () => {
        const row0 = makeRow(0, 0);
        row0.isOnScreen = true;
        row0.onExitScreen = vi.fn();
        cv['rows'] = [row0];
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(row0.onExitScreen).toHaveBeenCalled();
      });

      it('should reset scroll and focus state', () => {
        cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
        cv['numberOfItems'] = 2;
        cv['isContentSet'] = true;
        cv['virtualY'] = 500;
        cv['targetVirtualY'] = 500;
        cv.focusedIndices = [1, 2];
        cv['selectedIndices'] = [1, 1];
        cv['isAnimating'] = true;
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(cv['virtualY']).toBe(0);
        expect(cv['targetVirtualY']).toBe(0);
        expect(cv.focusedIndices).toEqual([0, 0]);
        expect(cv['selectedIndices']).toEqual([-1, -1]);
        expect(cv['numberOfItems']).toBe(0);
        expect(cv['isContentSet']).toBe(false);
        expect(cv['isAnimating']).toBe(false);
      });

      it('should clear sticky rows', () => {
        const row0 = makeRow(0, 0, true);
        cv['rows'] = [row0];
        cv['stickyRows'] = [row0];
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(cv['stickyRows']).toEqual([]);
      });

      it('should reset interaction state', () => {
        cv['rows'] = [];
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;
        const resetSpy = vi.spyOn(cv.interactions, 'reset');

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(resetSpy).toHaveBeenCalled();
      });

      it('should reset collection view focus manager', () => {
        cv['rows'] = [];
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;
        const resetSpy = vi.fn();
        cv.collectionViewFocusManager = {
          setAndRenderFocusInfo: vi.fn(),
          renderNextFocusInfo: vi.fn(),
          setNextFocusInfo: vi.fn(),
          applyCellViewStatus: vi.fn(),
          renderWhileMovingBetweenItems: vi.fn(),
          reset: resetSpy
        } as any;

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(resetSpy).toHaveBeenCalled();
      });

      it('should be ready for new rows after clear', () => {
        cv['rows'] = [];
        cv['numberOfItems'] = 0;
        cv['isContentSet'] = false;
        const newRowData = { id: 'newRow', settings: { rowType: 'HorizontalRow' }, items: [{}] } as ICollectionViewDataSourceRow;
        const mockRow = makeRow(0, 0);
        mockRow.mount = vi.fn();
        mockRow.content = newRowData;

        cv['_dataSource'] = {
          getRows: vi.fn().mockReturnValue([newRowData]),
          onDataSourceChanged: vi.fn()
        } as any;
        cv.instancePool = {
          get: vi.fn().mockReturnValue(mockRow),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        } as any;

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        const addRowChanges = [{
          changeType: DataSourceChangeType.AddRow,
          newData: newRowData,
          index: 0
        }];
        cv['onDataSourceChanged'](addRowChanges);

        expect(cv.instancePool.get).toHaveBeenCalledWith('HorizontalRow');
        expect(mockRow.mount).toHaveBeenCalledWith(cv, newRowData);
        expect(cv['rows'].length).toBe(1);
        expect(cv['rows'][0].index).toBe(0);
      });

      it('should clear pending changes', () => {
        cv['rows'] = [];
        cv['_dataSource'] = { getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn() } as any;
        cv['_pendingChanges'] = [
          { changeType: DataSourceChangeType.AddRow, newData: { id: 'queued' }, index: 0 }
        ];

        const changes = [{ changeType: DataSourceChangeType.Clear }];
        cv['onDataSourceChanged'](changes);

        expect(cv['_pendingChanges']).toEqual([]);
      });

      it('Clear followed by SetInitialData in same batch processes both correctly', () => {
        const newRowData = { id: 'newRow', settings: { rowType: 'HorizontalRow' }, items: [{}] } as ICollectionViewDataSourceRow;
        const mockRow = makeRow(0, 0);
        mockRow.mount = vi.fn();

        cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
        cv['numberOfItems'] = 2;
        cv['isContentSet'] = true;
        cv['_dataSource'] = {
          getRows: vi.fn().mockReturnValue([newRowData]),
          onDataSourceChanged: vi.fn()
        } as any;
        cv.instancePool = {
          get: vi.fn().mockReturnValue(mockRow),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        } as any;

        const changes = [
          { changeType: DataSourceChangeType.Clear },
          { changeType: DataSourceChangeType.SetInitialData, newData: { restoreIndices: [0, 0] } }
        ];
        cv['onDataSourceChanged'](changes);

        // Clear continues to SetInitialData which calls initializeWithDataSource
        expect(cv.instancePool.get).toHaveBeenCalled();
        expect(mockRow.mount).toHaveBeenCalled();
        expect(cv['rows'].length).toBe(1);
        expect(cv['isContentSet']).toBe(true);
      });
    });

    it('demonstrates re-entrancy when onContentReady handler adds rows to data source', () => {
      // Reproduces the re-entrancy bug: mount -> onContentReady (sync) -> handler adds row
      // -> onDataSourceChanged(AddRow) -> mount -> onContentReady -> ... until stack overflow.
      // Without the re-entrancy fix, this throws "Maximum call stack size exceeded".
      // With the fix, changes are queued and drained; handler adds once to verify the flow.
      // We need 2 initial rows: when the 2nd row mounts, the 1st is already in this.rows, so
      // OnContentReady (with rowIndex 0) finds it and invokes the handler, which adds a row.
      const rowWithCallback: ICollectionViewDataSourceRow = {
        id: 'row0',
        items: [{ id: 'item1' }],
        data: {},
        callbacks: { [RowCallbackType.OnContentReady]: ['addRowHandler'] },
      };
      const row1WithCallback: ICollectionViewDataSourceRow = {
        id: 'row1',
        items: [{ id: 'item2' }],
        data: {},
        callbacks: { [RowCallbackType.OnContentReady]: ['addRowHandler'] },
      };

      const dataSource = new CollectionViewDataSource([rowWithCallback, row1WithCallback]);
      const testCv = new CollectionViewView();
      setupCollectionView(testCv);

      let addRowCallCount = 0;
      const addRowHandler = vi.fn().mockImplementation((row: any) => {
        addRowCallCount++;
        if (addRowCallCount > 1) return; // Add only once to avoid infinite drain loop
        const ds = row.parent?.getDataSource();
        if (ds) {
          ds.appendRows([{
            id: `row-${ds.getRows().length}`,
            items: [{ id: `item-${ds.getRows().length}` }],
            data: {},
          }], undefined, true);
        }
      });

      testCv.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockImplementation((rowData: ICollectionViewDataSourceRow) => {
          if (rowData.callbacks?.[RowCallbackType.OnContentReady]) {
            return { onContentReady: [addRowHandler] };
          }
          return undefined;
        }),
      } as any;

      const createMockRow = (callIndex: number) => {
        const mockRow = {
          ...makeRow(callIndex, 0),
          parent: undefined as any,
          mount: vi.fn().mockImplementation((view: any, content: ICollectionViewDataSourceRow) => {
            mockRow.parent = view;
            const ds = view.getDataSource?.();
            if (ds) {
              ds.onContentReady(content, content.items ?? [], 0);
            }
          }),
          invokeRowCallbacks: vi.fn().mockImplementation(function (this: any, _type: RowCallbackType, content: ICollectionViewDataSourceRow) {
            addRowHandler(this, content);
          }),
        };
        return mockRow;
      };
      let getCallCount = 0;
      testCv.instancePool = {
        get: vi.fn().mockImplementation(() => createMockRow(getCallCount++)),
        release: vi.fn(),
        prepopulate: vi.fn(),
        getPoolCounts: vi.fn(() => ({})),
      } as any;

      testCv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderNextFocusInfo: vi.fn(),
      } as any;
      testCv['_isInFocusChain'] = true;

      const initialRowCount = dataSource.getRows().length;
      (testCv as any).setDataSource(dataSource);

      // Handler should have been invoked (from 2nd row's mount triggering OnContentReady for row 0).
      expect(addRowHandler).toHaveBeenCalled();
      // If we get here without stack overflow, the re-entrancy was avoided (or test setup is wrong).
      // With the bug, we never reach this line - we'd get "Maximum call stack size exceeded".
      // Verify the handler actually appended a row.
      expect(dataSource.getRows().length).toBe(initialRowCount + 1);
    });

    it('stops drain loop and logs error when onContentReady handler unconditionally appends rows', () => {
      // Misbehaving handler: appends a row on every invocation. Without MAX_DRAIN_ITERATIONS guard,
      // this would loop forever and freeze the UI. With the guard, we break out and log a diagnostic.
      // We test the guard by mocking processDataSourceChanges to re-queue a change each time,
      // simulating the infinite loop scenario.
      const testCv = new CollectionViewView();
      setupCollectionView(testCv);

      const addRowChange: IDataSourceChange = {
        changeType: DataSourceChangeType.AddRow,
        newData: { id: 'row-x', items: [{ id: 'item-x' }], data: {} } as ICollectionViewDataSourceRow,
      };

      vi.spyOn(testCv as any, 'processDataSourceChanges').mockImplementation(function (this: any) {
        // Simulate misbehaving handler: each process call queues another change to keep the loop going
        this._pendingChanges.push({ ...addRowChange });
      });

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

      (testCv as any).onDataSourceChanged([addRowChange]);

      // Guard should have triggered: console.error called with drain loop diagnostic
      expect(consoleErrorSpy).toHaveBeenCalled();
      const errorMessage = consoleErrorSpy.mock.calls[0].join(' ');
      expect(errorMessage).toContain('CollectionView: Data source change drain loop exceeded maximum iterations');
      expect(errorMessage).toContain('onContentReady handler is unconditionally calling appendRows');
    });

    it('onDataSourceChanged should skip variable width reconfiguration for non-HorizontalRow', () => {
      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100]),
        getCellPositions: vi.fn().mockReturnValue([0]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(0),
        numberOfItems: 1
      };

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'GridRow' }; // Not HorizontalRow
      mockRow.layout = mockLayout as any;
      mockRow.content = { id: 'row0' } as any;
      mockRow.updateLayoutConstants = vi.fn();

      cv['rows'] = [mockRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      const changes = [{
        changeType: DataSourceChangeType.AddItemsToRow,
        rowId: 'row0',
        newData: { items: [{ id: 'item2' }], wasEmptyBefore: false }
      }];

      cv['onDataSourceChanged'](changes);

      // Verify setCellWidthsAndPositions was NOT called (not a variable width row)
      expect(mockLayout.setCellWidthsAndPositions).not.toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalled();

      consoleWarnSpy.mockRestore();
    });

    it('onDataSourceChanged should skip variable width reconfiguration when callback not registered', () => {
      const mockRowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue({
          // No onVariableWidthContentReady callback
        })
      };
      cv.rowCallbacksProvider = mockRowCallbacksProvider as any;

      const mockLayout = {
        getCellWidths: vi.fn().mockReturnValue([100]),
        getCellPositions: vi.fn().mockReturnValue([0]),
        setCellWidthsAndPositions: vi.fn(),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(0),
        numberOfItems: 1
      };

      const mockRow = makeRow(0, 0);
      mockRow.constructor = { name: 'HorizontalRow' };
      mockRow.isVariableWidth = true;
      mockRow.cellPadding = 10;
      mockRow.layout = mockLayout as any;
      mockRow.content = { id: 'row0', settings: { isVariableWidth: true } } as any;
      mockRow.updateLayoutConstants = vi.fn();

      cv['rows'] = [mockRow];
      cv['virtualY'] = 0;
      cv['renderChangeEvent'] = {
        isLayoutRequiredAfterChange: false,
        reason: RenderEventReason.ApplyContentChanges,
        delta: 0,
        isForced: true,
        changes: [],
        position: 0
      } as any;

      const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      const changes = [{
        changeType: DataSourceChangeType.AddItemsToRow,
        rowId: 'row0',
        newData: { items: [{ id: 'item2' }], wasEmptyBefore: false }
      }];

      cv['onDataSourceChanged'](changes);

      // Verify setCellWidthsAndPositions was NOT called (no callback registered)
      expect(mockLayout.setCellWidthsAndPositions).not.toHaveBeenCalled();
      expect(consoleInfoSpy).toHaveBeenCalled();

      consoleInfoSpy.mockRestore();
    });

    it('setDataSource should initialize when data source changes', () => {
      const newDataSource = {
        id: 'new-ds',
        getRows: vi.fn().mockReturnValue([]),
        onDataSourceChanged: vi.fn(),
        setCollectionView: vi.fn()
      } as any;

      (cv as any).setDataSource(newDataSource);

      expect(cv['_dataSource']).toBe(newDataSource);
      expect(newDataSource.onDataSourceChanged).toHaveBeenCalled();
    });

    it('setDataSource should skip when data source is the same', () => {
      const existingDataSource = cv['_dataSource'];
      (cv as any).setDataSource(existingDataSource);

      expect(cv['_dataSource']).toBe(existingDataSource);
    });

    // Regression: a pooled CollectionView rebinding to the same long-lived data source
    // used to leave its previous callback registered, so one applyUpdates() delivered the
    // same change to this view several times (re-queued via the re-entrancy guard) and it
    // rendered duplicate rows. Detaching on teardown must keep the callback count at one.
    it('does not accumulate data source callbacks when rebound after teardown', () => {
      const dataSource = new CollectionViewDataSource([]);

      (cv as any).setDataSource(dataSource);
      expect((dataSource as any).onChangeCallbacks).toHaveLength(1);

      // Simulate the pooled view being torn down (onWillReuse/cleanup null the reference).
      (cv as any).detachFromDataSource();
      cv['_dataSource'] = undefined as any;
      expect((dataSource as any).onChangeCallbacks).toHaveLength(0);

      // Rebinding the same, still-alive data source must register exactly one callback.
      (cv as any).setDataSource(dataSource);
      expect((dataSource as any).onChangeCallbacks).toHaveLength(1);
    });
  });

  describe('pointer scroll origin row', () => {
    beforeEach(() => {
      const horizontalRow = Object.setPrototypeOf(makeRow(1, 450), HorizontalRow.prototype);
      horizontalRow.layout.getVirtualPositionForIndex = vi.fn().mockReturnValue(500);
      horizontalRow.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(0);
      horizontalRow.layout.getMaxHorizontalVirtualPosition = vi.fn().mockReturnValue(700);
      horizontalRow.layout.calculateVisibleCells = vi.fn();
      horizontalRow.layout.render = vi.fn();
      horizontalRow.viewportWidth = 300;
      horizontalRow.lastRenderedY = 450;
      horizontalRow.getFocusInfo = makePointerRowFocusInfo(horizontalRow);

      const gridRow = makeRow(2, 900);
      gridRow.layout.getVirtualPositionForIndex = vi.fn().mockReturnValue(500);
      gridRow.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(0);
      gridRow.layout.calculateVisibleCells = vi.fn();
      gridRow.layout.render = vi.fn();
      gridRow.lastRenderedY = 900;

      cv['rows'] = [
        makeRow(0, 0),
        horizontalRow,
        gridRow
      ];
      cv['numberOfItems'] = 3;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 500;
      cv['focusedIndices'] = [1, 0];
      cv['startIndices'] = [1, 0];
      cv['targetIndices'] = [1, 0];
      cv['collectionViewFocusManager'] = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        applyCellViewStatus: vi.fn(),
        setFocusIndicatorSuppressed: vi.fn(),
      } as any;
      vi.spyOn(cv, 'getBoundsInApp').mockReturnValue({ x: 0, y: 0, width: 1920, height: 1080 });
      vi.spyOn(cv as any, 'getRenderEvent').mockReturnValue({
        delta: 0,
        reason: RenderEventReason.None,
        isForced: false,
      });
      vi.spyOn(cv as any, 'releaseRenderEvent').mockImplementation(() => undefined);
    });

    const configureSafeAreaHorizontalRow = (readingDirection: CollectionViewReadingDirection) => {
      cv.safeAreaBehavior = CollectionViewSafeAreaBehavior.FullViewportSafeFocus;
      cv.viewportWidth = 390;
      cv['safeAreaDevice'] = {
        screenInfo: {
          interactionInsets: { top: 0, right: 18, bottom: 0, left: 16 },
        },
      } as any;

      const row = cv['rows'][1] as any;
      const isRightToLeft = readingDirection === CollectionViewReadingDirection.RightToLeft;
      row.parent = cv;
      row.readingDirection = readingDirection;
      row.horizontalDirectionMultiplier = isRightToLeft ? -1 : 1;
      row.viewportWidth = 390;
      row.floatingFocusAreaWidth = 390;
      row.cellSize = [80, 100];
      row.layout.numberOfItems = 4;
      row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => isRightToLeft
        ? (3 - index) * 100
        : index * 100);
      row.layout.getCellWidth = vi.fn().mockReturnValue(80);
      row.getCellWidthForIndex = vi.fn().mockReturnValue(80);
      row.layout.virtualPosition = isRightToLeft ? 8 : -16;
      return row;
    };

    it('applies horizontal pointer deltas to the row under the pointer origin', () => {
      cv.beginPointerScrollSession({ x: 25, y: 500 });

      const handled = cv.updatePointerScrollSession({
        deltaX: -80,
        deltaY: 0,
        totalDeltaX: -80,
        totalDeltaY: 0,
        axis: 'horizontal',
      });

      const row = cv['rows'][1] as any;
      expect(handled).toBe(true);
      expect(row.layout.virtualPosition).toBe(80);
      expect(row.layout.calculateVisibleCells).toHaveBeenCalledWith(80, 450, true);
    });

    it('keeps signed LTR safe-leading and safe-trailing pointer bounds when content fits the physical viewport', () => {
      const row = configureSafeAreaHorizontalRow(CollectionViewReadingDirection.LeftToRight);

      expect((cv as any).getHorizontalRowScrollMetrics(row)).toEqual({
        currentOffset: -16,
        minScrollOffset: -16,
        maxScrollOffset: 8,
      });

      cv.beginPointerScrollSession({ x: 25, y: 500 });
      cv.updatePointerScrollSession({
        deltaX: -100,
        deltaY: 0,
        totalDeltaX: -100,
        totalDeltaY: 0,
        axis: 'horizontal',
      });
      expect(row.layout.virtualPosition).toBe(8);

      cv.updatePointerScrollSession({
        deltaX: 100,
        deltaY: 0,
        totalDeltaX: 0,
        totalDeltaY: 0,
        axis: 'horizontal',
      });
      expect(row.layout.virtualPosition).toBe(-16);
    });

    it('keeps the mirrored negative-to-positive pointer range for RTL rows', () => {
      const row = configureSafeAreaHorizontalRow(CollectionViewReadingDirection.RightToLeft);

      expect((cv as any).getHorizontalRowScrollMetrics(row)).toEqual({
        currentOffset: 8,
        minScrollOffset: -16,
        maxScrollOffset: 8,
      });

      cv.beginPointerScrollSession({ x: 325, y: 500 });
      cv.updatePointerScrollSession({
        deltaX: 100,
        deltaY: 0,
        totalDeltaX: 100,
        totalDeltaY: 0,
        axis: 'horizontal',
      });
      expect(row.layout.virtualPosition).toBe(-16);
    });

    it('commits pointer focus without jumping horizontal row scroll position', () => {
      const row = cv['rows'][1] as any;
      row.layout.virtualPosition = 160;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);
      row.layout.getScreenPositionForIndex = (itemIndex: number, offset: [number, number]) => [
        Math.max(offset[0], itemIndex * 100 - row.layout.virtualPosition + row.xOffset),
        offset[1],
      ];

      const handled = cv.focusItemAtPoint({ x: 125, y: 500 }, { mode: 'hover', commit: true });

      expect(handled).toBe(true);
      expect(row.jumpToItemIndex).not.toHaveBeenCalled();
      expect(row.layout.virtualPosition).toBe(160);
      expect(row.focusedIndex).toBe(1);
      expect(cv['focusedIndices']).toEqual([1, 1]);
      expect(cv['collectionViewFocusManager'].setAndRenderFocusInfo).toHaveBeenLastCalledWith(expect.objectContaining({
        rowIndex: 1,
        itemIndex: 1,
        targetTranslation: [0, 500],
      }));
    });

    it('suppresses pointer focus visuals without changing committed focus state', () => {
      const row = cv['rows'][1] as any;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);

      const handled = cv.focusItemAtPoint({ x: 125, y: 500 }, { mode: 'press', commit: true });
      cv.suppressPointerFocusIndicator();

      expect(handled).toBe(true);
      expect(cv['focusedIndices']).toEqual([1, 1]);
      expect(row.focusedIndex).toBe(1);
      expect(cv.pointerFocusIndicatorMode).toBe('hidden');
      expect(cv['pointerIndicatorIndices']).toBeUndefined();
      expect(cv['collectionViewFocusManager'].setFocusIndicatorSuppressed).toHaveBeenLastCalledWith(true);
      expect(cv['collectionViewFocusManager'].applyCellViewStatus).toHaveBeenLastCalledWith(1, 1, false, false);
    });

    it('keeps the focus indicator suppressed for touch press focus while retaining logical focus', () => {
      const row = cv['rows'][1] as any;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);

      expect(cv.focusItemAtPoint({ x: 125, y: 500 }, { mode: 'press', commit: true })).toBe(true);

      expect(cv['focusedIndices']).toEqual([1, 1]);
      expect(cv['collectionViewFocusManager'].setFocusIndicatorSuppressed).toHaveBeenLastCalledWith(true);
    });

    it('clears focus footprint on the previous item when committing pointer focus within the same row', () => {
      const row = cv['rows'][1] as any;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);
      cv.focusedIndices = [1, 0];

      expect(cv.focusItemAtPoint({ x: 125, y: 500 }, { mode: 'press', commit: true })).toBe(true);

      expect(cv['collectionViewFocusManager'].applyCellViewStatus).toHaveBeenCalledWith(1, 0, false, false);
    });

    it('preserves focus footprint on the previous row when committing pointer focus on another row', () => {
      const row = cv['rows'][1] as any;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);
      cv.focusedIndices = [0, 0];

      expect(cv.focusItemAtPoint({ x: 125, y: 500 }, { mode: 'press', commit: true })).toBe(true);

      expect(cv['collectionViewFocusManager'].applyCellViewStatus).toHaveBeenCalledWith(0, 0, false, true);
    });

    it('restores logical status by indices while the pressed cell identity is unchanged', () => {
      const row = cv['rows'][1] as any;
      const cell = {
        _hid: 'pressed-cell',
        index: 1,
        viewStatus: ViewStatus.Normal,
        applyViewStatus: vi.fn(function (this: { viewStatus: ViewStatus }, status: ViewStatus) {
          this.viewStatus = status;
        }),
      };
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);
      row.layout.renderedCells = [cell];
      cv.focusedIndices = [1, 1];
      cv.isInFocusChain = vi.fn().mockReturnValue(true);

      expect(cv.beginPointerInteractionAtPoint({ x: 125, y: 500 })).toBe(true);
      cv.endPointerInteraction();

      expect(cv['pointerInteraction']).toBeUndefined();
      expect(cv['collectionViewFocusManager'].applyCellViewStatus).toHaveBeenLastCalledWith(1, 1, true, false);
    });

    it('clears interacted status on the pressed instance after it is reused at another index', () => {
      const row = cv['rows'][1] as any;
      const cell = {
        _hid: 'pressed-cell',
        index: 1,
        viewStatus: ViewStatus.Normal,
        applyViewStatus: vi.fn(function (this: { viewStatus: ViewStatus }, status: ViewStatus) {
          this.viewStatus = status;
        }),
      };
      const replacementCell = {
        _hid: 'replacement-cell',
        index: 1,
        viewStatus: ViewStatus.Normal,
        applyViewStatus: vi.fn(),
      };
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(1);
      row.layout.renderedCells = [cell];
      cv.focusedIndices = [1, 1];
      cv.isInFocusChain = vi.fn().mockReturnValue(true);

      expect(cv.beginPointerInteractionAtPoint({ x: 125, y: 500 })).toBe(true);
      expect(cell.applyViewStatus).toHaveBeenCalledWith(ViewStatus.Interacted);

      // Simulate virtualization returning the pressed cell to the pool, then
      // reusing that exact instance for another index before touch end.
      cell.index = 2;
      row.layout.renderedCells = [replacementCell, cell];
      cv.endPointerInteraction();

      expect(cv['pointerInteraction']).toBeUndefined();
      expect(cell.applyViewStatus).toHaveBeenLastCalledWith(ViewStatus.Normal);
      expect(replacementCell.applyViewStatus).not.toHaveBeenCalled();
      expect(cv['collectionViewFocusManager'].applyCellViewStatus).not.toHaveBeenCalled();
    });

    it('refreshes pointer focus info from the pixel-scrolled row position', () => {
      const row = cv['rows'][1] as any;
      row.layout.getScreenPositionForIndex = (itemIndex: number, offset: [number, number]) => [
        Math.max(offset[0], itemIndex * 100 - row.layout.virtualPosition + row.xOffset),
        offset[1],
      ];
      cv['pointerIndicatorIndices'] = [1, 2];
      cv['pointerFocusIndicatorMode'] = 'hover';
      cv.beginPointerScrollSession({ x: 25, y: 500 });

      const handled = cv.updatePointerScrollSession({
        deltaX: -80,
        deltaY: 0,
        totalDeltaX: -80,
        totalDeltaY: 0,
        axis: 'horizontal',
      });

      expect(handled).toBe(true);
      expect(cv['collectionViewFocusManager'].setAndRenderFocusInfo).toHaveBeenLastCalledWith(expect.objectContaining({
        rowIndex: 1,
        itemIndex: 2,
        targetTranslation: [120, 500],
      }));
    });

    it('positions the pointer focus indicator at the row live Y (renderedListPosition - virtualY), not the static screenYPosition', () => {
      // Regression: getPointerFocusInfo previously used row.screenYPosition (the static focus-rest
      // Y), so once the list was scrolled (virtualY != 0) the indicator detached from the cell and
      // floated. It must use the live row top: renderedListPosition - virtualY.
      const row = cv['rows'][1] as any; // renderedListPosition = 450, headerHeight = 50
      row.layout.getScreenPositionForIndex = (itemIndex: number, offset: [number, number]) => [
        Math.max(offset[0], itemIndex * 100 - row.layout.virtualPosition + row.xOffset),
        offset[1],
      ];
      cv['virtualY'] = 200;
      cv['pointerIndicatorIndices'] = [1, 2];
      cv['pointerFocusIndicatorMode'] = 'hover';
      cv.beginPointerScrollSession({ x: 25, y: 500 });

      const handled = cv.updatePointerScrollSession({
        deltaX: -80,
        deltaY: 0,
        totalDeltaX: -80,
        totalDeltaY: 0,
        axis: 'horizontal',
      });

      expect(handled).toBe(true);
      // Y = renderedListPosition(450) - virtualY(200) + headerHeight(50) = 300
      expect(cv['collectionViewFocusManager'].setAndRenderFocusInfo).toHaveBeenLastCalledWith(expect.objectContaining({
        rowIndex: 1,
        itemIndex: 2,
        targetTranslation: [120, 300],
      }));
    });

    it('rejects horizontal pointer deltas when the origin row is not horizontal-scrollable', () => {
      cv.beginPointerScrollSession({ x: 25, y: 940 });

      const handled = cv.updatePointerScrollSession({
        deltaX: -80,
        deltaY: 0,
        totalDeltaX: -80,
        totalDeltaY: 0,
        axis: 'horizontal',
      });

      const row = cv['rows'][2] as any;
      expect(handled).toBe(false);
      expect(row.layout.virtualPosition).toBe(0);
      expect(row.layout.calculateVisibleCells).not.toHaveBeenCalled();
    });

    it('snaps horizontal pointer scroll using the scrolled origin row, not the release point', () => {
      const row = cv['rows'][1] as any;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(3);
      const resolvePointerTargetSpy = vi.spyOn(cv, 'resolvePointerTarget');

      cv.beginPointerScrollSession({ x: 25, y: 500 });
      cv.updatePointerScrollSession({
        deltaX: -80,
        deltaY: 0,
        totalDeltaX: -80,
        totalDeltaY: 0,
        axis: 'horizontal',
      });
      const handled = cv.endPointerScrollSession({ x: 900, y: 500 });

      expect(handled).toBe(true);
      expect(cv['focusedIndices']).toEqual([1, 3]);
      expect(cv['pointerIndicatorIndices']).toEqual([1, 3]);
      expect(cv['collectionViewFocusManager'].setAndRenderFocusInfo).toHaveBeenLastCalledWith(expect.objectContaining({
        rowIndex: 1,
        itemIndex: 3,
      }));
      expect(cv.pointerScrollSnapToFocus).toBe(false);
      expect(row.layout.virtualPosition).toBe(80);
      expect(row.jumpToItemIndex).not.toHaveBeenCalled();
      expect(resolvePointerTargetSpy).not.toHaveBeenCalled();
    });

    it('snaps vertical pointer scroll using the nearest scrolled row, not the release point', () => {
      const resolvePointerTargetSpy = vi.spyOn(cv, 'resolvePointerTarget');
      vi.spyOn(cv as any, 'getNearestRowIndexForOffset').mockReturnValue(2);

      cv.beginPointerScrollSession({ x: 25, y: 500 });
      cv.updatePointerScrollSession({
        deltaX: 0,
        deltaY: -80,
        totalDeltaX: 0,
        totalDeltaY: -80,
        axis: 'vertical',
      });
      const handled = cv.endPointerScrollSession({ x: 25, y: 50 });

      expect(handled).toBe(true);
      expect(cv['focusedIndices']).toEqual([2, 0]);
      expect(cv['pointerIndicatorIndices']).toEqual([2, 0]);
      expect(cv['collectionViewFocusManager'].setAndRenderFocusInfo).toHaveBeenLastCalledWith(expect.objectContaining({
        rowIndex: 2,
        itemIndex: 0,
      }));
      expect(resolvePointerTargetSpy).not.toHaveBeenCalled();
    });

    it('snaps the focused row to its authored rest position when pointerScrollSnapToFocus is enabled', () => {
      cv.pointerScrollSnapToFocus = true;
      vi.spyOn(cv as any, 'getNearestRowIndexForOffset').mockReturnValue(2);

      cv.beginPointerScrollSession({ x: 25, y: 500 });
      cv.updatePointerScrollSession({
        deltaX: 0,
        deltaY: -80,
        totalDeltaX: 0,
        totalDeltaY: -80,
        axis: 'vertical',
      });
      const handled = cv.endPointerScrollSession({ x: 25, y: 50 });

      expect(handled).toBe(true);
      expect(cv['focusedIndices']).toEqual([2, 0]);
      expect(cv['virtualY']).toBe(900);
      expect(cv['targetVirtualY']).toBe(900);
      expect(cv['rows'][2].jumpToItemIndex).toHaveBeenCalledWith(0);
    });

    it('restores committed focus indicator when a pointer scroll session ends', () => {
      const focusManager = cv['collectionViewFocusManager'] as any;
      const scrollToRowSpy = vi.spyOn(cv, 'scrollToRow').mockImplementation(() => undefined);

      cv.suppressPointerFocusIndicator();
      cv.beginPointerScrollSession({ x: 25, y: 500 });
      const handled = cv.endPointerScrollSession({ x: 25, y: 500 });

      expect(handled).toBe(true);
      expect(cv.pointerFocusIndicatorMode).toBe('committedFocus');
      expect(focusManager.setFocusIndicatorSuppressed).toHaveBeenLastCalledWith(false);
      expect(scrollToRowSpy).toHaveBeenCalledWith(1, 0);
    });

    it('restores committed focus indicator when a pointer scroll session is cancelled', () => {
      const focusManager = cv['collectionViewFocusManager'] as any;

      cv.suppressPointerFocusIndicator();
      cv.beginPointerScrollSession({ x: 25, y: 500 });
      cv.cancelPointerScrollSession();

      expect(cv.pointerFocusIndicatorMode).toBe('committedFocus');
      expect(focusManager.setFocusIndicatorSuppressed).toHaveBeenLastCalledWith(false);
    });

    it('getHorizontalRowMaxScrollOffset derives the trailing physical cell bound', () => {
      const row = cv['rows'][1] as any;
      row.viewportWidth = 300;
      row.layout.numberOfItems = 4;
      row.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 100);
      row.getCellWidthForIndex = vi.fn().mockReturnValue(100);

      const maxOffset = (cv as any).getHorizontalRowMaxScrollOffset(row);

      expect(maxOffset).toBe(100);
    });

    it('getHorizontalRowMaxScrollOffset includes the variable-width trailing cell extent', () => {
      const horizontalRow = Object.setPrototypeOf(makeRow(1, 450), HorizontalRow.prototype) as any;
      horizontalRow.isVariableWidth = true;
      horizontalRow.viewportWidth = 300;
      horizontalRow.xOffset = 20;
      horizontalRow.layout.numberOfItems = 4;
      horizontalRow.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
      horizontalRow.getCellWidthForIndex = vi.fn((index: number) => index === 3 ? 200 : 100);

      const maxOffset = (cv as any).getHorizontalRowMaxScrollOffset(horizontalRow);

      expect(maxOffset).toBe(250);
    });

    it('clamps horizontal pointer scroll using variable-width last item extent', () => {
      const horizontalRow = Object.setPrototypeOf(makeRow(1, 450), HorizontalRow.prototype) as any;
      delete horizontalRow.getCellWidthForIndex;
      horizontalRow.layout.numberOfItems = 4;
      horizontalRow.layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
      horizontalRow.layout.getCellWidth = vi.fn((index: number) => (index === 3 ? 200 : 100));
      horizontalRow.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(0);
      horizontalRow.layout.getMaxHorizontalVirtualPosition = vi.fn().mockReturnValue(250);
      horizontalRow.layout.calculateVisibleCells = vi.fn();
      horizontalRow.layout.render = vi.fn();
      horizontalRow.isVariableWidth = true;
      horizontalRow.viewportWidth = 300;
      horizontalRow.xOffset = 20;
      horizontalRow.lastRenderedY = 450;
      horizontalRow.getFocusInfo = makePointerRowFocusInfo(horizontalRow);
      cv['rows'][1] = horizontalRow;

      cv.beginPointerScrollSession({ x: 25, y: 500 });
      cv.updatePointerScrollSession({
        deltaX: -500,
        deltaY: 0,
        totalDeltaX: -500,
        totalDeltaY: 0,
        axis: 'horizontal',
      });

      expect(horizontalRow.layout.virtualPosition).toBe(250);
    });

    it('snaps RTL rows to the next physical item while keeping logical indexes stable', () => {
      const row = cv['rows'][1] as any;
      row.horizontalDirectionMultiplier = -1;
      row.layout.numberOfItems = 4;
      row.layout.virtualPosition = 150;
      row.layout.getCellIndexAtVirtualPosition = vi.fn().mockReturnValue(2);
      row.layout.getHorizontalVirtualPositionForIndex = vi.fn().mockReturnValue(100);
      row.getPhysicalIndexForLogicalIndex = (index: number, count: number) => count - 1 - index;
      row.getLogicalIndexForPhysicalIndex = (index: number, count: number) => count - 1 - index;

      expect((cv as any).getNearestItemIndexForRow(row)).toBe(1);
    });
  });

});

// Rendering & Visibility
describe('CollectionView Rendering & Visibility', () => {
  let cv: CollectionViewView;

  beforeAll(() => {
    const mockCollectionViewDSLManager = {
      onItemSelected: vi.fn(),
      onItemLongPressSelected: vi.fn(),
      onOptionsKeyPressed: vi.fn(),
      onItemFocused: vi.fn(),
      onItemBlurred: vi.fn(),
      onInputEvent: vi.fn().mockReturnValue(false)
    };
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        },
        collectionViewDSLManager: mockCollectionViewDSLManager
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'collectionViewDSLManager') {
            return mockCollectionViewDSLManager;
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
  });

  describe('visibility calculations', () => {
    beforeEach(() => {
      cv['rows'] = [
        makeRow(0, 0),
        makeRow(1, 450),
        makeRow(2, 900)
      ];
      cv['numberOfItems'] = 3;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 500;
    });

    it('calculateVisibleRows should determine correct range', () => {
      const result = (cv as any).calculateVisibleRows();

      expect(result.firstVisible).toBe(0);
      // Rows 0–1 strictly intersect [0, 500); row 2 does not. Returned last includes the usual +1 buffer / clamp.
      expect(result.lastVisible).toBe(2);
    });

    it('calculateVisibleRows should handle scroll position', () => {
      cv['virtualY'] = 200; // Scrolled down
      cv['numberOfItems'] = 3; // Ensure numberOfItems is set

      const result = (cv as any).calculateVisibleRows();

      expect(result.firstVisible).toBe(0); // Still showing row 0
      expect(result.lastVisible).toBe(2); // Now showing row 2
    });

    it('updateRowVisibility should call enter/exit screen methods', () => {
      const _mockUpdateVisibleRows = vi.spyOn(cv as any, 'calculateVisibleRows').mockReturnValue({
        firstVisible: 1,
        lastVisible: 2
      });

      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 0;

      (cv as any).updateRowVisibility();

      expect(cv['firstVisibleRow']).toBe(1);
      expect(cv['lastVisibleRow']).toBe(2);
      expect(cv['rows'][0].onExitScreen).toHaveBeenCalled(); // Row 0 should exit (was visible, now not)
      expect(cv['rows'][1].onEnterScreen).not.toHaveBeenCalled(); // Row 1 should not enter (already on screen)
      expect(cv['rows'][2].onEnterScreen).not.toHaveBeenCalled(); // Row 2 should not enter (already on screen)
    });

    it('findFirstVisibleRow should use binary search correctly', () => {
      cv['virtualY'] = 400; // Should find row 1

      const result = (cv as any).findFirstVisibleRow(400);

      expect(result).toBe(1); // Row at position 450, so first visible should be 1
    });

    it('calculateVisibleRows returns { firstVisible: 0, lastVisible: 0 } when there are no rows', () => {
      cv['rows'] = [];
      cv['numberOfItems'] = 0;

      const result = (cv as any).calculateVisibleRows();

      expect(result).toEqual({ firstVisible: 0, lastVisible: 0 });
    });

    it('calculateVisibleRows respects renderedListPosition when rows peek (overlap)', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 300);
      cv['rows'] = [row0, row1];
      cv['numberOfItems'] = 2;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 500;
      cv['direction'] = 1;

      const result = (cv as any).calculateVisibleRows();

      expect(result.firstVisible).toBe(0);
      expect(result.lastVisible).toBe(1);
    });

    it('calculateVisibleRows does not treat a row fully below the viewport as visible (direction -1)', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 2000);
      const row2 = makeRow(2, 2500);
      const row3 = makeRow(3, 3000);
      const row4 = makeRow(4, 3500);
      cv['rows'] = [row0, row1, row2, row3, row4];
      cv['numberOfItems'] = 5;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 500;
      cv['direction'] = -1;

      const result = (cv as any).calculateVisibleRows();

      expect(result.firstVisible).toBe(0);
      // Only row 0 intersects [0, 500); row1 starts at/after viewportBottom but rowBottom > virtualY — must not bump last.
      expect(result.lastVisible).toBe(1);
    });

    it('calculateVisibleRows does not treat a row fully below the viewport as visible (direction 1)', () => {
      const row0 = makeRow(0, 0);
      const row1 = makeRow(1, 2000);
      const row2 = makeRow(2, 2500);
      const row3 = makeRow(3, 3000);
      const row4 = makeRow(4, 3500);
      cv['rows'] = [row0, row1, row2, row3, row4];
      cv['numberOfItems'] = 5;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 500;
      cv['direction'] = 1;

      const result = (cv as any).calculateVisibleRows();

      expect(result.firstVisible).toBe(0);
      // Buggy scan would set last to row1, then clamp(last+1) → 3; only row 0 intersects, so last should be 2.
      expect(result.lastVisible).toBe(2);
    });

    it('calculateVisibleRows keeps near below-viewport rows warm for hero-sized first rows', () => {
      cv['rows'] = [
        makeRow(0, 0),
        makeRow(1, 783),
        makeRow(2, 1121),
        makeRow(3, 1478),
        makeRow(4, 1816),
        makeRow(5, 2388),
      ];
      cv['numberOfItems'] = 6;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 1080;
      cv['direction'] = 0;

      const result = (cv as any).calculateVisibleRows();

      expect(result).toEqual({ firstVisible: 0, lastVisible: 4 });
    });

    it('calculateVisibleRows does not collapse the warm row window when returning to the hero', () => {
      cv['rows'] = [
        makeRow(0, 0),
        makeRow(1, 783),
        makeRow(2, 1121),
        makeRow(3, 1478),
        makeRow(4, 1816),
        makeRow(5, 2388),
      ];
      cv['numberOfItems'] = 6;
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 1080;
      cv['direction'] = -1;

      const result = (cv as any).calculateVisibleRows();

      expect(result).toEqual({ firstVisible: 0, lastVisible: 4 });
    });

    it('calculateVisibleRows does not extend the hero warmup horizon after leaving the top', () => {
      cv['rows'] = [
        makeRow(0, 0),
        makeRow(1, 783),
        makeRow(2, 1121),
        makeRow(3, 1478),
        makeRow(4, 1816),
        makeRow(5, 2388),
        makeRow(6, 2700),
      ];
      cv['numberOfItems'] = 7;
      cv['virtualY'] = 633;
      cv['viewportHeight'] = 1080;
      cv['direction'] = 1;

      const result = (cv as any).calculateVisibleRows();

      expect(result).toEqual({ firstVisible: 0, lastVisible: 5 });
    });

    it('getNextItemIndices returns the internal next row/item index tuple', () => {
      cv['nextItemIndices'] = [4, 2];

      expect(cv.getNextItemIndices()).toEqual([4, 2]);
    });

    it('refreshVisibleRows should update visibility and render', () => {
      const mockUpdateVisibility = vi.spyOn(cv as any, 'updateRowVisibility');
      const mockRenderVisible = vi.spyOn(cv as any, 'renderVisibleRows');

      cv.refreshVisibleRows();

      expect(mockUpdateVisibility).toHaveBeenCalled();
      expect(mockRenderVisible).toHaveBeenCalled();
    });
  });

  describe('handleRowHeightChange', () => {
    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);
    });

    it('marks layout required when peekAheadHeight changes via configuration', () => {
      const row = makeRow(0, 0);
      row.peekAheadHeight = 10;
      row.updateConfiguration = vi.fn((cfg: any) => {
        if (cfg.peekAheadHeight !== undefined) {
          row.peekAheadHeight = cfg.peekAheadHeight;
        }
      });
      row.updateLayoutConstants = vi.fn();
      row.getHeight = vi.fn().mockReturnValue(400);
      const changeEvent = { isLayoutRequiredAfterChange: false } as any;

      (cv as any).handleRowHeightChange(row, changeEvent, { peekAheadHeight: 25 });

      expect(changeEvent.isLayoutRequiredAfterChange).toBe(true);
    });

    it('does not mark layout required when peekAheadHeight is unchanged', () => {
      const row = makeRow(0, 0);
      row.peekAheadHeight = 10;
      row.updateConfiguration = vi.fn((cfg: any) => {
        if (cfg.peekAheadHeight !== undefined) {
          row.peekAheadHeight = cfg.peekAheadHeight;
        }
      });
      row.updateLayoutConstants = vi.fn();
      row.getHeight = vi.fn().mockReturnValue(400);
      const changeEvent = { isLayoutRequiredAfterChange: false } as any;

      (cv as any).handleRowHeightChange(row, changeEvent, { peekAheadHeight: 10 });

      expect(changeEvent.isLayoutRequiredAfterChange).toBe(false);
    });
  });

});

describe('CollectionView vertical focus animation strategy', () => {
  let cv: CollectionViewView;
  let instancePool: InstancePool;

  beforeAll(() => {
    instancePool = new InstancePool();
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool,
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false),
              },
            };
          }
          return undefined;
        }),
      },
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
    cv['rows'] = [makeRow(0, 200)];
    cv.verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
    (cv as any).updateVerticalFocusAnimationStrategy();
    cv['floatingFocusAreaHeight'] = 500;
    cv['virtualY'] = 0;
    cv['direction'] = 1;
    const row = cv['rows'][0];
    row.headerHeight = 20;
    row.getFloatingFocusAreaHeight = vi.fn().mockReturnValue(100);
    row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(200);
    row.layout.getVerticalTopEdgePositionForItemIndex = vi.fn().mockReturnValue(200);
  });

  it('defaults to VerticalFixedFocusAnimationStrategy', () => {
    const freshCv = new CollectionViewView();
    setupCollectionView(freshCv);

    expect(freshCv.verticalFocusAnimationType).toBe(VerticalFocusAnimationType.Fixed);
    expect((freshCv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalFixedFocusAnimationStrategy);
  });

  it('treats a cleared animation type as fixed without warning', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    try {
      cv.onWillReuse();

      expect(cv.verticalFocusAnimationType).toBeUndefined();
      expect((cv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalFixedFocusAnimationStrategy);
      expect(warnSpy).not.toHaveBeenCalledWith('Unknown vertical focus animation type, defaulting to Fixed');
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('restores class defaults and the fixed strategy through pooled reuse', () => {
    const poolKey = 'CollectionViewReuseFocusStrategyTest';
    const pooledCv = instancePool.get(poolKey, CollectionViewView);
    pooledCv.verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
    (pooledCv as any).updateVerticalFocusAnimationStrategy();
    instancePool.release(pooledCv);

    const reusedCv = instancePool.get(poolKey, CollectionViewView);

    expect(reusedCv).toBe(pooledCv);
    expect(reusedCv._cacheKey).toBe(poolKey);
    expect(reusedCv.verticalFocusAnimationType).toBe(VerticalFocusAnimationType.Fixed);
    expect((reusedCv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalFixedFocusAnimationStrategy);

    instancePool.release(reusedCv);
  });

  it('updateVerticalFocusAnimationStrategy selects strategy for each animation type', () => {
    cv.verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
    (cv as any).updateVerticalFocusAnimationStrategy();
    expect((cv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalFloatingFocusAnimationStrategy);

    cv.verticalFocusAnimationType = VerticalFocusAnimationType.Hybrid;
    (cv as any).updateVerticalFocusAnimationStrategy();
    expect((cv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalHybridFocusAnimationStrategy);

    cv.verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
    (cv as any).updateVerticalFocusAnimationStrategy();
    expect((cv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalFixedFocusAnimationStrategy);
  });

  it('applyStateChanges swaps strategy and re-jumps when verticalFocusAnimationType changes', () => {
    const jumpSpy = vi.spyOn(cv, 'jumpToRow').mockImplementation(() => undefined);
    cv.focusedIndices = [0, 0];
    cv['pendingState'] = { verticalFocusAnimationType: VerticalFocusAnimationType.Hybrid };

    cv.applyStateChanges({ verticalFocusAnimationType: VerticalFocusAnimationType.Hybrid });

    expect((cv as any).verticalFocusAnimationStrategy).toBeInstanceOf(VerticalHybridFocusAnimationStrategy);
    expect(jumpSpy).toHaveBeenCalledWith(0, 0, true);
  });

  it('renderForIndices sets virtualY from getTargetVirtualYPosition when jump target is outside the floating area', () => {
    cv['virtualY'] = 300;
    cv['stickyRows'] = [];
    cv['rows'] = [makeRow(0, 200)];
    const row = cv['rows'][0];
    row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(200);
    row.layout.getVerticalTopEdgePositionForItemIndex = vi.fn().mockReturnValue(200);
    row.getFloatingFocusAreaHeight = vi.fn().mockReturnValue(100);
    row.jumpToItemIndex = vi.fn();
    vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => undefined);

    cv.renderForIndices(0, 0);

    // direction 1: topEdge(200) + rowHeight(100) - ffa(500) = -200
    expect(cv['virtualY']).toBe(-200);
    expect(cv['targetVirtualY']).toBe(-200);
    expect(cv['cachedFocusedRowVirtualY']).toBe(-200);
    expect(cv['cachedNextRowVirtualY']).toBe(-200);
    expect(row.jumpToItemIndex).toHaveBeenCalledWith(0);
  });

  it('renderForIndices keeps virtualY when getTargetVirtualYPosition reports item already inside floating area', () => {
    cv['virtualY'] = 120;
    cv['stickyRows'] = [];
    cv['rows'] = [makeRow(0, 200)];
    const row = cv['rows'][0];
    row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(200);
    row.layout.getVerticalTopEdgePositionForItemIndex = vi.fn().mockReturnValue(200);
    row.getFloatingFocusAreaHeight = vi.fn().mockReturnValue(100);
    row.jumpToItemIndex = vi.fn();
    vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => undefined);

    cv.renderForIndices(0, 0);

    expect(cv['virtualY']).toBe(120);
    expect(cv['targetVirtualY']).toBe(120);
    expect(row.jumpToItemIndex).toHaveBeenCalledWith(0);
  });

  it('renderForIndices does not change virtualY when target row is sticky', () => {
    cv['virtualY'] = 300;
    const row = makeRow(0, 200);
    row.jumpToItemIndex = vi.fn();
    cv['rows'] = [row];
    cv['stickyRows'] = [row];
    vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => undefined);

    cv.renderForIndices(0, 0);

    expect(cv['virtualY']).toBe(300);
    expect(row.jumpToItemIndex).toHaveBeenCalledWith(0);
  });

  it('renderForIndices delegates vertical positioning to strategy getTargetVirtualYPosition', () => {
    const strategy = (cv as any).verticalFocusAnimationStrategy;
    const targetSpy = vi.spyOn(strategy, 'getTargetVirtualYPosition').mockReturnValue(421);
    cv['rows'] = [makeRow(0, 200)];
    const row = cv['rows'][0];
    row.jumpToItemIndex = vi.fn();
    vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => undefined);

    cv.renderForIndices(0, 0);

    expect(targetSpy).toHaveBeenCalledWith(row, 0, 0, 1);
    expect(cv['virtualY']).toBe(421);
  });

  it('renderForIndices recalculates direction before floating jump target math', () => {
    cv['focusedIndices'] = [9, 8];
    cv['startIndices'] = [9, 8];
    cv['targetIndices'] = [9, 8];
    cv['virtualY'] = 1200;
    cv['direction'] = 1; // stale downward direction from a previous jump/scroll
    cv['stickyRows'] = [];
    cv['rows'] = [makeRow(0, 0), makeRow(1, 600)];
    const row = cv['rows'][0];
    row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(0);
    row.layout.getVerticalTopEdgePositionForItemIndex = vi.fn().mockReturnValue(0);
    row.getFloatingFocusAreaHeight = vi.fn().mockReturnValue(100);
    row.jumpToItemIndex = vi.fn();
    vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
    vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => undefined);

    cv.renderForIndices(0, 8);

    expect(cv['direction']).toBe(-1);
    expect(cv['virtualY']).toBe(0);
    expect(cv['targetVirtualY']).toBe(0);
    expect(row.jumpToItemIndex).toHaveBeenCalledWith(8);
  });

  describe('invalidateRowLayout', () => {
    it('does not call onLayoutInvalidatedComplete when there are no rows', () => {
      const strategy = (cv as any).verticalFocusAnimationStrategy;
      const onCompleteSpy = vi.spyOn(strategy, 'onLayoutInvalidatedComplete');
      cv['rows'] = [];

      (cv as any).invalidateRowLayout(0, true);

      expect(onCompleteSpy).not.toHaveBeenCalled();
    });

    it('calls onLayoutInvalidatedComplete after layout is recalculated', () => {
      const strategy = (cv as any).verticalFocusAnimationStrategy;
      const onCompleteSpy = vi.spyOn(strategy, 'onLayoutInvalidatedComplete');
      cv['isRendered'] = true;

      (cv as any).invalidateRowLayout(0, true);

      expect(onCompleteSpy).toHaveBeenCalledOnce();
    });

    it('sets virtualY from strategy when firstRowIndex is 0 (floating)', () => {
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['isRendered'] = true;
      cv['rows'][0].screenYPosition = 300;

      (cv as any).invalidateRowLayout(0, true);

      expect(cv['virtualY']).toBe(0);
    });

    it('sets virtualY from strategy when firstRowIndex is 0 (fixed)', () => {
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['isRendered'] = true;
      cv['rows'][0].screenYPosition = 480;

      (cv as any).invalidateRowLayout(0, true);

      expect(cv['virtualY']).toBe(-480);
    });

    it('does not reset virtualY when invalidating from a middle row index', () => {
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['isRendered'] = true;
      cv['virtualY'] = 250;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 500)];

      (cv as any).invalidateRowLayout(1, true);

      expect(cv['virtualY']).toBe(250);
    });

    it('seeds cached virtual Y positions to virtualY on initial render', () => {
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['isRendered'] = false;
      cv['numberOfItems'] = 1;
      cv['rows'][0].screenYPosition = 480;
      // Stale values from a previous focus animation that must be reset to the freshly laid out virtualY.
      cv['cachedFocusedRowVirtualY'] = 7000;
      cv['cachedNextRowVirtualY'] = 9000;
      cv['collectionViewFocusManager'] = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
      } as any;
      vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => undefined);
      vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
      vi.spyOn(cv as any, 'scheduleLayoutSettled').mockImplementation(() => undefined);

      (cv as any).invalidateRowLayout(0, false);

      expect(cv['virtualY']).toBe(-480);
      expect(cv['cachedFocusedRowVirtualY']).toBe(cv['virtualY']);
      expect(cv['cachedNextRowVirtualY']).toBe(cv['virtualY']);
      expect(cv['collectionViewFocusManager'].setAndRenderFocusInfo).toHaveBeenCalled();
    });

    it('hybrid onLayoutInvalidatedComplete caches max scroll from relayouted rows', () => {
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Hybrid;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['floatingFocusAreaHeight'] = 400;
      cv['isRendered'] = true;
      cv.rowSpacing = 21;
      const row1 = makeRow(1, 0);
      row1.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(1200);
      cv['rows'] = [makeRow(0, 0), row1];

      (cv as any).invalidateRowLayout(0, true);

      const strategy = (cv as any).verticalFocusAnimationStrategy as VerticalHybridFocusAnimationStrategy;
      expect(strategy.getTargetVirtualYPosition(row1, 1, 0, 1)).toBe(421);
    });
  });
});

// Animation & Timing
describe('CollectionView Animation & Timing', () => {
  let cv: CollectionViewView;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false)
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
  });

  describe('animation lifecycle', () => {
    beforeEach(() => {
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
      cv['focusedIndices'] = [0, 0];
      cv['startIndices'] = [0, 0];
      cv['targetIndices'] = [1, 0];
      // currentTime removed in refactored animation logic
      cv.scrollSpeed = 1.5;
      cv['isAnimating'] = false;

      // Mock collection view focus manager
      cv.collectionViewFocusManager = {
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn()
      } as any;
    });

    it('startAnimatingBetweenIndices should cache animation data', () => {
      const mockSetNextFocus = vi.spyOn(cv as any, 'setNextFocusTrackingFieldsWhenLeavingRow');

      (cv as any).startAnimatingBetweenIndices(1, 0, 0);

      expect(cv['isAnimating']).toBe(true);
      expect(cv['startIndices']).toEqual([0, 0]);
      expect(cv['targetIndices']).toEqual([1, 0]);
      expect(cv['targetVirtualY']).toBe(450); // Row 1 position
      expect(mockSetNextFocus).toHaveBeenCalled();
    });

    it('startAnimatingBetweenIndices should handle same indices', () => {
      cv['targetIndices'] = [0, 0];
      cv['focusedIndices'] = [0, 0];

      (cv as any).startAnimatingBetweenIndices(0, 0, 0);

      expect(cv['isAnimating']).toBe(false); // Should not animate
    });

    it('startAnimatingBetweenIndices with isLongPressEnd should set timing for continued vertical animation', () => {
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['fastScrollDuration'] = 100;

      (cv as any).startAnimatingBetweenIndices(1, 0, 1, true);

      expect(cv['timeToNextRow']).toBe(100);
      expect(cv['timeToTargetRow']).toBe(100);
      expect(cv['currentTimeToNextRow']).toBe(100); // fastScrollDuration - timeLeftFromPreviousAnimation (0 when not interrupting)
    });

    it('startAnimatingBetweenIndices with isLongPressEnd after interrupted animation should use remaining time', () => {
      cv['isAnimating'] = true;
      cv['timeToNextRow'] = 100;
      cv['currentTimeToNextRow'] = 70; // 30ms remaining
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['fastScrollDuration'] = 100;

      (cv as any).startAnimatingBetweenIndices(1, 0, 1, true);

      expect(cv['timeToNextRow']).toBe(100);
      expect(cv['timeToTargetRow']).toBe(100);
      expect(cv['currentTimeToNextRow']).toBe(70); // fastScrollDuration - timeLeftFromPreviousAnimation (30)
    });

    it('animateBetweenIndices should update virtualY progressively', () => {
      cv['isAnimating'] = true;
      cv['targetVirtualY'] = 450;
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = 450;
      cv['timeToNextRow'] = 200;
      cv['timeToTargetRow'] = 200; // Must be set to prevent immediate completion
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['direction'] = 1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['scrollSpeedIndex'] = 0; // Normal speed
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows');
      const mockUpdateFocusTracker = vi.spyOn(cv as any, 'updateFocusTracker');

      (cv as any).animateBetweenIndices(100); // 100ms (halfway)

      // Animation interpolates progressively with easing
      expect(cv['virtualY']).toBeCloseTo(370.45, 2); // 0 + (450 - 0) * (1 - (1-0.5)^2.5) ≈ 370.45
      expect(cv['currentTimeToNextRow']).toBe(100);
      expect(mockRenderVisibleRows).toHaveBeenCalled();
      expect(mockUpdateFocusTracker).toHaveBeenCalled();
    });

    it('animateBetweenIndices should run animation and update virtualY', () => {
      cv['isAnimating'] = true;
      cv['targetVirtualY'] = 100;
      cv['virtualY'] = 50; // Start position
      cv['cachedFocusedRowVirtualY'] = 50;
      cv['cachedNextRowVirtualY'] = 100;
      cv['timeToNextRow'] = 200;
      cv['timeToTargetRow'] = 200; // Must be set to prevent immediate completion
      cv['currentTimeToNextRow'] = 0;
      cv['targetIndices'] = [1, 0]; // Set target indices to avoid early return
      cv['startIndices'] = [0, 0];
      cv['direction'] = 1; // Moving down
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['scrollSpeedIndex'] = 0; // Normal speed
      cv['numberOfItems'] = 2; // Ensure valid number of items
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)]; // Ensure rows exist
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;

      (cv as any).animateBetweenIndices(100); // 100ms

      // Animation interpolates progressively with easing
      expect(cv['virtualY']).toBeCloseTo(91.16, 2); // 50 + (100 - 50) * (1 - (1-0.5)^2.5) ≈ 91.16
      expect(cv['currentTimeToNextRow']).toBe(100);
      expect(cv['isAnimating']).toBe(true); // Should still be animating (not at target yet)
    });

    it('_tick should call animateBetweenIndices when animating', () => {
      cv['isAnimating'] = true;
      cv['isContentSet'] = true;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      const mockAnimate = vi.spyOn(cv as any, 'animateBetweenIndices');

      cv['_tick'](0.016); // ~60fps

      expect(mockAnimate).toHaveBeenCalledWith(0.016);
    });

    it('_tick should not animate when not animating', () => {
      cv['isAnimating'] = false;
      cv['isContentSet'] = true;
      cv['targetIndices'] = [-1, -1]; // Ensure indices are the same
      cv['startIndices'] = [-1, -1];

      const mockAnimate = vi.spyOn(cv as any, 'animateBetweenIndices');

      cv['_tick'](0.016);

      expect(mockAnimate).not.toHaveBeenCalled();
    });

  });

  describe('time-based vertical animation', () => {
    beforeEach(() => {
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450), makeRow(2, 900)];
      cv['numberOfItems'] = 3;
      cv.focusedIndices = [0, 0];
      cv['isContentSet'] = true;
      cv['virtualY'] = 0;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['direction'] = 1;

      // Mock row layouts with screenPosition that can cause zero distance
      cv['rows'][0].layout = {
        ...cv['rows'][0].layout,
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        screenYPosition: 0
      } as any;
      cv['rows'][1].layout = {
        ...cv['rows'][1].layout,
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0), // Same position due to screenPosition
        screenYPosition: -450 // This causes same vertical position
      } as any;
      cv['rows'][2].layout = {
        ...cv['rows'][2].layout,
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(450),
        screenYPosition: -450
      } as any;

      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
        applyFocusToRow: vi.fn()
      } as any;
    });

    it('should handle zero distance scenario when rows have same vertical position due to screenPosition', () => {
      // Setup: Row 0 and Row 1 have same vertical position due to screenPosition
      cv.focusedIndices = [0, 0];
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['isAnimating'] = true;
      cv['scrollSpeedIndex'] = 0;

      // Mock getVerticalCorrectedPositionForItemIndex to return same value for both rows
      cv['rows'][0].layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
      cv['rows'][1].layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);

      // Should not crash with division by zero
      expect(() => {
        (cv as any).startAnimatingBetweenIndices(1, 0, 0);
      }).not.toThrow();

      // Animation should still work
      expect(cv['isAnimating']).toBe(true);
    });

    it('should animate using cached virtual Y interpolation for normal speed', () => {
      cv.focusedIndices = [0, 0];
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['isAnimating'] = true;
      cv['scrollSpeedIndex'] = 0;
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = 450;
      cv['targetVirtualY'] = 450;
      cv['timeToNextRow'] = 200;
      cv['timeToTargetRow'] = 200; // Must be set to prevent immediate completion
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['direction'] = 1;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      const mockRenderVisibleRows = vi.spyOn(cv as any, 'renderVisibleRows');
      const mockUpdateFocusTracker = vi.spyOn(cv as any, 'updateFocusTracker');

      // Animate for 100ms (halfway)
      (cv as any).animateBetweenIndices(100);

      // Animation interpolates progressively with easing
      expect(cv['virtualY']).toBeCloseTo(370.45, 2); // 0 + (450 - 0) * (1 - (1 - 0.5)^2.5) ≈ 370.45
      expect(cv['currentTimeToNextRow']).toBe(100);
      expect(mockRenderVisibleRows).toHaveBeenCalled();
      expect(mockUpdateFocusTracker).toHaveBeenCalled();
    });

    it('should use linear interpolation for fast scroll', () => {
      cv.focusedIndices = [0, 0];
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['isAnimating'] = true;
      cv['scrollSpeedIndex'] = 1; // Fast scroll
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = 450;
      cv['targetVirtualY'] = 450;
      cv['timeToNextRow'] = 100; // Fast scroll duration
      cv['timeToTargetRow'] = 100; // Must be set to prevent immediate completion
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['direction'] = 1;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      (cv as any).animateBetweenIndices(50); // 50ms halfway through 100ms

      // Fast scroll uses linear interpolation (no easing) - at 50ms of 100ms, should be 50% = 225
      expect(cv['virtualY']).toBe(225); // 0 + (450 - 0) * (50/100) = 225
      expect(cv['currentTimeToNextRow']).toBe(50);
    });

    it('should handle NaN cached virtual Y values gracefully', () => {
      cv['isAnimating'] = true;
      cv['targetVirtualY'] = 450;
      cv['cachedFocusedRowVirtualY'] = NaN; // Invalid cached value
      cv['cachedNextRowVirtualY'] = 450;
      cv['timeToNextRow'] = 200;
      cv['timeToTargetRow'] = 200; // Must be set to prevent immediate completion
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['direction'] = 1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['scrollSpeedIndex'] = 0;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      // Should not crash - NaN values result in NaN virtualY during animation
      (cv as any).animateBetweenIndices(100);

      // When cachedFocusedRowVirtualY is NaN, virtualY becomes NaN during interpolation
      // Animation doesn't complete immediately with NaN values
      expect(isNaN(cv['virtualY'])).toBe(true); // NaN + (450 - NaN) * percent = NaN
      // But animation should continue (not crash)
      expect(cv['isAnimating']).toBe(true); // Animation continues despite NaN
      expect(cv['currentTimeToNextRow']).toBe(100);
    });

    it('should handle Infinity cached virtual Y values gracefully', () => {
      cv['isAnimating'] = true;
      cv['targetVirtualY'] = 450;
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = Infinity; // Invalid cached value
      cv['timeToNextRow'] = 200;
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['direction'] = 1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['scrollSpeedIndex'] = 0;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      // Should not crash - animation should complete due to time-based logic
      (cv as any).animateBetweenIndices(200);

      // When cached values are Infinity, animation should still complete via time check
      expect(cv['virtualY']).toBe(450);
    });

    it('should complete animation when timeToTargetRow is reached', () => {
      cv.focusedIndices = [0, 0];
      cv['targetIndices'] = [1, 0];
      cv['startIndices'] = [0, 0];
      cv['isAnimating'] = true;
      cv['scrollSpeedIndex'] = 0;
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = 450;
      cv['targetVirtualY'] = 450;
      cv['timeToNextRow'] = 200;
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['direction'] = 1;
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

      // Animate for full duration
      (cv as any).animateBetweenIndices(200);

      // Should be at target and animation complete
      expect(cv['virtualY']).toBe(450);
      expect(cv['isAnimating']).toBe(false);
    });

    it('should handle multi-row animation with intermediate transitions', () => {
      cv.focusedIndices = [0, 0];
      cv['targetIndices'] = [2, 0];
      cv['startIndices'] = [0, 0];
      cv['isAnimating'] = true;
      cv['scrollSpeedIndex'] = 0;
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = 450; // First intermediate row position
      cv['targetVirtualY'] = 900;
      cv['timeToNextRow'] = 200;
      cv['timeToTargetRow'] = 400; // Total time for multi-row animation
      cv['currentTimeToNextRow'] = 0;
      cv['virtualY'] = 0;
      cv['direction'] = 1;
      cv['nextItemIndices'] = [1, 0];
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450), makeRow(2, 900)];

      const mockSetNextFocusTrackingFields = vi.spyOn(cv as any, 'setNextFocusTrackingFieldsWhenLeavingRow');

      // Animate past first intermediate row (250ms > 200ms timeToNextRow)
      (cv as any).animateBetweenIndices(250);

      // After 250ms, we've completed the first row transition (percentToNextRow = 1)
      // timeToTargetRow is decremented by timeToNextRow (200ms), leaving 200ms remaining
      // So virtualY is at the first intermediate position (450), not the final target (900)
      expect(cv['virtualY']).toBe(450); // At first intermediate position
      expect(cv['isAnimating']).toBe(true); // Still animating to final target (900)
      // setNextFocusTrackingFieldsWhenLeavingRow is called when percentToNextRow >= 1 and virtualY !== targetY
      expect(mockSetNextFocusTrackingFields).toHaveBeenCalled();
    });
  });

  describe('keyboard navigation', () => {
    beforeEach(() => {
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
      cv['numberOfItems'] = 2;
      cv.focusedIndices = [0, 0];
      cv['blockInputEvents'] = false;

      // Mock row navigation (row-level after refactor) and layout helpers
      cv['rows'][0].getNextItemIndexWhenMovingHorizontallyWithinRow = vi.fn().mockReturnValue(1);
      cv['rows'][0].getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);
      cv['rows'][0].getRowTargetItemIndexForVerticalSingleMove = vi.fn().mockReturnValue(0);
      cv['rows'][0].layout = {
        getTargetItemIndexInHorizontalDirection: vi.fn().mockReturnValue(1),
        getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(0),
        getNextPageItemIndexWhenMovingHorizontallyWithinRow: vi.fn().mockReturnValue(5),
        getVirtualRowIndex: vi.fn().mockReturnValue(0),
        getVirtualRowsCount: vi.fn().mockReturnValue(1)
      } as any;

      cv['rows'][1].getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);
      cv['rows'][1].getRowTargetItemIndexForVerticalSingleMove = vi.fn().mockReturnValue(0);
      cv['rows'][1].layout = {
        getTargetItemIndexInHorizontalDirection: vi.fn().mockReturnValue(0),
        getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1),
        getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(450),
        getNextPageItemIndexWhenMovingHorizontallyWithinRow: vi.fn().mockReturnValue(5),
        getVirtualRowIndex: vi.fn().mockReturnValue(0),
        getVirtualRowsCount: vi.fn().mockReturnValue(1)
      } as any;

      // Mock focus manager
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
        beginLongPressFocusTransition: vi.fn(),
        endLongPressFocusTransition: vi.fn(),
        completeLongPressFocusTransition: vi.fn().mockReturnValue(false),
        beginRapidPressFocusTransition: vi.fn().mockReturnValue(false),
        completeRapidPressFocusTransition: vi.fn().mockReturnValue(false)
      } as any;
    });

    it('onInputEvent should handle key press and set lastRowKeyPress', () => {
      const event = { key: 'Right' as any, keyState: 'press' as any, preventDefault: false };

      cv.onInputEvent(event as any);

      expect(cv['lastRowKeyPress']).toBe('Right');
      // Note: preventDefault check removed due to animation timing issues in test
    });

    it('onInputEvent should block events when animating', () => {
      cv['blockInputEvents'] = true;
      const event = { key: 'Down' as any, keyState: 'press' as any, preventDefault: false };

      cv.onInputEvent(event as any);

      expect(event.preventDefault).toBe(true);
    });

    it('onInputEvent should not handle events with no rows', () => {
      cv['rows'] = [];
      cv['numberOfItems'] = 0;
      const event = { key: 'Right' as any, keyState: 'press' as any, preventDefault: false };

      cv.onInputEvent(event as any);

      expect(event.preventDefault).toBe(false);
    });

    describe('onInputEvent (input handling block)', () => {
      beforeEach(() => {
        cv.interactions.reset();
        cv.interactions.isInteracting = false;
      });

      function mountBoundaryRow(strategy: CollectionViewRowFocusStrategy) {
        const row = new HorizontalRow();
        row.mount(cv, {
          id: 'boundary',
          index: 0,
          data: {},
          items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
          settings: {
            cellSize: [640, 90],
            headerSettings: { headerAppearance: 'none' },
            height: 120,
            isVariableWidth: true,
            focusStrategy: strategy,
            focusSettings: { horizAnimSettings: RowFocusAnimationStrategy.Floating },
            viewportWidth: 640,
            floatingFocusAreaWidth: 640,
          },
        });
        row.layout.setCellWidthsAndPositions([112, 121, 160], [0, 132, 273]);
        cv['rows'] = [row];
        cv['numberOfItems'] = 1;
        cv['isContentSet'] = true;
        cv.updateFocusedCellXPosition();
        return row;
      }

      it('uses the measured cell center for closest-item navigation in a variable-width row', () => {
        const row = mountBoundaryRow(CollectionViewRowFocusStrategy.FocusOnClosestItem);
        expect(cv.getFocusedCellXPosition()).toBe(56);
        expect(row.getRowTargetItemIndexForVerticalSingleMove(1)).toBe(0);
      });

      it.each([Key.Up, Key.Down])('keeps a held %s at a horizontal boundary even when another cell is selected', key => {
        const row = mountBoundaryRow(CollectionViewRowFocusStrategy.FocusOnSelectedItem);
        row.selectedIndex = 2;
        cv.onInputEvent({ key, keyState: KeyState.LongPress, preventDefault: false } as any);
        expect(cv.isAnimating).toBe(false);
        cv._tick(16);
        expect(cv.focusedIndices).toEqual([0, 0]);
        cv.onInputEvent({ key, keyState: KeyState.LongPressEnd, preventDefault: false } as any);
        expect(cv.interactions.isInteracting).toBe(false);
      });

      it('allows held Down to advance between virtual rows within one grid', () => {
        const row = cv['rows'][0];
        cv['rows'] = [row];
        cv['numberOfItems'] = 1;
        row.layout.getVirtualRowIndex = index => Math.floor(index / 3);
        row.layout.getNextItemIndexWhenMovingVerticallyWithinRow = () => 3;
        row.getBoundaryItemIndexWhenMovingVertically = () => 6;

        cv.onInputEvent({ key: Key.Down, keyState: KeyState.LongPress, preventDefault: false } as any);

        expect(cv.isAnimating).toBe(true);
        expect(cv.getNextItemIndices()).toEqual([0, 3]);
      });

      it('settles a zero-duration vertical move on the first tick with finite progress', () => {
        cv.baseAnimationDuration = 0;
        cv['isContentSet'] = true;
        cv.onInputEvent({ key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any);
        cv._tick(0);

        expect(cv.collectionViewFocusManager.renderWhileMovingBetweenItems).toHaveBeenCalledWith(1);
        expect(cv.focusedIndices).toEqual([1, 0]);
        expect(cv.isAnimating).toBe(false);
        expect(cv.interactions.isInteracting).toBe(false);
      });

      it('does not start a vertical animation on held Up at the first variable-width cell', () => {
        mountBoundaryRow(CollectionViewRowFocusStrategy.FocusOnClosestItem);
        cv.onInputEvent({ key: Key.Up, keyState: KeyState.LongPress, preventDefault: false } as any);
        expect(cv.isAnimating).toBe(false);
        expect(cv.getNextItemIndices()).toEqual([0, 0]);
      });

      it('sets isLongPress from keyState (Press false, LongPress true)', () => {
        const pressEvent = { key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any;
        cv.onInputEvent(pressEvent);
        expect(cv['isLongPress']).toBe(false);

        cv.interactions.reset();
        cv.interactions.isInteracting = false;
        const longPressEvent = { key: Key.Down, keyState: KeyState.LongPress, preventDefault: false } as any;
        cv.onInputEvent(longPressEvent);
        expect(cv['isLongPress']).toBe(true);
        expect(cv.collectionViewFocusManager.beginLongPressFocusTransition).toHaveBeenCalled();
      });

      it('preserves a long press that arrives while the initial press animation is active', () => {
        cv.interactions.isInteracting = true;
        const event = { key: Key.Down, keyState: KeyState.LongPress, preventDefault: false } as any;

        cv.onInputEvent(event);

        expect(cv.interactions.nextActions).toEqual([
          { type: CollectionViewInteractionType.longPress, key: Key.Down },
        ]);
        expect(cv['activeLongPressDirectionKey']).toBe(Key.Down);
        expect(event.preventDefault).toBe(true);
      });

      it('does not commit an intermediate sticky header while vertical animation continues', () => {
        const header = cv['rows'][1] as ReturnType<typeof makeRow> & { sectionHeader: boolean };
        header.sectionHeader = true;
        cv.focusedIndices = [1, 0];
        cv['stickyRows'] = [header];
        cv['isAnimating'] = true;
        vi.spyOn(cv as any, 'buildExpectedHeaderChain').mockReturnValue([header]);
        vi.spyOn(cv as any, 'reconcileStickyRows').mockImplementation(() => { });
        vi.spyOn(cv as any, 'updateContainerClippingRect').mockImplementation(() => { });
        const syncFocusIndicator = vi.spyOn(cv as any, 'syncFocusIndicatorToFocusedItem');

        (cv as any).handleHeaderRowsIfNeeded(header);

        expect(syncFocusIndicator).not.toHaveBeenCalled();
      });

      it('finalizes a startEnd long press immediately when a held direction reaches a boundary', () => {
        cv.onKeyPressRight = vi.fn().mockReturnValue(false);
        const event = { key: Key.Right, keyState: KeyState.LongPress, preventDefault: false } as any;

        cv.onInputEvent(event);

        expect(cv.collectionViewFocusManager.beginLongPressFocusTransition).not.toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.completeLongPressFocusTransition).toHaveBeenCalledWith(true);
        expect(event.preventDefault).toBe(true);
        expect(cv.interactions.isInteracting).toBe(false);
      });

      it('starts one startEnd traversal when an ordinary directional press overlaps an animation', () => {
        (cv.collectionViewFocusManager.beginRapidPressFocusTransition as ReturnType<typeof vi.fn>).mockReturnValue(true);
        cv.interactions.isInteracting = true;
        const event = { key: Key.Right, keyState: KeyState.Press, preventDefault: false } as any;

        cv.onInputEvent(event);

        expect(cv.collectionViewFocusManager.beginRapidPressFocusTransition).toHaveBeenCalledTimes(1);
        expect(cv['isRapidPressFocusTransitionActive']).toBe(true);
        expect(cv.interactions.nextActions).toEqual([
          { type: CollectionViewInteractionType.press, key: Key.Right },
        ]);
        expect(event.preventDefault).toBe(true);
      });

      it('notifies a destination strategy when a queued traversal began on another transition type', () => {
        const beginRapidPress = cv.collectionViewFocusManager.beginRapidPressFocusTransition as ReturnType<typeof vi.fn>;
        beginRapidPress.mockReturnValueOnce(false).mockReturnValueOnce(true);
        cv.interactions.isInteracting = true;

        cv.onInputEvent({
          key: Key.Right,
          keyState: KeyState.Press,
          preventDefault: false,
        } as any);

        expect(cv['isRapidPressFocusTransitionActive']).toBe(true);
        expect(beginRapidPress).toHaveBeenCalledTimes(1);

        cv.onKeyPressRight = vi.fn().mockReturnValue(true);
        cv.onInputEvent({
          key: Key.Right,
          keyState: KeyState.Press,
          preventDefault: false,
          isReplayed: true,
        } as any);

        expect(beginRapidPress).toHaveBeenCalledTimes(2);
      });

      it('re-enters startEnd after a queued rapid press resolves its destination override', () => {
        cv['isRapidPressFocusTransitionActive'] = true;
        cv.onKeyPressRight = vi.fn().mockReturnValue(true);
        const event = {
          key: Key.Right,
          keyState: KeyState.Press,
          preventDefault: false,
          isReplayed: true,
        } as any;

        cv.onInputEvent(event);

        expect(cv.onKeyPressRight).toHaveBeenCalledWith(false, false);
        expect(cv.collectionViewFocusManager.beginRapidPressFocusTransition).toHaveBeenCalledTimes(1);
      });

      it('reveals the rapid-press startEnd endpoint when the replay queue settles', () => {
        cv['isRapidPressFocusTransitionActive'] = true;
        cv['isAnimating'] = false;

        cv['onInteractionComplete']('rapid press settled');

        expect(cv.collectionViewFocusManager.completeRapidPressFocusTransition).toHaveBeenCalledTimes(1);
        expect(cv['isRapidPressFocusTransitionActive']).toBe(false);
        expect(cv.interactions.isInteracting).toBe(false);
      });

      it('contains an unpaced long press update without changing collection state', () => {
        cv['isLongPress'] = false;
        cv.onKeyPressDown = vi.fn().mockReturnValue(true);

        const event = { key: Key.Down, keyState: KeyState.LongPressUpdate, preventDefault: false } as any;
        cv.onInputEvent(event);

        expect(event.preventDefault).toBe(true);
        expect(cv.onKeyPressDown).not.toHaveBeenCalled();
        expect(cv['isLongPress']).toBe(false);
        expect(cv.interactions.isInteracting).toBe(false);
      });

      it('defers a globally paced unowned update to focus resolution', () => {
        const event = {
          key: Key.Down,
          keyState: KeyState.LongPressUpdate,
          isNavigationFocusResolution: true,
          preventDefault: false,
        } as any;

        cv.onInputEvent(event);

        expect(event.preventDefault).toBe(false);
      });

      it('adopts an accepted long press update after focus enters the collection', () => {
        cv.onKeyPressRight = vi.fn().mockReturnValue(true);
        const event = {
          key: Key.Right,
          keyState: KeyState.LongPressUpdate,
          isNavigationFocusResolution: true,
          preventDefault: false,
        } as any;

        cv.onInputEvent(event);
        const result = cv.findNextFocusable({
          direction: NavigationDirection.Right,
          originView: cv,
          previousView: cv,
          sourceInputEvent: event,
        });

        expect(result).toBe(NextViewFocus.Maintain);
        expect(event.preventDefault).toBe(true);
        expect(cv.onKeyPressRight).toHaveBeenCalledWith(true, false);
        expect(cv['activeLongPressDirectionKey']).toBe(Key.Right);
        expect(cv.collectionViewFocusManager.beginLongPressFocusTransition).toHaveBeenCalled();
      });

      it('hands a settled long press to an explicit external nextFocusMap target', () => {
        const externalTarget = {
          id: 'externalButton',
          canReceiveFocus: true,
          visible: true,
          isDescendantOf: vi.fn().mockReturnValue(false),
        } as any;
        cv['state'].nextFocusMap = { left: externalTarget.id };
        cv.viewOwner = { getSubView: vi.fn().mockReturnValue(externalTarget) } as any;
        cv['activeLongPressDirectionKey'] = Key.Left;
        cv['isInternalRefocusing'] = true;
        cv.onKeyPressLeft = vi.fn().mockReturnValue(false);
        const event = {
          key: Key.Left,
          keyState: KeyState.LongPressUpdate,
          isNavigationFocusResolution: true,
          preventDefault: false,
        } as any;

        cv.onInputEvent(event);
        const result = cv.findNextFocusable({
          direction: NavigationDirection.Left,
          originView: cv,
          previousView: cv,
          sourceInputEvent: event,
        });

        expect(result).toBe(externalTarget);
        expect(event.preventDefault).toBe(false);
        expect(cv.onKeyPressLeft).toHaveBeenCalledWith(true, false);
        expect(cv.collectionViewFocusManager.endLongPressFocusTransition).toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.completeLongPressFocusTransition).toHaveBeenCalledWith(true);
        expect(cv['activeLongPressDirectionKey']).toBe(Key.None);
        expect(cv['isLongPress']).toBe(false);
        expect(cv['isInternalRefocusing']).toBe(false);
        expect(cv.interactions.isInteracting).toBe(false);
      });

      it('calls interactions.reset() and skips navigation on long press end without prior in-view long press', () => {
        const resetSpy = vi.spyOn(cv.interactions, 'reset');
        const onKeyPressDownSpy = vi.spyOn(cv, 'onKeyPressDown');
        const event = {
          key: Key.Down,
          keyState: KeyState.LongPressEnd,
          preventDefault: false
        } as any;
        cv.onInputEvent(event);
        expect(resetSpy).toHaveBeenCalled();
        expect(onKeyPressDownSpy).not.toHaveBeenCalled();
        expect(event.preventDefault).toBe(true);
      });

      it('processes long press end navigation when collection handled the matching long press and is still animating', () => {
        cv['activeLongPressDirectionKey'] = Key.Down;
        cv['isAnimating'] = true;
        const onKeyPressDownSpy = vi.spyOn(cv, 'onKeyPressDown').mockReturnValue(true);
        const event = {
          key: Key.Down,
          keyState: KeyState.LongPressEnd,
          preventDefault: false
        } as any;
        cv.onInputEvent(event);
        expect(onKeyPressDownSpy).toHaveBeenCalledWith(false, true);
        expect(cv['activeLongPressDirectionKey']).toBe(Key.None);
        expect(cv.collectionViewFocusManager.endLongPressFocusTransition).toHaveBeenCalled();
      });

      it('does not navigate on long press end when scroll animation has already finished', () => {
        cv['activeLongPressDirectionKey'] = Key.Down;
        cv['isAnimating'] = false;
        const onKeyPressDownSpy = vi.spyOn(cv, 'onKeyPressDown');
        const event = {
          key: Key.Down,
          keyState: KeyState.LongPressEnd,
          preventDefault: false
        } as any;
        cv.onInputEvent(event);
        expect(onKeyPressDownSpy).not.toHaveBeenCalled();
        expect(event.preventDefault).toBe(true);
        expect(cv.collectionViewFocusManager.endLongPressFocusTransition).toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.completeLongPressFocusTransition).toHaveBeenCalled();
      });

      it('starts and stops a long press entirely inside the collection without crossing its boundary', () => {
        const rows = [makeRow(0, 0), makeRow(1, 400), makeRow(2, 800), makeRow(3, 1200), makeRow(4, 1600)];
        cv['rows'] = rows;
        cv['numberOfItems'] = rows.length;
        cv.focusedIndices = [1, 0];
        cv.targetIndices = [1, 0];
        const startAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
        const beginLongPress = cv.collectionViewFocusManager.beginLongPressFocusTransition as ReturnType<typeof vi.fn>;
        const endLongPress = cv.collectionViewFocusManager.endLongPressFocusTransition as ReturnType<typeof vi.fn>;

        const startEvent = { key: Key.Down, keyState: KeyState.LongPress, preventDefault: false } as any;
        cv.onInputEvent(startEvent);

        expect(startEvent.preventDefault).toBe(true);
        expect(cv['activeLongPressDirectionKey']).toBe(Key.Down);
        expect(beginLongPress).toHaveBeenCalledTimes(1);
        expect(startAnimating).toHaveBeenCalledWith(4, 0, 1, false);
        expect(cv.focusedIndices).toEqual([1, 0]);

        cv['isAnimating'] = true;
        startAnimating.mockClear();
        const stopEvent = { key: Key.Down, keyState: KeyState.LongPressEnd, preventDefault: false } as any;
        cv.onInputEvent(stopEvent);

        expect(stopEvent.preventDefault).toBe(true);
        expect(cv['activeLongPressDirectionKey']).toBe(Key.None);
        expect(endLongPress).toHaveBeenCalledTimes(1);
        expect(startAnimating).toHaveBeenCalledWith(2, 0, 1, true);
        expect(startAnimating).not.toHaveBeenCalledWith(4, 0, 1, true);
        expect(cv.focusedIndices).toEqual([1, 0]);
      });

      it('does not jump to the last row when a long press that started outside ends inside', () => {
        const rows = [makeRow(0, 0), makeRow(1, 400), makeRow(2, 800), makeRow(3, 1200)];
        cv['rows'] = rows;
        cv['numberOfItems'] = rows.length;
        cv.focusedIndices = [1, 0];
        cv.targetIndices = [1, 0];
        cv['activeLongPressDirectionKey'] = Key.None;
        const startAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');
        const onKeyPressDownSpy = vi.spyOn(cv, 'onKeyPressDown');
        const endEvent = { key: Key.Down, keyState: KeyState.LongPressEnd, preventDefault: false } as any;

        cv.onInputEvent(endEvent);

        expect(endEvent.preventDefault).toBe(true);
        expect(onKeyPressDownSpy).not.toHaveBeenCalled();
        expect(startAnimating).not.toHaveBeenCalled();
        expect(cv.focusedIndices).toEqual([1, 0]);
        expect(cv.targetIndices).toEqual([1, 0]);
        expect(cv.collectionViewFocusManager.beginLongPressFocusTransition).not.toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.completeLongPressFocusTransition).not.toHaveBeenCalled();
      });

      it.each<{
        key: Key;
        handlerName: string;
      }>([
        { key: Key.Up, handlerName: 'onKeyPressUp' },
        { key: Key.Down, handlerName: 'onKeyPressDown' },
        { key: Key.Left, handlerName: 'onKeyPressLeft' },
        { key: Key.Right, handlerName: 'onKeyPressRight' },
        { key: Key.FastForward, handlerName: 'onKeyPressFastForward' },
        { key: Key.Rewind, handlerName: 'onKeyPressRewind' }
      ])('sets isInternalRefocusing to handler result for $handlerName', ({
        key,
        handlerName,
      }: {
        key: Key;
        handlerName: string;
      }) => {
        cv.interactions.reset();
        cv['isInternalRefocusing'] = false;

        const handlerSpy = vi
          .spyOn(cv, handlerName as any)
          .mockReturnValueOnce(true)
          .mockReturnValueOnce(false);

        cv.onInputEvent({ key, keyState: KeyState.Press, preventDefault: false } as any);
        expect(cv['isInternalRefocusing']).toBe(true);

        cv['isInternalRefocusing'] = false;
        cv.onInputEvent({ key, keyState: KeyState.Press, preventDefault: false } as any);
        expect(cv['isInternalRefocusing']).toBe(false);

        // Optionally, assert spy usage if desired in the future:
        // expect(handlerSpy).toHaveBeenCalledTimes(2);
      });

      it('clears isInternalRefocusing for Ok and Options', () => {
        // When starting from false, Ok should not set isInternalRefocusing
        cv['isInternalRefocusing'] = false;
        vi.spyOn(cv, 'onKeyPressOK').mockReturnValue(true);
        cv.onInputEvent({ key: Key.Ok, keyState: KeyState.Press, preventDefault: false } as any);
        expect(cv['isInternalRefocusing']).toBe(false);

        // When starting from true, Ok should clear isInternalRefocusing
        cv['isInternalRefocusing'] = true;
        cv.onInputEvent({ key: Key.Ok, keyState: KeyState.Press, preventDefault: false } as any);
        expect(cv['isInternalRefocusing']).toBe(false);

        // When starting from false, Options should not set isInternalRefocusing
        cv['isInternalRefocusing'] = false;
        vi.spyOn(cv, 'onKeyPressOptions').mockReturnValue(true);
        cv.onInputEvent({ key: Key.Options, keyState: KeyState.Press, preventDefault: false } as any);
        expect(cv['isInternalRefocusing']).toBe(false);

        // When starting from true, Options should clear isInternalRefocusing
        cv['isInternalRefocusing'] = true;
        cv.onInputEvent({ key: Key.Options, keyState: KeyState.Press, preventDefault: false } as any);
        expect(cv['isInternalRefocusing']).toBe(false);
      });

      it('sets event.preventDefault to isHandled at end', () => {
        const onKeyPressDownSpy = vi.spyOn(cv, 'onKeyPressDown').mockReturnValueOnce(true).mockReturnValueOnce(false);
        const handledEvent = { key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any;
        cv.onInputEvent(handledEvent);
        expect(handledEvent.preventDefault).toBe(true);

        cv.interactions.reset();
        cv.interactions.isInteracting = false;
        const unhandledEvent = { key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any;
        cv.onInputEvent(unhandledEvent);
        expect(unhandledEvent.preventDefault).toBe(false);
        expect(onKeyPressDownSpy).toHaveBeenCalledTimes(2);
      });

      it('resets interactions when directional key not handled, not replayed, and queue empty', () => {
        cv.interactions.nextActions = [];
        const resetSpy = vi.spyOn(cv.interactions, 'reset');
        vi.spyOn(cv, 'onKeyPressDown').mockReturnValue(false);
        cv.onInputEvent({ key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any);
        expect(resetSpy).toHaveBeenCalled();
      });

      it('does not reset interactions when directional key not handled but queue has pending actions', () => {
        cv.interactions.nextActions = [{ type: CollectionViewInteractionType.press, key: Key.Down }];
        const resetSpy = vi.spyOn(cv.interactions, 'reset');
        vi.spyOn(cv, 'onKeyPressDown').mockReturnValue(false);
        cv.onInputEvent({ key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any);
        expect(resetSpy).not.toHaveBeenCalled();
      });

      it('contains long press updates while the collection traversal is still animating', () => {
        cv['isAnimating'] = true;
        cv['activeLongPressDirectionKey'] = Key.Down;
        const onKeyPressDownSpy = vi.spyOn(cv, 'onKeyPressDown');
        const event = { key: Key.Down, keyState: KeyState.LongPressUpdate, preventDefault: false } as any;
        cv.onInputEvent(event);
        expect(event.preventDefault).toBe(true);
        expect(onKeyPressDownSpy).not.toHaveBeenCalled();
        onKeyPressDownSpy.mockRestore();
      });
    });

    describe('correctFocusedIndices', () => {
      it('moves focus to the next focusable row when the focused row is not focusable', () => {
        const r0 = makeRow(0, 0);
        r0.isFocusable = false;
        const r1 = makeRow(1, 450);
        r1.focusedIndex = 4;
        cv['rows'] = [r0, r1];
        cv['numberOfItems'] = 2;
        cv.focusedIndices = [0, 0];
        (cv as any).correctFocusedIndices();
        expect(cv.focusedIndices).toEqual([1, 4]);
      });

      it('moves focus backward when no focusable row exists after the current index', () => {
        const r0 = makeRow(0, 0);
        const r1 = makeRow(1, 450);
        r1.isFocusable = false;
        cv['rows'] = [r0, r1];
        cv['numberOfItems'] = 2;
        cv.focusedIndices = [1, 0];
        (cv as any).correctFocusedIndices();
        expect(cv.focusedIndices).toEqual([0, 0]);
      });

      it('does not change indices when the focused row is focusable', () => {
        const r0 = makeRow(0, 0);
        const r1 = makeRow(1, 450);
        cv['rows'] = [r0, r1];
        cv['numberOfItems'] = 2;
        cv.focusedIndices = [0, 2];
        (cv as any).correctFocusedIndices();
        expect(cv.focusedIndices).toEqual([0, 2]);
      });
    });

    it('onKeyPressRight should handle horizontal navigation within row', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = cv.onKeyPressRight(false, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 1, 0);
    });

    it('onKeyPressRight should handle long press', () => {
      vi.spyOn(cv['rows'][0].layout, 'getTargetItemIndexInHorizontalDirection').mockReturnValue(9); // Last item

      const result = cv.onKeyPressRight(true, false);

      expect(result).toBe(true);
    });

    it('onKeyPressLeft should handle horizontal navigation within row', () => {
      cv.focusedIndices = [0, 5]; // Start in middle
      vi.spyOn(cv['rows'][0].layout, 'getTargetItemIndexInHorizontalDirection').mockReturnValue(4);

      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = cv.onKeyPressLeft(false, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 4, 0);
    });

    it('onKeyPressDown should handle vertical navigation to next row', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = cv.onKeyPressDown(false, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(1, 0, 0, false);
    });

    it('onKeyPressDown should handle long press to last row', () => {
      const mockGetBoundaryIndices = vi.spyOn(cv as any, 'getVerticalBoundaryTargetIndices').mockReturnValue([1, 0]);
      const _mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = cv.onKeyPressDown(true, false);

      expect(mockGetBoundaryIndices).toHaveBeenCalledWith(1);
      expect(result).toBe(true);
    });

    it('onKeyPressDown long press targets the last focusable row when the final row is not focusable', () => {
      const rows = [
        makeRow(0, 0),
        makeRow(1, 200),
        makeRow(2, 400),
        makeRow(3, 650),
        makeRow(4, 850),
        makeRow(5, 950),
        makeRow(6, 1150)
      ];
      rows[6].isFocusable = false;
      cv['rows'] = rows;
      cv['numberOfItems'] = 7;
      cv.focusedIndices = [0, 0];

      cv['rows'].forEach((row: any, index: number) => {
        row.getBoundaryItemIndexWhenMovingVertically = vi.fn().mockReturnValue(index === 5 ? 11 : 0);
        row.layout = {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(index * 200),
          getVirtualRowIndex: vi.fn().mockReturnValue(0),
          getVirtualRowsCount: vi.fn().mockReturnValue(1),
          getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1)
        } as any;
      });

      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
        completeLongPressFocusTransition: vi.fn().mockReturnValue(false)
      } as any;

      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices').mockImplementation(() => { });

      const result = cv.onKeyPressDown(true, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(5, 11, 1, false);
    });

    it('onKeyPressUp should handle vertical navigation to previous row', () => {
      cv.focusedIndices = [1, 0]; // Start on second row

      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = cv.onKeyPressUp(false, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 0, 0, false);
    });

    describe('DSL key press handling', () => {
      beforeEach(() => {
        cv.focusedIndices = [0, 0];
        cv['hasCalledOnInteractionComplete'] = false; // Reset the guard flag
        cv.interactions.reset(); // Ensure interactions queue is empty to prevent replay recursion
        cv.interactions.isInteracting = false; // Ensure we're not in an interaction state
      });

      it.each<{
        direction: string;
        method: string;
        triggerType: DSLTriggerType;
      }>([
        { direction: 'Up', method: 'onKeyPressUp', triggerType: DSLTriggerType.UpKey },
        { direction: 'Down', method: 'onKeyPressDown', triggerType: DSLTriggerType.DownKey },
        { direction: 'Left', method: 'onKeyPressLeft', triggerType: DSLTriggerType.LeftKey },
        { direction: 'Right', method: 'onKeyPressRight', triggerType: DSLTriggerType.RightKey },
      ])('$method should call onInteractionComplete when DSL handles the key press', ({
        method,
        triggerType,
      }: {
        direction: string;
        method: string;
        triggerType: DSLTriggerType;
      }) => {
        // Mock onInputEvent to prevent replay recursion
        const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });
        const mockDispatchHsInputEvent = vi.spyOn(cv['eventDispatcher'], 'dispatchInputEvent').mockReturnValue(true);
        const mockOnInteractionComplete = vi.spyOn(cv as any, 'onInteractionComplete');
        const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

        const result = (cv as any)[method](false, false);

        expect(result).toBe(true);
        expect(mockDispatchHsInputEvent).toHaveBeenCalledWith(triggerType, 0, 0);
        expect(mockOnInteractionComplete).toHaveBeenCalledWith('DSL successfully handled key press');
        expect(mockStartAnimating).not.toHaveBeenCalled(); // Fallback navigation should not run
        mockOnHsInputEvent.mockRestore();
      });

      it.each<{
        direction: string;
        method: string;
        triggerType: DSLTriggerType;
        focusedIndices: [number, number];
        setup: () => void;
      }>([
        {
          direction: 'Up',
          method: 'onKeyPressUp',
          triggerType: DSLTriggerType.UpKey,
          focusedIndices: [1, 0],
          setup: () => {
            cv.focusedIndices = [1, 0]; // Start on second row
          },
        },
        {
          direction: 'Down',
          method: 'onKeyPressDown',
          triggerType: DSLTriggerType.DownKey,
          focusedIndices: [0, 0],
          setup: () => {
            // No special setup needed
          },
        },
        {
          direction: 'Left',
          method: 'onKeyPressLeft',
          triggerType: DSLTriggerType.LeftKey,
          focusedIndices: [0, 5],
          setup: () => {
            cv.focusedIndices = [0, 5]; // Start in middle
            vi.spyOn(cv['rows'][0].layout, 'getTargetItemIndexInHorizontalDirection').mockReturnValue(4);
          },
        },
        {
          direction: 'Right',
          method: 'onKeyPressRight',
          triggerType: DSLTriggerType.RightKey,
          focusedIndices: [0, 0],
          setup: () => {
            // No special setup needed
          },
        },
      ])('$method should not call onInteractionComplete when DSL does not handle the key press', ({
        method,
        triggerType,
        focusedIndices,
        setup,
      }: {
        direction: string;
        method: string;
        triggerType: DSLTriggerType;
        focusedIndices: [number, number];
        setup: () => void;
      }) => {
        setup();
        const mockDispatchHsInputEvent = vi.spyOn(cv['eventDispatcher'], 'dispatchInputEvent').mockReturnValue(false);
        const mockOnInteractionComplete = vi.spyOn(cv as any, 'onInteractionComplete');
        const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

        const result = (cv as any)[method](false, false);

        expect(result).toBe(true);
        expect(mockDispatchHsInputEvent).toHaveBeenCalledWith(triggerType, focusedIndices[0], focusedIndices[1]);
        expect(mockOnInteractionComplete).not.toHaveBeenCalledWith('DSL successfully handled key press');
        expect(mockStartAnimating).toHaveBeenCalled(); // Fallback navigation should run
      });

      it('handleKeyPressByDSL should return false when dispatchInputEvent returns false', () => {
        // Mock onInputEvent to prevent replay recursion
        const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });
        const mockDispatchHsInputEvent = vi.spyOn(cv['eventDispatcher'], 'dispatchInputEvent').mockReturnValue(false);
        const mockOnInteractionComplete = vi.spyOn(cv as any, 'onInteractionComplete');

        const result = (cv as any).handleKeyPressByDSL(DSLTriggerType.UpKey);

        expect(result).toBe(false);
        expect(mockDispatchHsInputEvent).toHaveBeenCalledWith(DSLTriggerType.UpKey, 0, 0);
        expect(mockOnInteractionComplete).not.toHaveBeenCalled();
        mockOnHsInputEvent.mockRestore();
      });
    });

    it('onKeyPressOK should select current item and dispatch event', () => {
      const mockDispatch = vi.spyOn(cv as any, 'dispatchItemSelectedEvent');
      const mockHandleCellSelection = vi.spyOn(cv as any, 'handleCellSelectionIfNeeded');

      const result = cv.onKeyPressOK(false);

      expect(result).toBe(true);
      expect(cv.selectedIndices).toEqual([0, 0]);
      expect(mockHandleCellSelection).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith(0, 0, false);
    });

    it('onKeyPressOK should dispatch long-press selection event', () => {
      const mockDispatch = vi.spyOn(cv as any, 'dispatchItemSelectedEvent');
      const mockHandleCellSelection = vi.spyOn(cv as any, 'handleCellSelectionIfNeeded');

      const result = cv.onKeyPressOK(true);

      expect(result).toBe(true);
      expect(cv.selectedIndices).toEqual([0, 0]);
      expect(mockHandleCellSelection).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith(0, 0, true);
    });

    it('onKeyPressFastForward should call animateToNextPageItemHorizontally', () => {
      const mockAnimateToPage = vi.spyOn(cv as any, 'animateToNextPageItemHorizontally');

      const result = cv.onKeyPressFastForward();

      expect(mockAnimateToPage).toHaveBeenCalledWith(1);
      expect(result).toBe(true);
    });

    it('onKeyPressRewind should call animateToNextPageItemHorizontally', () => {
      const mockAnimateToPage = vi.spyOn(cv as any, 'animateToNextPageItemHorizontally');

      const result = cv.onKeyPressRewind();

      expect(mockAnimateToPage).toHaveBeenCalledWith(-1);
      expect(result).toBe(true);
    });

    it('animateToNextPageItemHorizontally should handle page navigation', () => {
      cv['rows'][0].layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow = vi.fn().mockReturnValue(5);
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = (cv as any).animateToNextPageItemHorizontally(1);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 5, 1);
    });

    it('animateToNextPageItemHorizontally should return false for same index', () => {
      cv['rows'][0].layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow = vi.fn().mockReturnValue(0);

      const result = (cv as any).animateToNextPageItemHorizontally(1);

      expect(result).toBe(false);
    });

    it('handleVerticalKeyPress should delegate to row for intra-row movement', () => {
      cv['rows'][0].layout.getNextItemIndexWhenMovingVerticallyWithinRow = vi.fn().mockReturnValue(2);
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = (cv as any).handleVerticalKeyPress(1, false, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 2, 0, false);
    });

    it('handleHorizontalKeyPress should delegate to row layout', () => {
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices');

      const result = (cv as any).handleHorizontalKeyPress(1, false, false);

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(0, 1, 0);
    });
  });

  describe('focus management', () => {
    beforeEach(() => {
      cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
      cv['numberOfItems'] = 2;
      cv.focusedIndices = [0, 0];
      cv['virtualY'] = 0;
      cv['viewportHeight'] = 1080;

      // Set up data source for getFocusedDataSourceRow test
      cv['_dataSource'] = {
        getRow: vi.fn().mockImplementation((index: number) => {
          if (index === 0) return { id: 'row0', settings: { rowType: 'HorizontalRow' } };
          if (index === 1) return { id: 'row1', settings: { rowType: 'HorizontalRow' } };
          return undefined;
        })
      } as any;

      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        applyCellViewStatus: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        speakAudioGuideItemForCurrentFocus: vi.fn(),
      } as any;
    });

    describe('syncFocusIndicatorToFocusedItem (focus lifecycle)', () => {
      it('onFocus should sync focus indicator without recalculating item vertical position', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [1, 3];
        cv['virtualY'] = 100;
        const row = cv['rows'][1] as ReturnType<typeof makeRow>;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(750);

        cv.onFocus();

        expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 3);
        expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.speakAudioGuideItemForCurrentFocus).toHaveBeenCalledWith(true);
        expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(true);
      });

      it('onFocus should skip when internal refocusing', () => {
        cv['isInternalRefocusing'] = true;

        cv.onFocus();

        expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).not.toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.speakAudioGuideItemForCurrentFocus).not.toHaveBeenCalled();
      });

      it('onBlur should sync focus indicator without recalculating item vertical position', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [1, 2];
        cv['virtualY'] = 50;
        const row = cv['rows'][1] as ReturnType<typeof makeRow>;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(500);

        cv.onBlur();

        expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 2);
        expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(false);
      });

      it('setFocusToRow should sync focus indicator to the row focused item', () => {
        const targetRow = cv['rows'][1] as ReturnType<typeof makeRow>;
        targetRow.focusedIndex = 4;
        targetRow.isHidden = false;
        cv['virtualY'] = 200;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        targetRow.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(900);

        cv.setFocusToRow(targetRow);

        expect(cv.focusedIndices).toEqual([1, 4]);
        expect(targetRow.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 4);
        expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(true);
      });

      it('setFocusToRow should clamp out-of-range row.focusedIndex before syncing', () => {
        const targetRow = cv['rows'][1] as ReturnType<typeof makeRow>;
        targetRow.focusedIndex = 25;
        targetRow.layout.numberOfItems = 10;
        cv['virtualY'] = 0;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        targetRow.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(1350);

        cv.setFocusToRow(targetRow);

        expect(cv.focusedIndices).toEqual([1, 25]);
        expect(targetRow.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 9);
      });

      it('onFocus should clamp out-of-range item index before syncing focus indicator', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [1, 99];
        cv['virtualY'] = 0;
        const row = cv['rows'][1] as ReturnType<typeof makeRow>;
        row.layout.numberOfItems = 10;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(1350);

        cv.onFocus();

        expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 9);
      });

      it('onBlur should clamp negative item index before syncing focus indicator', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [0, -3];
        cv['virtualY'] = 25;
        const row = cv['rows'][0] as ReturnType<typeof makeRow>;
        row.layout.numberOfItems = 8;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(100);

        cv.onBlur();

        expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(0, 0);
      });

      it('onBlur should clamp out-of-range row index and sync to the last row', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [99, 0];
        cv['virtualY'] = 0;
        const row = cv['rows'][1] as ReturnType<typeof makeRow>;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(450);

        cv.onBlur();

        expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(1, 0);
        expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(false);
      });

      it('onBlur should clamp negative row index and sync to the first row', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [-1, 2];
        cv['virtualY'] = 50;
        const row = cv['rows'][0] as ReturnType<typeof makeRow>;
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');
        row.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(300);

        cv.onBlur();

        expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
        expect(getFocusInfoSpy).toHaveBeenCalledWith(0, 2);
        expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
      });

      it('onFocus should not sync focus indicator when row lookup misses (negative row index)', () => {
        cv['isInternalRefocusing'] = false;
        cv.focusedIndices = [-1, 0];
        const getFocusInfoSpy = vi.spyOn(cv, 'getFocusInfo');

        cv.onFocus();

        expect(getFocusInfoSpy).not.toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).not.toHaveBeenCalled();
        expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(true);
      });

      it('onBlur should clear isInternalRefocusing and skip blur when flag was set', () => {
        cv['isInternalRefocusing'] = true;
        const setAndRenderFocusInfoSpy = cv.collectionViewFocusManager.setAndRenderFocusInfo as ReturnType<typeof vi.fn>;
        const applyFocusToRowSpy = cv.collectionViewFocusManager.applyFocusToRow as ReturnType<typeof vi.fn>;
        setAndRenderFocusInfoSpy.mockClear();
        applyFocusToRowSpy.mockClear();
        cv.onBlur();
        expect(cv['isInternalRefocusing']).toBe(false);
        expect(setAndRenderFocusInfoSpy).not.toHaveBeenCalled();
        expect(applyFocusToRowSpy).not.toHaveBeenCalled();
      });
    });

    describe('focus information retrieval', () => {
      it('getFocusInfo should return focus info for valid indices', () => {
        const focusInfo = cv.getFocusInfo(0, 1);

        expect(focusInfo).toBeDefined();
        expect(focusInfo?.rowIndex).toBe(0);
        expect(focusInfo?.itemIndex).toBe(1);
      });

      it('getFocusInfo should return undefined for invalid row', () => {
        const focusInfo = cv.getFocusInfo(10, 0);

        expect(focusInfo).toBeUndefined();
      });

      describe('isRowFocusable', () => {
        it('should return false for out-of-range row index', () => {
          cv['rows'] = [makeRow(0, 0)];
          cv['numberOfItems'] = 1;

          expect(cv.isRowFocusable(5)).toBe(false);
        });

        it('should return false when row is hidden', () => {
          const row = makeRow(0, 0);
          row.isHidden = true;
          cv['rows'] = [row];
          cv['numberOfItems'] = 1;

          expect(cv.isRowFocusable(0)).toBe(false);
        });

        it('should return false when row is not focusable', () => {
          const row = makeRow(0, 0);
          row.isFocusable = false;
          cv['rows'] = [row];
          cv['numberOfItems'] = 1;

          expect(cv.isRowFocusable(0)).toBe(false);
        });

        it('should return true for CustomViewRow', () => {
          const customRow = makeRow(0, 0);
          (customRow.content as any).settings = { ...(customRow.content as any).settings, rowType: 'CustomViewRow' };
          delete (customRow.content as any).items;
          cv['rows'] = [customRow];
          cv['numberOfItems'] = 1;

          expect(cv.isRowFocusable(0)).toBe(true);
        });

        it('should return true when row has content items', () => {
          cv['rows'] = [makeRow(0, 0)];
          cv['numberOfItems'] = 1;

          expect(cv.isRowFocusable(0)).toBe(true);
        });

        it('should return false when row has no items and is not CustomViewRow', () => {
          const row = makeRow(0, 0);
          (row.content as any).items = [];
          cv['rows'] = [row];
          cv['numberOfItems'] = 1;

          expect(cv.isRowFocusable(0)).toBe(false);
        });
      });

      describe('getFirstFocusableRowIndex', () => {
        it('should return -1 when numberOfItems is 0', () => {
          cv['numberOfItems'] = 0;
          cv['rows'] = [makeRow(0, 0)];

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(-1);
        });

        it('should return -1 when numberOfItems is negative', () => {
          cv['numberOfItems'] = -1;
          cv['rows'] = [makeRow(0, 0)];

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(-1);
        });

        it('should return -1 when all rows are hidden', () => {
          const row0 = makeRow(0, 0);
          const row1 = makeRow(1, 450);
          row0.isHidden = true;
          row1.isHidden = true;
          cv['rows'] = [row0, row1];
          cv['numberOfItems'] = 2;

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(-1);
        });

        it('should return index of first visible row with content items', () => {
          cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
          cv['numberOfItems'] = 2;

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(0);
        });

        it('should skip first visible row without items and return next row with items', () => {
          const emptyRow = makeRow(0, 0);
          // Simulate a row that is visible but has no content items
          (emptyRow.content as any).items = [];
          const rowWithItems = makeRow(1, 450);
          cv['rows'] = [emptyRow, rowWithItems];
          cv['numberOfItems'] = 2;
          const result = cv.getFirstFocusableRowIndex();
          expect(result).toBe(1);
        });

        it('should skip hidden rows and return first visible focusable row', () => {
          const row0 = makeRow(0, 0);
          const row1 = makeRow(1, 450);
          const row2 = makeRow(2, 900);
          row0.isHidden = true;
          row1.isHidden = false;
          row2.isHidden = false;
          cv['rows'] = [row0, row1, row2];
          cv['numberOfItems'] = 3;

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(1);
        });

        it('should return index of CustomViewRow when present', () => {
          const customRow = makeRow(0, 0);
          (customRow.content as any).settings = { ...(customRow.content as any).settings, rowType: 'CustomViewRow' };
          delete (customRow.content as any).items;
          const regularRow = makeRow(1, 450);
          cv['rows'] = [customRow, regularRow];
          cv['numberOfItems'] = 2;

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(0);
        });

        it('should return -1 when rows have no content items and none are CustomViewRow', () => {
          const row0 = makeRow(0, 0);
          const row1 = makeRow(1, 450);
          delete (row0.content as any).items;
          delete (row1.content as any).items;
          (row0.content as any).settings = { ...(row0.content as any).settings, rowType: 'GridRow' };
          (row1.content as any).settings = { ...(row1.content as any).settings, rowType: 'HorizontalRow' };
          cv['rows'] = [row0, row1];
          cv['numberOfItems'] = 2;

          const result = cv.getFirstFocusableRowIndex();

          expect(result).toBe(-1);
        });
      });

      describe('findFirstFocusableRowFrom', () => {
        it('should return -1 when rows array is empty', () => {
          cv['rows'] = [];

          const result = cv.findFirstFocusableRowFrom(0);

          expect(result).toBe(-1);
        });

        it('should return first focusable row index when starting from 0', () => {
          cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];

          const result = cv.findFirstFocusableRowFrom(0);

          expect(result).toBe(0);
        });

        it('should search forward from startIndex then return that row when focusable', () => {
          cv['rows'] = [makeRow(0, 0), makeRow(1, 450), makeRow(2, 900)];

          const result = cv.findFirstFocusableRowFrom(1);

          expect(result).toBe(1);
        });

        it('should search backward when no focusable row from startIndex to end', () => {
          const row0 = makeRow(0, 0);
          const row1 = makeRow(1, 450);
          const row2 = makeRow(2, 900);
          row1.isHidden = true;
          row2.isHidden = true;
          cv['rows'] = [row0, row1, row2];

          const result = cv.findFirstFocusableRowFrom(1);

          expect(result).toBe(0);
        });

        it('should return -1 when no row is focusable', () => {
          const row0 = makeRow(0, 0);
          const row1 = makeRow(1, 450);
          delete (row0.content as any).items;
          delete (row1.content as any).items;
          (row0.content as any).settings = { ...(row0.content as any).settings, rowType: 'GridRow' };
          (row1.content as any).settings = { ...(row1.content as any).settings, rowType: 'HorizontalRow' };
          cv['rows'] = [row0, row1];

          const result = cv.findFirstFocusableRowFrom(0);

          expect(result).toBe(-1);
        });

        it('should skip hidden rows when searching forward and backward', () => {
          const row0 = makeRow(0, 0);
          const row1 = makeRow(1, 450);
          const row2 = makeRow(2, 900);
          row0.isHidden = true;
          row1.isHidden = false;
          row2.isHidden = false;
          cv['rows'] = [row0, row1, row2];

          expect(cv.findFirstFocusableRowFrom(0)).toBe(1);
          expect(cv.findFirstFocusableRowFrom(2)).toBe(2);
        });

        it('should return CustomViewRow index when present in search range', () => {
          const customRow = makeRow(0, 0);
          (customRow.content as any).settings = { ...(customRow.content as any).settings, rowType: 'CustomViewRow' };
          delete (customRow.content as any).items;
          const regularRow = makeRow(1, 450);
          cv['rows'] = [customRow, regularRow];

          const result = cv.findFirstFocusableRowFrom(0);

          expect(result).toBe(0);
        });

        it('should clamp negative startIndex to 0', () => {
          cv['rows'] = [makeRow(0, 0), makeRow(1, 450), makeRow(2, 900)];
          const result = cv.findFirstFocusableRowFrom(-5);
          expect(result).toBe(0);
        });

        it('should clamp startIndex greater than last index to last row', () => {
          cv['rows'] = [makeRow(0, 0), makeRow(1, 450), makeRow(2, 900)];
          const result = cv.findFirstFocusableRowFrom(10);
          expect(result).toBe(2);
        });

        it('should match getFirstFocusableRowIndex when startIndex is 0', () => {
          cv['rows'] = [makeRow(0, 0), makeRow(1, 450), makeRow(2, 900)];
          cv['numberOfItems'] = 3;
          expect(cv.findFirstFocusableRowFrom(0)).toBe(cv.getFirstFocusableRowIndex());
        });
      });

      it('getFocusedDataSourceRow should return current focused row data', () => {
        const row = cv.getFocusedDataSourceRow();

        expect(row).toBeDefined();
        expect(row?.id).toBe('row0');
      });

      it('getFocusedRow should return current focused row instance', () => {
        const row = cv.getFocusedRow();

        expect(row).toBeDefined();
        expect(row?.index).toBe(0);
      });

      it('getFocusedCellXPosition should return stored X position', () => {
        // Initially should be 0
        expect(cv.getFocusedCellXPosition()).toBe(0);

        // Ensure rows are properly set up with layout methods
        cv['rows'][0].layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);

        // Set focusedIndices to a different position first to ensure jumpToRow actually executes
        cv.focusedIndices = [1, 0];

        // After jumpToRow, it should be updated
        cv.jumpToRow(0, 0);
        expect(cv.getFocusedCellXPosition()).toBe(150);
      });

      it('updateFocusedCellXPosition should update X position based on current focus', () => {
        cv.focusedIndices = [0, 0];
        cv.updateFocusedCellXPosition();

        expect(cv.getFocusedCellXPosition()).toBe(150);
      });

      it('updateFocusedCellXPosition should handle missing focusInfo gracefully', () => {
        cv.focusedIndices = [999, 0]; // Invalid row index
        cv.updateFocusedCellXPosition();

        // Should not crash, X position should remain unchanged or be 0
        expect(cv.getFocusedCellXPosition()).toBeDefined();
      });

      it('getHosannaViewForFocusedRow should return focus target', () => {
        const view = cv.getHosannaViewForFocusedRow();

        expect(view).toBeUndefined(); // Mock doesn't have focus target
      });
    });

    describe('child containment', () => {
      it('containsChild should return true for descendants', () => {
        const mockChild = {
          isDescendantOf: vi.fn().mockReturnValue(true)
        } as any;

        const result = cv.containsChild(mockChild);

        expect(result).toBe(true);
      });

      it('containsChild should return false for non-descendants', () => {
        const mockChild = {
          isDescendantOf: vi.fn().mockReturnValue(false)
        } as any;

        const result = cv.containsChild(mockChild);

        expect(result).toBe(false);
      });
    });
  });

  // Animation & Timing block ends here
});

// State & Lifecycle Management
describe('CollectionView State & Lifecycle', () => {
  let cv: CollectionViewView;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        timerService: {
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn()
        },
        nodePool: {
          get: vi.fn().mockReturnValue({
            id: 'mock-renderer',
            appendChild: vi.fn(),
            clippingRect: [0, 0, 1920, 1080],
            mount: vi.fn(),
            update: vi.fn(),
            div: undefined
          }),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        },
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false)
        }
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'collectionViewDSLManager') {
            return {
              onItemSelected: vi.fn(),
              onItemLongPressSelected: vi.fn(),
              onOptionsKeyPressed: vi.fn(),
              onItemFocused: vi.fn(),
              onItemBlurred: vi.fn(),
              onInputEvent: vi.fn().mockReturnValue(false)
            };
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
    // Set up minimal rows for state change tests
    cv['rows'] = [makeRow(0, 0)];
    cv['numberOfItems'] = 1;
  });

  describe('applyStateChanges', () => {
    it('reanchors existing focus after resized viewport bounds are committed', () => {
      cv['isRendered'] = true;
      cv.focusedIndices = [0, 2];
      const row = cv['rows'][0];
      row.getFocusInfo = (itemIndex: number) => ({
        rowIndex: 0,
        itemIndex,
        size: [100, 80],
        imageUri: '',
        color: '#fff',
        feedbackOffsets: [0, 0, 0, 0],
        targetTranslation: [cv.viewportWidth - 100, cv.viewportHeight - 80],
      });
      const poster = cv.collectionViewFocusManager.focusIndicatorPoster;

      cv.setState({ viewportWidth: 540, viewportHeight: 768 });
      cv.applyStateChanges();

      expect(poster.translation).toEqual([440, 688]);
      expect([poster.width, poster.height]).toEqual([100, 80]);
      expect(cv.focusedIndices).toEqual([0, 2]);

      cv.setState({ viewportWidth: 1440 });
      cv.applyStateChanges();
      expect(poster.translation).toEqual([1340, 688]);

      cv.setState({ viewportHeight: 600 });
      cv.applyStateChanges();
      expect(poster.translation).toEqual([1340, 520]);
      expect(cv.focusedIndices).toEqual([0, 2]);
    });

    it('should call setDataSource when dataSource changes', () => {
      const mockSetDataSource = vi.spyOn(cv as any, 'setDataSource');
      const newDataSource = { id: 'test', getRows: vi.fn().mockReturnValue([]), onDataSourceChanged: vi.fn(), setCollectionView: vi.fn() } as any;

      cv.setState({ dataSource: newDataSource });
      cv.applyStateChanges();

      expect(mockSetDataSource).toHaveBeenCalledWith(newDataSource);
    });

    it('should call handleRowSpacingChange when rowSpacing changes', () => {
      const mockHandleSpacing = vi.spyOn(cv as any, 'handleRowSpacingChange');

      cv.applyStateChanges({ rowSpacing: 50 });

      expect(mockHandleSpacing).toHaveBeenCalled();
    });

    it('should call handleFocusIndicatorAppearanceChange when focusIndicatorAppearance changes', () => {
      const mockHandleAppearance = vi.spyOn(cv as any, 'handleFocusIndicatorAppearanceChange');

      cv.applyStateChanges({ focusIndicatorAppearance: 'OnTop' as any });

      expect(mockHandleAppearance).toHaveBeenCalled();
    });

    it('propagates reading direction to inherited rows while preserving row overrides', () => {
      const inheritedRow = makeRow(0, 0);
      inheritedRow.updateConfiguration = vi.fn((data: any) => Object.assign(inheritedRow, data));
      inheritedRow.layout.refreshHorizontalReadingDirection = vi.fn();
      inheritedRow.canHandleHorizontalPointerScroll = vi.fn().mockReturnValue(false);
      const overriddenRow = makeRow(1, 400);
      overriddenRow.content.settings.readingDirection = CollectionViewReadingDirection.LeftToRight;
      overriddenRow.updateConfiguration = vi.fn();
      overriddenRow.canHandleHorizontalPointerScroll = vi.fn().mockReturnValue(false);
      cv['rows'] = [inheritedRow, overriddenRow];
      vi.spyOn(cv, 'updateFocusedCellXPosition').mockImplementation(() => undefined);

      cv.setState({ readingDirection: CollectionViewReadingDirection.RightToLeft });
      cv.applyStateChanges();

      expect(inheritedRow.updateConfiguration).toHaveBeenCalledWith({
        readingDirection: CollectionViewReadingDirection.RightToLeft,
      });
      expect(inheritedRow.readingDirection).toBe(CollectionViewReadingDirection.RightToLeft);
      expect(inheritedRow.layout.refreshHorizontalReadingDirection).toHaveBeenCalledWith(
        CollectionViewReadingDirection.RightToLeft,
      );
      expect(overriddenRow.updateConfiguration).not.toHaveBeenCalled();
    });

    it('applies readingDirection before setDataSource when both arrive in the same state batch', () => {
      let observedDirection: CollectionViewReadingDirection | undefined;
      const setDataSourceSpy = vi.spyOn(cv, 'setDataSource').mockImplementation(() => {
        observedDirection = cv.readingDirection;
      });
      const handleReadingDirectionSpy = vi.spyOn(cv as any, 'handleReadingDirectionChange');

      cv.setState({
        dataSource: { id: 'ds-rtl', getRows: () => [] } as any,
        readingDirection: CollectionViewReadingDirection.RightToLeft,
      });
      cv.applyStateChanges();

      expect(setDataSourceSpy).toHaveBeenCalledOnce();
      expect(observedDirection).toBe(CollectionViewReadingDirection.RightToLeft);
      expect(handleReadingDirectionSpy).not.toHaveBeenCalled();
    });

    it('re-renders visible rows and resyncs focus indicator when readingDirection changes after render', () => {
      cv['pendingState'] = {};
      const gridRow = makeRow(0, 0);
      gridRow.updateConfiguration = vi.fn((data: any) => Object.assign(gridRow, data));
      gridRow.layout.refreshHorizontalReadingDirection = vi.fn();
      gridRow.canHandleHorizontalPointerScroll = vi.fn().mockReturnValue(false);
      cv['rows'] = [gridRow];
      cv['isRendered'] = true;
      const renderVisibleRowsSpy = vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => undefined);
      const syncFocusSpy = vi.spyOn(cv as any, 'syncFocusIndicatorToFocusedItem').mockImplementation(() => undefined);
      vi.spyOn(cv, 'updateFocusedCellXPosition').mockImplementation(() => undefined);

      cv.setState({ readingDirection: CollectionViewReadingDirection.RightToLeft });
      cv.applyStateChanges();

      expect(renderVisibleRowsSpy).toHaveBeenCalledOnce();
      expect(syncFocusSpy).toHaveBeenCalledOnce();
    });
  });

  describe('row spacing changes', () => {
    it('handleRowSpacingChange should invalidate layout', () => {
      cv['isAnimating'] = true; // Should be reset
      const mockInvalidate = vi.spyOn(cv as any, 'invalidateRowLayout');
      const mockGoToRow = vi.spyOn(cv, 'jumpToRow');

      (cv as any).handleRowSpacingChange();

      expect(cv['isAnimating']).toBe(false);
      expect(mockInvalidate).toHaveBeenCalled();
      expect(mockGoToRow).toHaveBeenCalledWith(0, 0, true);
    });
  });

  describe('focus indicator changes', () => {
    it('handleFocusIndicatorAppearanceChange should call addFocusIndicatorRenderer', () => {
      const mockAddRenderer = vi.spyOn(cv as any, 'addFocusIndicatorRenderer');

      (cv as any).handleFocusIndicatorAppearanceChange();

      expect(mockAddRenderer).toHaveBeenCalled();
    });
  });
  describe('lifecycle management', () => {
    it('onMount should register with timer service and add focus indicator', () => {
      const mockAddFocusIndicator = vi.spyOn(cv as any, 'addFocusIndicatorRenderer');

      cv.onMount({} as any);

      expect((cv as any).timerService.registerTickable).toHaveBeenCalledWith(cv, cv.id);
      expect(mockAddFocusIndicator).toHaveBeenCalled();
    });

    it('onMount should preserve its declarative child index', () => {
      const parent = { insertSubView: vi.fn() } as any;
      const attachRenderer = vi
        .spyOn(cv, 'addRendererToParentViewRenderer')
        .mockImplementation(() => undefined);

      cv.onMount(parent, 4);

      expect(parent.insertSubView).toHaveBeenCalledWith(cv, 4);
      expect(attachRenderer.mock.calls[0]?.[1]).toBe(4);
    });

    it('onUnmount should unregister from timer service', () => {
      cv.onUnmount();

      expect((cv as any).timerService.unregisterTickable).toHaveBeenCalledWith(cv, cv.id);
    });

    it('createRenderer should create renderer and container', () => {
      const renderer = (cv as any).createRenderer();

      expect(renderer).toBeDefined();
      expect(cv.container).toBeDefined();
    });
  });

  describe('focus indicator management', () => {
    beforeEach(() => {
      cv.collectionViewFocusManager = {
        focusIndicatorPoster: { visible: true }
      } as any;
    });

    it.each<{
      appearance: string;
      method: 'appendChild' | 'insertChild';
      insertAt?: number;
      visible: boolean;
    }>([
      { appearance: 'onTop', method: 'appendChild', visible: true },
      { appearance: 'behind', method: 'insertChild', insertAt: 0, visible: true },
      { appearance: 'none', method: 'insertChild', insertAt: 0, visible: false },
    ])('addFocusIndicatorRenderer should handle %s appearance', ({
      appearance,
      method,
      insertAt,
      visible,
    }: {
      appearance: string;
      method: 'appendChild' | 'insertChild';
      insertAt?: number;
      visible: boolean;
    }) => {
      cv.focusIndicatorAppearance = appearance as any;
      (cv as any).renderer = {
        appendChild: vi.fn(),
        insertChild: vi.fn(),
        mount: vi.fn(),
        div: undefined
      };

      (cv as any).addFocusIndicatorRenderer();

      const poster = cv.collectionViewFocusManager.focusIndicatorPoster;
      if (insertAt !== undefined) {
        expect((cv as any).renderer[method]).toHaveBeenCalledWith(poster, insertAt);
      } else {
        expect((cv as any).renderer[method]).toHaveBeenCalledWith(poster);
      }
      expect(poster.visible).toBe(visible);
    });

    it('should handle long press scrolling from beginning to end with CollectionViewStickyRowsRig structure', () => {
      // Setup rows structure similar to CollectionViewStickyRowsRig.ts
      // 0: Custom/Hero row, 1: Horizontal(floating), 2: Grid(11 items), 3: Horizontal,
      // 4: List(3 items), 5: Horizontal, 6: Grid(12 items)
      cv['rows'] = [
        makeRow(0, 0),      // Row 0: Custom row at Y=0
        makeRow(1, 200),    // Row 1: Horizontal at Y=200
        makeRow(2, 400),          // Row 2: Grid at Y=400
        makeRow(3, 650),    // Row 3: Horizontal at Y=650
        makeRow(4, 850),          // Row 4: List at Y=850
        makeRow(5, 950),    // Row 5: Horizontal at Y=950
        makeRow(6, 1150)          // Row 6: Grid at Y=1150 (last row)
      ];
      cv['numberOfItems'] = 7;
      cv.focusedIndices = [0, 0];

      // Mock layouts for different row types - simplified for long press test
      cv['rows'].forEach((row, index) => {
        row.getBoundaryItemIndexWhenMovingVertically = vi.fn().mockReturnValue(index === 6 ? 11 : 0);
        row.layout = {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(index * 200),
          getVirtualRowIndex: vi.fn().mockReturnValue(0),
          getVirtualRowsCount: vi.fn().mockReturnValue(1),
          getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1)
        } as any;
      });

      // Mock focus manager
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn()
      } as any;

      // Mock startAnimatingBetweenIndices to prevent actual animation execution
      const mockStartAnimating = vi.spyOn(cv as any, 'startAnimatingBetweenIndices').mockImplementation(() => {
        // Prevent actual animation
      });

      // Test long press Down from beginning (row 0, item 0)
      const result = cv.onKeyPressDown(true, false); // isLongPress = true

      expect(result).toBe(true);
      expect(mockStartAnimating).toHaveBeenCalledWith(6, 11, 1, false); // Last row (6), last item (11), fast speed (1), isLongPressEnd false

      // Long press should navigate to the last row and appropriate item
      // For long press, it uses getVerticalBoundaryTargetIndices which goes to last row
      // and getBoundaryItemIndexWhenMovingVertically for the target row
      // For the last row (GridRow), it should be item 11 (last of 12 items, 0-indexed)
    });
  });

  describe('sticky row rendering and event position', () => {
    beforeEach(() => {
      cv['rows'] = [
        makeRow(0, 0, false),      // Regular row
        makeRow(1, 450, true)       // Sticky row with screenYPosition = 1969
      ];
      cv['numberOfItems'] = 2;
      cv.focusedIndices = [1, 0];  // Focus on sticky row
      cv['virtualY'] = 0;
      cv['requestedDirectionToMove'] = Direction.Horizontal;
      cv['isAnimating'] = true;
      cv['targetIndices'] = [1, 1];
      cv['startIndices'] = [1, 0];
      cv['lastRowKeyPress'] = 'Right' as any;

      // Mock render event pool
      cv['cachedRenderEvents'] = [];
      cv['getRenderEvent'] = vi.fn().mockReturnValue({
        delta: 0,
        position: 0,
        virtualX: undefined,
        isForced: false,
        source: undefined,
        reason: undefined
      });
      cv['releaseRenderEvent'] = vi.fn();

      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn()
      } as any;
    });

    it('renderCurrentRow should calculate position correctly for sticky rows', () => {
      const stickyRow = cv['rows'][1];
      stickyRow.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(450);
      stickyRow.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(450);
      stickyRow.screenYPosition = 1969;

      const mockRenderEvent = {
        delta: 16,
        position: 0,
        virtualX: undefined,
        isForced: false,
        source: 'Right',
        reason: undefined
      };
      cv['getRenderEvent'] = vi.fn().mockReturnValue(mockRenderEvent);

      (cv as any).renderCurrentRow(16);

      const expectedPosition = stickyRow.screenYPosition;
      expect(mockRenderEvent.position).toBe(expectedPosition);
      expect(stickyRow.render).toHaveBeenCalledWith(mockRenderEvent);
    });

    it('renderCurrentRow should calculate position correctly for regular rows', () => {
      cv.focusedIndices = [0, 0];
      const regularRow = cv['rows'][0];
      regularRow.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
      regularRow.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(0);
      regularRow.screenYPosition = 0;

      const mockRenderEvent = {
        delta: 16,
        position: 0,
        virtualX: undefined,
        isForced: false,
        source: 'Right',
        reason: undefined
      };
      cv['getRenderEvent'] = vi.fn().mockReturnValue(mockRenderEvent);

      (cv as any).renderCurrentRow(16);

      const expectedPosition = 0 - cv['virtualY'];
      expect(mockRenderEvent.position).toBe(expectedPosition);
      expect(regularRow.render).toHaveBeenCalledWith(mockRenderEvent);
    });

    it('renderVisibleRows should skip sticky rows', () => {
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 1;
      cv['virtualY'] = 0;

      const mockRenderEvent = {
        delta: 0,
        position: 0,
        virtualX: undefined,
        isForced: true,
        source: undefined,
        reason: undefined
      };
      cv['getRenderEvent'] = vi.fn().mockReturnValue(mockRenderEvent);

      (cv as any).renderVisibleRows(RenderEventReason.VerticalScroll);

      // Regular row should be rendered
      expect(cv['rows'][0].render).toHaveBeenCalled();
      // Sticky row should NOT be rendered (skipped)
      expect(cv['rows'][1].render).not.toHaveBeenCalled();
    });

    it('should handle horizontal scrolling in sticky rows without position mutation', () => {
      const stickyRow = cv['rows'][1];
      stickyRow.isAnimating = true;
      stickyRow.lastRenderedY = 48;
      stickyRow.layout.virtualPosition = 100;
      stickyRow.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(450);
      stickyRow.layout.getVerticalPositionForItemIndex = vi.fn().mockReturnValue(450);
      stickyRow.screenYPosition = 1969;

      // Simulate the scenario where event.position starts at 48
      const originalEvent = {
        position: 48,
        virtualX: 100,
        delta: 16,
        isForced: false,
        source: 'Right',
        reason: undefined
      };

      // Mock the row's render method to capture the event
      let capturedEvent: any;
      stickyRow.render = vi.fn((event) => {
        capturedEvent = event;
      });

      // Mock getRenderEvent to return a new event (simulating event pool)
      cv['getRenderEvent'] = vi.fn().mockReturnValue({
        delta: 16,
        position: 0,
        virtualX: undefined,
        isForced: false,
        source: 'Right',
        reason: undefined
      });

      // Call renderCurrentRow which should set position correctly
      (cv as any).renderCurrentRow(16);

      // Verify that renderCurrentRow sets position correctly for sticky row
      const renderEvent = capturedEvent;
      const expectedPosition = stickyRow.screenYPosition;
      expect(renderEvent.position).toBe(expectedPosition);
      expect(stickyRow.render).toHaveBeenCalled();
    });
  });

  describe('sticky release when scrolling up', () => {
    let cv: CollectionViewView;

    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);
      cv['container'] = { clippingRect: [0, 0, 1920, 1080] } as any;
    });

    it('determineNextItemIndices clears all sticky rows when the row just left has no distinct root header', () => {
      const headerA = makeRow(0, 0) as any;
      headerA.sectionHeader = true;
      headerA.isSticky = true;
      const headerB = makeRow(2, 800) as any;
      headerB.sectionHeader = true;
      headerB.isSticky = true;
      cv['rows'] = [headerA, makeRow(1, 400), headerB, makeRow(3, 1200)];
      cv['numberOfItems'] = 4;
      cv['stickyRows'] = [headerA, headerB];
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 3;
      // Currently landed on the sticky headerB at row 2; the next segment moves up to content row 1.
      // The row we just left (pre-recompute index 2) is sticky and its section resolves to no distinct
      // root header, so the whole sticky stack is cleared (not just the row left).
      cv['nextItemIndices'] = [2, 0];
      cv['direction'] = -1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['isLongPress'] = true;
      cv['focusedIndices'] = [2, 0];
      vi.spyOn(cv as any, 'getNextItemIndicesWhenMovingVertically').mockReturnValue([1, 0]);
      (cv as any).determineNextItemIndices();
      expect(cv['stickyRows']).toEqual([]);
      expect(headerB.isSticky).toBe(false);
      // All sticky headers are released, including ones above the row we just left.
      expect(headerA.isSticky).toBe(false);
    });

    it('determineNextItemIndices does not release the post-recompute destination sticky row', () => {
      const content = makeRow(1, 400) as any;
      const header = makeRow(0, 0) as any;
      header.sectionHeader = true;
      header.isSticky = true;
      cv['rows'] = [header, content];
      cv['numberOfItems'] = 2;
      cv['stickyRows'] = [header];
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 1;
      // Currently on non-sticky content row 1; moving up recomputes onto sticky header row 0.
      // Only the row we just left (row 1, not sticky) is considered, so the destination header stays sticky.
      cv['nextItemIndices'] = [1, 0];
      cv['direction'] = -1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['isLongPress'] = true;
      cv['focusedIndices'] = [1, 0];
      vi.spyOn(cv as any, 'getNextItemIndicesWhenMovingVertically').mockReturnValue([0, 0]);
      (cv as any).determineNextItemIndices();
      expect(cv['stickyRows']).toContain(header);
      expect(header.isSticky).toBe(true);
    });

    it('determineNextItemIndices keeps the left sticky row when its section has a root header (nested selector)', () => {
      // Main header (section "extras") with a secondary tab-group selector whose section ("secondary")
      // resolves to a root header ("extras"). findRootHeaderForSection returns a header for the left
      // row's section, so the selector must NOT be released.
      const mainHeader = makeRow(0, 0) as any;
      mainHeader.sectionHeader = true;
      mainHeader.sectionName = 'extras';
      mainHeader.tabGroupSelector = true;
      mainHeader.isSticky = true;
      const seasons = makeRow(1, 200) as any;
      seasons.sectionHeader = true;
      seasons.parentSectionName = 'extras';
      seasons.sectionName = 'secondary';
      seasons.tabGroupSelector = true;
      seasons.isSticky = true;
      const episodes = makeRow(2, 400) as any;
      episodes.parentSectionName = 'secondary';
      cv['rows'] = [mainHeader, seasons, episodes];
      cv['numberOfItems'] = 3;
      cv['stickyRows'] = [mainHeader, seasons];
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 2;
      // Moving up off the seasons selector (row 1) onto the main header (row 0).
      cv['nextItemIndices'] = [1, 0];
      cv['direction'] = -1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['isLongPress'] = true;
      cv['focusedIndices'] = [1, 0];
      vi.spyOn(cv as any, 'getNextItemIndicesWhenMovingVertically').mockReturnValue([0, 0]);
      (cv as any).determineNextItemIndices();
      expect(cv['stickyRows']).toContain(seasons);
      expect(seasons.isSticky).toBe(true);
    });

    it('determineNextItemIndices releases a sticky section header that is its own section root header', () => {
      // A section header (no parent section) sits at row 1. findRootHeaderForSection resolves to the
      // header itself, so moving up off it toward the list start releases the sticky stack — the root
      // header for the left row's section IS that row, so there is no enclosing section to stay pinned for.
      const top = makeRow(0, 0) as any;
      const header = makeRow(1, 200) as any;
      header.sectionHeader = true;
      header.sectionName = 'extras';
      header.isSticky = true;
      const content = makeRow(2, 400) as any;
      content.parentSectionName = 'extras';
      cv['rows'] = [top, header, content];
      cv['numberOfItems'] = 3;
      cv['stickyRows'] = [header];
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 2;
      // Moving up off the header (row 1) onto the row above it (row 0).
      cv['nextItemIndices'] = [1, 0];
      cv['direction'] = -1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['isLongPress'] = true;
      cv['focusedIndices'] = [1, 0];
      vi.spyOn(cv as any, 'getNextItemIndicesWhenMovingVertically').mockReturnValue([0, 0]);
      (cv as any).determineNextItemIndices();
      expect(cv['stickyRows']).toEqual([]);
      expect(header.isSticky).toBe(false);
    });

    it('determineNextItemIndices does not release sticky when the row index is unchanged (intra-row vertical move)', () => {
      const header = makeRow(0, 0) as any;
      header.sectionHeader = true;
      header.isSticky = true;
      cv['rows'] = [header, makeRow(1, 400)];
      cv['numberOfItems'] = 2;
      cv['stickyRows'] = [header];
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 1;
      // Staying on row 0, only the item index changes — sticky must not be released.
      cv['nextItemIndices'] = [0, 0];
      cv['direction'] = -1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['isLongPress'] = true;
      cv['focusedIndices'] = [0, 0];
      const releaseSpy = vi.spyOn(cv as any, 'releaseStickyWhenMovingVerticallyTowardListStart');
      vi.spyOn(cv as any, 'getNextItemIndicesWhenMovingVertically').mockReturnValue([0, 1]);
      (cv as any).determineNextItemIndices();
      expect(releaseSpy).not.toHaveBeenCalled();
      expect(cv['stickyRows']).toContain(header);
      expect(header.isSticky).toBe(true);
    });

    it('determineNextItemIndices does not remove sticky when direction is 1', () => {
      const header = makeRow(0, 0) as any;
      header.sectionHeader = true;
      header.isSticky = true;
      cv['rows'] = [header, makeRow(1, 400)];
      cv['numberOfItems'] = 2;
      cv['stickyRows'] = [header];
      cv['nextItemIndices'] = [0, 0];
      cv['direction'] = 1;
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['isLongPress'] = true;
      vi.spyOn(cv as any, 'getNextItemIndicesWhenMovingVertically').mockReturnValue([1, 0]);
      (cv as any).determineNextItemIndices();
      expect(cv['stickyRows']).toContain(header);
    });

    it('startAnimatingBetweenIndices keeps virtualY when sticky target and direction is up', () => {
      const header = makeRow(0, 0) as any;
      header.isSticky = true;
      header.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
      header.layout.getVirtualRowIndex = vi.fn().mockReturnValue(0);
      header.layout.getVirtualRowsCount = vi.fn().mockReturnValue(1);

      const gridRow = makeRow(4, 1800) as any;
      gridRow.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(1800);
      gridRow.layout.getVirtualRowIndex = vi.fn().mockReturnValue(0);
      gridRow.layout.getVirtualRowsCount = vi.fn().mockReturnValue(1);
      gridRow.layout.getNextItemIndexWhenMovingVerticallyWithinRow = vi.fn().mockReturnValue(-1);

      cv['rows'] = [header, makeRow(1, 200), makeRow(2, 600), makeRow(3, 1200), gridRow];
      cv['numberOfItems'] = 5;
      cv['stickyRows'] = [header];
      cv.hasStickyRows = true;
      cv.focusedIndices = [4, 0];
      cv['virtualY'] = 1800;
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['direction'] = -1;
      vi.spyOn(cv as any, 'setNextFocusTrackingFieldsWhenLeavingRow').mockImplementation(() => { });

      (cv as any).startAnimatingBetweenIndices(0, 0, 1);

      // Sticky target row: the Fixed strategy keeps virtualY rather than scrolling to the row's
      // list-layout position, so the pinned content beneath stays put.
      expect(cv['targetVirtualY']).toBe(1800);
      expect(cv['cachedFocusedRowVirtualY']).toBe(1800);
      expect(cv['isAnimating']).toBe(true);
    });

    it('startAnimatingBetweenIndices keeps virtualY for sticky target when direction is down', () => {
      const mainTabs = makeRow(0, 0) as any;
      mainTabs.isSticky = true;
      mainTabs.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
      mainTabs.layout.getVirtualRowIndex = vi.fn().mockReturnValue(0);
      mainTabs.layout.getVirtualRowsCount = vi.fn().mockReturnValue(1);

      const seasonTabs = makeRow(1, 100) as any;
      seasonTabs.isSticky = true;
      seasonTabs.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(100);
      seasonTabs.layout.getVirtualRowIndex = vi.fn().mockReturnValue(0);
      seasonTabs.layout.getVirtualRowsCount = vi.fn().mockReturnValue(1);
      seasonTabs.getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);

      cv['rows'] = [mainTabs, seasonTabs, makeRow(2, 600)];
      cv['numberOfItems'] = 3;
      cv['stickyRows'] = [mainTabs, seasonTabs];
      cv.hasStickyRows = true;
      cv.focusedIndices = [0, 0];
      cv['virtualY'] = 0;
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['direction'] = 1;
      vi.spyOn(cv as any, 'setNextFocusTrackingFieldsWhenLeavingRow').mockImplementation(() => { });

      (cv as any).startAnimatingBetweenIndices(1, 0, 0);

      // Sticky target row keeps virtualY (0) rather than using the row's corrected position (100).
      expect(cv['targetVirtualY']).toBe(0);
      expect(cv['cachedFocusedRowVirtualY']).toBe(0);
    });

    it('long press Up to sticky header keeps virtualY (frozen offset)', () => {
      const header = makeRow(0, 0) as any;
      header.sectionHeader = true;
      header.isSticky = true;
      header.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
      header.getBoundaryItemIndexWhenMovingVertically = vi.fn().mockReturnValue(0);
      header.getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);

      const gridRow = makeRow(4, 1800) as any;
      gridRow.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(1800);
      gridRow.getBoundaryItemIndexWhenMovingVertically = vi.fn().mockReturnValue(0);
      gridRow.layout.getVirtualRowIndex = vi.fn().mockReturnValue(0);
      gridRow.layout.getVirtualRowsCount = vi.fn().mockReturnValue(5);
      gridRow.layout.getNextItemIndexWhenMovingVerticallyWithinRow = vi.fn().mockReturnValue(-1);

      cv['rows'] = [header, makeRow(1, 200), makeRow(2, 600), makeRow(3, 1200), gridRow];
      cv['numberOfItems'] = 5;
      cv['stickyRows'] = [header];
      cv.hasStickyRows = true;
      cv.focusedIndices = [4, 40];
      cv['virtualY'] = 1800;
      cv.verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
      (cv as any).updateVerticalFocusAnimationStrategy();
      cv.collectionViewFocusManager = {
        setAndRenderFocusInfo: vi.fn(),
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
      } as any;

      const result = cv.onKeyPressUp(true, false);

      // Target is the sticky header at row 0; the Fixed strategy keeps virtualY (1800) so the
      // pinned header stays in place instead of scrolling to the list-layout offset (0).
      expect(result).toBe(true);
      expect(cv['targetIndices']).toEqual([0, 0]);
      expect(cv['targetVirtualY']).toBe(1800);
      expect(cv['direction']).toBe(-1);
    });

    for (const [strategyName, verticalFocusAnimationType] of [
      ['fixed', VerticalFocusAnimationType.Fixed],
      ['floating', VerticalFocusAnimationType.Floating],
      ['hybrid', VerticalFocusAnimationType.Hybrid],
    ] as const) {
      it(`long press Up to sticky header with ${strategyName} keeps dependent grid at first row offset`, () => {
        const header = makeRow(0, 0) as any;
        header.sectionHeader = true;
        header.sectionName = 'stickyRowsRig';
        header.isSticky = true;
        header.layout.getVerticalCorrectedPositionForItemIndex = vi.fn().mockReturnValue(0);
        header.getBoundaryItemIndexWhenMovingVertically = vi.fn().mockReturnValue(0);
        header.getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);

        const gridRow = makeRow(1, 1800) as any;
        gridRow.parentSectionName = 'stickyRowsRig';
        gridRow.layout.getVerticalCorrectedPositionForItemIndex = vi.fn((itemIndex: number) => itemIndex === 0 ? 700 : 1800);
        gridRow.getBoundaryItemIndexWhenMovingVertically = vi.fn().mockReturnValue(0);
        gridRow.layout.getVirtualRowIndex = vi.fn().mockReturnValue(0);
        gridRow.layout.getVirtualRowsCount = vi.fn().mockReturnValue(5);
        gridRow.layout.getNextItemIndexWhenMovingVerticallyWithinRow = vi.fn().mockReturnValue(0);

        cv['rows'] = [header, gridRow];
        cv['numberOfItems'] = 2;
        cv['stickyRows'] = [header];
        cv.hasStickyRows = true;
        cv.focusedIndices = [1, 40];
        cv['virtualY'] = 1800;
        cv.floatingFocusAreaHeight = 400;
        cv.verticalFocusAnimationType = verticalFocusAnimationType;
        (cv as any).updateVerticalFocusAnimationStrategy();
        cv['verticalFocusAnimationStrategy'].onLayoutInvalidatedComplete();
        cv.collectionViewFocusManager = {
          setAndRenderFocusInfo: vi.fn(),
          setNextFocusInfo: vi.fn(),
          renderNextFocusInfo: vi.fn(),
          applyFocusToRow: vi.fn(),
          renderWhileMovingBetweenItems: vi.fn(),
        } as any;
        cv['isLongPress'] = true;

        const result = cv.onKeyPressUp(true, false);

        expect(result).toBe(true);
        expect(cv['targetIndices']).toEqual([0, 0]);
        expect(cv['targetVirtualY']).toBe(700);
        expect(gridRow.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(0);
      });
    }

    it('animateBetweenIndices skips handleHeaderRowsIfNeeded when vertical up and focused row is section header', () => {
      vi.spyOn(cv as any, 'updateFocusTracker').mockImplementation(() => { });
      vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => { });
      vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => { });
      vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => { });
      const handleSpy = vi.spyOn(cv as any, 'handleHeaderRowsIfNeeded');

      const header = makeRow(0, 0) as any;
      header.sectionHeader = true;
      header.sectionName = 'sec';
      cv['rows'] = [header, makeRow(1, 400)];
      cv['numberOfItems'] = 2;
      cv['focusedIndices'] = [0, 0];
      cv['targetIndices'] = [0, 0];
      cv['nextItemIndices'] = [0, 0];
      cv['startIndices'] = [0, 0];
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['direction'] = -1;
      cv['scrollSpeedIndex'] = 1;
      cv['isAnimating'] = true;
      cv['timeToNextRow'] = 100;
      cv['currentTimeToNextRow'] = 0;
      cv['timeToTargetRow'] = 100;
      cv['cachedFocusedRowVirtualY'] = 0;
      cv['cachedNextRowVirtualY'] = 0;
      cv['targetVirtualY'] = 0;
      cv['virtualY'] = 0;

      (cv as any).animateBetweenIndices(100);

      expect(handleSpy).not.toHaveBeenCalled();
    });

    it('animateBetweenIndices calls handleHeaderRowsIfNeeded when vertical up and focused row is not section header', () => {
      vi.spyOn(cv as any, 'updateFocusTracker').mockImplementation(() => { });
      vi.spyOn(cv as any, 'renderVisibleRows').mockImplementation(() => { });
      vi.spyOn(cv as any, 'updateRowVisibility').mockImplementation(() => { });
      vi.spyOn(cv as any, 'onInteractionComplete').mockImplementation(() => { });
      const handleSpy = vi.spyOn(cv as any, 'handleHeaderRowsIfNeeded');

      const header = makeRow(0, 0) as any;
      const content = makeRow(1, 400) as any;
      content.sectionHeader = false;
      cv['rows'] = [header, content];
      cv['numberOfItems'] = 2;
      cv['focusedIndices'] = [1, 0];
      cv['targetIndices'] = [1, 0];
      cv['nextItemIndices'] = [1, 0];
      cv['startIndices'] = [1, 0];
      cv['requestedDirectionToMove'] = Direction.Vertical;
      cv['direction'] = -1;
      cv['scrollSpeedIndex'] = 1;
      cv['isAnimating'] = true;
      cv['timeToNextRow'] = 100;
      cv['currentTimeToNextRow'] = 0;
      cv['timeToTargetRow'] = 100;
      cv['cachedFocusedRowVirtualY'] = 400;
      cv['cachedNextRowVirtualY'] = 400;
      cv['targetVirtualY'] = 400;
      cv['virtualY'] = 400;

      (cv as any).animateBetweenIndices(100);

      expect(handleSpy).toHaveBeenCalledWith(content);
    });
  });

  describe('getNextItemIndicesWhenMovingVertically (long press vertical stepping)', () => {
    let cv: CollectionViewView;

    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);
      cv['isLongPress'] = true;
    });

    it('steps into the next focusable row when no intra-row move remains', () => {
      const row0 = makeRow(0, 0) as any;
      const row1 = makeRow(1, 400) as any;
      row1.getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(2);
      cv['rows'] = [row0, row1];
      cv['numberOfItems'] = 2;
      cv['focusedIndices'] = [0, 0];
      // No intra-row move available on the current row (layout returns -1 by default).
      const result = cv.getNextItemIndicesWhenMovingVertically(1);
      expect(result).toEqual([1, 2]);
      expect(row1.getItemIndexWhenEnteringRowVertically).toHaveBeenCalledWith(1);
    });

    it('skips non-focusable rows when stepping to the next row', () => {
      const row0 = makeRow(0, 0) as any;
      const skipped = makeRow(1, 400) as any;
      skipped.isFocusable = false;
      const row2 = makeRow(2, 800) as any;
      row2.getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);
      cv['rows'] = [row0, skipped, row2];
      cv['numberOfItems'] = 3;
      cv['focusedIndices'] = [0, 0];
      const result = cv.getNextItemIndicesWhenMovingVertically(1);
      expect(result).toEqual([2, 0]);
    });

    it('stays on the current row and item index when there is no further focusable row', () => {
      const row0 = makeRow(0, 0) as any;
      // getItemIndexWhenEnteringRowVertically would return 0; the current item index is 2.
      // The new boundary behavior must keep the existing item index, not re-enter the row.
      row0.getItemIndexWhenEnteringRowVertically = vi.fn().mockReturnValue(0);
      cv['rows'] = [row0];
      cv['numberOfItems'] = 1;
      cv['focusedIndices'] = [0, 2];
      const result = cv.getNextItemIndicesWhenMovingVertically(1);
      expect(result).toEqual([0, 2]);
      expect(row0.getItemIndexWhenEnteringRowVertically).not.toHaveBeenCalled();
    });

    it('returns the intra-row move when one is available', () => {
      const row0 = makeRow(0, 0) as any;
      row0.layout.getNextItemIndexWhenMovingVerticallyWithinRow = vi.fn().mockReturnValue(3);
      cv['rows'] = [row0, makeRow(1, 400)];
      cv['numberOfItems'] = 2;
      cv['focusedIndices'] = [0, 0];
      const result = cv.getNextItemIndicesWhenMovingVertically(1);
      expect(result).toEqual([0, 3]);
    });

    it('returns the target indices when not a long press', () => {
      cv['isLongPress'] = false;
      cv['rows'] = [makeRow(0, 0), makeRow(1, 400)];
      cv['numberOfItems'] = 2;
      cv['focusedIndices'] = [0, 0];
      cv['targetIndices'] = [1, 5];
      const result = cv.getNextItemIndicesWhenMovingVertically(1);
      expect(result).toEqual([1, 5]);
    });
  });


  describe('Loading Strategy Integration Tests', () => {
    let cv: CollectionViewView;
    let mockHsFetch: any;

    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);

      // Mock data source for the collection view
      const rowsById = new Map();
      cv['_dataSource'] = {
        getRows: vi.fn().mockReturnValue([]),
        onDataSourceChanged: vi.fn(),
        appendRows: vi.fn().mockImplementation((rows) => {
          // Mock implementation of appendRows - store rows in the map and set dataMode
          rows.forEach((row: any) => {
            // Set dataMode based on dataSourceConfig (like the real implementation)
            if (row.dataSourceConfig?.type === CollectionViewDataSourceType.Dynamic) {
              row.dataMode = CollectionViewRowDataMode.Remote;
            } else if (row.remoteItemsUrl) {
              row.dataMode = CollectionViewRowDataMode.Remote;
            } else {
              row.dataMode = CollectionViewRowDataMode.Inline;
            }
            rowsById.set(row.id, row);
          });
        }),
        getRowById: vi.fn().mockImplementation((id: string) => {
          return rowsById.get(id);
        }),
        ChangeRowHidden: vi.fn()
      } as any;

      // Mock HsFetch
      mockHsFetch = {
        fetch: vi.fn().mockResolvedValue({
          ok: true,
          responseCode: 200,
          body: JSON.stringify([{ id: 'item1' }, { id: 'item2' }]),
        }),
      };

      // Mock global confirm
      global.confirm = vi.fn().mockReturnValue(true);
    });

    it('should trigger eager loading when row is mounted with eager strategy', async () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'eager-row',
        items: [],
        data: {},
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
        },
      };

      const dataSource = cv.getDataSource();
      if (dataSource) {
        dataSource.appendRows([rowData], undefined, true);
        const row = dataSource.getRowById('eager-row');
        expect(row?.dataSourceConfig?.loadingStrategy).toBe(CollectionViewDataSourceLoadingStrategy.Eager);
        expect(row?.dataMode).toBe(CollectionViewRowDataMode.Remote);
      }
    });

    it('should not trigger loading for lazy strategy on mount', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'lazy-row',
        items: [],
        data: {},
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
          loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
        },
      };

      const dataSource = cv.getDataSource();
      if (dataSource) {
        dataSource.appendRows([rowData], undefined, true);
        const row = dataSource.getRowById('lazy-row');
        expect(row?.dataSourceConfig?.loadingStrategy).toBe(CollectionViewDataSourceLoadingStrategy.Lazy);
        expect(row?.dataMode).toBe(CollectionViewRowDataMode.Remote);
        // Lazy loading should not fire on mount, only on onEnterScreen
      }
    });

    it('should default to lazy loading when loadingStrategy is not specified', () => {
      const rowData: ICollectionViewDataSourceRow = {
        id: 'default-lazy-row',
        items: [],
        data: {},
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      };

      const dataSource = cv.getDataSource();
      if (dataSource) {
        dataSource.appendRows([rowData], undefined, true);
        const row = dataSource.getRowById('default-lazy-row');
        expect(row?.dataSourceConfig?.loadingStrategy).toBeUndefined();
        expect(row?.dataMode).toBe(CollectionViewRowDataMode.Remote);
      }
    });

    it('should maintain backward compatibility with old remoteItemsUrl format', () => {
      const rowData = {
        id: 'old-format-row',
        items: [],
        data: {},
        remoteItemsUrl: 'https://api.example.com/old',
      };

      const dataSource = cv.getDataSource();
      if (dataSource) {
        dataSource.appendRows([rowData], undefined, true);
        const row = dataSource.getRowById('old-format-row');
        expect(row?.dataMode).toBe(CollectionViewRowDataMode.Remote);
        expect(row?.dataSourceConfig).toBeUndefined();
      }
    });
  });

  describe('findNextFocusable', () => {
    let cv: CollectionViewView;

    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);
      cv['rows'] = [makeRow(0, 0)];
      cv['numberOfItems'] = 1;
    });

    it('should maintain descendant focus when its key event is handled', () => {
      const mockDescendantView = {
        isDescendantOf: vi.fn().mockReturnValue(true)
      } as any;

      const mockHsInputEvent = {
        preventDefault: true
      };

      const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });

      const result = cv.findNextFocusable({
        originView: mockDescendantView,
        sourceInputEvent: mockHsInputEvent
      } as any);

      expect(mockOnHsInputEvent).toHaveBeenCalledWith(mockHsInputEvent);
      expect(result).toBe(NextViewFocus.Maintain);
    });

    it('should call onInputEvent when originView is descendant and key event preventDefault is false', () => {
      const mockDescendantView = {
        isDescendantOf: vi.fn().mockReturnValue(true)
      } as any;

      const mockHsInputEvent = {
        preventDefault: false
      };

      const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });

      cv.findNextFocusable({
        originView: mockDescendantView,
        sourceInputEvent: mockHsInputEvent
      } as any);

      expect(mockOnHsInputEvent).toHaveBeenCalledWith(mockHsInputEvent);
    });

    it('should call super.findNextFocusable when originView is not a descendant', () => {
      const mockNonDescendantView = {
        isDescendantOf: vi.fn().mockReturnValue(false)
      } as any;

      const mockHsInputEvent = {
        preventDefault: false
      };

      const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });
      const mockSuperFindNextFocusable = vi.spyOn(Object.getPrototypeOf(cv), 'findNextFocusable').mockReturnValue('super-result');

      const result = cv.findNextFocusable({
        originView: mockNonDescendantView,
        sourceInputEvent: mockHsInputEvent
      } as any);

      expect(mockOnHsInputEvent).not.toHaveBeenCalled();
      expect(mockSuperFindNextFocusable).toHaveBeenCalledWith({
        originView: mockNonDescendantView,
        sourceInputEvent: mockHsInputEvent
      });
      expect(result).toBe('super-result');
    });

    it('should call super.findNextFocusable when there is no source key event', () => {
      const mockDescendantView = {
        isDescendantOf: vi.fn().mockReturnValue(true)
      } as any;

      const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });
      const mockSuperFindNextFocusable = vi.spyOn(Object.getPrototypeOf(cv), 'findNextFocusable').mockReturnValue('super-result');

      const result = cv.findNextFocusable({
        originView: mockDescendantView,
        sourceInputEvent: undefined
      } as any);

      expect(mockOnHsInputEvent).not.toHaveBeenCalled();
      expect(mockSuperFindNextFocusable).toHaveBeenCalledWith({
        originView: mockDescendantView,
        sourceInputEvent: undefined
      });
      expect(result).toBe('super-result');
    });

    it('should return undefined when originView is descendant but no source key event and super returns undefined', () => {
      const mockDescendantView = {
        isDescendantOf: vi.fn().mockReturnValue(true)
      } as any;

      const mockOnHsInputEvent = vi.spyOn(cv, 'onInputEvent').mockImplementation(() => { });
      const mockSuperFindNextFocusable = vi.spyOn(Object.getPrototypeOf(cv), 'findNextFocusable').mockReturnValue(undefined);

      const result = cv.findNextFocusable({
        originView: mockDescendantView,
        sourceInputEvent: undefined
      } as any);

      expect(mockOnHsInputEvent).not.toHaveBeenCalled();
      expect(result).toBeUndefined();
    });
  });

  describe('Interaction Queue System', () => {
    let cv: CollectionViewView;

    beforeEach(() => {
      cv = new CollectionViewView();
      setupCollectionView(cv);

      // Set up minimal required state
      cv['rows'] = [makeRow(0, 0), makeRow(1, 400)] as any;
      cv['focusedIndices'] = [0, 0];
      cv['targetIndices'] = [0, 0];
      cv['startIndices'] = [0, 0];
      cv['isAnimating'] = false;
      cv['numberOfItems'] = 2;
      cv['isContentSet'] = true;
      cv['blockInputEvents'] = false; // Ensure key events aren't blocked

      // Reset interaction state
      cv.interactions.reset();

      // Mock collectionViewFocusManager to prevent errors
      cv['collectionViewFocusManager'] = {
        setNextFocusInfo: vi.fn(),
        renderNextFocusInfo: vi.fn(),
        applyFocusToRow: vi.fn(),
        setAndRenderFocusInfo: vi.fn(),
      } as any;

      // Mock key press handlers to prevent side effects in registration tests
      cv.onKeyPressUp = vi.fn().mockReturnValue(false);
      cv.onKeyPressDown = vi.fn().mockReturnValue(false);
      cv.onKeyPressLeft = vi.fn().mockReturnValue(false);
      cv.onKeyPressRight = vi.fn().mockReturnValue(false);
    });

    afterEach(() => {
    });

    describe('interaction registration', () => {
      it('should register press interactions for directional keys', () => {
        // Mock handler to return true so interaction can be handled
        cv.onKeyPressDown = vi.fn().mockReturnValue(true);

        const keyEvent = {
          view: cv,
          type: 'keyEvent',
          key: Key.Down,
          keyState: KeyState.Press,
          timestamp: Date.now(),
          direction: 'down' as any,
          preventDefault: false
        };

        cv.onInputEvent(keyEvent as any);

        // When handler returns true, interaction is handled and isInteracting stays true
        expect(cv.interactions.isInteracting).toBe(true);
        expect(cv.interactions.nextActions.length).toBe(0);
      });

      it('should register long press interactions', () => {
        // Mock handler to return true so interaction can be handled
        cv.onKeyPressDown = vi.fn().mockReturnValue(true);

        const keyEvent = {
          view: cv,
          type: 'keyEvent',
          key: Key.Down,
          keyState: KeyState.LongPress,
          timestamp: Date.now(),
          direction: 'down' as any,
          preventDefault: false
        };

        cv.onInputEvent(keyEvent as any);

        // When handler returns true, interaction is handled and isInteracting stays true
        expect(cv.interactions.isInteracting).toBe(true);
      });

      it('should NOT register replayed interactions', () => {
        const replayedHsInputEvent = {
          view: cv,
          type: 'keyEvent',
          key: Key.Down,
          keyState: KeyState.Press,
          timestamp: Date.now(),
          direction: 'down' as any,
          preventDefault: false,
          isReplayed: true
        };

        const initialQueueLength = cv.interactions.nextActions.length;
        cv.onInputEvent(replayedHsInputEvent as any);

        // Queue should not grow
        expect(cv.interactions.nextActions.length).toBe(initialQueueLength);
      });

      it('should queue multiple presses in same direction', () => {
        // Mock handler to return true so interaction can be handled and isInteracting stays true
        cv.onKeyPressDown = vi.fn().mockReturnValue(true);

        const keyEvent1 = {
          view: cv,
          type: 'keyEvent',
          key: Key.Down,
          keyState: KeyState.Press,
          timestamp: Date.now(),
          direction: 'down' as any,
          preventDefault: false
        };

        // First press starts interaction
        cv.onInputEvent(keyEvent1 as any);
        expect(cv.interactions.isInteracting).toBe(true);
        expect(cv.interactions.nextActions.length).toBe(0);

        // Second press should be queued (isInteracting is true, so it gets queued)
        cv.onInputEvent(keyEvent1 as any);
        expect(cv.interactions.nextActions.length).toBe(1);
      });
    });

    describe('interaction replay on completion', () => {
      it('should defer queued press interaction replay until the next tick', () => {
        // Set isInteracting first so the interaction gets queued
        cv.interactions.isInteracting = true;
        // Queue an interaction (will be added to queue since isInteracting is true)
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });

        // Mock onInputEvent to track calls
        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');

        // Simulate animation completion
        cv['onInteractionComplete']('test');

        expect(onInputEventSpy).not.toHaveBeenCalled();

        cv['_tick'](0);

        // Should have called onInputEvent with replayed event on the next tick
        expect(onInputEventSpy).toHaveBeenCalledTimes(1);
        const replayedEvent = onInputEventSpy.mock.calls[0][0] as any;
        expect(replayedEvent.key).toBe(Key.Down);
        expect(replayedEvent.isReplayed).toBe(true);
        expect(replayedEvent.keyState).toBe(KeyState.Press);
      });

      it('should defer queued long press interaction replay until the next tick', () => {
        // Set isInteracting first so the interaction gets queued
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.longPress, key: Key.Right });

        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');
        cv['onInteractionComplete']('test');

        expect(onInputEventSpy).not.toHaveBeenCalled();

        cv['_tick'](0);

        expect(onInputEventSpy).toHaveBeenCalledTimes(1);
        const replayedEvent = onInputEventSpy.mock.calls[0][0] as any;
        expect(replayedEvent.key).toBe(Key.Right);
        expect(replayedEvent.keyState).toBe(KeyState.LongPress);
        expect(replayedEvent.isReplayed).toBe(true);
      });

      it('should NOT replay API-initiated interactions (jump/animateTo)', () => {
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.jump });
        cv.interactions.isInteracting = true;

        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');
        cv['onInteractionComplete']('test');

        // Should not call onInputEvent for jump/animateTo
        expect(onInputEventSpy).not.toHaveBeenCalled();
      });

      it('should process multiple queued interactions in order', () => {
        // Mock handlers to return true so interactions can be handled
        cv.onKeyPressDown = vi.fn().mockReturnValue(true);
        cv.onKeyPressRight = vi.fn().mockReturnValue(true);

        // Queue multiple interactions
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });

        expect(cv.interactions.nextActions.length).toBe(3);

        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');

        // First completion schedules the first queued interaction without re-entering input handling.
        cv['onInteractionComplete']('test');
        expect(onInputEventSpy).not.toHaveBeenCalled();

        cv['_tick'](0);
        expect(onInputEventSpy).toHaveBeenCalled();
        const remainingAfterFirst = cv.interactions.nextActions.length;
        expect(remainingAfterFirst).toBeLessThan(3);

        // Continue processing until queue is empty
        while (cv.interactions.nextActions.length > 0) {
          const beforeCall = cv.interactions.nextActions.length;
          cv['_tick'](0);
          // Queue should decrease or stay same (if interaction was handled)
          expect(cv.interactions.nextActions.length).toBeLessThanOrEqual(beforeCall);
        }

        // All interactions should have been replayed
        expect(cv.interactions.nextActions.length).toBe(0);
      });

      it('should set isInteracting to false when queue is empty', () => {
        // Set isInteracting first so the interaction gets queued
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });

        // Pop the interaction
        const popped = cv.interactions.popInteraction();
        expect(popped).toBeDefined();
        // popInteraction doesn't modify isInteracting - caller is responsible
        // After popping last item, queue is empty but isInteracting is still true
        cv.interactions.popInteraction(); // Try to pop again
        expect(cv.interactions.nextActions.length).toBe(0);
        // popInteraction doesn't set isInteracting to false - that's handled by onInteractionComplete or reset
        // Manually reset to test that onInteractionComplete doesn't replay when queue is empty
        cv.interactions.isInteracting = false;

        // Next completion should not replay anything since queue is empty
        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');
        cv['onInteractionComplete']('test');
        expect(onInputEventSpy).not.toHaveBeenCalled();
      });
    });

    describe('replayed interaction handling', () => {
      it('should process replayed interaction but not re-register it', () => {
        // Set isInteracting first so the interaction gets queued
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });

        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');
        const addInteractionSpy = vi.spyOn(cv.interactions, 'addInteraction');

        // Complete animation and replay
        cv['onInteractionComplete']('test');
        cv['_tick'](0);

        // Should have called onInputEvent
        expect(onInputEventSpy).toHaveBeenCalledTimes(1);
        const replayedEvent = onInputEventSpy.mock.calls[0][0];

        // Reset spy to track new calls
        addInteractionSpy.mockClear();

        // Simulate onInputEvent being called with replayed event
        // This should NOT call addInteraction because isReplayed is true
        cv.onInputEvent(replayedEvent);

        // addInteraction should NOT have been called for the replayed event
        expect(addInteractionSpy).not.toHaveBeenCalled();
      });

      it('should warn and skip replay when interaction has missing key', () => {
        // Create interaction without key
        cv.interactions.isInteracting = true;
        cv.interactions.nextActions.push({ type: CollectionViewInteractionType.press }); // No key

        const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');

        cv['onInteractionComplete']('test');

        // Should warn about missing key (message prefix is CollectionViewInteractions:)
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          'CollectionViewInteractions: Cannot replay interaction - missing key:',
          expect.objectContaining({ type: CollectionViewInteractionType.press })
        );

        // Should not call onInputEvent
        expect(onInputEventSpy).not.toHaveBeenCalled();

        consoleWarnSpy.mockRestore();
      });

      it('should map all directional keys correctly in getDirectionFromKey', () => {
        // Test Up
        const upEvent = {
          view: cv,
          type: 'keyEvent',
          key: Key.Up,
          keyState: KeyState.Press,
          timestamp: Date.now(),
          direction: 'up' as any,
          preventDefault: false
        };
        cv.onInputEvent(upEvent as any);
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Up });
        const onInputEventSpy = vi.spyOn(cv, 'onInputEvent');
        cv['onInteractionComplete']('test');
        cv['_tick'](0);
        expect(onInputEventSpy.mock.calls[0][0].direction).toBe('up');

        // Test Down
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Down });
        cv['onInteractionComplete']('test');
        cv['_tick'](0);
        expect(onInputEventSpy.mock.calls[1][0].direction).toBe('down');

        // Test Left
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Left });
        cv['onInteractionComplete']('test');
        cv['_tick'](0);
        expect(onInputEventSpy.mock.calls[2][0].direction).toBe('left');

        // Test Right
        cv.interactions.isInteracting = true;
        cv.interactions.addInteraction({ type: CollectionViewInteractionType.press, key: Key.Right });
        cv['onInteractionComplete']('test');
        cv['_tick'](0);
        expect(onInputEventSpy.mock.calls[3][0].direction).toBe('right');
      });

      it('should NOT register non-directional keys', () => {
        const nonDirectionalHsInputEvent = {
          view: cv,
          type: 'keyEvent',
          key: Key.Ok, // Non-directional key
          keyState: KeyState.Press,
          timestamp: Date.now(),
          direction: 'none' as any,
          preventDefault: false
        };

        const initialQueueLength = cv.interactions.nextActions.length;
        const initialIsInteracting = cv.interactions.isInteracting;

        cv.onInputEvent(nonDirectionalHsInputEvent as any);

        // Should not register non-directional keys
        expect(cv.interactions.nextActions.length).toBe(initialQueueLength);
        expect(cv.interactions.isInteracting).toBe(initialIsInteracting);
      });

      it('should NOT register long press end events', () => {
        const longPressEndEvent = {
          view: cv,
          type: 'keyEvent',
          key: Key.Down,
          keyState: KeyState.LongPressEnd,
          timestamp: Date.now(),
          direction: 'down' as any,
          preventDefault: false
        };

        const initialQueueLength = cv.interactions.nextActions.length;
        cv.onInputEvent(longPressEndEvent as any);

        // Long press end should not be registered
        expect(cv.interactions.nextActions.length).toBe(initialQueueLength);
      });
    });
  });
});

describe('CollectionView.setStickyRow', () => {
  // Regression: sticky rows used to lose their cells after any layout invalidation
  // (e.g. a tab switch calling ChangeRowHidden). Cause: setStickyRow reparented the
  // currently-rendered cell views to stickyRowsContainer but did not retarget
  // row.container, so the next DynamicCell render detected a parent-id mismatch,
  // released the fragment, and re-appended it into the scrolling container where
  // virtualY pushed it offscreen.

  function makeStickyTestRow() {
    const row = makeRow(1, 0, false);
    const cellView1 = { id: 'cellView_0', getParent: vi.fn() };
    const cellView2 = { id: 'cellView_1', getParent: vi.fn() };
    const headerView = { id: 'headerView', getParent: vi.fn() };
    row.layout.headerFragment = { view: headerView };
    row.layout.renderedCells = [
      { viewFragment: { view: cellView1 } },
      { viewFragment: { view: cellView2 } },
    ];
    row.container = { id: 'scrollContainer', appendChild: vi.fn(), removeChild: vi.fn() };
    return { row, cellView1, cellView2, headerView };
  }

  function makeCV() {
    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);
    cv.container = { id: 'scrollContainer', appendChild: vi.fn(), removeChild: vi.fn(), clippingRect: [0, 0, 1920, 1080] };
    cv.stickyRowsContainer = { id: 'stickyContainer', appendChild: vi.fn(), removeChild: vi.fn() };
    return cv;
  }

  it('retargets row.container to stickyRowsContainer when isSticky=true', () => {
    const cv = makeCV();
    const { row } = makeStickyTestRow();

    cv.setStickyRow(row, true);

    expect(row.isSticky).toBe(true);
    expect(row.container).toBe(cv.stickyRowsContainer);
  });

  it('restores row.container to the scrolling container when isSticky=false', () => {
    const cv = makeCV();
    const { row } = makeStickyTestRow();

    cv.setStickyRow(row, true);
    cv.setStickyRow(row, false);

    expect(row.isSticky).toBe(false);
    expect(row.container).toBe(cv.container);
  });

  it('reparents header fragment and all rendered cell views to the sticky container', () => {
    const cv = makeCV();
    const { row, cellView1, cellView2, headerView } = makeStickyTestRow();

    cv.setStickyRow(row, true);

    expect(cv.stickyRowsContainer.appendChild).toHaveBeenCalledWith(headerView);
    expect(cv.stickyRowsContainer.appendChild).toHaveBeenCalledWith(cellView1);
    expect(cv.stickyRowsContainer.appendChild).toHaveBeenCalledWith(cellView2);
  });

  it('reparents fragments back to the scrolling container when unsticking', () => {
    const cv = makeCV();
    const { row, cellView1, headerView } = makeStickyTestRow();

    cv.setStickyRow(row, true);
    (cv.container.appendChild as any).mockClear();

    cv.setStickyRow(row, false);

    expect(cv.container.appendChild).toHaveBeenCalledWith(headerView);
    expect(cv.container.appendChild).toHaveBeenCalledWith(cellView1);
  });

  it('uses headerLabel when headerFragment is absent', () => {
    const cv = makeCV();
    const { row } = makeStickyTestRow();
    row.layout.headerFragment = undefined;
    const headerLabel = { id: 'headerLabel' };
    row.layout.headerLabel = headerLabel;

    cv.setStickyRow(row, true);

    expect(cv.stickyRowsContainer.appendChild).toHaveBeenCalledWith(headerLabel);
  });

  it('keeps row.container pointed at the sticky container so DynamicCell-style re-renders append there', () => {
    // Regression guard: after setStickyRow(true), any code that reads row.container.id
    // (DynamicCell.applyDataMapAndConfigure parent check at DynamicCell.ts:46) must see
    // the sticky container. Before the fix, row.container still pointed at the scroller
    // and fragments got yanked back on every re-render triggered by tab switches.
    const cv = makeCV();
    const { row } = makeStickyTestRow();

    cv.setStickyRow(row, true);

    expect(row.container.id).toBe('stickyContainer');
  });
});

describe('CollectionView settled visible items', () => {
  let cv: any;

  beforeEach(() => {
    cv = new CollectionViewView() as any;
    setupCollectionView(cv);
    cv.viewportHeight = 100;
    cv.layoutSettledVisibilityThreshold = 0.5;
    cv.getBoundsInApp = vi.fn().mockReturnValue({ x: 0, y: 0, width: 100, height: 100 });
  });

  it('returns rendered items whose visible area meets the threshold', () => {
    cv.rows = [
      makeVisibleItemsRow(0, {
        0: { x: 0, y: 0, width: 100, height: 100 },
        1: { x: 75, y: 0, width: 100, height: 100 },
        2: { x: 0, y: 60, width: 100, height: 100 },
        3: { x: 0, y: 50, width: 100, height: 100 },
      }),
    ];
    cv['firstVisibleRow'] = 0;
    cv['lastVisibleRow'] = 0;

    const visibleItems = cv.getSettledVisibleItems();

    expect(visibleItems.map((item: any) => item.itemIndex)).toEqual([0, 3]);
    expect(visibleItems[0].visibilityRatio).toBe(1);
    expect(visibleItems[1].visibilityRatio).toBe(0.5);
    expect(visibleItems[1].visibleBounds).toEqual({ x: 0, y: 50, width: 100, height: 50 });
  });

  it('honors an explicit visibility threshold', () => {
    cv.rows = [
      makeVisibleItemsRow(0, {
        0: { x: 75, y: 0, width: 100, height: 100 },
        1: { x: 0, y: 76, width: 100, height: 100 },
      }),
    ];
    cv['firstVisibleRow'] = 0;
    cv['lastVisibleRow'] = 0;

    const visibleItems = cv.getSettledVisibleItems({ visibilityThreshold: 0.25 });

    expect(visibleItems.map((item: any) => item.itemIndex)).toEqual([0]);
    expect(visibleItems[0].visibilityRatio).toBe(0.25);
  });

  it('checks a single settled visible item without scanning every rendered cell', () => {
    const row = makeVisibleItemsRow(0, {
      0: { x: 0, y: 60, width: 100, height: 100 },
      1: { x: 0, y: 0, width: 100, height: 100 },
    });
    cv.rows = [row];
    cv['firstVisibleRow'] = 0;
    cv['lastVisibleRow'] = 0;

    const visibleItem = cv.getSettledVisibleItem(0, 1);

    expect(visibleItem?.itemIndex).toBe(1);
    expect(cv.isSettledVisibleItem(0, 1)).toBe(true);
    expect(cv.isSettledVisibleItem(0, 0)).toBe(false);
    expect(row.layout.getItemBoundsForIndex).toHaveBeenCalledWith(1);
  });

  it('scans only the settled visible row range and rendered cells', () => {
    const visibleRow = makeVisibleItemsRow(0, {
      0: { x: 0, y: 0, width: 100, height: 100 },
    });
    const onScreenRowOutsideRange = makeVisibleItemsRow(1, {
      0: { x: 0, y: 0, width: 100, height: 100 },
    });
    const hiddenRow = makeVisibleItemsRow(2, {
      0: { x: 0, y: 0, width: 100, height: 100 },
    });
    hiddenRow.isHidden = true;

    cv.rows = [visibleRow, onScreenRowOutsideRange, hiddenRow];
    cv['firstVisibleRow'] = 0;
    cv['lastVisibleRow'] = 0;

    const visibleItems = cv.getSettledVisibleItems();

    expect(visibleItems).toHaveLength(1);
    expect(visibleItems[0].rowIndex).toBe(0);
    expect(onScreenRowOutsideRange.layout.getItemBoundsForIndex).not.toHaveBeenCalled();
    expect(hiddenRow.layout.getItemBoundsForIndex).not.toHaveBeenCalled();
  });

  it('returns rows with at least one settled visible item', () => {
    const rowWithSettledItem = makeVisibleItemsRow(0, {
      0: { x: 0, y: 0, width: 100, height: 100 },
    });
    const rowWithBelowThresholdItem = makeVisibleItemsRow(1, {
      0: { x: 75, y: 0, width: 100, height: 100 },
    });

    cv.rows = [rowWithSettledItem, rowWithBelowThresholdItem];
    cv['firstVisibleRow'] = 0;
    cv['lastVisibleRow'] = 1;

    const visibleRows = cv.getSettledVisibleRows();

    expect(visibleRows.map((row: any) => row.rowIndex)).toEqual([0]);
    expect(visibleRows[0].firstSettledVisibleItem.itemIndex).toBe(0);
    expect(cv.isSettledVisibleRow(0)).toBe(true);
    expect(cv.isSettledVisibleRow(1)).toBe(false);

    const lowerThresholdRow = cv.getSettledVisibleRow(1, { visibilityThreshold: 0.25 });
    expect(lowerThresholdRow?.firstSettledVisibleItem.visibilityRatio).toBe(0.25);
    expect(rowWithSettledItem.getHeight).not.toHaveBeenCalled();
    expect(rowWithBelowThresholdItem.getHeight).not.toHaveBeenCalled();
  });

  it('debounces onLayoutSettled after visible rows refresh', () => {
    vi.useFakeTimers();
    try {
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      cv.rows = [
        makeVisibleItemsRow(0, {
          0: { x: 0, y: 0, width: 100, height: 100 },
        }),
      ];
      cv['firstVisibleRow'] = 0;
      cv['lastVisibleRow'] = 0;
      const handler = vi.fn();
      cv.onLayoutSettled = handler;
      cv.state.onLayoutSettled = handler;
      vi.spyOn(cv, 'updateRowVisibility').mockImplementation(() => undefined);
      vi.spyOn(cv, 'renderVisibleRows').mockImplementation(() => undefined);
      const getSettledVisibleItemsSpy = vi.spyOn(cv, 'getSettledVisibleItems');

      cv.refreshVisibleRows();
      const firstTimerId = cv['layoutSettledTimerId'];
      cv.refreshVisibleRows();
      vi.runAllTimers();

      // The second schedule cancels the first pending timer, so the handler fires only once.
      expect(clearTimeoutSpy).toHaveBeenCalledWith(firstTimerId);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0]).toMatchObject({
        type: CollectionEventType.LayoutSettled,
        view: cv,
        firstVisibleRow: 0,
        lastVisibleRow: 0,
        reason: 'refreshVisibleRows',
      });
      expect(getSettledVisibleItemsSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not dispatch while an interaction is still active', () => {
    vi.useFakeTimers();
    try {
      const handler = vi.fn();
      cv.onLayoutSettled = handler;
      cv.state.onLayoutSettled = handler;
      cv['interactions'].isInteracting = true;

      cv['scheduleLayoutSettled']('test');
      // Firing the pending timer reschedules (rather than dispatching) while interacting.
      vi.runOnlyPendingTimers();

      expect(handler).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('dispatches layout settled without calculating visible items', () => {
    cv.rows = [
      makeVisibleItemsRow(0, {
        0: { x: 200, y: 0, width: 100, height: 100 },
      }),
    ];
    cv['firstVisibleRow'] = 0;
    cv['lastVisibleRow'] = 0;
    const handler = vi.fn();
    cv.onLayoutSettled = handler;
    cv.state.onLayoutSettled = handler;
    const getSettledVisibleItemsSpy = vi.spyOn(cv, 'getSettledVisibleItems');

    cv['dispatchLayoutSettled']('test');

    expect(handler).toHaveBeenCalledWith({
      type: CollectionEventType.LayoutSettled,
      view: cv,
      firstVisibleRow: 0,
      lastVisibleRow: 0,
      reason: 'test',
    });
    expect(getSettledVisibleItemsSpy).not.toHaveBeenCalled();
  });

  it('clears a pending settled timer when reused', () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    cv['layoutSettledTimerId'] = 42;

    cv.onWillReuse();

    expect(clearTimeoutSpy).toHaveBeenCalledWith(42);
    expect(cv['layoutSettledTimerId']).toBeUndefined();
    clearTimeoutSpy.mockRestore();
  });
});

describe('CollectionView scroll insets', () => {
  let cv: CollectionViewView;

  beforeEach(() => {
    cv = new CollectionViewView();
    setupCollectionView(cv);
    cv.viewportHeight = 500;
    cv.floatingFocusAreaHeight = 500;
    cv['rows'] = [makeRow(0, 0), makeRow(1, 450)];
  });

  it('preserves legacy focus-area scroll bounds when insets are not configured', () => {
    cv.floatingFocusAreaHeight = 300;

    expect(cv.getContentMetrics()).toEqual({
      totalHeight: 850,
      viewportHeight: 500,
      currentOffset: 0,
      minScrollOffset: 0,
      maxScrollOffset: 550,
    });
    expect(cv.getFocusAreaBottom()).toBe(300);
  });

  it('adds bottom inset to the legacy maximum without shrinking the viewport', () => {
    cv.scrollInsets = { bottom: 92 };

    expect(cv.getContentMetrics()).toEqual({
      totalHeight: 850,
      viewportHeight: 500,
      currentOffset: 0,
      minScrollOffset: 0,
      maxScrollOffset: 442,
    });
    expect(cv.getFocusAreaBottom()).toBe(408);
  });

  it('uses viewport bounds only when inset scrolling is explicitly enabled', () => {
    cv.floatingFocusAreaHeight = 300;
    cv.scrollInsets = { bottom: 92 };

    expect(cv.getContentMetrics().maxScrollOffset).toBe(442);
    expect(cv.getFocusAreaBottom()).toBe(300);
  });

  it('adds top inset before content and normalizes invalid values', () => {
    cv.scrollInsets = { top: 24, bottom: Number.POSITIVE_INFINITY };

    expect(cv.getContentMetrics().minScrollOffset).toBe(-24);
    expect(cv.getScrollInsetBottom()).toBe(0);
    expect(cv.getFocusAreaTop()).toBe(24);

    cv.scrollInsets = { top: Number.NaN, bottom: -10 };
    expect(cv.getScrollInsetTop()).toBe(0);
    expect(cv.getScrollInsetBottom()).toBe(0);
  });

  it('keeps the drawable viewport full size while using native interaction insets for focus and rest positions', () => {
    cv.safeAreaBehavior = CollectionViewSafeAreaBehavior.FullViewportSafeFocus;
    cv.viewportWidth = 390;
    cv['safeAreaDevice'] = {
      screenInfo: {
        safeAreaInsets: { top: 44, right: 0, bottom: 34, left: 0 },
        interactionInsets: { top: 52, right: 18, bottom: 40, left: 16 },
      },
    } as any;

    expect(cv.viewportHeight).toBe(500);
    expect(cv.getScrollInsetTop()).toBe(52);
    expect(cv.getScrollInsetBottom()).toBe(40);
    expect(cv.getFocusAreaTop()).toBe(52);
    expect(cv.getFocusAreaBottom()).toBe(460);
    expect(cv.getFocusAreaLeft()).toBe(16);
    expect(cv.getFocusAreaRight()).toBe(372);
    expect(cv.getContentMetrics().minScrollOffset).toBe(-52);
    expect(cv.getContentMetrics().maxScrollOffset).toBe(390);
  });

  it('merges authored overlays with native interaction insets and falls back to drawing insets', () => {
    cv.safeAreaBehavior = CollectionViewSafeAreaBehavior.FullViewportSafeFocus;
    cv.viewportWidth = 390;
    cv.scrollInsets = { top: 80, right: 28, bottom: 12, left: 24 };
    cv['safeAreaDevice'] = {
      screenInfo: {
        safeAreaInsets: { top: 44, right: 0, bottom: 34, left: 0 },
      },
    } as any;

    expect(cv.getScrollInsetTop()).toBe(80);
    expect(cv.getScrollInsetBottom()).toBe(34);
    expect(cv.getFocusAreaLeft()).toBe(24);
    expect(cv.getFocusAreaRight()).toBe(362);
  });
});

describe('selectable supplementary headers', () => {
  beforeAll(() => {
    addWebGlobals();
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn(),
        },
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({})),
        },
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
      },
      __hs_ioc: {
        resolve: vi.fn().mockReturnValue(undefined),
      },
    });
  });

  function makeCollectionWithHeader(rowIndex = 0) {
    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);
    const header = {
      canReceiveFocus: vi.fn().mockReturnValue(true),
      setFocused: vi.fn(),
      getAudioGuideItem: vi.fn().mockReturnValue({ text: 'Featured shows' }),
      getInteractionBounds: vi.fn().mockReturnValue({ x: 0, y: rowIndex * 400, width: 1920, height: 50 }),
    };
    const rows = [makeRow(0, 0), makeRow(1, 400)];
    rows[rowIndex].getPointerItemIndex = vi.fn().mockReturnValue(0);
    rows[rowIndex].layout.headerSupplementaryView = header;
    cv.rows = rows;
    cv.focusedIndices = [rowIndex, 0];
    cv.collectionViewFocusManager = {
      applyCellViewStatus: vi.fn(),
      setFocusIndicatorSuppressed: vi.fn(),
      speakSupplementaryAudioGuideItem: vi.fn(),
    };
    cv.isInFocusChain = vi.fn().mockReturnValue(true);
    return { cv, header };
  }

  it('enters a selectable header on Up and returns to the remembered cell on Down', () => {
    const { cv, header } = makeCollectionWithHeader();

    expect(cv.onKeyPressUp(false, false)).toBe(true);
    expect(header.setFocused).toHaveBeenCalledWith(true);
    expect(cv.collectionViewFocusManager.setFocusIndicatorSuppressed).toHaveBeenCalledWith(true);
    expect(cv.collectionViewFocusManager.speakSupplementaryAudioGuideItem).toHaveBeenCalledWith({ text: 'Featured shows' });

    expect(cv.onKeyPressDown(false, false)).toBe(true);
    expect(header.setFocused).toHaveBeenLastCalledWith(false);
    expect(cv.focusedIndices).toEqual([0, 0]);
  });

  it('keeps short Up inside the current row when an interior item is available', () => {
    const { cv, header } = makeCollectionWithHeader();
    cv.focusedIndices = [0, 4];
    cv.rows[0].focusedIndex = 4;
    cv.rows[0].layout.getNextItemIndexWhenMovingVerticallyWithinRow = vi.fn().mockReturnValue(0);
    cv.startAnimatingBetweenIndices = vi.fn();

    expect(cv.onKeyPressUp(false, false)).toBe(true);
    expect(header.setFocused).not.toHaveBeenCalled();
    expect(cv.startAnimatingBetweenIndices).toHaveBeenCalledWith(0, 0, 0, false);
  });

  it('enters the next row selectable header before its remembered cell on Down', () => {
    const { cv, header } = makeCollectionWithHeader(1);
    cv.focusedIndices = [0, 0];
    cv.startAnimatingBetweenIndices = vi.fn();

    expect(cv.onKeyPressDown(false, false)).toBe(true);
    expect(header.setFocused).toHaveBeenCalledWith(true);
    expect(cv.collectionViewFocusManager.setFocusIndicatorSuppressed).toHaveBeenCalledWith(true);
    expect(cv.startAnimatingBetweenIndices).toHaveBeenCalledWith(1, 0, 0, false);
  });

  it('moves directly to the next row cell when its header is passive', () => {
    const { cv, header } = makeCollectionWithHeader(1);
    header.canReceiveFocus.mockReturnValue(false);
    cv.focusedIndices = [0, 0];
    cv.startAnimatingBetweenIndices = vi.fn();

    expect(cv.onKeyPressDown(false, false)).toBe(true);
    expect(header.setFocused).not.toHaveBeenCalled();
    expect(cv.startAnimatingBetweenIndices).toHaveBeenCalledWith(1, 0, 0, false);
  });

  it('completes the interaction queue for immediate header focus transitions', () => {
    const { cv, header } = makeCollectionWithHeader();
    const upEvent = { key: Key.Up, keyState: KeyState.Press, preventDefault: false } as any;

    cv.onInputEvent(upEvent);

    expect(upEvent.preventDefault).toBe(true);
    expect(header.setFocused).toHaveBeenLastCalledWith(true);
    expect(cv.interactions.isInteracting).toBe(false);
    expect(cv['isInternalRefocusing']).toBe(false);

    const downEvent = { key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any;
    cv.onInputEvent(downEvent);

    expect(downEvent.preventDefault).toBe(true);
    expect(header.setFocused).toHaveBeenLastCalledWith(false);
    expect(cv.interactions.isInteracting).toBe(false);
    expect(cv['isInternalRefocusing']).toBe(false);
  });

  it('preserves the next queued action when a replay enters a supplementary header', () => {
    const { cv, header } = makeCollectionWithHeader();
    const queuedUp = { type: CollectionViewInteractionType.press, key: Key.Up };
    cv.interactions.isInteracting = true;
    cv.interactions.addInteraction(queuedUp);
    cv.interactions.addInteraction(queuedUp);
    cv.interactions.addInteraction(queuedUp);

    cv['onInteractionComplete']('test');
    cv['_tick'](0);

    expect(header.setFocused).toHaveBeenLastCalledWith(true);
    expect(cv.interactions.nextActions).toEqual([queuedUp]);
    expect(cv['pendingInteractionReplay']).toEqual(queuedUp);
    expect(cv.interactions.isInteracting).toBe(true);
    expect(cv['isInternalRefocusing']).toBe(false);

    cv['_tick'](0);
    expect(cv.interactions.nextActions).toEqual([]);
    expect(cv['pendingInteractionReplay']).toEqual(queuedUp);
    expect(cv.interactions.isInteracting).toBe(true);

    cv['_tick'](0);
    expect(cv['pendingInteractionReplay']).toBeUndefined();
    expect(cv.interactions.isInteracting).toBe(false);
    expect(cv['isInternalRefocusing']).toBe(false);
  });

  it('preserves queued replay order when the first replay leaves a supplementary header', () => {
    const { cv, header } = makeCollectionWithHeader();
    const queuedDown = { type: CollectionViewInteractionType.press, key: Key.Down };
    cv.handleVerticalKeyPress = vi.fn().mockReturnValue(false);
    cv.onKeyPressUp(false, false);
    cv.interactions.isInteracting = true;
    cv.interactions.addInteraction(queuedDown);
    cv.interactions.addInteraction(queuedDown);

    cv['onInteractionComplete']('test');
    cv['_tick'](0);

    expect(header.setFocused).toHaveBeenLastCalledWith(false);
    expect(cv['pendingInteractionReplay']).toEqual(queuedDown);
    expect(cv.interactions.isInteracting).toBe(true);
    expect(cv['isInternalRefocusing']).toBe(false);

    cv['_tick'](0);
    expect(cv['pendingInteractionReplay']).toBeUndefined();
    expect(cv.interactions.isInteracting).toBe(false);
    expect(cv.handleVerticalKeyPress).toHaveBeenCalledWith(1, false, false);
  });

  it('replaces queued replay work when the user reverses direction', () => {
    const { cv } = makeCollectionWithHeader();
    const queuedUp = { type: CollectionViewInteractionType.press, key: Key.Up };
    const queuedDown = { type: CollectionViewInteractionType.press, key: Key.Down };
    cv.handleVerticalKeyPress = vi.fn().mockReturnValue(false);
    cv.interactions.isInteracting = true;
    cv.interactions.addInteraction(queuedUp);
    cv.interactions.addInteraction(queuedDown);

    expect(cv.interactions.nextActions).toEqual([queuedDown]);

    cv['onInteractionComplete']('test');
    cv['_tick'](0);

    expect(cv['pendingInteractionReplay']).toBeUndefined();
    expect(cv.interactions.nextActions).toEqual([]);
    expect(cv.interactions.isInteracting).toBe(false);
    expect(cv.handleVerticalKeyPress).toHaveBeenCalledWith(1, false, false);
  });

  it('lets Up from the first focused header reach the external focus resolver', () => {
    const { cv, header } = makeCollectionWithHeader();
    cv.handleVerticalKeyPress = vi.fn().mockReturnValue(false);

    cv.onInputEvent({ key: Key.Up, keyState: KeyState.Press, preventDefault: false } as any);
    const boundaryEvent = { key: Key.Up, keyState: KeyState.Press, preventDefault: false } as any;
    cv.onInputEvent(boundaryEvent);

    expect(boundaryEvent.preventDefault).toBe(false);
    expect(cv.handleVerticalKeyPress).toHaveBeenCalledWith(-1, false, false);
    expect(header.setFocused).toHaveBeenLastCalledWith(true);
    expect(cv.interactions.isInteracting).toBe(false);
  });

  it('gives a selectable header precedence over an authored Up-key DSL route', () => {
    const { cv, header } = makeCollectionWithHeader();
    cv.handleKeyPressByDSL = vi.fn().mockReturnValue(true);

    expect(cv.onKeyPressUp(false, false)).toBe(true);
    expect(header.setFocused).toHaveBeenCalledWith(true);
    expect(cv.handleKeyPressByDSL).not.toHaveBeenCalled();
  });

  it('leaves Left and Right unhandled while the header owns focus', () => {
    const { cv } = makeCollectionWithHeader();
    cv.onKeyPressUp(false, false);

    expect(cv.onKeyPressLeft(false, false)).toBe(false);
    expect(cv.onKeyPressRight(false, false)).toBe(false);
  });

  it('moves Up from a focused header to the previous focusable row', () => {
    const { cv } = makeCollectionWithHeader(1);
    cv.onKeyPressUp(false, false);
    cv.handleVerticalKeyPress = vi.fn().mockReturnValue(true);

    expect(cv.onKeyPressUp(false, false)).toBe(true);
    expect(cv.handleVerticalKeyPress).toHaveBeenCalledWith(-1, false, false);
  });

  it('dispatches one supplementary selection and no item selection on OK', () => {
    const { cv } = makeCollectionWithHeader();
    const onSupplementarySelected = vi.fn();
    const onItemSelected = vi.fn();
    cv.onSupplementarySelected = onSupplementarySelected;
    cv.onItemSelected = onItemSelected;
    cv.onKeyPressUp(false, false);

    expect(cv.onKeyPressOK(false)).toBe(true);
    expect(onSupplementarySelected).toHaveBeenCalledOnce();
    expect(onSupplementarySelected).toHaveBeenCalledWith(expect.objectContaining({
      type: 'supplementarySelected', kind: 'header', rowIndex: 0, view: cv,
    }));
    expect(onItemSelected).not.toHaveBeenCalled();
  });

  it('routes a pointer hit in header bounds through the same selection path', () => {
    const { cv } = makeCollectionWithHeader();
    const onSupplementarySelected = vi.fn();
    const onItemSelected = vi.fn();
    cv.onSupplementarySelected = onSupplementarySelected;
    cv.onItemSelected = onItemSelected;
    cv.getPointInLocalCoordinates = vi.fn((point: any) => point);
    cv.getPointerRowIndexAtLocalY = vi.fn().mockReturnValue(0);

    expect(cv.focusItemAtPoint({ x: 100, y: 25 }, { mode: 'press', commit: true })).toBe(true);
    expect(cv.onKeyPressOK(false)).toBe(true);
    expect(onSupplementarySelected).toHaveBeenCalledOnce();
    expect(onSupplementarySelected).toHaveBeenCalledWith(expect.objectContaining({ kind: 'header', rowIndex: 0 }));
    expect(onItemSelected).not.toHaveBeenCalled();
  });

  it('keeps passive headers outside the focus slot', () => {
    const { cv, header } = makeCollectionWithHeader();
    header.canReceiveFocus.mockReturnValue(false);
    cv.handleVerticalKeyPress = vi.fn().mockReturnValue(false);

    expect(cv.onKeyPressUp(false, false)).toBe(false);
    expect(header.setFocused).not.toHaveBeenCalled();
  });

  it('does not let a pointer hit on a passive header fall through to its row cell', () => {
    const { cv, header } = makeCollectionWithHeader();
    const onItemSelected = vi.fn();
    const onSupplementarySelected = vi.fn();
    header.canReceiveFocus.mockReturnValue(false);
    cv.onItemSelected = onItemSelected;
    cv.onSupplementarySelected = onSupplementarySelected;
    cv.getPointInLocalCoordinates = vi.fn((point: any) => point);
    cv.getPointerRowIndexAtLocalY = vi.fn().mockReturnValue(0);

    expect(cv.resolvePointerTarget({ x: 100, y: 25 })).toBeUndefined();
    expect(cv.focusItemAtPoint({ x: 100, y: 25 }, { mode: 'press', commit: true })).toBe(false);
    expect(onItemSelected).not.toHaveBeenCalled();
    expect(onSupplementarySelected).not.toHaveBeenCalled();
    expect(header.setFocused).not.toHaveBeenCalled();
  });

  it('recovers cell focus when recycling removes supplementary eligibility', () => {
    const { cv, header } = makeCollectionWithHeader();
    cv.onKeyPressUp(false, false);
    header.canReceiveFocus.mockReturnValue(false);

    cv.validateFocusedSupplementary();

    expect(header.setFocused).toHaveBeenLastCalledWith(false);
    expect(cv.collectionViewFocusManager.applyCellViewStatus)
      .toHaveBeenLastCalledWith(0, 0, true, false);
  });

  it('long-presses through mixed focusable headers without landing on the last row when released', () => {
    const headerA = {
      canReceiveFocus: vi.fn().mockReturnValue(true),
      setFocused: vi.fn(),
      getAudioGuideItem: vi.fn().mockReturnValue({ text: 'Header A' }),
      getInteractionBounds: vi.fn().mockReturnValue({ x: 0, y: 400, width: 1920, height: 50 }),
    };
    const headerB = {
      canReceiveFocus: vi.fn().mockReturnValue(true),
      setFocused: vi.fn(),
      getAudioGuideItem: vi.fn().mockReturnValue({ text: 'Header B' }),
      getInteractionBounds: vi.fn().mockReturnValue({ x: 0, y: 1200, width: 1920, height: 50 }),
    };
    const { cv } = makeCollectionWithHeader(0);
    const rows = [makeRow(0, 0), makeRow(1, 400), makeRow(2, 800), makeRow(3, 1200), makeRow(4, 1600)];
    rows[1].layout.headerSupplementaryView = headerA;
    rows[3].layout.headerSupplementaryView = headerB;
    cv.rows = rows;
    cv.numberOfItems = rows.length;
    cv.focusedIndices = [0, 0];
    cv.collectionViewFocusManager = {
      applyCellViewStatus: vi.fn(),
      setFocusIndicatorSuppressed: vi.fn(),
      speakSupplementaryAudioGuideItem: vi.fn(),
      beginLongPressFocusTransition: vi.fn(),
      endLongPressFocusTransition: vi.fn(),
      completeLongPressFocusTransition: vi.fn().mockReturnValue(false),
    };
    const startAnimating = vi.spyOn(cv, 'startAnimatingBetweenIndices').mockImplementation(() => {
      cv.isAnimating = true;
      cv.targetIndices = [4, 0];
    });

    const startEvent = { key: Key.Down, keyState: KeyState.LongPress, preventDefault: false } as any;
    cv.onInputEvent(startEvent);

    expect(startEvent.preventDefault).toBe(true);
    expect(headerA.setFocused).not.toHaveBeenCalled();
    expect(headerB.setFocused).not.toHaveBeenCalled();
    expect(cv.collectionViewFocusManager.beginLongPressFocusTransition).toHaveBeenCalledTimes(1);
    expect(startAnimating).toHaveBeenCalledWith(4, 0, 1, false);

    startAnimating.mockClear();
    startAnimating.mockImplementation(() => {
      cv.isAnimating = true;
      cv.targetIndices = [1, 0];
    });
    const stopEvent = { key: Key.Down, keyState: KeyState.LongPressEnd, preventDefault: false } as any;
    cv.onInputEvent(stopEvent);

    expect(stopEvent.preventDefault).toBe(true);
    expect(cv.collectionViewFocusManager.endLongPressFocusTransition).toHaveBeenCalledTimes(1);
    expect(startAnimating).toHaveBeenCalledWith(1, 0, 1, true);
    expect(startAnimating).not.toHaveBeenCalledWith(4, 0, 1, true);
    expect(cv.focusedIndices).toEqual([0, 0]);
  });

  it('lets a long press that started on a focusable header travel toward the last row', () => {
    const { cv, header } = makeCollectionWithHeader();
    cv.rows = [makeRow(0, 0), makeRow(1, 400), makeRow(2, 800)];
    cv.rows[0].layout.headerSupplementaryView = header;
    cv.numberOfItems = 3;
    cv.collectionViewFocusManager = {
      applyCellViewStatus: vi.fn(),
      setFocusIndicatorSuppressed: vi.fn(),
      speakSupplementaryAudioGuideItem: vi.fn(),
      beginLongPressFocusTransition: vi.fn(),
      endLongPressFocusTransition: vi.fn(),
      completeLongPressFocusTransition: vi.fn().mockReturnValue(false),
    };
    const startAnimating = vi.spyOn(cv, 'startAnimatingBetweenIndices').mockImplementation(() => {
      cv.isAnimating = true;
      cv.targetIndices = [2, 0];
    });
    expect(cv.onKeyPressUp(false, false)).toBe(true);
    expect(header.setFocused).toHaveBeenCalledWith(true);

    const startEvent = { key: Key.Down, keyState: KeyState.LongPress, preventDefault: false } as any;
    cv.onInputEvent(startEvent);
    expect(header.setFocused).toHaveBeenLastCalledWith(false);
    expect(cv.collectionViewFocusManager.beginLongPressFocusTransition).toHaveBeenCalledTimes(1);
    expect(startAnimating).toHaveBeenCalledWith(2, 0, 1, false);
    expect(cv.focusedIndices).toEqual([0, 0]);
  });

  it('travels toward the first row on Up long press instead of stopping on the current header', () => {
    const { cv, header } = makeCollectionWithHeader(1);
    cv.rows = [makeRow(0, 0), makeRow(1, 400), makeRow(2, 800)];
    cv.rows[1].layout.headerSupplementaryView = header;
    cv.numberOfItems = 3;
    cv.focusedIndices = [1, 0];
    cv.collectionViewFocusManager = {
      applyCellViewStatus: vi.fn(),
      setFocusIndicatorSuppressed: vi.fn(),
      speakSupplementaryAudioGuideItem: vi.fn(),
      beginLongPressFocusTransition: vi.fn(),
      endLongPressFocusTransition: vi.fn(),
      completeLongPressFocusTransition: vi.fn().mockReturnValue(false),
    };
    const startAnimating = vi.spyOn(cv, 'startAnimatingBetweenIndices').mockImplementation(() => {
      cv.isAnimating = true;
      cv.targetIndices = [0, 0];
    });
    const startEvent = { key: Key.Up, keyState: KeyState.LongPress, preventDefault: false } as any;

    cv.onInputEvent(startEvent);

    expect(header.setFocused).not.toHaveBeenCalledWith(true);
    expect(startAnimating).toHaveBeenCalledWith(0, 0, 1, false);
    expect(cv.focusedIndices).toEqual([1, 0]);
  });

  it('still lands on the next row header after a long-press stop', () => {
    const headerB = {
      canReceiveFocus: vi.fn().mockReturnValue(true),
      setFocused: vi.fn(),
      getAudioGuideItem: vi.fn().mockReturnValue({ text: 'Header B' }),
      getInteractionBounds: vi.fn().mockReturnValue({ x: 0, y: 800, width: 1920, height: 50 }),
    };
    const { cv } = makeCollectionWithHeader(0);
    const rows = [makeRow(0, 0), makeRow(1, 400), makeRow(2, 800)];
    rows[2].layout.headerSupplementaryView = headerB;
    cv.rows = rows;
    cv.numberOfItems = rows.length;
    cv.focusedIndices = [1, 0];
    cv.targetIndices = [1, 0];
    cv.collectionViewFocusManager = {
      applyCellViewStatus: vi.fn(),
      setFocusIndicatorSuppressed: vi.fn(),
      speakSupplementaryAudioGuideItem: vi.fn(),
      beginLongPressFocusTransition: vi.fn(),
      endLongPressFocusTransition: vi.fn(),
      completeLongPressFocusTransition: vi.fn().mockReturnValue(false),
    };
    vi.spyOn(cv, 'startAnimatingBetweenIndices').mockImplementation((
      targetRowIndex: number,
      targetItemIndex: number,
    ) => {
      cv.targetIndices = [targetRowIndex, targetItemIndex];
    });

    const stepEvent = { key: Key.Down, keyState: KeyState.Press, preventDefault: false } as any;
    cv.onInputEvent(stepEvent);

    expect(headerB.setFocused).toHaveBeenCalledWith(true);
    expect(cv.targetIndices[0]).toBe(2);
  });
});

describe('CollectionViewView.release', () => {
  const notificationCenterMock = {
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    dispatch: vi.fn(),
  };

  beforeAll(() => {
    addWebGlobals();
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn()
        },
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({}))
        },
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false)
        },
        notificationCenter: notificationCenterMock,
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          return undefined;
        })
      }
    });
  });

  beforeEach(() => {
    notificationCenterMock.subscribe.mockClear();
    notificationCenterMock.unsubscribe.mockClear();
    notificationCenterMock.dispatch.mockClear();
  });

  function makeCollectionViewForRelease() {
    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);
    cv.viewPhase = ViewPhase.Mounted;
    cv.viewBuilder = { release: vi.fn() };
    cv.renderer = undefined;
    cv.parent = undefined;
    cv.state = { ...(cv.state ?? {}), isSkeleton: true };
    cv.subViews = [{ id: 'sv1' }];
    cv.subViewsById = { sv1: {} };
    cv.children = [{ id: 'c1' }];
    cv.childrenById = { c1: {} };
    return cv;
  }

  it('returns immediately when viewPhase is already Unmounted', () => {
    const cv = makeCollectionViewForRelease();
    cv.viewPhase = ViewPhase.Unmounted;
    const onUnmountSpy = vi.spyOn(cv, 'onUnmount');

    cv.release();

    expect(onUnmountSpy).not.toHaveBeenCalled();
    expect(cv.viewBuilder.release).not.toHaveBeenCalled();
    expect(notificationCenterMock.subscribe).not.toHaveBeenCalled();
    expect(notificationCenterMock.unsubscribe).not.toHaveBeenCalled();
    expect(cv.subViews.length).toBe(1);
    onUnmountSpy.mockRestore();
  });

  it('unsubscribes via notification center when handlers were active before release', () => {
    const cv = makeCollectionViewForRelease();
    cv.notificationHandlers = [{ name: 'n', handler: vi.fn() }];

    notificationApi.toggleNotificationSubscription(cv, true);
    expect(notificationCenterMock.subscribe).toHaveBeenCalledTimes(1);

    cv.release();

    expect(notificationCenterMock.unsubscribe).toHaveBeenCalledTimes(1);
    expect(notificationCenterMock.unsubscribe).toHaveBeenCalledWith('n', expect.any(Function));
  });

  it('does not touch notification center when notificationHandlers is absent', () => {
    const cv = makeCollectionViewForRelease();
    delete cv.notificationHandlers;

    cv.release();

    expect(notificationCenterMock.subscribe).not.toHaveBeenCalled();
    expect(notificationCenterMock.unsubscribe).not.toHaveBeenCalled();
  });

  it('unmounts, releases via viewBuilder, clears subview and child maps, unobserves observables, and clears skeleton state', () => {
    const cv = makeCollectionViewForRelease();
    const removeObservers = vi.fn();
    cv.observableObjects = { someField: { removeObservers } };

    cv.release();

    expect(cv.timerService.unregisterTickable).toHaveBeenCalledWith(cv, cv.id);
    expect(cv.viewBuilder.release).toHaveBeenCalledTimes(1);
    expect(cv.viewBuilder.release).toHaveBeenCalledWith(cv);
    expect(cv.subViews).toEqual([]);
    expect(cv.subViewsById).toEqual({});
    expect(cv.children).toEqual([]);
    expect(cv.childrenById).toEqual({});
    expect(removeObservers).toHaveBeenCalledWith(cv);
    expect(cv.state.isSkeleton).toBe(false);
    expect(cv.viewPhase).toBe(ViewPhase.Unmounted);
  });

  it('cleans up rows and detaches datasource during release', () => {
    const cv = makeCollectionViewForRelease();
    const row = {
      isOnScreen: true,
      onExitScreen: vi.fn(),
      onWillRelease: vi.fn(),
    };
    const detachSpy = vi.spyOn(cv, 'detachFromDataSource').mockImplementation(() => {});
    cv.rows = [row];
    cv._dataSource = { removeListener: vi.fn() };

    cv.release();

    expect(row.onExitScreen).toHaveBeenCalledTimes(1);
    expect(cv.instancePool.release).toHaveBeenCalledWith(row);
    expect(cv.rows).toEqual([]);
    expect(detachSpy).toHaveBeenCalledTimes(1);
    expect(cv._dataSource).toBeUndefined();
  });

  it('clears datasource collectionView back-reference and BaseView release references on release', () => {
    const cv = makeCollectionViewForRelease();
    const clearCollectionView = vi.fn();
    const removeOnDataSourceChanged = vi.fn();
    cv._dataSource = { clearCollectionView, removeOnDataSourceChanged };
    cv._boundOnDataSourceChanged = vi.fn();
    cv.viewOwner = { id: 'owner' };
    cv.aggregateView = { id: 'agg' };
    cv.eventHandlers = { onItemSelected: vi.fn() };
    cv.state = { id: 'list', isSkeleton: true, customData: { retained: true } };

    cv.release();

    expect(removeOnDataSourceChanged).toHaveBeenCalledTimes(1);
    expect(clearCollectionView).toHaveBeenCalledWith(cv);
    expect(cv._dataSource).toBeUndefined();
    expect(cv.viewOwner).toBeUndefined();
    expect(cv.aggregateView).toBeUndefined();
    expect(cv.eventHandlers).toEqual({});
    expect(cv.state).toEqual({ id: '', isSkeleton: false });
  });

  it('does not run teardown again on a second release call', () => {
    const cv = makeCollectionViewForRelease();

    cv.release();
    cv.viewBuilder.release.mockClear();
    notificationCenterMock.subscribe.mockClear();
    notificationCenterMock.unsubscribe.mockClear();
    const onUnmountSpy = vi.spyOn(cv, 'onUnmount');

    cv.release();

    expect(onUnmountSpy).not.toHaveBeenCalled();
    expect(cv.viewBuilder.release).not.toHaveBeenCalled();
    expect(notificationCenterMock.subscribe).not.toHaveBeenCalled();
    expect(notificationCenterMock.unsubscribe).not.toHaveBeenCalled();
    onUnmountSpy.mockRestore();
  });
});

describe('CollectionView web renderer ownership regression', () => {
  function makeRendererOwnershipEnvironment() {
    const testGlobals: any = {
      __hs_container: {
        viewManager: new ViewManager(),
        timerService: {
          setTimer: vi.fn(),
          setTimeout: vi.fn(),
          clearTimeout: vi.fn(),
          clearInterval: vi.fn(),
          registerTickable: vi.fn(),
          unregisterTickable: vi.fn(),
        },
        instancePool: {
          get: vi.fn(),
          release: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({})),
        },
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
      },
    };
    prepareUITestEnv(testGlobals);
    const nodePool = new NodePool();
    testGlobals.__hs_container.nodePool = nodePool;

    return { testGlobals, nodePool };
  }

  function makeMountedCollectionView(
    environment = makeRendererOwnershipEnvironment(),
    contentIdPrefix = 'collection'
  ) {
    const { testGlobals, nodePool } = environment;

    const cv = new CollectionViewView() as any;
    setupCollectionView(cv);
    cv.nodePool = nodePool;
    cv.viewBuilder = { release: vi.fn() };
    cv.rows = [];
    cv.numberOfItems = 0;
    cv.renderer = cv.createRenderer();
    cv.viewPhase = ViewPhase.Mounted;
    cv.addFocusIndicatorRenderer();

    const containers = [cv.container, cv.stickyRowsContainer, cv.overlaysContainer];
    const retainedContent = containers.map((container: any, index: number) => {
      const child = CreateObject('roSGNode', 'Group');
      child.id = `retained_${contentIdPrefix}_content_${index}`;
      container.appendChild(child);
      return child;
    });

    return {
      cv,
      nodePool,
      scene: testGlobals.scene,
      renderer: cv.renderer,
      containers,
      retainedContent,
      focusIndicator: cv.collectionViewFocusManager.focusIndicatorPoster,
    };
  }

  it('leaves poster requests alone when navigation covers and uncovers a collection', () => {
    const env = makeRendererOwnershipEnvironment();
    const fragments = { suspendLoadingPosters: vi.fn(), resumeLoadingPosters: vi.fn(), scheduleWakePosterRecovery: vi.fn() };
    env.testGlobals.__hs_container.viewFragmentProvider = fragments;
    const { cv } = makeMountedCollectionView(env);
    cv.rows = [makeRow(0, 0)];
    cv.numberOfItems = 1;
    cv.hibernateView();
    cv.wakeView();
    expect(fragments.suspendLoadingPosters).not.toHaveBeenCalled();
    expect(fragments.resumeLoadingPosters).not.toHaveBeenCalled();
    expect(fragments.scheduleWakePosterRecovery).not.toHaveBeenCalled();
  });

  it.each([1, 2])('restores %i pinned headers and their cells before input on wake', (headerCount) => {
    const { cv } = makeMountedCollectionView();
    const headers = Array.from({ length: headerCount }, (_, index) => {
      const row = makeRow(index, index * 400);
      row.sectionHeader = true;
      row.sectionName = index === 0 ? 'titles' : 'seasons';
      row.parentSectionName = index === 0 ? '' : 'titles';
      row.tabGroupSelector = true;
      row.screenYPosition = index * 80;
      row.layout.renderedCells = [{ viewFragment: { view: CreateObject('roSGNode', 'Group') } }];
      return row;
    });
    const grid = makeRow(headerCount, headerCount * 400);
    grid.parentSectionName = headers[headerCount - 1].sectionName;
    grid.clippingRect = [0, 80 * headerCount, 1920, 800];
    cv.rows = [...headers, grid];
    cv.numberOfItems = cv.rows.length;
    cv.focusedIndices = [headerCount, 6];
    cv.virtualY = grid.renderedListPosition;
    cv.handleHeaderRowsIfNeeded(grid);
    expect(cv.getStickyRows().map((row: { index: number }) => row.index)).toEqual(headers.map(header => header.index));

    cv.hibernateView();
    for (const header of headers) header.render.mockClear();
    const jump = vi.spyOn(cv, 'jumpToRow');
    cv.wakeView();

    expect(cv.getStickyRows().map((row: { index: number }) => row.index)).toEqual(headers.map(header => header.index));
    for (const header of headers) {
      expect(header.isSticky).toBe(true);
      expect(header.container).toBe(cv.stickyRowsContainer);
      expect(header.layout.renderedCells[0].viewFragment.view.getParent()).toBe(cv.stickyRowsContainer);
      expect(header.render).toHaveBeenCalledWith(expect.objectContaining({ position: header.screenYPosition, isForced: true }));
    }
    expect(cv.container.clippingRect).toEqual(grid.clippingRect);
    expect(cv.focusedIndices).toEqual([headerCount, 6]);
    expect(cv.virtualY).toBe(grid.renderedListPosition);
    expect(jump).not.toHaveBeenCalled();
  });

  it('keeps a deliberately unpinned focused header in the scrolling container on wake', () => {
    const { cv } = makeMountedCollectionView();
    const header = makeRow(0, 0);
    header.sectionHeader = true;
    header.sectionName = 'titles';
    cv.rows = [header];
    cv.numberOfItems = 1;
    cv.hibernateView();
    cv.wakeView();

    expect(cv.getStickyRows()).toEqual([]);
    expect(header.container).toBe(cv.container);
    expect(header.isSticky).toBe(false);
  });

  it('drops hidden and removed pinned rows when data changes while hibernated', () => {
    const { cv } = makeMountedCollectionView();
    const outer = makeRow(0, 0, true);
    const inner = makeRow(1, 400, true);
    cv.rows = [outer, inner, makeRow(2, 800)];
    cv.numberOfItems = 3;
    cv.focusedIndices = [2, 0];
    cv.stickyRows = [outer, inner];
    cv.hibernateView();

    cv._dataSource = { getRows: () => cv.rows.map((row: { content: unknown }) => row.content) };
    cv.removeRowByIndex(1);
    outer.isHidden = true;
    cv.wakeView();

    expect(cv.getStickyRows()).toEqual([]);
    expect(outer.isSticky).toBe(false);
    expect(outer.container).toBe(cv.container);
    expect(inner.render).not.toHaveBeenCalled();
    expect(cv.container.clippingRect).toEqual([-1000, -1000, 3000000, 3000000]);
  });

  it('keeps two CollectionView child trees isolated while their pooled roots are reclaimed out of order', () => {
    const environment = makeRendererOwnershipEnvironment();
    const first = makeMountedCollectionView(environment, 'first_collection');
    const second = makeMountedCollectionView(environment, 'second_collection');
    const firstOwnedNodes = [...first.containers, first.focusIndicator];
    const secondOwnedNodes = [...second.containers, second.focusIndicator];

    expect(first.renderer).not.toBe(second.renderer);
    for (const firstNode of firstOwnedNodes) {
      expect(secondOwnedNodes).not.toContain(firstNode);
    }

    first.cv.hibernateView();
    const sharedHolder = firstOwnedNodes[0].getParent();
    expect(sharedHolder?.id).toBe('__hosannaCollectionViewRendererHolder');
    for (const node of firstOwnedNodes) {
      expect(node.getParent()).toBe(sharedHolder);
    }
    for (const node of secondOwnedNodes) {
      expect(node.getParent()).toBe(second.renderer);
    }

    second.cv.hibernateView();
    for (const node of [...firstOwnedNodes, ...secondOwnedNodes]) {
      expect(node.getParent()).toBe(sharedHolder);
    }

    let rendererHolderCount = 0;
    for (let index = 0; index < environment.testGlobals.scene.getChildCount(); index++) {
      if (environment.testGlobals.scene.getChild(index)?.id === '__hosannaCollectionViewRendererHolder') {
        rendererHolderCount++;
      }
    }
    expect(rendererHolderCount).toBe(1);

    // Wake the first view before the second, so the LIFO NodePool gives it the
    // second view's former root. Its own child tree must still be the one restored.
    first.cv.wakeView();
    expect(first.cv.renderer).toBe(second.renderer);
    for (const node of firstOwnedNodes) {
      expect(node.getParent()).toBe(first.cv.renderer);
    }
    for (const node of secondOwnedNodes) {
      expect(node.getParent()).toBe(sharedHolder);
    }

    second.cv.wakeView();
    expect(second.cv.renderer).toBe(first.renderer);
    expect(first.cv.renderer).not.toBe(second.cv.renderer);
    for (const node of secondOwnedNodes) {
      expect(node.getParent()).toBe(second.cv.renderer);
    }
    for (let index = 0; index < first.retainedContent.length; index++) {
      expect(first.retainedContent[index].getParent()).toBe(first.containers[index]);
      expect(second.retainedContent[index].getParent()).toBe(second.containers[index]);
    }
  });

  it('restores the parent index on wake and only uses -1 when detached', () => {
    const { cv } = makeMountedCollectionView();
    const attach = vi.spyOn(cv, 'addRendererToParentViewRenderer').mockImplementation(() => {});
    const parent = {
      index: 3,
      getChildIndex(child: CollectionViewView) {
        expect(child).toBe(cv);
        return this.index;
      },
    };
    cv.hibernateView();
    cv.parent = parent;
    cv.wakeView();
    expect(attach).toHaveBeenCalledWith(parent, 3);

    cv.parent = undefined;
    cv.hibernateView();
    cv.wakeView();
    expect(attach).toHaveBeenLastCalledWith(undefined, -1);

    cv.hibernateView();
    cv.parent = {};
    expect(() => cv.wakeView()).toThrow(/getChildIndex/);
    expect(attach).toHaveBeenCalledTimes(2);
  });

  it('keeps populated scrolling, sticky, overlay, and focus trees owned through repeated hibernate/wake cycles', () => {
    const harness = makeMountedCollectionView();
    let parkedSceneChildCount = -1;

    for (let cycle = 0; cycle < 3; cycle++) {
      harness.cv.hibernateView();

      for (const node of [...harness.containers, harness.focusIndicator]) {
        expect(node.getParent(), `cycle ${cycle}: ${node.id} became a parentless SceneGraph root`).toBeDefined();
      }
      for (let index = 0; index < harness.retainedContent.length; index++) {
        expect(harness.retainedContent[index].getParent()).toBe(harness.containers[index]);
      }

      if (parkedSceneChildCount === -1) {
        parkedSceneChildCount = harness.scene.getChildCount();
      } else {
        expect(harness.scene.getChildCount()).toBe(parkedSceneChildCount);
      }

      harness.cv.wakeView();

      expect(harness.cv.container).toBe(harness.containers[0]);
      expect(harness.cv.stickyRowsContainer).toBe(harness.containers[1]);
      expect(harness.cv.overlaysContainer).toBe(harness.containers[2]);
      for (const container of harness.containers) {
        expect(container.getParent()).toBe(harness.cv.renderer);
      }
    }
  });

  it('parks populated CollectionView children under an owner while returning a clean root Group to NodePool', () => {
    const harness = makeMountedCollectionView();

    harness.cv.release();

    for (const node of [...harness.containers, harness.focusIndicator]) {
      expect(node.getParent(), `${node.id} became a parentless SceneGraph root`).toBeDefined();
    }
    const nextGroupConsumer = harness.nodePool.get('Group');
    expect(nextGroupConsumer).toBe(harness.renderer);
    expect(nextGroupConsumer.getChildCount()).toBe(0);
  });
});
