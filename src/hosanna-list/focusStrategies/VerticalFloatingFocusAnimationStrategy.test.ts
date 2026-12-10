/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { ICollectionView } from '../CollectionViewAPI';
import { VerticalFloatingFocusAnimationStrategy } from './VerticalFloatingFocusAnimationStrategy';

function createMockRow(overrides: Record<string, unknown> = {}): BaseCollectionViewRow<BaseCollectionViewLayout> {
  return {
    headerHeight: 20,
    sectionHeader: undefined,
    layout: {
      getVerticalPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 300 + 100),
      getVerticalTopEdgePositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 300 + 100),
      getVerticalCorrectedPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 300 + 80),
    },
    getFloatingFocusAreaHeight: vi.fn().mockReturnValue(120),
    getHeight: vi.fn().mockReturnValue(120),
    ...overrides,
  } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;
}

describe('VerticalFloatingFocusAnimationStrategy', () => {
  let strategy: VerticalFloatingFocusAnimationStrategy;
  let mockCollectionView: any;

  beforeEach(() => {
    mockCollectionView = {
      hasStickyRows: true,
      virtualY: 100,
      floatingFocusAreaHeight: 400,
      direction: 1,
      startIndices: [1, 2] as [number, number],
      getRowForIndex: vi.fn(),
      getStickyRows: vi.fn().mockReturnValue([]),
      buildExpectedHeaderChain: vi.fn().mockReturnValue([]),
    };

    strategy = new VerticalFloatingFocusAnimationStrategy(mockCollectionView as ICollectionView);
  });

  it('returns zero for layout invalidation virtual Y', () => {
    mockCollectionView.getRowForIndex.mockReturnValue(createMockRow());

    expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(3)).toBe(0);
  });

  it('places the first row below the interaction-safe top edge during layout invalidation', () => {
    mockCollectionView.getRowForIndex.mockReturnValue(createMockRow({ screenYPosition: 480 }));
    mockCollectionView.getFocusAreaTop = vi.fn().mockReturnValue(52);

    expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(0)).toBe(-52);
  });

  it('returns collection virtualY for cached focused row virtual Y', () => {
    const row = createMockRow();

    expect(strategy.getCachedFocusedRowVirtualY(row, 1, 0, 1)).toBe(100);
  });

  describe('getTargetVirtualYPosition', () => {
    it('skips sticky-row and header-chain lookups when the collection has no sticky rows', () => {
      const row = createMockRow();
      mockCollectionView.hasStickyRows = false;

      expect(strategy.getTargetVirtualYPosition(row, 1, 0, 1)).toBe(100);
      expect(mockCollectionView.getStickyRows).not.toHaveBeenCalled();
      expect(mockCollectionView.buildExpectedHeaderChain).not.toHaveBeenCalled();
    });

    it('keeps virtualY fixed when the target row is currently sticky', () => {
      const row = createMockRow({ sectionHeader: {} });
      mockCollectionView.getStickyRows.mockReturnValue([row]);

      // Navigating within a pinned sticky row (e.g. a vertical tab selector) must not scroll
      // sibling content rows sharing the same vertical band.
      expect(strategy.getTargetVirtualYPosition(row, 0, 2, 1)).toBe(100);
      expect(row.layout.getVerticalCorrectedPositionForItemIndex).not.toHaveBeenCalled();
    });

    it('anchors an upward sticky target to the dependent start row first item', () => {
      const headerRow = createMockRow({ _hid: 'header', sectionHeader: true, sectionName: 'stickyRowsRig' });
      const gridRow = createMockRow({
        _hid: 'grid',
        parentSectionName: 'stickyRowsRig',
        layout: {
          getVerticalPositionForItemIndex: vi.fn(),
          getVerticalTopEdgePositionForItemIndex: vi.fn(),
          getVerticalCorrectedPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex === 0 ? 280 : 1800),
        },
      });
      mockCollectionView.startIndices = [1, 40];
      mockCollectionView.getRowForIndex.mockImplementation((rowIndex: number) => rowIndex === 1 ? gridRow : headerRow);
      mockCollectionView.getStickyRows.mockReturnValue([headerRow]);
      mockCollectionView.buildExpectedHeaderChain.mockImplementation((row: BaseCollectionViewRow<BaseCollectionViewLayout>) => row === gridRow ? [headerRow] : []);

      expect(strategy.getTargetVirtualYPosition(headerRow, 0, 0, -1)).toBe(280);
      expect(gridRow.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(0);
    });

    it('uses corrected position for sticky section header rows', () => {
      const row = createMockRow({ sectionHeader: {} });

      expect(strategy.getTargetVirtualYPosition(row, 0, 2, 1)).toBe(680);
      expect(row.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(2);
    });

    it('moves sticky section header rows into the interaction-safe focus area', () => {
      mockCollectionView.getFocusAreaTop = vi.fn().mockReturnValue(52);
      mockCollectionView.getFocusAreaBottom = vi.fn().mockReturnValue(360);
      const row = createMockRow({
        sectionHeader: {},
        screenYPosition: 0,
        layout: {
          getVerticalPositionForItemIndex: vi.fn(),
          getVerticalTopEdgePositionForItemIndex: vi.fn(),
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(100),
        },
        getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
      });

      expect(strategy.getTargetVirtualYPosition(row, 0, 0, 1)).toBe(48);
    });

    it('keeps virtualY when target item is already within floating focus area', () => {
      const row = createMockRow({
        layout: {
          getVerticalPositionForItemIndex: vi.fn().mockReturnValue(150),
          getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(150),
          getVerticalCorrectedPositionForItemIndex: vi.fn(),
        },
        getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
      });

      expect(strategy.getTargetVirtualYPosition(row, 1, 0, 1)).toBe(100);
    });

    it('scrolls forward when target item extends below floating focus area', () => {
      const row = createMockRow({
        layout: {
          getVerticalPositionForItemIndex: vi.fn().mockReturnValue(450),
          getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(450),
          getVerticalCorrectedPositionForItemIndex: vi.fn(),
        },
        getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
        headerHeight: 20,
      });
      mockCollectionView.direction = 1;

      // 450 + 100 - 400
      expect(strategy.getTargetVirtualYPosition(row, 1, 0, 1)).toBe(150);
    });

    it('uses the layout top edge when fitting a grid/list item below a header', () => {
      const layout = {
        getVerticalPositionForItemIndex: vi.fn().mockReturnValue(450),
        getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(470),
        getVerticalCorrectedPositionForItemIndex: vi.fn(),
      };
      const row = createMockRow({
        layout,
        getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
        headerHeight: 20,
      });
      mockCollectionView.direction = 1;

      expect(strategy.getTargetVirtualYPosition(row, 1, 4, 1)).toBe(170);
      expect(layout.getVerticalTopEdgePositionForItemIndex).toHaveBeenCalledWith(4);
    });

    it('scrolls to item top when moving backward and item is above floating focus area', () => {
      const row = createMockRow({
        layout: {
          getVerticalPositionForItemIndex: vi.fn().mockReturnValue(50),
          getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(50),
          getVerticalCorrectedPositionForItemIndex: vi.fn(),
        },
        getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
      });
      mockCollectionView.direction = -1;

      expect(strategy.getTargetVirtualYPosition(row, 1, 0, -1)).toBe(50);
    });

    describe('with sticky rows occupying the top area', () => {
      beforeEach(() => {
        // The target row's expected header chain ends at
        // y = screenYPosition(0) + height(120) + rowSpacing(0) = 120,
        // so the floating focus area effectively starts at y = 120.
        mockCollectionView.buildExpectedHeaderChain.mockReturnValue([{ screenYPosition: 0, getHeight: () => 120 }]);
        mockCollectionView.rowSpacing = 0;
        mockCollectionView.virtualY = 0;
      });

      it('keeps virtualY when the item sits within the band below the sticky top', () => {
        mockCollectionView.direction = 1;
        const row = createMockRow({
          layout: {
            getVerticalPositionForItemIndex: vi.fn().mockReturnValue(150),
            getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(150),
            getVerticalCorrectedPositionForItemIndex: vi.fn(),
          },
          getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
        });

        // topEdge 150 >= areaTop 120 and bottomEdge 250 <= 400 → on-screen, no scroll.
        expect(strategy.getTargetVirtualYPosition(row, 1, 0, 1)).toBe(0);
      });

      it('aligns an item below the sticky top area when it is currently hidden under sticky rows', () => {
        mockCollectionView.direction = 1;
        const row = createMockRow({
          layout: {
            getVerticalPositionForItemIndex: vi.fn().mockReturnValue(50),
            getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(50),
            getVerticalCorrectedPositionForItemIndex: vi.fn(),
          },
          getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
        });

        // topEdge 50 < areaTop 120 → off-screen. The target keeps the item below the sticky rows:
        // 50 - 120 = -70.
        expect(strategy.getTargetVirtualYPosition(row, 1, 0, 1)).toBe(-70);
      });

      it('offsets a backward target by the top area so the item lands below the sticky rows', () => {
        mockCollectionView.direction = -1;
        const row = createMockRow({
          layout: {
            getVerticalPositionForItemIndex: vi.fn().mockReturnValue(50),
            getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(50),
            getVerticalCorrectedPositionForItemIndex: vi.fn(),
          },
          getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
        });

        // topEdge 50 < areaTop 120 → off-screen. Backward target = topEdge - topArea = 50 - 120 = -70,
        // so the item top (50) renders at y = 120, just below the sticky rows.
        expect(strategy.getTargetVirtualYPosition(row, 1, 0, -1)).toBe(-70);
      });
    });
  });

  describe('getRowYPositionForItemIndex', () => {
    it('returns item vertical position relative to cached next row virtual Y', () => {
      const row = createMockRow({
        layout: {
          getVerticalPositionForItemIndex: vi.fn().mockReturnValue(320),
          getVerticalTopEdgePositionForItemIndex: vi.fn(),
          getVerticalCorrectedPositionForItemIndex: vi.fn(),
        },
      });

      expect(strategy.getRowYPositionForItemIndex(row, 1, 170)).toBe(150);
    });
  });

  describe('onLayoutInvalidatedComplete', () => {
    it('does not throw', () => {
      expect(() => strategy.onLayoutInvalidatedComplete()).not.toThrow();
    });
  });
});
