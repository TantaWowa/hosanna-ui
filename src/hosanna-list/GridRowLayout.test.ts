/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
import { vi, describe, it, beforeAll, beforeEach, expect } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
// Mock decorators to ensure @inject exists and is a no-op in unit tests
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

import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { GridRowLayout } from './GridRowLayout';
import { RenderEvent, RenderEventReason, CollectionViewRowFocusStrategy } from './CollectionViewAPI';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { BaseHosannaDevice } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDevice';

describe('GridRowLayout', () => {
  let layout: GridRowLayout;
  let mockRow: any;
  let mockInstancePool: any;
  let mockCell: any;

  beforeAll(() => {
    addWebGlobals();

    const container: Record<string, unknown> = {
      sharedHosannaDevicePlaybackInfo: {},
      deviceLayout: { sync: vi.fn(), configure: vi.fn() },
      deviceRegistry: { read: vi.fn(), write: vi.fn(), delete: vi.fn() },
      viewManager: {} as any,
        instancePool: {
          acquire: vi.fn(() => ({})),
          release: vi.fn(),
          get: vi.fn(() => ({ update: vi.fn() })),
          prepopulate: vi.fn(),
          getPoolCounts: vi.fn(() => ({ total: 0, available: 0 })),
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
              getParent: vi.fn(() => undefined)
            },
            viewStatus: 0
          })),
          applyViewStatus: vi.fn((fragment, status) => { fragment.viewStatus = status; })
        },
        nodePool: {
          get: vi.fn(() => ({ update: vi.fn() })),
          acquire: vi.fn(),
          release: vi.fn(),
          forEach: vi.fn(),
          size: 0
        },
        fontManager: {
          getFontWithKey: vi.fn(() => ({})),
          fontLabel: {} as any,
          getFont: vi.fn(() => ({})),
          cachedFonts: {}
        }
    };
    prepareUITestEnv({
      __hs_container: container,
    });
    container.hosannaDevice = new BaseHosannaDevice();

    // Mock AsyncCommand to avoid TypeError if imported transitively
    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: { inject: vi.fn() },
    }));
  });

  beforeEach(() => {
    mockInstancePool = {
      get: vi.fn(() => mockCell),
      release: vi.fn(),
    };

    mockCell = {
      index: -1,
      row: null,
      item: null,
      setContent: vi.fn(),
      applyViewStatus: vi.fn(),
      renderAt: vi.fn(),
      setVisible: vi.fn(),
    };

    mockRow = {
      focusedIndex: 0,
      selectedIndex: -1,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      index: 0,
      renderedListPosition: 50,
      lastRenderedY: 0,
      viewportWidth: 1920,
      floatingFocusAreaWidth: 1920,
      isOnScreen: true,
      height: 400,
      // Row properties (added after refactoring)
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
        feedbackOffsets: [5, 10, 15, 20]
      },
      canPeekInto: false,
      peekAheadHeight: 0,
      loadingCellStyleKey: 'cells.regular',
      cellSettingsKey: 'cells.regular',
      id: 'row0',
      _hid: 'row0',
      targetIndex: 0,
      readingDirection: 'ltr',
      horizontalDirectionMultiplier: 1,
      getLogicalIndexForPhysicalIndex(index: number, itemCount: number) {
        return this.horizontalDirectionMultiplier === 1 ? index : itemCount - 1 - index;
      },
      getPhysicalIndexForLogicalIndex(index: number, itemCount: number) {
        return this.horizontalDirectionMultiplier === 1 ? index : itemCount - 1 - index;
      },
      getLogicalHorizontalDirection(direction: number) {
        return direction * this.horizontalDirectionMultiplier;
      },
      getPhysicalHorizontalDirection(direction: number) {
        return direction * this.horizontalDirectionMultiplier;
      },
      rowState: { type: 'ready' } as any,
      getFocusInfo: vi.fn(),
      getCellForIndex: vi.fn(),
      getCellWidthForIndex: vi.fn(() => 100),
      getCellHeightForIndex: vi.fn(() => 120),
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
            feedbackOffsets: [5, 10, 15, 20]
          }
        },
        items: new Array(20).fill(0).map((_, i) => ({ id: `i${i}`, title: `Item ${i}` })),
      },
    };

    layout = new GridRowLayout();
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
    } as any;
    // assignRow only wires the row; numCols is configured on BaseCollectionViewRow (see GridRow.test.ts)
    layout.assignRow(mockRow);
  });

  describe('Initialization', () => {
    it('reads numCols and cell metrics from the assigned row', () => {
      expect(layout.row.numCols).toBe(4);
      expect(layout.row.cellSize).toEqual([100, 120]);
    });

    it('uses row.numCols for grid positioning without recalculating columns', () => {
      mockRow.numCols = 5;
      layout.assignRow(mockRow);
      layout.renderedCells = [{ ...mockCell, index: 5, renderAt: vi.fn() }];

      layout.render({
        position: 0,
        virtualY: 130,
        delta: 0,
        reason: RenderEventReason.None,
        isForced: false,
      });

      // Index 5 → col 0, row 1 with numCols 5: x = xOffset, y = 1 * itemHeight - virtualY + headerHeight
      expect(layout.renderedCells[0].renderAt).toHaveBeenCalledWith(20, 50);
    });

    it('initializes with default layout values', () => {
      const newLayout = new GridRowLayout();
      expect(newLayout.enabled).toBe(true);
      expect(newLayout.viewportWidth).toBe(1700);
      expect(newLayout.yOffset).toBe(0);
    });
  });

  describe('render()', () => {
    it('renders cells at correct positions', () => {
      // Set up some rendered cells
      layout.renderedCells = [
        { ...mockCell, index: 0, renderAt: vi.fn() },
        { ...mockCell, index: 1, renderAt: vi.fn() },
        { ...mockCell, index: 4, renderAt: vi.fn() }, // Second row, first column
      ];

      const event: RenderEvent = {
        position: 100,
        virtualY: 240, // 2 rows down (2 * 130 = 240, where 130 = 120 + 10)
        delta: 0,
        reason: RenderEventReason.None,
        isForced: false
      };

      layout.render(event);

      expect(layout.virtualPosition).toBe(240);
      expect(mockRow.lastRenderedY).toBe(100);

      // With headerHeight = 50, listPosition = 100 + 50 = 150
      // Cell 0: col 0, row 0 -> x = 20, y = 0 * 130 - 240 + 150 = -90
      expect(layout.renderedCells[0].renderAt).toHaveBeenCalledWith(20, -90);

      // Cell 1: col 1, row 0 -> x = 20 + 1 * 110 = 130, y = 0 * 130 - 240 + 150 = -90
      expect(layout.renderedCells[1].renderAt).toHaveBeenCalledWith(130, -90);

      // Cell 4: with numCols = 4 (from settings), col = 4 % 4 = 0, row = floor(4/4) = 1
      // x = 20 + 0 * 110 = 20, y = 1 * 130 - 240 + 150 = 40
      expect(layout.renderedCells[2].renderAt).toHaveBeenCalledWith(20, 40);
    });

    it('handles event without virtualY', () => {
      layout.renderedCells = [{ ...mockCell, index: 0, renderAt: vi.fn() }];

      const event: RenderEvent = {
        position: 50,
        delta: 0,
        reason: RenderEventReason.None,
        isForced: false
      };

      layout.render(event);

      // Should use existing virtualPosition (0)
      expect(layout.virtualPosition).toBe(0);
    });

    it('renders with header height offset', () => {
      // Mock header height
      (layout as any).headerHeight = 50;

      layout.renderedCells = [{ ...mockCell, index: 0, renderAt: vi.fn() }];

      const event: RenderEvent = {
        position: 100,
        virtualY: 0,
        delta: 0,
        reason: RenderEventReason.None,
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
      (layout as any).configureCell = vi.fn((index) => ({
        ...mockCell,
        index,
        setVisible: vi.fn(),
      }));
    });

    it('calculates visible cells for virtual position 0', () => {
      layout.calculateVisibleCells(0, 0);

      // With viewport height 1080, cell height 130, should show multiple rows
      // First visible row: floor(-0/130)-1 = -1 -> 0
      // Last visible row: floor((-0+1080)/130)+1 = floor(1080/130)+1 = 8+1 = 9
      // First cell: 0 * 4 = 0
      // Last cell: min((9+1)*4-1, 19) = min(39, 19) = 19

      expect((layout as any).configureCell).toHaveBeenCalledTimes(20); // All cells are visible
      expect(layout.renderedCells).toHaveLength(20);
    });

    it('calculates visible cells for scrolled position', () => {
      layout.calculateVisibleCells(260, -260); // 2 rows down (2 * 130)

      // With headerHeight = 50, yPosition = -260: content band starts after header in row local space.
      // firstVisibleRowIndex ≈ 0 … lastVisibleRowIndex capped at last grid row → indices 0–19 (20 cells).
      expect((layout as any).configureCell).toHaveBeenCalledTimes(20);
      expect(layout.renderedCells).toHaveLength(20);
    });

    it('releases cells that are no longer visible', () => {
      // Set up initial cells
      const cell0 = { ...mockCell, index: 0 };
      const cell1 = { ...mockCell, index: 1 };
      layout.renderedCells = [cell0, cell1];
      layout.cellsByIndex = { 0: cell0, 1: cell1 };

      // Mock configureCell to return only cells that are already visible (simulate no change)
      (layout as any).configureCell = vi.fn((index) => {
        // Don't return any cells - simulate all cells became invisible
        return null;
      });

      layout.calculateVisibleCells(0, 0);

      // Old cells should be released
      expect(mockInstancePool.release).toHaveBeenCalledTimes(2);
      expect(cell0.setVisible).toHaveBeenCalledWith(false);
      expect(cell1.setVisible).toHaveBeenCalledWith(false);
    });

    it('handles empty cell list', () => {
      (layout as any).configureCell = vi.fn(() => null);

      layout.calculateVisibleCells(0, 0);

      expect(layout.renderedCells).toHaveLength(0);
      expect(mockInstancePool.release).not.toHaveBeenCalled();
    });
  });

  describe('getTargetItemIndexInHorizontalDirection()', () => {
    it('moves right within same row', () => {
      mockRow.focusedIndex = 1; // Second item in first row

      const result = layout.getTargetItemIndexInHorizontalDirection(1, false);

      expect(result).toBe(2); // Next item in row
    });

    it('moves left within same row', () => {
      mockRow.focusedIndex = 2; // Third item in first row

      const result = layout.getTargetItemIndexInHorizontalDirection(-1, false);

      expect(result).toBe(1); // Previous item in row
    });

    it('returns -1 when moving right from last column', () => {
      mockRow.focusedIndex = 3; // Last item in first row (index 3)

      const result = layout.getTargetItemIndexInHorizontalDirection(1, false);

      expect(result).toBe(-1);
    });

    it('returns -1 when moving left from first column', () => {
      mockRow.focusedIndex = 0; // First item in first row

      const result = layout.getTargetItemIndexInHorizontalDirection(-1, false);

      expect(result).toBe(-1);
    });

    it('handles long press right', () => {
      mockRow.focusedIndex = 1; // Second item in first row

      const result = layout.getTargetItemIndexInHorizontalDirection(1, true);

      expect(result).toBe(3); // Last item in first row
    });

    it('handles long press left', () => {
      mockRow.focusedIndex = 2; // Third item in first row

      const result = layout.getTargetItemIndexInHorizontalDirection(-1, true);

      expect(result).toBe(0); // First item in first row
    });

    it('handles edge case with last item in grid', () => {
      mockRow.focusedIndex = 19; // Last item (index 19, which is col 3, row 4)

      const result = layout.getTargetItemIndexInHorizontalDirection(1, false);

      expect(result).toBe(-1); // Can't move right from last item
    });

    it('inverts physical horizontal navigation and row boundaries in RTL', () => {
      mockRow.horizontalDirectionMultiplier = -1;
      mockRow.focusedIndex = 5;

      expect(layout.getTargetItemIndexInHorizontalDirection(-1, false)).toBe(6);
      expect(layout.getTargetItemIndexInHorizontalDirection(1, false)).toBe(4);
      expect(layout.getTargetItemIndexInHorizontalDirection(-1, true)).toBe(7);
      expect(layout.getTargetItemIndexInHorizontalDirection(1, true)).toBe(4);
    });
  });

  it('skips the item count for zero-height cells', () => {
    mockRow.cellSize = [100, 0];
    mockRow.renderedListPosition = 100;
    mockRow.screenYPosition = 20;
    const count = vi.spyOn(layout, 'numberOfItems', 'get');

    expect(layout.getVerticalCorrectedPositionForItemIndex(4)).toBe(80);
    expect(layout.getVerticalPositionForItemIndex(4)).toBe(100);
    expect(layout.getVerticalTopEdgePositionForItemIndex(4)).toBe(100);
    expect(count).not.toHaveBeenCalled();
  });

  describe('getVerticalCorrectedPositionForItemIndex()', () => {
    it('returns correct position for valid index', () => {
      mockRow.renderedListPosition = 100;
      (layout.row as any).screenYPosition = 0; // No offset for this test

      const result = layout.getVerticalCorrectedPositionForItemIndex(4); // Second row, first column

      // Row index = floor(4/4) = 1
      // Virtual position = 1 * (120 + 10) = 130
      // Corrected position = 100 + 130 - 0 = 230
      expect(result).toBe(230);
    });

    it('clamps index to valid range', () => {
      const result = layout.getVerticalCorrectedPositionForItemIndex(25); // Beyond range

      expect(result).toBe(layout.getVerticalCorrectedPositionForItemIndex(19)); // Should be clamped to 19
    });

    it('handles zero cell height', () => {
      layout.row.cellSize = [100, 0]; // Zero height
      mockRow.renderedListPosition = 50;
      mockRow.screenYPosition = 30;

      const result = layout.getVerticalCorrectedPositionForItemIndex(0);

      expect(result).toBe(mockRow.renderedListPosition - mockRow.screenYPosition);
    });

    it('handles zero items', () => {
      mockRow.content.items = [];
      mockRow.renderedListPosition = 50;
      mockRow.screenYPosition = 30;

      const result = layout.getVerticalCorrectedPositionForItemIndex(0);

      expect(result).toBe(mockRow.renderedListPosition - mockRow.screenYPosition);
    });
  });

  describe('getVerticalPositionForItemIndex()', () => {
    it('returns renderedListPosition for first-row items without screen offset', () => {
      mockRow.renderedListPosition = 100;
      (layout.row as any).screenYPosition = 40;

      expect(layout.getVerticalPositionForItemIndex(0)).toBe(100);
      expect(layout.getVerticalPositionForItemIndex(3)).toBe(100);
    });

    it('returns list-space Y for items on later grid rows', () => {
      mockRow.renderedListPosition = 100;
      (layout.row as any).screenYPosition = 40;

      const result = layout.getVerticalPositionForItemIndex(4);

      // Row index = floor(4/4) = 1 → virtual row top = 130
      expect(result).toBe(230);
      expect(result).toBe(
        layout.getVerticalCorrectedPositionForItemIndex(4) + mockRow.screenYPosition
      );
    });

    it('clamps index to valid range', () => {
      const clamped = layout.getVerticalPositionForItemIndex(25);
      expect(clamped).toBe(layout.getVerticalPositionForItemIndex(19));
    });

    it('returns renderedListPosition when cell height is zero', () => {
      layout.row.cellSize = [100, 0];
      mockRow.renderedListPosition = 50;

      expect(layout.getVerticalPositionForItemIndex(5)).toBe(50);
    });

    it('returns renderedListPosition when there are no items', () => {
      mockRow.content.items = [];
      mockRow.renderedListPosition = 50;

      expect(layout.getVerticalPositionForItemIndex(0)).toBe(50);
    });
  });

  describe('getVerticalTopEdgePositionForItemIndex()', () => {
    it('returns renderedListPosition for first grid row items', () => {
      mockRow.renderedListPosition = 100;

      expect(layout.getVerticalTopEdgePositionForItemIndex(0)).toBe(100);
      expect(layout.getVerticalTopEdgePositionForItemIndex(3)).toBe(100);
    });

    it('adds header height for items on later grid rows', () => {
      mockRow.renderedListPosition = 100;

      const result = layout.getVerticalTopEdgePositionForItemIndex(4);

      // Row index = 1 → 100 + 130 + headerHeight(50) = 280
      expect(result).toBe(280);
      expect(result).toBe(
        layout.getVerticalPositionForItemIndex(4) + mockRow.headerHeight
      );
    });

    it('returns renderedListPosition when cell height is zero', () => {
      layout.row.cellSize = [100, 0];
      mockRow.renderedListPosition = 50;

      expect(layout.getVerticalTopEdgePositionForItemIndex(5)).toBe(50);
    });
  });

  describe('getCellIndexAtVirtualPosition()', () => {
    it('returns correct cell index for virtual position', () => {
      const result = layout.getCellIndexAtVirtualPosition(130); // One row down

      // Row = floor(130 / 130) = 1
      // Cell index = 1 * 4 = 4
      expect(result).toBe(4);
    });

    it('returns 0 for negative virtual position', () => {
      const result = layout.getCellIndexAtVirtualPosition(-50);

      expect(result).toBe(0);
    });

    it('handles zero cell height', () => {
      layout.row.cellSize = [100, 0];

      const result = layout.getCellIndexAtVirtualPosition(100);

      expect(result).toBe(-1);
    });
  });

  describe('getHorizontalVirtualPositionForIndex()', () => {
    it('mirrors logical grid columns in RTL', () => {
      mockRow.horizontalDirectionMultiplier = -1;

      expect(layout.getHorizontalVirtualPositionForIndex(0)).toBe(330);
      expect(layout.getHorizontalVirtualPositionForIndex(1)).toBe(220);
      expect(layout.getHorizontalVirtualPositionForIndex(3)).toBe(0);
      expect(layout.getHorizontalVirtualPositionForIndex(4)).toBe(330);
    });

    it('returns correct virtual X for column index', () => {
      const result = layout.getHorizontalVirtualPositionForIndex(5); // Row 1, col 1

      // Column index = 5 % 4 = 1 → 1 * (100 + 10) = 110
      expect(result).toBe(110);
    });

    it('handles zero cell height', () => {
      layout.row.cellSize = [100, 0];

      const result = layout.getHorizontalVirtualPositionForIndex(4);

      expect(result).toBe(0);
    });
  });

  describe('getNextItemIndexWhenMovingVerticallyWithinRow()', () => {
    it('moves down to next row same column', () => {
      mockRow.focusedIndex = 1; // Row 0, col 1

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(1);

      expect(result).toBe(5); // Row 1, col 1
    });

    it('moves up to previous row same column', () => {
      mockRow.focusedIndex = 5; // Row 1, col 1

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(-1);

      expect(result).toBe(1); // Row 0, col 1
    });

    it('returns -1 when moving up from first row', () => {
      mockRow.focusedIndex = 1; // Row 0, col 1
      const count = vi.spyOn(layout, 'numberOfItems', 'get');

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(-1);

      expect(result).toBe(-1);
      expect(count).not.toHaveBeenCalled();
    });

    it('returns -1 when moving down from last row', () => {
      mockRow.focusedIndex = 17; // Row 4, col 1 (last row, 5 rows total: 0-4)

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(1);

      expect(result).toBe(-1);
    });

    it('returns -1 when moving down from last row', () => {
      mockRow.focusedIndex = 16; // Row 4, col 0

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(1);

      expect(result).toBe(-1);
    });

    it('moves down to last item when next row slot is past item count', () => {
      // 20 items, 4 cols — from row 3 col 3 (index 15), down would be index 19
      mockRow.focusedIndex = 15;

      const result = layout.getNextItemIndexWhenMovingVerticallyWithinRow(1);

      expect(result).toBe(19);
    });
  });

  describe('getNextPageItemIndexWhenMovingHorizontallyWithinRow()', () => {
    it('moves to end of current row when paging right', () => {
      mockRow.focusedIndex = 1; // Row 0, col 1

      const result = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(1);

      expect(result).toBe(3); // Row 0, last col (col 3)
    });

    it('moves to start of current row when paging left', () => {
      mockRow.focusedIndex = 2; // Row 0, col 2

      const result = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(-1);

      expect(result).toBe(0); // Row 0, first col (col 0)
    });

    it('returns -1 when already at end of row paging right', () => {
      mockRow.focusedIndex = 3; // Row 0, col 3 (already at end)

      const result = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(1);

      expect(result).toBe(-1);
    });

    it('returns -1 when already at start of row paging left', () => {
      mockRow.focusedIndex = 0; // Row 0, col 0 (already at start)

      const result = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(-1);

      expect(result).toBe(-1);
    });

    it('handles last item in grid', () => {
      mockRow.focusedIndex = 19; // Last item

      const result = layout.getNextPageItemIndexWhenMovingHorizontallyWithinRow(1);

      expect(result).toBe(-1);
    });
  });

  describe('getVirtualRowIndex()', () => {
    it('returns correct virtual row index for valid index', () => {
      const result = layout.getVirtualRowIndex(5); // Row 1, col 1

      expect(result).toBe(1); // Second row (0-indexed)
    });

    it('returns 0 for invalid index', () => {
      expect(layout.getVirtualRowIndex(-1)).toBe(0);
      expect(layout.getVirtualRowIndex(25)).toBe(0);
    });

    it('handles first row', () => {
      expect(layout.getVirtualRowIndex(0)).toBe(0);
      expect(layout.getVirtualRowIndex(3)).toBe(0);
    });

    it('handles last row', () => {
      expect(layout.getVirtualRowIndex(19)).toBe(4); // Last row
    });
  });

  describe('getVirtualRowsCount()', () => {
    it('returns correct number of virtual rows', () => {
      // 20 items, 4 cols = 5 rows
      expect(layout.getVirtualRowsCount()).toBe(5);
    });

    it('returns 0 for empty items', () => {
      mockRow.content.items = [];
      layout.assignRow(mockRow);
      expect(layout.getVirtualRowsCount()).toBe(0);
    });

    it('handles incomplete last row', () => {
      // 19 items, 4 cols = 5 rows (last row incomplete)
      mockRow.content.items = new Array(19).fill(0).map((_, i) => ({ id: `i${i}` }));
      layout.assignRow(mockRow);
      expect(layout.getVirtualRowsCount()).toBe(5);
    });
  });

  describe('getScreenPositionForIndex()', () => {
    it('returns the grid cell screen position from row-top offset', () => {
      const result = layout.getScreenPositionForIndex(5, [mockRow.xOffset, 80]);

      expect(result).toEqual([130, 210]);
    });

    it('returns undefined for out-of-range indices', () => {
      expect(layout.getScreenPositionForIndex(-1, [mockRow.xOffset, 80])).toBeUndefined();
      expect(layout.getScreenPositionForIndex(20, [mockRow.xOffset, 80])).toBeUndefined();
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
      layout.lastUpdatedVisibleCellsYPosition = 0;
      layout.calculateVisibleCells(0, 200);
      expect(layout.lastUpdatedVisibleCellsYPosition).toBe(200);
    });
  });

  describe('getClosestItemIndexToXPosition()', () => {
    it('returns first row same column when moving down', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;
      mockRow.parent.getFocusedCellXPosition = vi.fn().mockReturnValue(150); // Column 1 center

      const result = layout.getClosestItemIndexToXPosition(1);

      expect(result).toBe(1); // Row 0, col 1
    });

    it('returns last row same column when moving up', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;
      mockRow.parent.getFocusedCellXPosition = vi.fn().mockReturnValue(150); // Column 1 center

      const result = layout.getClosestItemIndexToXPosition(-1);

      expect(result).toBe(17); // Row 4, col 1
    });

    it('returns 0 when no collection view parent', () => {
      mockRow.parent = null;
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;

      const result = layout.getClosestItemIndexToXPosition(1);

      expect(result).toBe(0);
    });

    it('returns 0 when focused X position is 0', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;
      mockRow.parent.getFocusedCellXPosition = vi.fn().mockReturnValue(0);

      const result = layout.getClosestItemIndexToXPosition(1);

      expect(result).toBe(0);
    });
  });

  describe('getItemCenterXPosition()', () => {
    it('returns correct center X position for valid index', () => {
      const result = layout.getItemCenterXPosition(5); // Row 1, col 1

      // Column 1: xOffset (20) + col (1) * itemWidth (110) + cellWidth/2 (50) = 180
      expect(result).toBe(180);
    });

    it('handles first column', () => {
      const result = layout.getItemCenterXPosition(0); // Row 0, col 0

      // Column 0: xOffset (20) + col (0) * itemWidth (110) + cellWidth/2 (50) = 70
      expect(result).toBe(70);
    });

    it('handles last column', () => {
      const result = layout.getItemCenterXPosition(3); // Row 0, col 3

      // Column 3: xOffset (20) + col (3) * itemWidth (110) + cellWidth/2 (50) = 400
      expect(result).toBe(400);
    });
  });

  describe('getItemBoundsForIndex()', () => {
    it('returns bounds that mirror grid render math', () => {
      mockRow.lastRenderedY = 40;
      layout.virtualPosition = 30;

      expect(layout.getItemBoundsForIndex(5)).toEqual({
        x: 130,
        y: 190,
        width: 100,
        height: 120,
      });
    });

    it('returns undefined for an out-of-range item', () => {
      expect(layout.getItemBoundsForIndex(-1)).toBeUndefined();
      expect(layout.getItemBoundsForIndex(20)).toBeUndefined();
    });
  });

  describe('getItemIndexWhileScrollToIndices()', () => {
    it('snaps to the first column of the grid-row containing the item', () => {
      // numCols is 4, 20 items.
      expect(layout.getItemIndexWhileScrollToIndices(0)).toBe(0);
      expect(layout.getItemIndexWhileScrollToIndices(3)).toBe(0); // last col of grid-row 0
      expect(layout.getItemIndexWhileScrollToIndices(4)).toBe(4); // first col of grid-row 1
      expect(layout.getItemIndexWhileScrollToIndices(5)).toBe(4); // mid grid-row 1
    });

    it('returns 0 for out-of-range item indices', () => {
      expect(layout.getItemIndexWhileScrollToIndices(-1)).toBe(0);
      expect(layout.getItemIndexWhileScrollToIndices(20)).toBe(0); // numberOfItems
      expect(layout.getItemIndexWhileScrollToIndices(999)).toBe(0);
    });

    it('returns 0 when the row has no columns', () => {
      mockRow.numCols = 0;
      layout.assignRow(mockRow);

      expect(layout.getItemIndexWhileScrollToIndices(5)).toBe(0);
    });
  });
});
