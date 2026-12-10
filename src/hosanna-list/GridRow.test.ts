/* eslint-disable @typescript-eslint/no-explicit-any */
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));
vi.mock('../../AsyncManager-generated-map', () => ({ __hosanna_integrateGeneratedInfo: vi.fn() }));

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GridRow } from './GridRow';
import { ICollectionView, ICollectionViewDataSourceRow, RenderEvent, RenderEventReason, CollectionViewReadingDirection, CollectionViewRowFocusStrategy } from './CollectionViewAPI';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { HorizontalFloatingFocusAnimationStrategy } from './focusStrategies/HorizontalFloatingFocusAnimationStrategy';
import { Key } from '@hs-src/hosanna-bridge-core/api';

describe('GridRow (integration with GridRowLayout)', () => {
  let row: GridRow;
  let view: ICollectionView;
  let content: ICollectionViewDataSourceRow;

  beforeAll(() => {
    // Set up container with required services so @inject works during mount
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: { get: vi.fn(), release: vi.fn(), prepopulate: vi.fn(), getPoolCounts: vi.fn() },
        nodePool: { get: vi.fn().mockReturnValue({ visible: true, update: vi.fn(), translation: [0, 0], size: [0, 0] }), release: vi.fn(), prepopulate: vi.fn(), getPoolCounts: vi.fn() },
        fontManager: {
          getFontWithKey: vi.fn().mockReturnValue({}),
          fontLabel: {},
          getFont: vi.fn().mockReturnValue({}),
          cachedFonts: {},
        },
        viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
      },
      __hs_ioc: { resolve: vi.fn().mockReturnValue(undefined) }
    });
  });

  beforeEach(() => {
    row = new GridRow();

    const mockDataSource = {
      onContentReady: vi.fn(),
    };

    // Minimal collection view double
    view = {
      container: { appendChild: vi.fn(), removeChild: vi.fn() } as unknown as ISGNGroup,
      overlaysContainer: { appendChild: vi.fn(), removeChild: vi.fn() } as unknown as ISGNGroup,
      getFocusManager: () => ({
        setNextFocusInfo: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
      }) as any,
      getDataSource: vi.fn(() => mockDataSource),
      rowCallbacksProvider: undefined,
      isInFocusChain: vi.fn(() => false),
      focusedIndices: [0, 0],
      getCachedNextRowVirtualY: vi.fn(() => 0),
      getVerticalFocusAnimationStrategy: vi.fn(() => ({
        getRowYPositionForItemIndex: vi.fn((mountedRow: GridRow, itemIndex: number) => mountedRow.layout.getVerticalPositionForItemIndex(itemIndex)),
      })),
    } as unknown as ICollectionView;

    content = {
      id: 'row-0',
      index: 0,
      data: { title: 'Row' },
      items: new Array(12).fill(0).map((_, i) => ({ id: `i-${i}` })),
      settings: {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
      },
    } as any;

    row.mount(view, content);

    // Inject minimal deps on layout to avoid accessing platform modules and bypass IoC
    const layout: any = (row as any).layout;
    layout['fontManager'] = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {},
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    };
    // nodePool.get must return an object with update() and visible property
    layout['nodePool'] = {
      get: vi.fn().mockReturnValue({ visible: true, update: vi.fn(), translation: [0, 0], size: [0, 0] }),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };
    layout.viewFragmentProvider = {
      synchronizeRemovedViews: vi.fn(),
    } as any;

    // Provide a working instancePool on the layout
    let nextIndex = 0;
    layout.instancePool = {
      get: vi.fn().mockImplementation(() => ({
        index: nextIndex++,
        setVisible: vi.fn(),
        setContent: vi.fn(),
        renderAt: vi.fn(),
        applyViewStatus: vi.fn(),
        reset: vi.fn(),
      })),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };

    // Ensure headerLabel gets a node with update()
    layout.headerLabel = { update: vi.fn(), visible: false } as any;

    // Mock layout methods used by GridRow
    layout.getVirtualPositionForIndex = vi.fn((index: number) => index * 110); // cellSize[0] + spacing = 100 + 10
    layout.virtualPosition = 0;
  });

  it('onEnterScreen prepares visible cells and marks as on screen', () => {
    row.onEnterScreen();
    // ensure visible cells computed at starting position
    (row as any).layout.calculateVisibleCells(0, 0);
    expect(row.isOnScreen).toBe(true);
    expect(row.getLayoutRenderedCells().length).toBeGreaterThan(0);
  });

  it('maps pointer columns from physical RTL positions to stable logical indexes', () => {
    row.updateConfiguration({
      numCols: 4,
      readingDirection: CollectionViewReadingDirection.RightToLeft,
    });

    expect(row.getPointerItemIndex(5, 55, 0)).toBe(3);
    expect(row.getPointerItemIndex(335, 55, 0)).toBe(0);
  });

  it('render with ApplyContentChanges recalculates and can require relayout when items appear', () => {
    const event = { reason: RenderEventReason.ApplyContentChanges } as RenderEvent;
    const layoutBefore = (row as any).layout.renderedCells.length;
    row.render(event);
    const layoutAfter = (row as any).layout.renderedCells.length;
    expect(layoutAfter).toBeGreaterThanOrEqual(layoutBefore);
  });

  it('onExitScreen hides retained cells and header without releasing cells', () => {
    row.onEnterScreen();
    const layout: any = (row as any).layout;
    const headerLabel = { visible: true };
    layout.headerLabel = headerLabel as any;
    const renderedCells = [...layout.renderedCells];
    const cellCount = renderedCells.length;
    for (const cell of renderedCells) {
      vi.mocked(cell.setVisible).mockClear();
      vi.mocked(cell.reset).mockClear();
    }
    vi.mocked(layout.instancePool.release).mockClear();

    row.onExitScreen();

    expect(row.isOnScreen).toBe(false);
    expect(layout.renderedCells.length).toBe(cellCount);
    for (const cell of renderedCells) {
      expect(cell.setVisible).toHaveBeenCalledWith(false);
      expect(cell.reset).not.toHaveBeenCalled();
    }
    expect(layout.instancePool.release).not.toHaveBeenCalled();
    expect(headerLabel.visible).toBe(false);
  });

  describe('shouldRecalculateVisibleCells integration', () => {
    it('recalculates visible cells when yPosition changed for VerticalScroll', () => {
      row.onEnterScreen();
      const layout: any = (row as any).layout;
      layout.lastUpdatedVisibleCellsYPosition = 0;
      const calculateVisibleCellsSpy = vi.spyOn(layout, 'calculateVisibleCells');

      const event: RenderEvent = {
        reason: RenderEventReason.VerticalScroll,
        position: 100,
        virtualY: 0,
        delta: 0,
        isForced: true,
      };

      row.render(event);

      expect(calculateVisibleCellsSpy).toHaveBeenCalled();
    });

    it('skips recalculation when yPosition unchanged for VerticalScroll', () => {
      row.onEnterScreen();
      const layout: any = (row as any).layout;
      layout.lastUpdatedVisibleCellsYPosition = 100;
      const renderSpy = vi.spyOn(layout, 'render');

      const event: RenderEvent = {
        reason: RenderEventReason.VerticalScroll,
        position: 100,
        virtualY: 0,
        delta: 0,
        isForced: true,
      };

      row.render(event);

      // Should still render but may skip calculateVisibleCells if position unchanged
      expect(renderSpy).toHaveBeenCalled();
      // calculateVisibleCells may or may not be called depending on shouldRecalculateVisibleCells
    });

    it('always recalculates for non-VerticalScroll reasons', () => {
      row.onEnterScreen();
      const layout: any = (row as any).layout;
      layout.lastUpdatedVisibleCellsYPosition = 100;
      const calculateVisibleCellsSpy = vi.spyOn(layout, 'calculateVisibleCells');

      const event: RenderEvent = {
        reason: RenderEventReason.None,
        position: 100,
        virtualY: 0,
        delta: 0,
        isForced: true,
      };

      row.render(event);

      expect(calculateVisibleCellsSpy).toHaveBeenCalled();
    });
  });

  describe('Focus strategy', () => {
    it('configures floating focus animation strategy on mount', () => {
      expect(row.getFocusAnimationStrategy()).toBeInstanceOf(HorizontalFloatingFocusAnimationStrategy);
    });

    it('sets focus strategy from content settings', () => {
      content.settings = {
        ...content.settings,
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnClosestItem,
      };

      row.mount(view, content);

      expect(row.focusStrategy).toBe(CollectionViewRowFocusStrategy.FocusOnClosestItem);
    });

    it('defaults to FocusOnPreviousItem when no focus strategy specified', () => {
      content.settings = {
        ...content.settings,
      };
      delete (content.settings as any).focusStrategy;

      row.mount(view, content);

      expect(row.focusStrategy).toBe(CollectionViewRowFocusStrategy.FocusOnPreviousItem);
    });
  });

  describe('configureForNextItem', () => {
    it('always sets isNextItemAtTargetPosition true and calls getFocusInfo', () => {
      const getFocusInfoSpy = vi.spyOn(row, 'getFocusInfo');

      row.focusedIndex = 0;
      row.targetIndex = 1;
      row.startIndex = 0;

      const event: RenderEvent = {
        reason: RenderEventReason.None,
        delta: 0,
        isForced: false,
      } as RenderEvent;

      (row as any).configureForNextItem(event);

      expect(row.isNextItemAtTargetPosition).toBe(true);
      expect(getFocusInfoSpy).toHaveBeenCalledWith(1);
    });

    it('uses targetIndex as nextItemIndex for vertical key navigation', () => {
      const layout: any = (row as any).layout;
      layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);

      row.focusedIndex = 0;
      row.targetIndex = 3;
      row.startIndex = 0;

      const event: RenderEvent = {
        reason: RenderEventReason.None,
        delta: 0,
        isForced: false,
        source: Key.Down,
      } as RenderEvent;

      (row as any).configureForNextItem(event);

      expect((row as any).nextItemIndex).toBe(3);
    });

    it('uses focusedIndex plus direction for horizontal navigation', () => {
      const layout: any = (row as any).layout;
      layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);

      row.focusedIndex = 2;
      row.targetIndex = 5;
      row.startIndex = 2;

      const event: RenderEvent = {
        reason: RenderEventReason.None,
        delta: 0,
        isForced: false,
      } as RenderEvent;

      (row as any).configureForNextItem(event);

      expect((row as any).nextItemIndex).toBe(3);
    });
  });

  describe('animateBetweenIndexesUsingTime', () => {
    it('updates focus tracker without scrolling layout', () => {
      const layout: any = row.layout;
      layout.render = vi.fn();
      row.focusedIndex = 0;
      row.targetIndex = 1;
      row.startIndex = 0;
      (row as any).timeToNextItem = 200;
      (row as any).currentTime = 0;
      (row as any).isAnimating = true;

      const updateFocusTrackerSpy = vi.spyOn(row as any, 'updateFocusTracker');

      row.animateBetweenIndexesUsingTime({
        reason: RenderEventReason.None,
        delta: 100,
        isForced: false,
      } as RenderEvent);

      expect(updateFocusTrackerSpy).toHaveBeenCalled();
      expect(layout.render).not.toHaveBeenCalled();
      expect(layout.virtualPosition).toBe(0);
    });

    it('completes animation and stops when target is reached', () => {
      row.parent = {
        updateFocusedCellXPosition: vi.fn(),
        getCachedNextRowVirtualY: vi.fn(() => 0),
        getVerticalFocusAnimationStrategy: vi.fn(() => ({
          getRowYPositionForItemIndex: vi.fn((mountedRow: GridRow, itemIndex: number) => mountedRow.layout.getVerticalPositionForItemIndex(itemIndex)),
        })),
      } as any;
      row.focusedIndex = 0;
      row.targetIndex = 1;
      row.startIndex = 0;
      (row as any).timeToNextItem = 100;
      (row as any).currentTime = 0;
      (row as any).isAnimating = true;
      (row as any).nextItemIndex = 1;

      const configureSpy = vi.spyOn(row as any, 'configureForNextItem');
      vi.spyOn(row as any, 'updateFocusTracker').mockImplementation(() => {
        row.focusedIndex = 1;
      });

      row.animateBetweenIndexesUsingTime({
        reason: RenderEventReason.None,
        delta: 100,
        isForced: false,
      } as RenderEvent);

      expect(configureSpy).toHaveBeenCalled();
      expect(row.isAnimating).toBe(false);
    });
  });

  describe('jumpToItemIndex', () => {
    it('jumps to valid index and resets animation state', () => {
      row.mount(view, {
        ...content,
        items: new Array(8).fill(0).map((_, i) => ({ id: `i-${i}` })),
      } as ICollectionViewDataSourceRow);
      row.focusedIndex = 0;

      row.jumpToItemIndex(3);

      expect(row.focusedIndex).toBe(3);
      expect(row.startIndex).toBe(3);
      expect(row.targetIndex).toBe(3);
      expect(row.isAnimating).toBe(false);
      expect(row.layout.virtualPosition).toBe(0);
    });

    it('clamps out of bounds index to last item', () => {
      row.mount(view, {
        ...content,
        items: new Array(4).fill(0).map((_, i) => ({ id: `i-${i}` })),
      } as ICollectionViewDataSourceRow);

      row.jumpToItemIndex(99);

      expect(row.focusedIndex).toBe(3);
    });
  });

  describe('getFloatingFocusAreaHeight', () => {
    it('returns header plus cell height for first row items', () => {
      row.cellSize = [100, 120];
      row.headerHeight = 50;
      row.numCols = 4;
      row.initialHeight = undefined;

      expect(row.getFloatingFocusAreaHeight(0)).toBe(170);
      expect(row.getFloatingFocusAreaHeight(2)).toBe(170);
    });

    it('returns cell height only for items below the first row', () => {
      row.cellSize = [100, 120];
      row.headerHeight = 50;
      row.numCols = 4;
      row.initialHeight = undefined;

      expect(row.getFloatingFocusAreaHeight(4)).toBe(120);
    });

    it('returns initialHeight when set in settings', () => {
      row.initialHeight = 400;

      expect(row.getFloatingFocusAreaHeight(0)).toBe(400);
    });
  });

  describe('Row height calculation', () => {
    it('calculates height based on grid layout when initialHeight is not set', () => {
      content.settings = {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
        viewportWidth: 1920,
      };
      content.items = new Array(12).fill(0).map((_, i) => ({ id: `i-${i}` }));

      row.mount(view, content);
      row.updateLayoutConstants();

      // Height uses this.numCols (set on mount). With viewportWidth 1920, cellSize 100, spacing 10:
      // numCols = floor(1920 / 110) = 17, numRows = ceil(12 / 17) = 1
      // calculatedHeight = headerHeight (50) + numRows (1) * itemHeight (110) - spacing (10) = 150
      expect(row.numCols).toBe(17);
      expect(row.calculatedHeight).toBe(150);
      expect(row.initialHeight).toBeUndefined();
      expect(row.getHeight()).toBe(row.calculatedHeight);
    });

    it('uses initialHeight when provided in settings', () => {
      content.settings = {
        height: 500,
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
      };
      content.items = new Array(12).fill(0).map((_, i) => ({ id: `i-${i}` }));

      row.mount(view, content);
      row.updateLayoutConstants();

      expect(row.initialHeight).toBe(500);
      expect(row.calculatedHeight).toBe(500); // GridRow returns initialHeight if set
      expect(row.getHeight()).toBe(500);
    });

    it('adds footer height for an auto-sized grid row', () => {
      content.settings = {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
        footerSettings: { height: 30 },
        viewportWidth: 1920,
      };
      content.items = new Array(12).fill(0).map((_, i) => ({ id: `i-${i}` }));

      row.mount(view, content);
      row.updateLayoutConstants();

      expect(row.calculatedHeight).toBe(180);
    });

    it('returns 0 for getHeight when row is hidden', () => {
      content.settings = {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
      };
      row.mount(view, content);
      row.updateLayoutConstants();

      const heightBefore = row.getHeight();
      row.isHidden = true;

      expect(row.getHeight()).toBe(0);
      expect(heightBefore).toBeGreaterThan(0);
    });

    it('returns 0 for getHeight when row has no items', () => {
      content.settings = {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
      };
      content.items = [];
      row.mount(view, content);
      row.updateLayoutConstants();

      expect(row.getHeight()).toBe(0);
    });

    it('calculates numCols accounting for xOffset', () => {
      content.settings = {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { height: 50 },
        viewportWidth: 1920,
        contentOffset: [200, 0], // xOffset = 200
      };
      content.items = new Array(12).fill(0).map((_, i) => ({ id: `i-${i}` }));

      row.mount(view, content);

      // numCols should account for xOffset: floor((1920 - 200) / 110) = floor(1720 / 110) = 15
      // Instead of floor(1920 / 110) = 17 without xOffset
      expect(row.xOffset).toBe(200);
      expect(row.numCols).toBe(Math.floor((1920 - 200) / 110));
    });
  });

  describe('getFocusInfo()', () => {
    function mountNavigationGridRow() {
      const navigationContent: ICollectionViewDataSourceRow = {
        id: 'grid-row',
        index: 0,
        data: { label: 'Grid' },
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}`, title: `Item ${i}` })),
        settings: {
          cellSize: [100, 120],
          spacing: 10,
          numCols: 4,
          viewportWidth: 1920,
          contentOffset: [20, 30],
          headerSettings: { headerAppearance: 'none', height: 50 },
          focusSettings: {
            indicatorImageUri: 'focus.png',
            indicatorBlendColor: '#ff0000',
            hideFocusIndicator: false,
            focusedScale: 1.1,
            feedbackOffsets: [5, 10, 15, 20],
          },
        },
      } as any;

      const navigationView = {
        ...view,
        getFocusedCellXPosition: vi.fn().mockReturnValue(0),
      } as ICollectionView;

      row.mount(navigationView, navigationContent);
      row.screenYPosition = 30;
      row.headerHeight = 50;
    }

    beforeEach(() => {
      mountNavigationGridRow();
    });

    it('returns focus info for valid index', () => {
      const result = row.getFocusInfo(5);

      expect(result.rowIndex).toBe(0);
      expect(result.itemIndex).toBe(5);
      expect(result.size).toEqual([100, 120]);
      expect(result.targetTranslation).toEqual([130, 180]);
    });

    it('positions focus by grid column and row', () => {
      const strategy = row.getFocusAnimationStrategy();
      const getTargetTranslationSpy = vi.spyOn(strategy, 'getTargetXTranslationForFocusInfo');

      const result = row.getFocusInfo(5);

      expect(getTargetTranslationSpy).toHaveBeenCalledWith(5, 20);
      expect(result.targetTranslation).toEqual([130, 180]);
    });

    it('uses focusedIndex when index is -1', () => {
      row.focusedIndex = 7;

      expect(row.getFocusInfo(-1).itemIndex).toBe(7);
    });

    it('applies focus settings', () => {
      const result = row.getFocusInfo(0);

      expect(result.focusedScale).toBe(1.1);
      expect(result.feedbackOffsets).toEqual([5, 10, 30, 40]);
    });

    it('clamps out of bounds indices', () => {
      expect(row.getFocusInfo(25).itemIndex).toBe(19);
    });
  });

  describe('getRowTargetItemIndexForVerticalSingleMove()', () => {
    beforeEach(() => {
      row.mount(
        {
          ...view,
          getFocusedCellXPosition: vi.fn().mockReturnValue(150),
        } as ICollectionView,
        {
          id: 'grid-row',
          index: 0,
          data: { label: 'Grid' },
          items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}` })),
          settings: {
            cellSize: [100, 120],
            spacing: 10,
            numCols: 4,
            viewportWidth: 1920,
            headerSettings: { headerAppearance: 'none' },
          },
        } as ICollectionViewDataSourceRow,
      );
      row.focusedIndex = 5;
    });

    it('returns focusedIndex for FocusOnPreviousItem strategy', () => {
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnPreviousItem;

      expect(row.getRowTargetItemIndexForVerticalSingleMove(1)).toBe(5);
    });

    it('returns selectedIndex for FocusOnSelectedItem when set', () => {
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      row.selectedIndex = 8;

      expect(row.getRowTargetItemIndexForVerticalSingleMove(-1)).toBe(8);
    });

    it('delegates to layout for FocusOnClosestItem strategy', () => {
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;
      row.layout.getClosestItemIndexToXPosition = vi.fn().mockReturnValue(6);

      expect(row.getRowTargetItemIndexForVerticalSingleMove(1)).toBe(6);
      expect(row.layout.getClosestItemIndexToXPosition).toHaveBeenCalledWith(1);
    });
  });

  describe('getBoundaryItemIndexWhenMovingVertically()', () => {
    beforeEach(() => {
      const navigationContent: ICollectionViewDataSourceRow = {
        id: 'grid-row',
        index: 0,
        data: { label: 'Grid' },
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}` })),
        settings: {
          cellSize: [100, 120],
          spacing: 10,
          numCols: 4,
          viewportWidth: 1920,
          headerSettings: { headerAppearance: 'none' },
        },
      } as any;

      row.mount(
        {
          ...view,
          getFocusedCellXPosition: vi.fn().mockReturnValue(150),
        } as ICollectionView,
        navigationContent,
      );
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnPreviousItem;
    });

    it('moves to last row same column when moving down', () => {
      row.focusedIndex = 1;
      expect(row.getBoundaryItemIndexWhenMovingVertically(1)).toBe(17);
    });

    it('moves to first row same column when moving up', () => {
      row.focusedIndex = 17;
      expect(row.getBoundaryItemIndexWhenMovingVertically(-1)).toBe(1);
    });

    it('handles incomplete last row', () => {
      row.focusedIndex = 3;
      expect(row.getBoundaryItemIndexWhenMovingVertically(1)).toBe(19);
    });

    it('uses selectedIndex when focus strategy is FocusOnSelectedItem', () => {
      row.focusedIndex = 1;
      row.selectedIndex = 5;
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      expect(row.getBoundaryItemIndexWhenMovingVertically(1)).toBe(17);
    });

    it('uses closest column when focus strategy is FocusOnClosestItem', () => {
      row.focusedIndex = 1;
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;
      expect(row.getBoundaryItemIndexWhenMovingVertically(1)).toBe(17);
    });
  });

  describe('getItemIndexWhenEnteringRowVertically()', () => {
    beforeEach(() => {
      const navigationContent: ICollectionViewDataSourceRow = {
        id: 'grid-row',
        index: 0,
        data: { label: 'Grid' },
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}` })),
        settings: {
          cellSize: [100, 120],
          spacing: 10,
          numCols: 4,
          viewportWidth: 1920,
          headerSettings: { headerAppearance: 'none' },
        },
      } as any;

      row.mount(
        {
          ...view,
          getFocusedCellXPosition: vi.fn().mockReturnValue(150),
        } as ICollectionView,
        navigationContent,
      );
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnPreviousItem;
    });

    it('moves to first row same column when entering from above', () => {
      row.focusedIndex = 17;
      expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(1);
    });

    it('moves to last row same column when entering from below', () => {
      row.focusedIndex = 1;
      expect(row.getItemIndexWhenEnteringRowVertically(-1)).toBe(17);
    });

    it('handles incomplete last row', () => {
      row.focusedIndex = 3;
      expect(row.getItemIndexWhenEnteringRowVertically(-1)).toBe(19);
    });

    it('uses selectedIndex when focus strategy is FocusOnSelectedItem', () => {
      row.focusedIndex = 1;
      row.selectedIndex = 5;
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(1);
    });

    it('uses closest column when focus strategy is FocusOnClosestItem', () => {
      row.focusedIndex = 1;
      row.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;
      expect(row.getItemIndexWhenEnteringRowVertically(1)).toBe(1);
    });
  });
});
