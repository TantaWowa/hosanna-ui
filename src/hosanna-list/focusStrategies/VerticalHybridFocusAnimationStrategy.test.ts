/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { ICollectionView } from '../CollectionViewAPI';
import { VerticalHybridFocusAnimationStrategy } from './VerticalHybridFocusAnimationStrategy';

function createMockRow(overrides: Record<string, unknown> = {}): BaseCollectionViewRow<BaseCollectionViewLayout> {
  return {
    screenYPosition: 500,
    isHidden: false,
    renderedListPosition: 1000,
    getHeight: vi.fn().mockReturnValue(300),
    layout: {
      numberOfItems: 10,
      getVerticalCorrectedPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 200 + 50),
      getVerticalTopEdgePositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 200 + 50),
      getVerticalPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex * 300 + 100),
    },
    ...overrides,
  } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;
}

function createMockCollectionView(overrides: Record<string, unknown> = {}): any {
  return {
    hasStickyRows: true,
    virtualY: 100,
    floatingFocusAreaHeight: 400,
    rowSpacing: 21,
    startIndices: [1, 2] as [number, number],
    getRowForIndex: vi.fn(),
    getRows: vi.fn().mockReturnValue([]),
    getStickyRows: vi.fn().mockReturnValue([]),
    buildExpectedHeaderChain: vi.fn().mockReturnValue([]),
    ...overrides,
  };
}

