/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));
vi.mock('../../AsyncManager-generated-map', () => ({ __hosanna_integrateGeneratedInfo: vi.fn() }));
vi.mock('@hs-src/hosanna-bridge-lib/decorators', () => ({
  inject: () => (target: any, _key: string) => void 0,
  injectObservable: vi.fn(),
  injectState: vi.fn(),
  injectFlag: vi.fn(),
  sgField: vi.fn(),
  sgFieldReadOnly: vi.fn(),
  platformGlobal: vi.fn(),
  platformAppGlobal: vi.fn(),
}));

import { BaseHosannaDevice } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDevice';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';

import { AppUtils } from '../hosanna-bridge-core/AppUtils';
import { HorizontalRow } from './HorizontalRow';
import { HorizontalRowLayout } from './HorizontalRowLayout';
import { CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow, RenderEventReason, type ICollectionView } from './CollectionViewAPI';
import { CollectionViewView } from './CollectionView';
import { GridRowLayout } from './GridRowLayout';

function makeCollectionRow(index: number, renderedListPosition: number) {
  return {
    index,
    nextItemIndex: 0,
    content: { settings: { screenPosition: [0, 0], contentOffset: [0, 0] }, id: `row${index}`, items: new Array(10).fill({}) },
    getHeight: () => 400,
    renderedListPosition,
    isOnScreen: true,
    render: vi.fn(),
    getFocusInfo: (itemIndex: number) => ({
      rowIndex: index,
      itemIndex,
      offset: [0, 0],
      size: [100, 100],
      imageUri: '',
      color: '#fff',
      feedbackOffsets: [0, 0, 0, 0],
      targetTranslation: [100, 0],
    }),
    cellSize: [100, 100],
    cellPadding: 10,
    numCols: 1,
    headerHeight: 50,
    xOffset: 0,
    screenYPosition: renderedListPosition,
    headerSettings: {},
    focusSettings: {},
    canPeekInto: false,
    peekAheadHeight: 0,
    loadingCellStyleKey: 'cells.regular',
    cellSettingsKey: 'cells.regular',
    layout: {
      getFocusInfo: () => ({
        rowIndex: index,
        itemIndex: 0,
        offset: [0, 0],
        size: [100, 100],
        imageUri: '',
        color: '#fff',
        feedbackOffsets: [0, 0, 0, 0],
        targetTranslation: [100, 0],
      }),
      cellSize: [100, 100] as [number, number],
      renderedCells: [] as any[],
      getScreenPositionForIndex: (itemIndex: number, offset: [number, number]) => [offset[0] + itemIndex * 50, offset[1]],
      getVerticalPositionForIndex: () => 0,
      getVerticalPositionForItemIndex: (itemIndex: number) => renderedListPosition + itemIndex * 100,
      getHorizontalVirtualPositionForIndex: (idx: number) => Math.max(0, idx) * 100,
      getVerticalCorrectedPositionForItemIndex: (itemIndex: number) => renderedListPosition + itemIndex * 100,
      numberOfItems: 10,
      virtualPosition: 0,
      isIndexInModifiedFloatingFocusAreaAtPosition: () => true,
      getNextItemIndexWhenMovingHorizontallyWithinRow: (direction: number) => Math.max(0, Math.min(9, direction)),
      getTargetItemIndexInHorizontalDirection: (direction: number) => Math.max(0, Math.min(9, direction)),
      getItemIndexWhenEnteringRowVertically: () => 0,
      getRowTargetItemIndexForVerticalSingleMove: () => 0,
      getNextItemIndexWhenMovingVerticallyWithinRow: () => -1,
      getVirtualRowIndex: () => 0,
      getVirtualRowsCount: () => 1,
      focusedIndex: 0,
    } as any,
    isHidden: false,
    /** Required: CollectionView.jumpToRow / isRowFocusable treat missing as non-focusable. */
    isFocusable: true,
    isSticky: false,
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
    getNextItemIndexWhenMovingVerticallyWithinRow: vi.fn().mockReturnValue(-1)
  } as any;
}

