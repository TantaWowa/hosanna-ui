/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { ICollectionView } from '../CollectionViewAPI';
import { VerticalFixedFocusAnimationStrategy } from './VerticalFixedFocusAnimationStrategy';

function createMockRow(overrides: Record<string, unknown> = {}): BaseCollectionViewRow<BaseCollectionViewLayout> {
  return {
    screenYPosition: 500,
    layout: {
      getVerticalPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 200 + 100),
      getVerticalCorrectedPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 200 + 50),
    },
    ...overrides,
  } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;
}

describe('VerticalFixedFocusAnimationStrategy', () => {
  let strategy: VerticalFixedFocusAnimationStrategy;
  let mockCollectionView: any;

  beforeEach(() => {
    mockCollectionView = {
      hasStickyRows: true,
      virtualY: 100,
      startIndices: [1, 2] as [number, number],
      getRowForIndex: vi.fn(),
      getStickyRows: vi.fn().mockReturnValue([]),
      buildExpectedHeaderChain: vi.fn().mockReturnValue([]),
    };

    strategy = new VerticalFixedFocusAnimationStrategy(mockCollectionView as ICollectionView);
  });

  describe('getVirtualYPositionAtLayoutInvalidationForRowIndex', () => {
    it('returns negative screenYPosition when row exists', () => {
      const row = createMockRow({ screenYPosition: 480 });
      mockCollectionView.getRowForIndex.mockReturnValue(row);

      expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(2)).toBe(-480);
    });

    it('preserves a negative authored screen position without a safe top', () => {
      const row = createMockRow({ screenYPosition: -100 });
      mockCollectionView.getRowForIndex.mockReturnValue(row);

      expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(0)).toBe(100);
    });

    it('places the first row below the interaction-safe top edge', () => {
      const row = createMockRow({ screenYPosition: 0 });
      mockCollectionView.getRowForIndex.mockReturnValue(row);
      mockCollectionView.getFocusAreaTop = vi.fn().mockReturnValue(52);

      expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(0)).toBe(-52);
    });

    it('returns collection virtualY when row is missing', () => {
      mockCollectionView.getRowForIndex.mockReturnValue(undefined);

      expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(9)).toBe(100);
    });
  });

  describe('getTargetVirtualYPosition', () => {
    it('skips sticky-row lookup when the collection has no sticky rows', () => {
      const row = createMockRow();
      mockCollectionView.hasStickyRows = false;

      expect(strategy.getTargetVirtualYPosition(row, 1, 2, 1)).toBe(450);
      expect(mockCollectionView.getStickyRows).not.toHaveBeenCalled();
    });

    it('delegates target virtual Y to layout corrected position when target row is not sticky', () => {
      const row = createMockRow();
      mockCollectionView.getStickyRows.mockReturnValue([]);

      expect(strategy.getTargetVirtualYPosition(row, 1, 2, 1)).toBe(450);
      expect(row.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(2);
    });

    it('moves an authored fixed rest position into the interaction-safe focus area', () => {
      mockCollectionView.floatingFocusAreaHeight = 844;
      mockCollectionView.getFocusAreaTop = vi.fn().mockReturnValue(52);
      mockCollectionView.getFocusAreaBottom = vi.fn().mockReturnValue(804);
      const row = createMockRow({
        screenYPosition: 0,
        getFloatingFocusAreaHeight: vi.fn().mockReturnValue(100),
        layout: {
          getVerticalPositionForItemIndex: vi.fn(),
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(100),
        },
      });

      expect(strategy.getTargetVirtualYPosition(row, 0, 0, 1)).toBe(48);
    });

    it('returns collection virtualY when target row is sticky', () => {
      const row = createMockRow();
      mockCollectionView.getStickyRows.mockReturnValue([row]);

      expect(strategy.getTargetVirtualYPosition(row, 1, 2, 1)).toBe(100);
      expect(row.layout.getVerticalCorrectedPositionForItemIndex).not.toHaveBeenCalled();
    });

    it('anchors an upward sticky target to the dependent start row first item', () => {
      const headerRow = createMockRow({ _hid: 'header', sectionHeader: true, sectionName: 'stickyRowsRig' });
      const gridRow = createMockRow({
        _hid: 'grid',
        parentSectionName: 'stickyRowsRig',
        layout: {
          getVerticalPositionForItemIndex: vi.fn(),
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
  });

  describe('getCachedFocusedRowVirtualY', () => {
    it('uses start row corrected position when start row is not sticky', () => {
      const startRow = createMockRow();
      mockCollectionView.getRowForIndex.mockReturnValue(startRow);
      mockCollectionView.getStickyRows.mockReturnValue([]);

      expect(strategy.getCachedFocusedRowVirtualY(createMockRow(), 2, 0, 1)).toBe(450);
      expect(startRow.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(2);
    });

    it('returns collection virtualY when start row is sticky', () => {
      const startRow = createMockRow();
      mockCollectionView.getRowForIndex.mockReturnValue(startRow);
      mockCollectionView.getStickyRows.mockReturnValue([startRow]);

      expect(strategy.getCachedFocusedRowVirtualY(createMockRow(), 2, 0, 1)).toBe(100);
    });

    it('returns collection virtualY when start row is missing', () => {
      mockCollectionView.getRowForIndex.mockReturnValue(undefined);

      expect(strategy.getCachedFocusedRowVirtualY(createMockRow(), 2, 0, 1)).toBe(100);
    });
  });

  describe('getRowYPositionForItemIndex', () => {
    it('returns item vertical position relative to cached next row virtual Y', () => {
      const nextRow = createMockRow();

      expect(strategy.getRowYPositionForItemIndex(nextRow, 1, 250)).toBe(50);
      expect(nextRow.layout.getVerticalPositionForItemIndex).toHaveBeenCalledWith(1);
    });

    it('uses the pinned screen position for a sticky row', () => {
      const row = createMockRow({ screenYPosition: 132 });
      mockCollectionView.getStickyRows.mockReturnValue([row]);

      expect(strategy.getRowYPositionForItemIndex(row, 2, 900)).toBe(132);
      expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
    });
  });

  describe('onLayoutInvalidatedComplete', () => {
    it('does not throw', () => {
      expect(() => strategy.onLayoutInvalidatedComplete()).not.toThrow();
    });
  });
});
