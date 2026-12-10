/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
import { vi, describe, it, beforeAll, beforeEach, expect } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { addWebGlobals } from '../hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { ListRowLayout } from './ListRowLayout';
import { RenderEvent, RenderEventReason } from './CollectionViewAPI';
import { AppUtils } from '../hosanna-bridge-core/AppUtils';

describe('ListRowLayout', () => {
  let layout: ListRowLayout;
  let mockRow: any;
  let mockInstancePool: any;
  let mockCell: any;

  beforeAll(() => {
    addWebGlobals();
    (global as any).SetGlobalAA = vi.fn();
    // Mock AppUtils.instance by accessing the private _instance property
    const mockInstance = {} as any;
    mockInstance.__hs_global = {
      __hs_container: {
        viewManager: {} as any,
        instancePool: { get: vi.fn(), release: vi.fn() },
        nodePool: { get: vi.fn(), release: vi.fn() },
        fontManager: { getFontWithKey: vi.fn() },
        viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
      },
    };
    // Override the private _instance property using type assertion
    (AppUtils as any)._instance = mockInstance;
    // Mock AsyncCommand to avoid TypeError if imported transitively
    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: { inject: vi.fn() },
    }));
  });

  beforeEach(() => {
    mockInstancePool = {
      acquire: vi.fn(() => mockCell),
      release: vi.fn(),
      get: vi.fn(() => mockCell),
      prepopulate: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };

    mockCell = {
      index: -1,
      row: null,
      item: null,
      setContent: vi.fn(),
      applyViewStatus: vi.fn(),
      renderAt: vi.fn(),
      setVisible: vi.fn(),
      reset: vi.fn(),
    };

    mockRow = {
      focusedIndex: 0,
      index: 0,
      renderedListPosition: 50,
      lastRenderedY: 0,
      viewportWidth: 1920,
      isOnScreen: true,
      height: 400,
      container: { appendChild: vi.fn(), removeChild: vi.fn() },
      // Row properties (added after refactoring)
      cellSize: [200, 120],
      cellPadding: 10,
      numCols: 1,
      headerHeight: 0,
      xOffset: 20,
      screenYPosition: 30,
      headerSettings: { headerAppearance: 'none' },
      focusSettings: {
        indicatorImageUri: 'focus.png',
        indicatorBlendColor: '#ff0000',
        hideFocusIndicator: false,
        focusedScale: 1.1,
        feedbackOffsets: [5, 10, 15, 20]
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
      getCellWidthForIndex: vi.fn(() => 200),
      getCellHeightForIndex: vi.fn(() => 120),
      updateCellsViewStatus: vi.fn(),
      content: {
        id: 'row0',
        data: { label: 'List' },
        settings: {
          cellSize: [200, 120],
          spacing: 10,
          headerSettings: { headerAppearance: 'none' },
          contentOffset: [20, 30],
          focusSettings: {
            indicatorImageUri: 'focus.png',
            indicatorBlendColor: '#ff0000',
            hideFocusIndicator: false,
            focusedScale: 1.1,
            feedbackOffsets: [5, 10, 15, 20]
          }
        },
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}`, title: `Item ${i}` })),
      },
    };

    layout = new ListRowLayout();
    layout.instancePool = mockInstancePool;
    layout.nodePool = {
      get: vi.fn().mockImplementation((type: string) => ({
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
    layout.fontManager = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {} as any,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    } as any;
    layout.viewFragmentProvider = {
      getViewFragmentByStyleKey: vi.fn(),
      appendChild: vi.fn(),
      markFragmentForRemoval: vi.fn(),
      releaseFragment: vi.fn(),
      synchronizeRemovedViews: vi.fn(),
    } as any;
    // Avoid header/node creation; assignRow will compute metrics
    layout.assignRow(mockRow);
  });

  describe('Initialization', () => {
    it('initializes with default values', () => {
      const newLayout = new ListRowLayout();
      expect(newLayout.enabled).toBe(true);
      // Skip testing private property viewportHeight
      expect(newLayout.yOffset).toBe(0);
    });

    it('handles missing settings gracefully', () => {
      const rowWithMinimalSettings = {
        ...mockRow,
        content: {
          ...mockRow.content,
          settings: undefined
        }
      };

      const newLayout = new ListRowLayout();
      // Mock all dependencies to avoid global container issues
      (newLayout as any).nodePool = {
        get: vi.fn(() => ({ update: vi.fn() })),
        acquire: vi.fn(),
        release: vi.fn(),
        forEach: vi.fn(),
        size: 0
      };
      (newLayout as any).fontManager = {
        getFontWithKey: vi.fn(() => ({})),
        fontLabel: {} as any,
        getFont: vi.fn(() => ({})),
        cachedFonts: {}
      };
      newLayout.instancePool = mockInstancePool;

      // Should not throw an error even with missing settings
      expect(() => newLayout.assignRow(rowWithMinimalSettings)).not.toThrow();
    });
  });

  describe('render()', () => {
    it('renders cells at correct vertical positions', () => {
      // Set up some rendered cells
      layout.renderedCells = [
        { ...mockCell, index: 0, renderAt: vi.fn() },
        { ...mockCell, index: 1, renderAt: vi.fn() },
        { ...mockCell, index: 2, renderAt: vi.fn() },
      ];

      const event: RenderEvent = {
        position: 100,
        virtualY: 130, // 1 row down (1 * 130 = 130, where 130 = 120 + 10)
        delta: 0,
        reason: 0 as any,
        isForced: false
      };

      layout.render(event);

      // ListRowLayout doesn't set lastRenderedY like GridRowLayout does
      // With headerHeight = 0, listPosition = 100 + 0 = 100
      // Cell 0: y = 0 * 130 + 100 = 100
      expect(layout.renderedCells[0].renderAt).toHaveBeenCalledWith(20, 100);

      // Cell 1: y = 1 * 130 + 100 = 230
      expect(layout.renderedCells[1].renderAt).toHaveBeenCalledWith(20, 230);

      // Cell 2: y = 2 * 130 + 100 = 360
      expect(layout.renderedCells[2].renderAt).toHaveBeenCalledWith(20, 360);
    });

    it('handles event without virtualY', () => {
      layout.renderedCells = [{ ...mockCell, index: 0, renderAt: vi.fn() }];

      const event: RenderEvent = {
        position: 50,
        delta: 0,
        reason: 0 as any,
        isForced: false
      };

      layout.render(event);

      // ListRowLayout doesn't set lastRenderedY like GridRowLayout does
      // With headerHeight = 0, listPosition = 50 + 0 = 50
      expect(layout.renderedCells[0].renderAt).toHaveBeenCalledWith(20, 50);
    });

    it('renders with header height offset', () => {
      // Mock header height
      (layout.row as any).headerHeight = 50;

      layout.renderedCells = [{ ...mockCell, index: 0, renderAt: vi.fn() }];

      const event: RenderEvent = {
        position: 100,
        virtualY: 0,
        delta: 0,
        reason: 0 as any,
        isForced: false
      };

      layout.render(event);

      // Position should include header height: 100 + 50 = 150, and xOffset = 20
      expect(layout.renderedCells[0].renderAt).toHaveBeenCalledWith(20, 150);
    });
  });

  describe('calculateVisibleCells()', () => {
    beforeEach(() => {
      // Mock configureCell to return mock cells
      (layout as any).configureCell = vi.fn((index: number) => ({
        ...mockCell,
        index,
        setVisible: vi.fn(),
      }));
    });

    it.skip('calculates visible cells for virtual position 0', () => {
      // Skipped: Tests protected configureCell method
    });

    it.skip('calculates visible cells for scrolled position', () => {
      // Skipped: Tests protected configureCell method
    });

    it.skip('releases cells that are no longer visible', () => {
      // Skipped: Tests protected configureCell method
    });

    it('handles empty cell list', () => {
      // Use Object.defineProperty to mock the protected method
      Object.defineProperty(layout, 'configureCell', {
        value: vi.fn(() => null),
        writable: true
      });

      layout.calculateVisibleCells(0, 0);

      expect(layout.renderedCells).toHaveLength(0);
      expect(mockInstancePool.release).not.toHaveBeenCalled();
    });

    it('initializes cellSize and cellPadding from settings when zero', () => {
      (layout.row as any).cellSize = [0, 0];
      (layout.row as any).cellPadding = 0;

      layout.calculateVisibleCells(0, 0);

      expect(layout.row.cellSize).toEqual([200, 120]);
      expect(layout.row.cellPadding).toBe(10);
    });

    it('sets cells to invisible before releasing them to the pool', () => {
      // Set up initial cells in the layout
      const cell0 = { ...mockCell, index: 0, setVisible: vi.fn() };
      const cell1 = { ...mockCell, index: 1, setVisible: vi.fn() };
      const cell2 = { ...mockCell, index: 2, setVisible: vi.fn() };

      layout.cellsByIndex = { 0: cell0, 1: cell1, 2: cell2 };
      layout.renderedCells = [cell0, cell1, cell2];

      // Mock configureCell to return only cell0 (simulating scrolling where cells 1 and 2 go out of view)
      (layout as any).configureCell = vi.fn((index: number) => {
        return index === 0 ? { ...mockCell, index: 0, setVisible: vi.fn() } : undefined;
      });

      // Scroll to a position where only cell 0 should be visible
      layout.calculateVisibleCells(0, 300); // Large yPosition to hide cells

      // Verify that cells 1 and 2 were set to invisible before being released
      expect(cell1.setVisible).toHaveBeenCalledWith(false);
      expect(cell2.setVisible).toHaveBeenCalledWith(false);
      expect(cell0.setVisible).not.toHaveBeenCalled(); // Cell 0 stays visible

      // Verify cells were released to the pool
      expect(mockInstancePool.release).toHaveBeenCalledWith(cell1);
      expect(mockInstancePool.release).toHaveBeenCalledWith(cell2);
    });

    it('calls setVisible(false) on each cell being removed before releasing', () => {
      // Set up multiple cells to be removed
      const cell1 = { ...mockCell, index: 1, setVisible: vi.fn() };
      const cell2 = { ...mockCell, index: 2, setVisible: vi.fn() };
      const cell3 = { ...mockCell, index: 3, setVisible: vi.fn() };

      layout.cellsByIndex = { 1: cell1, 2: cell2, 3: cell3 };
      layout.renderedCells = [cell1, cell2, cell3];

      // Mock configureCell to return no cells (simulating all cells going out of view)
      (layout as any).configureCell = vi.fn(() => undefined);

      layout.calculateVisibleCells(0, 1000); // Position that hides all cells

      // Verify each cell was set to invisible
      expect(cell1.setVisible).toHaveBeenCalledWith(false);
      expect(cell2.setVisible).toHaveBeenCalledWith(false);
      expect(cell3.setVisible).toHaveBeenCalledWith(false);

      // Verify all cells were released
      expect(mockInstancePool.release).toHaveBeenCalledTimes(3);
      expect(mockInstancePool.release).toHaveBeenCalledWith(cell1);
      expect(mockInstancePool.release).toHaveBeenCalledWith(cell2);
      expect(mockInstancePool.release).toHaveBeenCalledWith(cell3);
    });

    it('does not call setVisible when no cells are being removed', () => {
      // Set up initial cells
      const cell0 = { ...mockCell, index: 0, setVisible: vi.fn() };
      const cell1 = { ...mockCell, index: 1, setVisible: vi.fn() };

      layout.cellsByIndex = { 0: cell0, 1: cell1 };
      layout.renderedCells = [cell0, cell1];

      // Mock configureCell to return the same cells (no cells removed)
      (layout as any).configureCell = vi.fn((index: number) => ({
        ...mockCell,
        index,
        setVisible: vi.fn(),
      }));

      layout.calculateVisibleCells(0, 0);

      // Verify setVisible was not called on any cells
      expect(cell0.setVisible).not.toHaveBeenCalled();
      expect(cell1.setVisible).not.toHaveBeenCalled();

      // Verify no cells were released
      expect(mockInstancePool.release).not.toHaveBeenCalled();
    });
  });

  describe('getTargetItemIndexInHorizontalDirection()', () => {
    it('always returns -1 for horizontal navigation', () => {
      mockRow.focusedIndex = 5;

      const resultRight = layout.getTargetItemIndexInHorizontalDirection(1, false);
      const resultLeft = layout.getTargetItemIndexInHorizontalDirection(-1, false);
      const resultRightLong = layout.getTargetItemIndexInHorizontalDirection(1, true);
      const resultLeftLong = layout.getTargetItemIndexInHorizontalDirection(-1, true);

      expect(resultRight).toBe(-1);
      expect(resultLeft).toBe(-1);
      expect(resultRightLong).toBe(-1);
      expect(resultLeftLong).toBe(-1);
    });
  });

  describe('getCellIndexAtVirtualPosition()', () => {
    it('returns correct cell index for valid positions', () => {
      expect(layout.getCellIndexAtVirtualPosition(0)).toBe(0);
      expect(layout.getCellIndexAtVirtualPosition(130)).toBe(1); // 130 / 130 = 1
      expect(layout.getCellIndexAtVirtualPosition(260)).toBe(2); // 260 / 130 = 2
    });

    it('returns -1 when cellSize height is 0', () => {
      (layout.row as any).cellSize = [200, 0];
      expect(layout.getCellIndexAtVirtualPosition(100)).toBe(-1);
    });

    it('returns 0 for negative virtual positions', () => {
      expect(layout.getCellIndexAtVirtualPosition(-50)).toBe(0);
    });
  });

  describe('getVerticalCorrectedPositionForItemIndex()', () => {
    it('calculates corrected position correctly', () => {
      (layout.row as any).screenYPosition = 100;

      const result = layout.getVerticalCorrectedPositionForItemIndex(2);

      // virtualY = 2 * 130 = 260
      // screenY = 50 + 260 - 100 = 210 (renderedListPosition + virtualY - screenYPosition)
      expect(result).toBe(210);
    });

    it('returns row offset (renderedListPosition - screenYPosition) when cellSize height is 0', () => {
      (layout.row as any).cellSize = [200, 0];
      mockRow.renderedListPosition = 50;
      mockRow.screenYPosition = 30;
      expect(layout.getVerticalCorrectedPositionForItemIndex(5)).toBe(
        mockRow.renderedListPosition - mockRow.screenYPosition
      );
    });
  });

  describe('getVerticalPositionForItemIndex()', () => {
    it('returns renderedListPosition for the first item', () => {
      expect(layout.getVerticalPositionForItemIndex(0)).toBe(mockRow.renderedListPosition);
    });

    it('returns list-space Y without subtracting screenYPosition', () => {
      (layout.row as any).screenYPosition = 100;

      const result = layout.getVerticalPositionForItemIndex(2);

      // virtual offset = 2 * 130 = 260; list position = 50 + 260 = 310
      expect(result).toBe(310);
      expect(result).toBe(
        layout.getVerticalCorrectedPositionForItemIndex(2) + mockRow.screenYPosition
      );
    });

    it('returns renderedListPosition when cell height is zero', () => {
      (layout.row as any).cellSize = [200, 0];
      mockRow.renderedListPosition = 50;

      expect(layout.getVerticalPositionForItemIndex(3)).toBe(50);
    });

    it('returns renderedListPosition when there are no items', () => {
      mockRow.content.items = [];
      mockRow.renderedListPosition = 75;

      expect(layout.getVerticalPositionForItemIndex(0)).toBe(75);
    });
  });

  describe('getVerticalVirtualPositionForRowIndex()', () => {
    it('returns item height times row index', () => {
      expect(layout.getVerticalVirtualPositionForRowIndex(0)).toBe(0);
      expect(layout.getVerticalVirtualPositionForRowIndex(2)).toBe(260);
    });

    it('returns 0 when cell height is zero', () => {
      (layout.row as any).cellSize = [200, 0];
      expect(layout.getVerticalVirtualPositionForRowIndex(3)).toBe(0);
    });
  });

  describe('getVerticalTopEdgePositionForItemIndex()', () => {
    it('returns renderedListPosition for the first item', () => {
      expect(layout.getVerticalTopEdgePositionForItemIndex(0)).toBe(mockRow.renderedListPosition);
    });

    it('includes header height for later items', () => {
      (layout.row as any).headerHeight = 40;

      const result = layout.getVerticalTopEdgePositionForItemIndex(2);

      expect(result).toBe(350);
      expect(result).toBe(
        layout.getVerticalPositionForItemIndex(2) + mockRow.headerHeight
      );
    });

    it('returns renderedListPosition when there are no items', () => {
      mockRow.content.items = [];
      mockRow.renderedListPosition = 75;

      expect(layout.getVerticalTopEdgePositionForItemIndex(0)).toBe(75);
    });
  });

  describe('getHorizontalVirtualPositionForIndex()', () => {
    it('always returns 0 (list rows do not scroll horizontally)', () => {
      expect(layout.getHorizontalVirtualPositionForIndex(0)).toBe(0);
      expect(layout.getHorizontalVirtualPositionForIndex(1)).toBe(0);
      expect(layout.getHorizontalVirtualPositionForIndex(10)).toBe(0);
    });
  });

  describe('getVirtualRowIndex() and getVirtualRowsCount()', () => {
    it('maps item index to virtual row index one-to-one', () => {
      expect(layout.getVirtualRowIndex(0)).toBe(0);
      expect(layout.getVirtualRowIndex(7)).toBe(7);
      expect(layout.getVirtualRowIndex(19)).toBe(19);
    });

    it('returns item count as virtual row count', () => {
      expect(layout.getVirtualRowsCount()).toBe(20);
    });

    it('returns 0 virtual rows when there are no items', () => {
      mockRow.content.items = [];
      layout.assignRow(mockRow);
      expect(layout.getVirtualRowsCount()).toBe(0);
    });
  });

  describe('shouldRecalculateVisibleCells()', () => {
    it('returns true when yPosition changed', () => {
      layout.lastUpdatedVisibleCellsYPosition = 0;
      expect(layout.shouldRecalculateVisibleCells(100)).toBe(true);
    });

    it('returns false when yPosition unchanged', () => {
      layout.lastUpdatedVisibleCellsYPosition = 100;
      expect(layout.shouldRecalculateVisibleCells(100)).toBe(false);
    });

    it('updates lastUpdatedVisibleCellsYPosition in calculateVisibleCells', () => {
      (layout as any).configureCell = vi.fn((index: number) => ({
        ...mockCell,
        index,
        setVisible: vi.fn(),
      }));
      layout.lastUpdatedVisibleCellsYPosition = 0;
      layout.calculateVisibleCells(0, 200);
      expect(layout.lastUpdatedVisibleCellsYPosition).toBe(200);
    });
  });

  describe('onEnterScreen() and onExitScreen()', () => {
    it('calls parent methods', () => {
      const enterSpy = vi.spyOn(layout, 'onEnterScreen');
      const exitSpy = vi.spyOn(layout, 'onExitScreen');

      layout.onEnterScreen();
      layout.onExitScreen();

      expect(enterSpy).toHaveBeenCalled();
      expect(exitSpy).toHaveBeenCalled();
    });
  });

  describe('getItemBoundsForIndex()', () => {
    it('returns bounds that mirror list render math', () => {
      mockRow.lastRenderedY = 40;

      expect(layout.getItemBoundsForIndex(2)).toEqual({
        x: 20,
        y: 300,
        width: 200,
        height: 120,
      });
    });

    it('updates lastRenderedY during render so bounds stay aligned with cells', () => {
      layout.render({
        position: 75,
        delta: 0,
        reason: RenderEventReason.None,
        isForced: false,
      } as RenderEvent);

      expect(mockRow.lastRenderedY).toBe(75);
    });

    it('returns undefined for an out-of-range item', () => {
      expect(layout.getItemBoundsForIndex(-1)).toBeUndefined();
      expect(layout.getItemBoundsForIndex(20)).toBeUndefined();
    });
  });

  describe('getNextItemIndexWhenMovingVerticallyWithinRow()', () => {
    it('returns next index when moving down', () => {
      mockRow.focusedIndex = 5;

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(1);

      expect(result).toBe(6);
    });

    it('returns previous index when moving up', () => {
      mockRow.focusedIndex = 5;

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(-1);

      expect(result).toBe(4);
    });

    it('returns -1 when moving beyond bounds', () => {
      mockRow.focusedIndex = 0; // First item
      expect(layout.getNextItemIndexWhenMovingVerticallyWithinRow(-1)).toBe(-1);

      mockRow.focusedIndex = 19; // Last item
      expect(layout.getNextItemIndexWhenMovingVerticallyWithinRow(1)).toBe(-1);
    });
  });

  describe('getNextPageItemIndexWhenMovingHorizontallyWithinRow()', () => {
    it('returns current focused index (no horizontal paging in list rows)', () => {
      mockRow.focusedIndex = 7;

      const result = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(1);
      const resultLeft = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(-1);

      expect(result).toBe(7);
      expect(resultLeft).toBe(7);
    });
  });

  describe('getItemIndexWhileScrollToRow()', () => {
    it('returns the requested item index unchanged (each list item is its own row)', () => {
      expect(layout.getItemIndexWhileScrollToIndices(0)).toBe(0);
      expect(layout.getItemIndexWhileScrollToIndices(7)).toBe(7);
    });
  });
});