function setupCollectionView(cv: any) {
  cv.instancePool = {
    get: vi.fn(),
    release: vi.fn(),
    prepopulate: vi.fn(),
    getPoolCounts: vi.fn(() => ({})),
  };
  cv.timerService = {
    setTimer: vi.fn(),
    clearInterval: vi.fn(),
    registerTickable: vi.fn(),
    unregisterTickable: vi.fn(),
  };
  cv.collectionViewDSLManager = {
    onItemSelected: vi.fn(),
    onItemLongPressSelected: vi.fn(),
    onOptionsKeyPressed: vi.fn(),
    onItemFocused: vi.fn(),
    onItemBlurred: vi.fn(),
    onInputEvent: vi.fn().mockReturnValue(false),
  };
  cv.rowCallbacksProvider = {
    getCallbacksForRow: vi.fn().mockReturnValue(undefined),
  };
  cv.focusManager = {
    setFocus: vi.fn(),
    focusedView: {
      isDescendantOf: vi.fn().mockReturnValue(false),
    },
  };
  cv.container = { clippingRect: [0, 0, 1920, 1080] } as any;
}

describe('hosanna-list sanity: layout baselines', () => {
  let horizontalLayout: HorizontalRowLayout;
  let horizontalRow: HorizontalRow;
  let collectionView: ICollectionView;
  let rowContent: ICollectionViewDataSourceRow;
  let gridLayout: GridRowLayout;
  let mockGridRow: any;
  let mockGridCell: any;
  let cv: CollectionViewView;

  beforeAll(() => {
    addWebGlobals();

    const container: Record<string, unknown> = {
        sharedHosannaDevicePlaybackInfo: {},
        deviceLayout: { sync: vi.fn(), configure: vi.fn() },
        deviceRegistry: { read: vi.fn(), write: vi.fn(), delete: vi.fn() },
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
        viewFragmentProvider: {
          getViewFragmentForRow: vi.fn(() => ({
            view: {
              id: 'vf',
              translation: [0, 0],
              visible: true,
              update: vi.fn(),
              appendChild: vi.fn(),
              removeChild: vi.fn(),
              getParent: vi.fn(() => undefined),
            },
            viewStatus: 0,
          })),
          applyViewStatus: vi.fn((fragment, status) => {
            fragment.viewStatus = status;
          }),
        },
        nodePool: {
          get: vi.fn(() => ({ update: vi.fn(), visible: true, translation: [0, 0], size: [0, 0] })),
          release: vi.fn(),
          acquire: vi.fn(),
          forEach: vi.fn(),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({})),
          size: 0,
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({})),
          fontLabel: {} as any,
          getFont: vi.fn(() => ({})),
          cachedFonts: {},
        },
        collectionViewDSLManager: {
          onItemSelected: vi.fn(),
          onItemLongPressSelected: vi.fn(),
          onOptionsKeyPressed: vi.fn(),
          onItemFocused: vi.fn(),
          onItemBlurred: vi.fn(),
          onInputEvent: vi.fn().mockReturnValue(false),
        },
        rowCallbacksProvider: { getCallbacksForRow: vi.fn().mockReturnValue(undefined) },
        textToSpeechManager: { getEnabled: vi.fn().mockReturnValue(false), sayAudioItem: vi.fn() },
    };
    prepareUITestEnv({
      __hs_container: container,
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
    container.hosannaDevice = new BaseHosannaDevice();

    global.confirm = vi.fn().mockReturnValue(true);
  });

  beforeEach(() => {
    horizontalRow = new HorizontalRow();
    collectionView = {
      container: { appendChild: vi.fn(), removeChild: vi.fn() } as unknown as ISGNGroup,
      overlaysContainer: { appendChild: vi.fn(), removeChild: vi.fn() } as unknown as ISGNGroup,
      getFocusManager: () => ({
        setNextFocusInfo: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
      }) as any,
      getDataSource: vi.fn(() => ({ onContentReady: vi.fn() })),
      rowCallbacksProvider: undefined,
      isInFocusChain: vi.fn(() => false),
      focusedIndices: [0, 0],
    } as unknown as ICollectionView;
    rowContent = {
      id: 'row-0',
      index: 0,
      data: { title: 'Row' },
      items: new Array(10).fill(0).map((_, index) => ({ id: `item-${index}` })),
      settings: {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { headerAppearance: 'none' },
      },
    } as any;
    horizontalRow.mount(collectionView, rowContent);
    horizontalLayout = horizontalRow.layout;
    horizontalLayout.fontManager = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {} as any,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    } as any;
    horizontalLayout.nodePool = {
      get: vi.fn().mockReturnValue({ visible: true, update: vi.fn(), translation: [0, 0], size: [0, 0] }),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    } as any;
    let nextHorizontalIndex = 0;
    horizontalLayout.instancePool = {
      get: vi.fn().mockImplementation(() => ({
        index: nextHorizontalIndex++,
        setVisible: vi.fn(),
        setContent: vi.fn(),
        renderAt: vi.fn(),
        applyViewStatus: vi.fn(),
        reset: vi.fn(),
      })),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getClassDefaults: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    } as any;
    horizontalLayout.headerLabel = { update: vi.fn(), visible: false, translation: [0, 0], size: [0, 0] } as any;

    mockGridCell = {
      index: -1,
      row: null,
      item: null,
      setContent: vi.fn(),
      applyViewStatus: vi.fn(),
      renderAt: vi.fn(),
      setVisible: vi.fn(),
    };
    mockGridRow = {
      focusedIndex: 0,
      selectedIndex: -1,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      index: 0,
      renderedListPosition: 50,
      lastRenderedY: 0,
      viewportWidth: 1920,
      isOnScreen: true,
      height: 400,
      cellSize: [100, 120],
      cellPadding: 10,
      numCols: 4,
      headerHeight: 50,
      xOffset: 20,
      screenYPosition: 30,
      headerSettings: { headerAppearance: 'none' },
      focusSettings: {
        indicatorImageUri: 'focus.png',
        indicatorBlendColor: '#ff0000',
        hideFocusIndicator: false,
        focusedScale: 1.1,
        feedbackOffsets: [5, 10, 15, 20],
      },
      canPeekInto: false,
      peekAheadHeight: 0,
      loadingCellStyleKey: 'cells.regular',
      cellSettingsKey: 'cells.regular',
      id: 'row0',
      _hid: 'row0',
      targetIndex: 0,
      rowState: { type: 'ready' } as any,
      getFocusInfo: vi.fn(),
      getCellForIndex: vi.fn(),
      updateCellsViewStatus: vi.fn(),
      parent: {
        getFocusedCellXPosition: vi.fn().mockReturnValue(0),
        isInFocusChain: vi.fn(() => false),
        focusedIndices: [0, 0],
      },
      container: { appendChild: vi.fn(), removeChild: vi.fn() },
      content: {
        id: 'row0',
        data: { label: 'Grid' },
        settings: {
          cellSize: [100, 120],
          spacing: 10,
          numCols: 4,
          headerSettings: { headerAppearance: 'none' },
          contentOffset: [20, 30],
          focusSettings: {
            indicatorImageUri: 'focus.png',
            indicatorBlendColor: '#ff0000',
            hideFocusIndicator: false,
            focusedScale: 1.1,
            feedbackOffsets: [5, 10, 15, 20],
          },
        },
        items: new Array(20).fill(0).map((_, index) => ({ id: `grid-${index}`, title: `Item ${index}` })),
      },
    };
    gridLayout = new GridRowLayout();
    gridLayout.instancePool = {
      get: vi.fn(() => mockGridCell),
      release: vi.fn(),
    } as any;
    gridLayout.nodePool = {
      get: vi.fn().mockImplementation(() => ({
        id: '',
        visible: true,
        update: vi.fn(function (this: any, props: any) {
          Object.assign(this, props);
        }),
        appendChild: vi.fn(),
        translation: [0, 0],
        text: '',
        width: 0,
        height: 0,
      })),
      release: vi.fn(),
    } as any;
    gridLayout.fontManager = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {} as any,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    } as any;
    gridLayout.viewFragmentProvider = {
      getViewFragmentByStyleKey: vi.fn(),
      appendChild: vi.fn(),
      markFragmentForRemoval: vi.fn(),
      releaseFragment: vi.fn(),
    } as any;
    gridLayout.assignRow(mockGridRow);

    cv = new CollectionViewView();
    setupCollectionView(cv);
    const cvMutable = cv as any;
    cvMutable.rows = [makeCollectionRow(0, 0), makeCollectionRow(1, 450), makeCollectionRow(2, 900)];
    cvMutable.numberOfItems = 3;
    cvMutable.focusedIndices = [0, 0];
    cvMutable.virtualY = 0;
    cvMutable.viewportHeight = 1080;
    cvMutable.collectionViewFocusManager = {
      setAndRenderFocusInfo: vi.fn(),
      applyFocusToRow: vi.fn(),
      applyCellViewStatus: vi.fn(),
      setNextFocusInfo: vi.fn(),
      renderNextFocusInfo: vi.fn(),
    } as any;
  });

  it('sanity: HorizontalRowLayout handles variable-width visibility and focus', () => {
    horizontalRow.isVariableWidth = true;
    horizontalRow.floatingFocusAreaWidth = 1920;
    horizontalRow.xOffset = 20;
    horizontalRow.cellPadding = 10;
    horizontalLayout.setCellWidthsAndPositions(
      [150, 200, 120, 180, 160, 140, 130, 150, 160, 140],
      [0, 150, 350, 470, 650, 810, 950, 1080, 1230, 1390],
    );

    horizontalLayout.calculateVisibleCells(0, 0, false);

    expect(horizontalLayout.renderedCells.length).toBeGreaterThan(0);
    expect(horizontalLayout.getHorizontalVirtualPositionForIndex(2)).toBe(350);
    expect(horizontalLayout.isIndexInModifiedFloatingFocusAreaAtPosition(1, 0)).toBe(true);
  });

  it('sanity: GridRowLayout calculates visible cells and renders grid positions', () => {
    (gridLayout as any).configureCell = vi.fn((index: number) => ({
      ...mockGridCell,
      index,
      renderAt: vi.fn(),
      setVisible: vi.fn(),
    }));

    gridLayout.calculateVisibleCells(260, -260);
    // Header-aware vertical visibility can include the first grid row at this scroll offset (indices 0–19).
    expect((gridLayout as any).configureCell).toHaveBeenCalledTimes(20);
    expect(gridLayout.renderedCells).toHaveLength(20);

    gridLayout.renderedCells = [
      { ...mockGridCell, index: 0, renderAt: vi.fn() },
      { ...mockGridCell, index: 1, renderAt: vi.fn() },
      { ...mockGridCell, index: 4, renderAt: vi.fn() },
    ];

    gridLayout.render({
      position: 100,
      virtualY: 240,
      delta: 0,
      reason: RenderEventReason.None,
      isForced: false,
    });

    expect(gridLayout.virtualPosition).toBe(240);
    expect(gridLayout.renderedCells[0].renderAt).toHaveBeenCalledWith(20, -90);
    expect(gridLayout.renderedCells[1].renderAt).toHaveBeenCalledWith(130, -90);
    expect(gridLayout.renderedCells[2].renderAt).toHaveBeenCalledWith(20, 40);
  });

  it('sanity: CollectionView jumpToRow clamps indices and applies focus', () => {
    const updateRowVisibilitySpy = vi.spyOn(cv as any, 'updateRowVisibility');
    const renderVisibleRowsSpy = vi.spyOn(cv as any, 'renderVisibleRows');
    cv._isInFocusChain = true;

    cv.jumpToRow(1, 2);

    expect(cv.focusedIndices).toEqual([1, 2]);
    expect((cv as any).startIndices).toEqual([1, 2]);
    expect((cv as any).targetIndices).toEqual([1, 2]);
    expect(updateRowVisibilitySpy).toHaveBeenCalled();
    expect(renderVisibleRowsSpy).toHaveBeenCalled();
    expect(cv.collectionViewFocusManager.setAndRenderFocusInfo).toHaveBeenCalled();
    expect(cv.collectionViewFocusManager.applyFocusToRow).toHaveBeenCalledWith(true);
  });
});
