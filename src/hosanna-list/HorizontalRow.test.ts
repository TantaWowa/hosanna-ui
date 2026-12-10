/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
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
import { HorizontalRow } from './HorizontalRow';
import { HorizontalFloatingFocusAnimationStrategy } from './focusStrategies/HorizontalFloatingFocusAnimationStrategy';
import { ICollectionView, ICollectionViewDataSourceRow, RenderEvent, RenderEventReason, RowCallbackType, CollectionViewDataSourceType, CollectionViewReadingDirection, CollectionViewRowFocusStrategy, RowFocusAnimationStrategy } from './CollectionViewAPI';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';

function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

describe('HorizontalRow', () => {
  let row: HorizontalRow;
  let view: ICollectionView;
  let content: ICollectionViewDataSourceRow;

  beforeAll(() => {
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
    row = new HorizontalRow();

    const mockDataSource = {
      onContentReady: vi.fn(),
    };

    view = {
      container: { appendChild: vi.fn(), removeChild: vi.fn() } as unknown as ISGNGroup,
      overlaysContainer: { appendChild: vi.fn(), removeChild: vi.fn() } as unknown as ISGNGroup,
      getFocusManager: () => ({
        setNextFocusInfo: vi.fn(),
        renderWhileMovingBetweenItems: vi.fn(),
      }) as any,
      getDataSource: vi.fn().mockReturnValue(mockDataSource),
      getVerticalFocusAnimationStrategy: () => ({
        getRowYPositionForItemIndex: vi.fn().mockReturnValue(0),
      }) as any,
      getCachedNextRowVirtualY: vi.fn().mockReturnValue(0),
      rowCallbacksProvider: undefined,
      isInFocusChain: vi.fn(() => false),
      focusedIndices: [0, 0],
    } as unknown as ICollectionView;

    content = {
      id: 'row-0',
      index: 0,
      data: { title: 'Row' },
      items: new Array(10).fill(0).map((_, i) => ({ id: `i-${i}` })),
      settings: {
        cellSize: [100, 100],
        spacing: 10,
        headerSettings: { headerAppearance: 'none' },
      },
    } as any;

    row.mount(view, content);

    const layout: any = (row as any).layout;
    layout['fontManager'] = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {},
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    };
    layout['nodePool'] = {
      get: vi.fn().mockReturnValue({ visible: true, update: vi.fn(), translation: [0, 0], size: [0, 0] }),
      release: vi.fn(),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };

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

    layout.headerLabel = { update: vi.fn(), visible: false } as any;

    // Mock layout methods used by row animation and rendering
    layout.getHorizontalVirtualPositionForIndex = vi.fn((index: number) => index * 110);
    layout.getVirtualPositionForIndex = layout.getHorizontalVirtualPositionForIndex;
    layout.isIndexInModifiedFloatingFocusAreaAtPosition = vi.fn((index: number, virtualPosition: number) => {
      const itemVirtualPos = index * 110;
      return itemVirtualPos >= virtualPosition && itemVirtualPos < virtualPosition + 1920;
    });
    layout.virtualPosition = 0;
  });

  describe('configure', () => {
    it('sets isVariableWidth from content settings', () => {
      content.settings = {
        ...content.settings,
        isVariableWidth: true,
      };

      row.mount(view, content);

      expect(row.isVariableWidth).toBe(true);
    });

    it('defaults to false when isVariableWidth not set', () => {
      content.settings = {
        ...content.settings,
      };
      delete (content.settings as any).isVariableWidth;

      row.mount(view, content);

      expect(row.isVariableWidth).toBe(false);
    });
  });

  describe('getCellWidthForIndex', () => {
    it('delegates to layout.getCellWidth for variable width rows', () => {
      row.isVariableWidth = true;
      const layout = row.layout;
      layout.setCellWidthsAndPositions([150, 200, 120], [0, 150, 350]);

      expect(row.getCellWidthForIndex(0)).toBe(150);
      expect(row.getCellWidthForIndex(1)).toBe(200);
    });

    it('returns cellSize width for non-variable width rows', () => {
      row.isVariableWidth = false;
      row.cellSize = [100, 100];

      expect(row.getCellWidthForIndex(0)).toBe(100);
    });
  });

  describe('getFocusInfo', () => {
    it('uses variable cell width in focus info for variable width rows', () => {
      row.isVariableWidth = true;
      row.cellSize = [100, 100];
      row.screenYPosition = 0;
      row.headerHeight = 0;
      row.xOffset = 20;
      row.index = 0;
      row.layout.setCellWidthsAndPositions([150, 200, 120], [0, 150, 350]);

      const focusInfo = row.getFocusInfo(1);

      expect(focusInfo.itemIndex).toBe(1);
      expect(focusInfo.size).toEqual([200, 100]);
      expect(focusInfo.targetTranslation).toEqual([20, 0]);
    });

    it('uses row.cellSize for non-variable width rows', () => {
      row.isVariableWidth = false;
      row.cellSize = [100, 100];
      row.screenYPosition = 0;
      row.headerHeight = 0;
      row.xOffset = 20;
      row.index = 0;

      const focusInfo = row.getFocusInfo(0);

      expect(focusInfo.size).toEqual([100, 100]);
      expect(focusInfo.targetTranslation).toEqual([20, 0]);
    });

    it('supports mixed cell styles and mixed focus settings for edge button cells', () => {
      content.items = [
        {
          id: 'previous',
          cellSettingsKey: 'cells.railLinkButton',
          focusSettings: { hideFocusIndicator: true },
        },
        { id: 'tile-0', cellSettingsKey: 'cells.poster' },
        {
          id: 'more',
          cellSettingsKey: 'cells.railLinkButton',
          focusSettings: { hideFocusIndicator: true },
        },
      ] as any;
      content.settings = {
        ...content.settings,
        useMixedCellStyleKeys: true,
        useMixedFocusSettings: true,
        cellSettingsKey: 'cells.poster',
        focusSettings: {
          hideFocusIndicator: false,
          indicatorImageUri: 'pkg:/row-focus.9.png',
        },
      };
      row.onWillReuse();
      row.mount(view, content);

      const previousButtonFocusInfo = row.getFocusInfo(0);
      const tileFocusInfo = row.getFocusInfo(1);
      const moreButtonFocusInfo = row.getFocusInfo(2);

      expect(row.useMixedCellStyleKeys).toBe(true);
      expect(row.useMixedFocusSettings).toBe(true);
      expect(previousButtonFocusInfo.hideFocusIndicator).toBe(true);
      expect(tileFocusInfo.hideFocusIndicator).toBe(false);
      expect(tileFocusInfo.imageUri).toBe('pkg:/row-focus.9.png');
      expect(moreButtonFocusInfo.hideFocusIndicator).toBe(true);
    });
  });

  describe('floating focus animation strategy', () => {
    let strategy: HorizontalFloatingFocusAnimationStrategy;

    beforeEach(() => {
      row.setFocusAnimationStrategy(new HorizontalFloatingFocusAnimationStrategy(row, row.layout));
      strategy = row.getFocusAnimationStrategy() as HorizontalFloatingFocusAnimationStrategy;
    });

    it('scrolls when next item right edge is past floating focus area', () => {
      row.floatingFocusAreaWidth = 200;
      row.xOffset = 0;
      row.layout.virtualPosition = 0;
      row.nextItemIndex = 1;
      vi.spyOn(row, 'getCellWidthForIndex').mockReturnValue(100);

      strategy.configureForNextItem({} as RenderEvent, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBeCloseTo(
        10 * easedPercentToNextItem(0.5),
      );
    });

    it('keeps layout virtual position when next item fits in floating focus area', () => {
      row.layout.virtualPosition = 50;
      row.nextItemIndex = 1;
      strategy.configureForNextItem({} as RenderEvent, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 0.5)).toBe(50);
    });
  });

  describe('animateBetweenIndexesUsingTime', () => {
    beforeEach(() => {
      row.setFocusAnimationStrategy(new HorizontalFloatingFocusAnimationStrategy(row, row.layout));
    });

    it('updates layout virtual position via floating focus strategy when scrolling', () => {
      row.floatingFocusAreaWidth = 200;
      row.xOffset = 0;
      row.focusedIndex = 0;
      row.targetIndex = 1;
      row.startIndex = 0;
      (row as any).currentTime = 0;
      row.isAnimating = false;
      row.layout.virtualPosition = 0;
      row.layout.isIndexInModifiedFloatingFocusAreaAtPosition = vi.fn().mockReturnValue(false);

      const event: RenderEvent = {
        reason: RenderEventReason.None,
        delta: 100,
        isForced: false,
      } as RenderEvent;

      (row as any).configureForNextItem(event);
      row.animateBetweenIndexesUsingTime(event);

      expect(row.layout.virtualPosition).toBeGreaterThan(0);
      expect(row.isAnimating).toBe(true);
    });
  });

  describe('leading-edge entry focus', () => {
    it.each([
      [CollectionViewReadingDirection.LeftToRight, 35, 205],
      [CollectionViewReadingDirection.RightToLeft, -85, 215],
    ])('uses retained geometry in %s reading order', (readingDirection, virtualPosition, expectedX) => {
      const testRow = new HorizontalRow();
      const safeView = {
        ...view,
        getFocusAreaLeft: () => 60,
        getFocusAreaRight: () => 380,
      };
      const items = [
        { id: '0' },
        { id: '1', isLoadingItem: true },
        { id: '2' },
        { id: '3' },
      ];
      testRow.mount(safeView, {
        ...content,
        items,
        settings: {
          ...content.settings,
          cellSize: [100, 100],
          spacing: 10,
          contentOffset: [20, 0],
          readingDirection,
          focusSettings: { horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
          focusStrategy: CollectionViewRowFocusStrategy.FocusOnLeadingEdgeItem,
        },
      });
      testRow.layout.virtualPosition = virtualPosition;

      expect(testRow.layout.renderedCells).toHaveLength(0);
      expect(testRow.resolveVerticalEntryItemIndex(3)).toBe(2);
      expect(testRow.getFocusInfo(2).targetTranslation[0]).toBe(expectedX);
      expect(testRow.layout.virtualPosition).toBe(virtualPosition);

      items[2] = { id: '2', isLoadingItem: true };
      items[3] = { id: '3', isLoadingItem: true };
      expect(testRow.resolveVerticalEntryItemIndex(2)).toBe(2);
      expect(testRow.getFocusInfo(2).targetTranslation[0]).toBe(170);

      testRow.floatingFocusAreaWidth = 65;
      expect(testRow.resolveVerticalEntryItemIndex(3)).toBe(3);
    });
  });

  describe('mount', () => {
    it.each([
      ['fixed LTR', RowFocusAnimationStrategy.Fixed, CollectionViewReadingDirection.LeftToRight, 60, 160],
      ['hybrid LTR', RowFocusAnimationStrategy.Hybrid, CollectionViewReadingDirection.LeftToRight, 60, 160],
      ['floating LTR', RowFocusAnimationStrategy.Floating, CollectionViewReadingDirection.LeftToRight, 60, 160],
      ['fixed RTL', RowFocusAnimationStrategy.Fixed, CollectionViewReadingDirection.RightToLeft, 280, 380],
      ['hybrid RTL', RowFocusAnimationStrategy.Hybrid, CollectionViewReadingDirection.RightToLeft, 280, 380],
      ['floating RTL', RowFocusAnimationStrategy.Floating, CollectionViewReadingDirection.RightToLeft, 280, 380],
    ])('rests the initial %s item at the interaction-safe leading edge', (
      _label,
      horizAnimSettings,
      readingDirection,
      expectedLeft,
      expectedRight,
    ) => {
      const testRow = new HorizontalRow();
      const safeView = {
        ...view,
        getFocusAreaLeft: vi.fn().mockReturnValue(60),
        getFocusAreaRight: vi.fn().mockReturnValue(380),
      } as unknown as ICollectionView;
      const testContent = {
        ...content,
        settings: {
          ...content.settings,
          viewportWidth: 400,
          floatingFocusAreaWidth: 400,
          contentOffset: [20, 0],
          readingDirection,
          focusSettings: { horizAnimSettings },
        },
      } as ICollectionViewDataSourceRow;

      testRow.mount(safeView, testContent);

      const itemLeft = testRow.layout.getHorizontalVirtualPositionForIndex(0)
        - testRow.layout.virtualPosition
        + testRow.xOffset;
      expect(itemLeft).toBe(expectedLeft);
      expect(itemLeft + testRow.getCellWidthForIndex(0)).toBe(expectedRight);
    });

    it('reapplies the RTL safe-leading position when variable-width metrics reset the row', () => {
      const testRow = new HorizontalRow();
      const safeView = {
        ...view,
        getFocusAreaLeft: vi.fn().mockReturnValue(60),
        getFocusAreaRight: vi.fn().mockReturnValue(380),
      } as unknown as ICollectionView;
      const testContent = {
        ...content,
        items: content.items.slice(0, 4),
        settings: {
          ...content.settings,
          viewportWidth: 400,
          floatingFocusAreaWidth: 400,
          contentOffset: [20, 0],
          readingDirection: CollectionViewReadingDirection.RightToLeft,
          isVariableWidth: true,
        },
      } as ICollectionViewDataSourceRow;

      testRow.mount(safeView, testContent);
      testRow.layout.virtualPosition = 0;
      testRow.layout.setCellWidthsAndPositions([100, 100, 100, 100], [0, 110, 220, 330]);

      const itemLeft = testRow.layout.getHorizontalVirtualPositionForIndex(0)
        - testRow.layout.virtualPosition
        + testRow.xOffset;
      expect(itemLeft).toBe(280);
      expect(itemLeft + testRow.getCellWidthForIndex(0)).toBe(380);
    });

    it('should invoke OnVariableWidthContentReady callback when content is ready and isVariableWidth is true', () => {
      const testRow = new HorizontalRow();
      const testContent: ICollectionViewDataSourceRow = {
        ...content,
        settings: {
          ...content.settings,
          isVariableWidth: true,
        },
        dataSourceConfig: undefined,
        remoteItemsUrl: undefined,
      } as any;

      const invokeRowCallbacksSpy = vi.spyOn(testRow, 'invokeRowCallbacks');

      testRow.mount(view, testContent);

      expect(invokeRowCallbacksSpy).toHaveBeenCalledWith(
        RowCallbackType.OnVariableWidthContentReady,
        testContent
      );
    });

    it('should not invoke OnVariableWidthContentReady when content needs remote loading', () => {
      const testRow = new HorizontalRow();
      const testContent: ICollectionViewDataSourceRow = {
        ...content,
        settings: {
          ...content.settings,
          isVariableWidth: true,
        },
        dataSourceConfig: {
          type: CollectionViewDataSourceType.Dynamic,
          url: 'https://api.example.com/data',
        },
      } as any;

      const invokeRowCallbacksSpy = vi.spyOn(testRow, 'invokeRowCallbacks');

      testRow.mount(view, testContent);

      expect(invokeRowCallbacksSpy).not.toHaveBeenCalledWith(
        RowCallbackType.OnVariableWidthContentReady,
        expect.any(Object)
      );
    });

    it('should not invoke OnVariableWidthContentReady when isVariableWidth is false', () => {
      const testRow = new HorizontalRow();
      const testContent: ICollectionViewDataSourceRow = {
        ...content,
        settings: {
          ...content.settings,
          isVariableWidth: false,
        },
        dataSourceConfig: undefined,
        remoteItemsUrl: undefined,
      } as any;

      const invokeRowCallbacksSpy = vi.spyOn(testRow, 'invokeRowCallbacks');

      testRow.mount(view, testContent);

      expect(invokeRowCallbacksSpy).not.toHaveBeenCalledWith(
        RowCallbackType.OnVariableWidthContentReady,
        expect.any(Object)
      );
    });

    it('should not invoke OnVariableWidthContentReady when has legacy remoteItemsUrl', () => {
      const testRow = new HorizontalRow();
      const testContent: ICollectionViewDataSourceRow = {
        ...content,
        settings: {
          ...content.settings,
          isVariableWidth: true,
        },
        dataSourceConfig: undefined,
        remoteItemsUrl: 'https://api.example.com/data',
      } as any;

      const invokeRowCallbacksSpy = vi.spyOn(testRow, 'invokeRowCallbacks');

      testRow.mount(view, testContent);

      expect(invokeRowCallbacksSpy).not.toHaveBeenCalledWith(
        RowCallbackType.OnVariableWidthContentReady,
        expect.any(Object)
      );
    });
  });

  describe('invokeRowCallbacks', () => {
    it('should handle OnVariableWidthContentReady callback and call setCellWidthsAndPositions', () => {
      const mockHandler = vi.fn().mockReturnValue({
        widths: [100, 150, 200],
        positions: [0, 110, 270],
      });

      const mockCallbacks = {
        [RowCallbackType.OnVariableWidthContentReady]: mockHandler,
      };

      view.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue(mockCallbacks),
      } as any;

      const layout: any = (row as any).layout;
      layout.setCellWidthsAndPositions = vi.fn();

      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);

      expect(view.rowCallbacksProvider?.getCallbacksForRow).toHaveBeenCalledWith(content);
      expect(mockHandler).toHaveBeenCalledWith(row, content);
      expect(layout.setCellWidthsAndPositions).toHaveBeenCalledWith(
        [100, 150, 200],
        [0, 110, 270]
      );
    });

    it('should return early when no callbacks provider exists', () => {
      view.rowCallbacksProvider = undefined as any;

      const layout: any = (row as any).layout;
      layout.setCellWidthsAndPositions = vi.fn();

      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);

      expect(layout.setCellWidthsAndPositions).not.toHaveBeenCalled();
    });

    it('should return early when no callbacks are defined for row', () => {
      view.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue(undefined),
      } as any;

      const layout: any = (row as any).layout;
      layout.setCellWidthsAndPositions = vi.fn();

      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);

      expect(layout.setCellWidthsAndPositions).not.toHaveBeenCalled();
    });

    it('should return early when callback handler is not a function', () => {
      const mockCallbacks = {
        [RowCallbackType.OnVariableWidthContentReady]: 'not a function',
      };

      view.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue(mockCallbacks),
      } as any;

      const layout: any = (row as any).layout;
      layout.setCellWidthsAndPositions = vi.fn();

      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);

      expect(layout.setCellWidthsAndPositions).not.toHaveBeenCalled();
    });

    it('should return early when callback handler is undefined', () => {
      const mockCallbacks = {
        [RowCallbackType.OnMount]: vi.fn(),
        // OnVariableWidthContentReady is missing
      };

      view.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue(mockCallbacks),
      } as any;

      const layout: any = (row as any).layout;
      layout.setCellWidthsAndPositions = vi.fn();

      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);

      expect(layout.setCellWidthsAndPositions).not.toHaveBeenCalled();
    });

    it('should delegate to base class for other callback types', () => {
      const mockHandler1 = vi.fn();
      const mockHandler2 = vi.fn();
      const mockCallbacks = {
        [RowCallbackType.OnMount]: [mockHandler1, mockHandler2],
      };

      view.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue(mockCallbacks),
      } as any;

      row.invokeRowCallbacks(RowCallbackType.OnMount, content);

      // Base class should call all handlers in the array
      expect(mockHandler1).toHaveBeenCalledWith(row, content);
      expect(mockHandler2).toHaveBeenCalledWith(row, content);
    });

    it('should handle callback that returns empty arrays', () => {
      const mockHandler = vi.fn().mockReturnValue({
        widths: [],
        positions: [],
      });

      const mockCallbacks = {
        [RowCallbackType.OnVariableWidthContentReady]: mockHandler,
      };

      view.rowCallbacksProvider = {
        getCallbacksForRow: vi.fn().mockReturnValue(mockCallbacks),
      } as any;

      const layout: any = (row as any).layout;
      layout.setCellWidthsAndPositions = vi.fn();

      row.invokeRowCallbacks(RowCallbackType.OnVariableWidthContentReady, content);

      expect(layout.setCellWidthsAndPositions).toHaveBeenCalledWith([], []);
    });
  });
});
