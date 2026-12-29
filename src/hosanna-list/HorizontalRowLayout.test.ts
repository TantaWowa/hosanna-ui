/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));
vi.mock('../../AsyncManager-generated-map', () => ({ __hosanna_integrateGeneratedInfo: vi.fn() }));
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

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HorizontalRowLayout } from './HorizontalRowLayout';
import { HorizontalRow } from './HorizontalRow';
import { ICollectionView, ICollectionViewDataSourceRow, RenderEvent, RenderEventReason } from './CollectionViewAPI';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';

describe('HorizontalRowLayout', () => {
  let layout: HorizontalRowLayout;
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
      getDataSource: vi.fn(() => mockDataSource),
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
    layout = row.layout;

    layout['fontManager'] = {
      getFontWithKey: vi.fn().mockReturnValue({}),
      fontLabel: {} as any,
      getFont: vi.fn().mockReturnValue({}),
      cachedFonts: {},
    } as any;
    layout['nodePool'] = {
      get: vi.fn().mockReturnValue({ visible: true, update: vi.fn(), translation: [0, 0], size: [0, 0] }),
      release: vi.fn(),
      cleanupRetainedNodesForParent: vi.fn(),
      prepopulate: vi.fn(),
      hydratePristineDefaultsFromLoadedConfig: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };
    layout.viewFragmentProvider = {
      synchronizeRemovedViews: vi.fn(),
    } as any;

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
      getClassDefaults: vi.fn(),
      getPoolCounts: vi.fn().mockReturnValue({ total: 0, available: 0 }),
    };

    layout.headerLabel = { update: vi.fn(), visible: false, translation: [0, 0], size: [0, 0] } as any;
    layout.virtualPosition = 0;
  });

  describe('getCellWidth', () => {
    it('returns cellSize[0] for non-variable width rows', () => {
      row.isVariableWidth = false;
      row.cellSize = [100, 100];

      const width = layout.getCellWidth(0);

      expect(width).toBe(100);
    });

    it('returns stored width for variable width rows', () => {
      row.isVariableWidth = true;
      row.cellSize = [100, 100];
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];

      layout.setCellWidthsAndPositions(widths, positions);

      expect(layout.getCellWidth(0)).toBe(150);
      expect(layout.getCellWidth(1)).toBe(200);
      expect(layout.getCellWidth(2)).toBe(120);
    });

    it('falls back to cellSize[0] when width not available for variable width', () => {
      row.isVariableWidth = true;
      row.cellSize = [100, 100];
      const widths = [150];
      const positions = [0];

      layout.setCellWidthsAndPositions(widths, positions);

      // Index 1 doesn't have a width, should fall back to cellSize[0]
      expect(layout.getCellWidth(1)).toBe(100);
    });
  });

  describe('setCellWidthsAndPositions', () => {
    it('sets widths and positions for variable width rows', () => {
      row.isVariableWidth = true;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];

      layout.setCellWidthsAndPositions(widths, positions);

      expect(layout.getCellWidth(0)).toBe(150);
      expect(layout.getCellWidth(1)).toBe(200);
    });

    it('does not set widths and positions for non-variable width rows', () => {
      row.isVariableWidth = false;
      const widths = [150, 200];
      const positions = [0, 150];

      layout.setCellWidthsAndPositions(widths, positions);

      // Should still use cellSize[0]
      expect(layout.getCellWidth(0)).toBe(100);
    });
  });

  describe('getCellWidths', () => {
    it('returns empty array initially', () => {
      const widths = layout.getCellWidths();
      expect(widths).toEqual([]);
    });

    it('returns stored widths for variable width rows', () => {
      row.isVariableWidth = true;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];

      layout.setCellWidthsAndPositions(widths, positions);

      const storedWidths = layout.getCellWidths();
      expect(storedWidths).toEqual([150, 200, 120]);
    });

    it('returns empty array for non-variable width rows even after setCellWidthsAndPositions', () => {
      row.isVariableWidth = false;
      const widths = [150, 200];
      const positions = [0, 150];

      layout.setCellWidthsAndPositions(widths, positions);

      const storedWidths = layout.getCellWidths();
      expect(storedWidths).toEqual([]);
    });

    it('returns updated widths after multiple calls to setCellWidthsAndPositions', () => {
      row.isVariableWidth = true;
      const widths1 = [150, 200];
      const positions1 = [0, 150];
      layout.setCellWidthsAndPositions(widths1, positions1);
      expect(layout.getCellWidths()).toEqual([150, 200]);

      const widths2 = [100, 120, 140];
      const positions2 = [0, 100, 220];
      layout.setCellWidthsAndPositions(widths2, positions2);
      expect(layout.getCellWidths()).toEqual([100, 120, 140]);
    });
  });

  describe('getCellPositions', () => {
    it('returns empty array initially', () => {
      const positions = layout.getCellPositions();
      expect(positions).toEqual([]);
    });

    it('returns stored positions for variable width rows', () => {
      row.isVariableWidth = true;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];

      layout.setCellWidthsAndPositions(widths, positions);

      const storedPositions = layout.getCellPositions();
      expect(storedPositions).toEqual([0, 150, 350]);
    });

    it('returns empty array for non-variable width rows even after setCellWidthsAndPositions', () => {
      row.isVariableWidth = false;
      const widths = [150, 200];
      const positions = [0, 150];

      layout.setCellWidthsAndPositions(widths, positions);

      const storedPositions = layout.getCellPositions();
      expect(storedPositions).toEqual([]);
    });

    it('returns updated positions after multiple calls to setCellWidthsAndPositions', () => {
      row.isVariableWidth = true;
      const widths1 = [150, 200];
      const positions1 = [0, 150];
      layout.setCellWidthsAndPositions(widths1, positions1);
      expect(layout.getCellPositions()).toEqual([0, 150]);

      const widths2 = [100, 120, 140];
      const positions2 = [0, 100, 220];
      layout.setCellWidthsAndPositions(widths2, positions2);
      expect(layout.getCellPositions()).toEqual([0, 100, 220]);
    });

    it('clears positions when onWillRelease is called', () => {
      row.isVariableWidth = true;
      const widths = [150, 200];
      const positions = [0, 150];
      layout.setCellWidthsAndPositions(widths, positions);
      expect(layout.getCellPositions()).toEqual([0, 150]);

      layout.onWillRelease();
      expect(layout.getCellPositions()).toEqual([]);
    });

    it('clears positions when onWillReuse is called', () => {
      row.isVariableWidth = true;
      const widths = [150, 200];
      const positions = [0, 150];
      layout.setCellWidthsAndPositions(widths, positions);
      expect(layout.getCellPositions()).toEqual([0, 150]);

      layout.onWillReuse();
      expect(layout.getCellPositions()).toEqual([]);
    });
  });

  describe('getHorizontalVirtualPositionForIndex', () => {
    it('uses base implementation for non-variable width rows', () => {
      row.isVariableWidth = false;
      row.cellSize = [100, 100];
      row.cellPadding = 10;

      const pos = layout.getHorizontalVirtualPositionForIndex(2);

      // Should be 2 * (100 + 10) = 220
      expect(pos).toBe(220);
    });

    it('returns stored position for variable width rows', () => {
      row.isVariableWidth = true;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];

      layout.setCellWidthsAndPositions(widths, positions);

      expect(layout.getHorizontalVirtualPositionForIndex(0)).toBe(0);
      expect(layout.getHorizontalVirtualPositionForIndex(1)).toBe(150);
      expect(layout.getHorizontalVirtualPositionForIndex(2)).toBe(350);
    });

    it('mirrors variable-width logical positions in RTL without changing indices', () => {
      row.isVariableWidth = true;
      row.readingDirection = 'rtl' as any;
      row.horizontalDirectionMultiplier = -1;
      layout.setCellWidthsAndPositions([150, 200, 120], [0, 150, 350]);

      expect(layout.getHorizontalContentWidth()).toBe(470);
      expect(layout.getHorizontalVirtualPositionForIndex(0)).toBe(320);
      expect(layout.getHorizontalVirtualPositionForIndex(1)).toBe(120);
      expect(layout.getHorizontalVirtualPositionForIndex(2)).toBe(0);
      expect(layout.getCellIndexAtVirtualPosition(0)).toBe(2);
      expect(layout.getCellIndexAtVirtualPosition(130)).toBe(1);
    });
  });

  describe('getCellIndexAtVirtualPosition', () => {
    it('uses base implementation for non-variable width rows', () => {
      row.isVariableWidth = false;
      row.cellSize = [100, 100];
      row.cellPadding = 10;

      const index = layout.getCellIndexAtVirtualPosition(220);

      expect(index).toBe(2);
    });

    it('finds correct index for variable width rows', () => {
      row.isVariableWidth = true;
      const widths = [150, 200, 120];
      const positions = [0, 160, 370];
      row.cellPadding = 10;

      layout.setCellWidthsAndPositions(widths, positions);

      expect(layout.getCellIndexAtVirtualPosition(0)).toBe(0);
      expect(layout.getCellIndexAtVirtualPosition(100)).toBe(0); // 100 < 160 (cellEnd for index 0: 0 + 150 + 10)
      expect(layout.getCellIndexAtVirtualPosition(150)).toBe(0); // 150 < 160 (cellEnd for index 0), still within cell 0
      expect(layout.getCellIndexAtVirtualPosition(160)).toBe(1); // 160 >= 160, now in cell 1 (cellStart 150, cellEnd 360)
      expect(layout.getCellIndexAtVirtualPosition(300)).toBe(1); // 300 < 360 (cellEnd for index 1: 150 + 200 + 10)
      expect(layout.getCellIndexAtVirtualPosition(380)).toBe(2); // 380 >= 350 (cellStart for index 2)
    });
  });

  describe('isIndexInModifiedFloatingFocusAreaAtPosition', () => {
    it('uses base implementation for non-variable width rows', () => {
      row.isVariableWidth = false;
      row.floatingFocusAreaWidth = 1920;
      row.xOffset = 20;
      row.cellSize = [100, 100];
      row.cellPadding = 10;
      layout.virtualPosition = 0;

      const result = layout.isIndexInModifiedFloatingFocusAreaAtPosition(0, 0);

      expect(result).toBeDefined();
    });

    it('checks floating focus area correctly for variable width rows', () => {
      row.isVariableWidth = true;
      row.floatingFocusAreaWidth = 1920;
      row.xOffset = 20;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];
      row.cellPadding = 10;

      layout.setCellWidthsAndPositions(widths, positions);
      layout.virtualPosition = 0;

      // Index 0: position 0, width 150 -> screenX = 0 - 0 + 20 = 20, end = 20 + 150 = 170
      // Should be visible (20 >= 20 && 170 <= 1920)
      expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(0, 0)).toBe(true);

      // Index 2: position 350, width 120 -> screenX = 350 - 0 + 20 = 370, end = 370 + 120 = 490
      // Should be visible
      expect(layout.isIndexInModifiedFloatingFocusAreaAtPosition(2, 0)).toBe(true);
    });
  });

  describe('getItemCenterXPosition', () => {
    it('returns center X for fixed-width cells', () => {
      row.isVariableWidth = false;
      row.xOffset = 20;
      row.cellSize = [100, 100];
      row.cellPadding = 10;
      layout.virtualPosition = 0;

      const centerX = (layout as any).getItemCenterXPosition(0);

      // startX = 0 - 0 + 20 = 20, center = 20 + 50
      expect(centerX).toBe(70);
    });

    it('returns center X from stored positions for variable width rows', () => {
      row.isVariableWidth = true;
      row.xOffset = 20;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];
      row.cellPadding = 10;

      layout.setCellWidthsAndPositions(widths, positions);
      layout.virtualPosition = 0;

      const centerX = (layout as any).getItemCenterXPosition(1);

      // startX = 150 - 0 + 20 = 170, center = 170 + 100
      expect(centerX).toBe(270);
    });

    it('accounts for virtual scroll when computing center X for variable width rows', () => {
      row.isVariableWidth = true;
      row.xOffset = 20;
      const widths = [150, 200, 120];
      const positions = [0, 150, 350];
      row.cellPadding = 10;

      layout.setCellWidthsAndPositions(widths, positions);
      layout.virtualPosition = 2000;

      const centerX = (layout as any).getItemCenterXPosition(2);

      // startX = 350 - 2000 + 20 = -1630, center = -1630 + 60
      expect(centerX).toBe(-1570);
    });
  });

  describe('render', () => {
    it('positions effects without changing the event or arity of existing row callbacks', () => {
      const positioned = vi.fn();
      const finish = vi.fn();
      layout.onRowCellsPositioned = positioned;
      layout.onRowRenderFinish = finish;
      layout.virtualPosition = 48;
      layout.row.headerHeight = 12;
      const event: RenderEvent = Object.freeze({ delta: 0, isForced: false, reason: RenderEventReason.None, position: 10 });
      layout.render(event);
      expect(positioned).toHaveBeenCalledExactlyOnceWith(48, 22);
      expect(finish).toHaveBeenCalledExactlyOnceWith(event);
      expect(finish.mock.calls[0][0]).toBe(event);
      const reset = { ...event, virtualX: 0, position: 0 };
      layout.render(reset);
      expect(positioned).toHaveBeenLastCalledWith(0, 12);
      expect(finish).toHaveBeenLastCalledWith(reset);
      layout.onWillRelease();
      expect(layout.onRowCellsPositioned).toBeUndefined();
      expect(layout.onRowRenderFinish).toBeUndefined();
    });

    it('positions variable-width cells using stored positions minus virtual scroll', () => {
      row.isVariableWidth = true;
      row.xOffset = 20;
      row.headerHeight = 0;
      const widths = [150, 200];
      const positions = [0, 160];
      layout.setCellWidthsAndPositions(widths, positions);
      layout.virtualPosition = 50;

      const cell0 = { index: 0, renderAt: vi.fn() };
      const cell1 = { index: 1, renderAt: vi.fn() };
      layout.renderedCells = [cell0, cell1] as any;

      layout.render({
        position: 100,
        virtualX: 50,
        delta: 0,
        reason: 0,
        isForced: false,
      } as any);

      expect(cell0.renderAt).toHaveBeenCalledWith(0 - 50 + 20, 100);
      expect(cell1.renderAt).toHaveBeenCalledWith(160 - 50 + 20, 100);
    });
  });

  describe('calculateVisibleCells', () => {
    it('uses base implementation for non-variable width rows', () => {
      row.isVariableWidth = false;
      layout.virtualPosition = 0;

      layout.calculateVisibleCells(0, 0, true);

      // Should not throw and should call base implementation
      expect(layout.renderedCells).toBeDefined();
    });

    it('calculates visible cells correctly for variable width rows', () => {
      row.isVariableWidth = true;
      row.viewportWidth = 1920;
      row.xOffset = 20;
      // Set widths and positions for all items to avoid undefined position issues
      const widths = [150, 200, 120, 180, 160, 140, 130, 150, 160, 140];
      const positions = [0, 150, 350, 470, 650, 810, 950, 1080, 1230, 1390];
      row.cellPadding = 10;

      layout.setCellWidthsAndPositions(widths, positions);
      layout.virtualPosition = 0;

      layout.calculateVisibleCells(0, 0, false);

      // Should find cells that are visible in viewport (at least indices 0-4 should be visible)
      expect(layout.renderedCells.length).toBeGreaterThan(0);
      // Verify that visible cells are within the viewport
      expect(layout.renderedCells.length).toBeLessThanOrEqual(10);
    });
  });

  describe('getItemBoundsForIndex', () => {
    it('returns screen bounds for a rendered fixed-width item', () => {
      row.isVariableWidth = false;
      row.xOffset = 20;
      row.headerHeight = 30;
      row.lastRenderedY = 40;
      row.cellSize = [100, 80];
      row.cellPadding = 10;
      layout.virtualPosition = 50;

      expect(layout.getItemBoundsForIndex(2)).toEqual({
        x: 190,
        y: 70,
        width: 100,
        height: 80,
      });
    });

    it('returns undefined for an out-of-range item', () => {
      expect(layout.getItemBoundsForIndex(-1)).toBeUndefined();
      expect(layout.getItemBoundsForIndex(10)).toBeUndefined();
    });
  });

  describe('onWillRelease and onWillReuse', () => {
    it('clears cell widths and positions on release', () => {
      row.isVariableWidth = true;
      const widths = [150, 200];
      const positions = [0, 150];

      layout.setCellWidthsAndPositions(widths, positions);
      expect(layout.getCellWidth(0)).toBe(150);

      layout.onWillRelease();
      expect(layout.row).toBeUndefined();

      // Re-assign row as mount() does on reuse; should fall back to cellSize[0]
      layout.assignRow(row);
      expect(layout.getCellWidth(0)).toBe(100);
    });

    it('clears cell widths and positions on reuse', () => {
      row.isVariableWidth = true;
      const widths = [150, 200];
      const positions = [0, 150];

      layout.setCellWidthsAndPositions(widths, positions);
      expect(layout.getCellWidth(0)).toBe(150);

      layout.onWillReuse();

      // After reuse, should fall back to cellSize[0]
      expect(layout.getCellWidth(0)).toBe(100);
    });
  });
});