describe('VerticalHybridFocusAnimationStrategy', () => {
  let strategy: VerticalHybridFocusAnimationStrategy;
  let mockCollectionView: any;

  beforeEach(() => {
    const lastRow = createMockRow({ renderedListPosition: 1000, getHeight: vi.fn().mockReturnValue(300) });
    mockCollectionView = createMockCollectionView({
      getRows: vi.fn().mockReturnValue([createMockRow({ isHidden: true }), lastRow]),
    });

    strategy = new VerticalHybridFocusAnimationStrategy(mockCollectionView as ICollectionView);
    strategy.onLayoutInvalidatedComplete();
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

  describe('onLayoutInvalidatedComplete', () => {
    it('caches max vertical scroll from last visible row', () => {
      const lastRow = createMockRow({ renderedListPosition: 1200, getHeight: vi.fn().mockReturnValue(250) });
      mockCollectionView.getRows.mockReturnValue([lastRow]);
      mockCollectionView.floatingFocusAreaHeight = 500;

      strategy.onLayoutInvalidatedComplete();

      const row = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(2000),
        },
      });
      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(950);
    });

    it('floors the non-sticky max scroll at the first visible row initial position, not the current virtualY', () => {
      // Single visible, non-sticky row whose bottom (100 + 100) sits above the viewport (800),
      // so the raw content max is negative and the initial-position floor decides the cap.
      const lastRow = createMockRow({ screenYPosition: 500, renderedListPosition: 100, getHeight: vi.fn().mockReturnValue(100) });
      mockCollectionView.getRows.mockReturnValue([lastRow]);
      mockCollectionView.floatingFocusAreaHeight = 800;
      mockCollectionView.virtualY = 100;

      strategy.onLayoutInvalidatedComplete();

      // initialVirtualY = -screenYPosition = -500; content max = 100 + 100 - 800 = -600.
      // Non-sticky cap = max(-500, -600) = -500 (the initial position), NOT the current virtualY (100).
      const row = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(2000),
        },
      });
      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(-500);
    });

    it('lets the non-sticky cap shrink below the previous virtualY so the new last row re-pins to the bottom', () => {
      // Simulate having been scrolled near the bottom (virtualY 800) when the last row is removed.
      const firstRow = createMockRow({ screenYPosition: 0 });
      const lastRow = createMockRow({ renderedListPosition: 600, getHeight: vi.fn().mockReturnValue(200) });
      mockCollectionView.getRows.mockReturnValue([firstRow, lastRow]);
      mockCollectionView.floatingFocusAreaHeight = 400;
      mockCollectionView.virtualY = 800;

      strategy.onLayoutInvalidatedComplete();

      // initialVirtualY = -firstRow.screenYPosition = 0; content max = 600 + 200 - 400 = 400.
      // Cap = max(0, 400) = 400 — the cap shrinks to the new content bottom instead of sticking at
      // the stale virtualY (800), which would otherwise leave a gap below the last row.
      const row = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(2000),
        },
      });
      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(400);
    });

    it('uses min(virtualY, -screenYPosition) for the initial position when the first visible row is sticky', () => {
      const firstRow = createMockRow({ screenYPosition: -1000 });
      const lastRow = createMockRow({ renderedListPosition: 100, getHeight: vi.fn().mockReturnValue(100) });
      mockCollectionView.getRows.mockReturnValue([firstRow, lastRow]);
      mockCollectionView.floatingFocusAreaHeight = 800;
      mockCollectionView.virtualY = 300;
      // Only the first (initial) row participates in a sticky chain; the last row is plain.
      mockCollectionView.buildExpectedHeaderChain.mockImplementation((row: any) => (row === firstRow ? [createMockRow()] : []));

      strategy.onLayoutInvalidatedComplete();

      // Sticky-first initialVirtualY = min(virtualY 300, -screenYPosition 1000) = 300.
      // Last row is non-sticky: content max = 100 + 100 - 800 = -600, cap = max(300, -600) = 300.
      const row = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(2000),
        },
      });
      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(300);
    });

    it('falls back to a zero max scroll when no rows are visible', () => {
      mockCollectionView.getRows.mockReturnValue([createMockRow({ isHidden: true })]);
      mockCollectionView.virtualY = 250;

      strategy.onLayoutInvalidatedComplete();

      // No visible row -> both the initial position and the max scroll fall back to 0.
      const row = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(2000),
        },
      });
      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(0);
    });
  });

  describe('getTargetVirtualYPosition', () => {
    it('returns corrected position when within max scroll', () => {
      const row = createMockRow();

      expect(strategy.getTargetVirtualYPosition(row, 1, 2, 1)).toBe(450);
    });

    it('caps corrected position at max vertical scroll', () => {
      const row = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(1200),
          getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(1200),
        },
      });

      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(900);
    });

    it('pins a section-header candidate row to its corrected position without the max-scroll cap', () => {
      const row = createMockRow({
        sectionHeader: {},
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(1200),
          getVerticalTopEdgePositionForItemIndex: vi.fn().mockReturnValue(1200),
        },
      });

      // A (not-yet-pinned) section header anchors at its corrected position; the cap that would
      // otherwise clamp 1200 down to the max scroll (900) does not apply.
      expect(strategy.getTargetVirtualYPosition(row, 4, 0, 1)).toBe(1200);
      expect(row.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(0);
      expect(row.layout.getVerticalTopEdgePositionForItemIndex).not.toHaveBeenCalled();
    });

    it('returns the corrected position when a sticky chain remains but the target is within max scroll', () => {
      const targetRow = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(450),
        },
      });
      const stickyRow = createMockRow();
      mockCollectionView.buildExpectedHeaderChain.mockReturnValue([stickyRow]);

      // maxScroll from beforeEach is 900; corrected 450 < 900, so no clamping happens
      // and the last sticky header's position is never consulted.
      expect(strategy.getTargetVirtualYPosition(targetRow, 1, 2, 1)).toBe(450);
      expect(stickyRow.layout.getVerticalCorrectedPositionForItemIndex).not.toHaveBeenCalled();
    });

    it('aligns to the last sticky header when the target is past max scroll and the header sits lower', () => {
      const targetRow = createMockRow({
        renderedListPosition: 1000,
        getHeight: vi.fn().mockReturnValue(100),
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(1000),
        },
      });
      const stickyRow = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(850),
        },
      });
      mockCollectionView.virtualY = 0;
      mockCollectionView.getRows.mockReturnValue([targetRow]);
      mockCollectionView.buildExpectedHeaderChain.mockReturnValue([stickyRow]);

      strategy.onLayoutInvalidatedComplete();

      // maxScroll = max(0, 1000 + 100 - 400) = 700; corrected 1000 >= 700, so the result is
      // max(lastStickyRow corrected 850, maxScroll 700) = 850.
      expect(strategy.getTargetVirtualYPosition(targetRow, 4, 0, 1)).toBe(850);
      expect(stickyRow.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(0);
    });

    it('anchors the last sticky header at its own top, ignoring the target row item index', () => {
      const targetRow = createMockRow({
        renderedListPosition: 1000,
        getHeight: vi.fn().mockReturnValue(100),
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(1000),
        },
      });
      // The sticky header's corrected position is item-index sensitive: only item 0 (its top)
      // gives the real header position; any other index would point inside the row's content.
      const stickyRow = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn((itemIndex: number) => (itemIndex === 0 ? 850 : 9999)),
        },
      });
      mockCollectionView.virtualY = 0;
      mockCollectionView.getRows.mockReturnValue([targetRow]);
      mockCollectionView.buildExpectedHeaderChain.mockReturnValue([stickyRow]);

      strategy.onLayoutInvalidatedComplete();

      // Target item index is 3, but the sticky header must be anchored by its own top (index 0),
      // not the target row's item index. With the header anchored at 850: max(850, 700) = 850.
      // If the target index (3) leaked into the header lookup, the result would wrongly be 9999.
      expect(strategy.getTargetVirtualYPosition(targetRow, 4, 3, 1)).toBe(850);
      expect(stickyRow.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(0);
      expect(stickyRow.layout.getVerticalCorrectedPositionForItemIndex).not.toHaveBeenCalledWith(3);
    });

    it('clamps to max scroll when the target is past it but the last sticky header sits above it', () => {
      const targetRow = createMockRow({
        renderedListPosition: 1000,
        getHeight: vi.fn().mockReturnValue(100),
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(1000),
        },
      });
      const stickyRow = createMockRow({
        layout: {
          getVerticalCorrectedPositionForItemIndex: vi.fn().mockReturnValue(300),
        },
      });
      mockCollectionView.virtualY = 0;
      mockCollectionView.getRows.mockReturnValue([targetRow]);
      mockCollectionView.buildExpectedHeaderChain.mockReturnValue([stickyRow]);

      strategy.onLayoutInvalidatedComplete();

      // maxScroll = 700; corrected 1000 >= 700, but the sticky header corrected (300) is above it,
      // so max(300, 700) = 700 wins.
      expect(strategy.getTargetVirtualYPosition(targetRow, 4, 0, 1)).toBe(700);
    });

    it('keeps virtualY fixed when the target row is currently sticky', () => {
      const row = createMockRow();
      mockCollectionView.getStickyRows.mockReturnValue([row]);

      // Navigating within a pinned sticky row must not scroll the content beneath it.
      expect(strategy.getTargetVirtualYPosition(row, 1, 2, 1)).toBe(100);
      expect(row.layout.getVerticalCorrectedPositionForItemIndex).not.toHaveBeenCalled();
    });

    it('anchors an upward sticky target to the dependent start row first item', () => {
      const headerRow = createMockRow({
        _hid: 'header',
        sectionHeader: true,
        sectionName: 'stickyRowsRig',
      });
      const gridRow = createMockRow({
        _hid: 'grid',
        parentSectionName: 'stickyRowsRig',
        layout: {
          numberOfItems: 50,
          getVerticalCorrectedPositionForItemIndex: vi.fn((itemIndex: number) => itemIndex === 0 ? 280 : 1800),
          getVerticalTopEdgePositionForItemIndex: vi.fn(),
          getVerticalPositionForItemIndex: vi.fn(),
        },
      });
      mockCollectionView.startIndices = [1, 40];
      mockCollectionView.getRowForIndex.mockImplementation((rowIndex: number) => rowIndex === 1 ? gridRow : headerRow);
      mockCollectionView.getStickyRows.mockReturnValue([headerRow]);
      mockCollectionView.buildExpectedHeaderChain.mockImplementation((row: BaseCollectionViewRow<BaseCollectionViewLayout>) => {
        return row === gridRow ? [headerRow] : [];
      });

      expect(strategy.getTargetVirtualYPosition(headerRow, 0, 0, -1)).toBe(280);
      expect(gridRow.layout.getVerticalCorrectedPositionForItemIndex).toHaveBeenCalledWith(0);
    });
  });

  describe('getCachedFocusedRowVirtualY', () => {
    it('uses capped target virtual Y for non-sticky start row', () => {
      const startRow = createMockRow();
      mockCollectionView.getRowForIndex.mockReturnValue(startRow);
      mockCollectionView.getStickyRows.mockReturnValue([]);

      expect(strategy.getCachedFocusedRowVirtualY(createMockRow(), 2, 0, 1)).toBe(450);
    });

    it('returns collection virtualY when start row is sticky', () => {
      const startRow = createMockRow();
      mockCollectionView.getRowForIndex.mockReturnValue(startRow);
      mockCollectionView.getStickyRows.mockReturnValue([startRow]);

      expect(strategy.getCachedFocusedRowVirtualY(createMockRow(), 2, 0, 1)).toBe(100);
    });
  });

  describe('getRowYPositionForItemIndex', () => {
    it('returns item vertical position relative to cached next row virtual Y', () => {
      const row = createMockRow();

      expect(strategy.getRowYPositionForItemIndex(row, 1, 170)).toBe(230);
      expect(row.layout.getVerticalPositionForItemIndex).toHaveBeenCalledWith(1);
    });

    it('uses the pinned screen position for a sticky row', () => {
      const row = createMockRow({ screenYPosition: 132 });
      mockCollectionView.getStickyRows.mockReturnValue([row]);

      expect(strategy.getRowYPositionForItemIndex(row, 2, 900)).toBe(132);
      expect(row.layout.getVerticalPositionForItemIndex).not.toHaveBeenCalled();
    });
  });
});
