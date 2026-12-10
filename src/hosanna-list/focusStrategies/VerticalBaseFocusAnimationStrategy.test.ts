/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { ICollectionView } from '../CollectionViewAPI';
import { VerticalBaseFocusAnimationStrategy } from './VerticalBaseFocusAnimationStrategy';

class TestVerticalFocusAnimationStrategy extends VerticalBaseFocusAnimationStrategy {
  getVirtualYPositionAtLayoutInvalidationForRowIndex(_rowIndex: number): number {
    return 0;
  }

  getTargetVirtualYPosition(
    _targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>,
    _targetRowIndex: number,
    _targetItemIndex: number,
    _direction: number,
  ): number {
    return 0;
  }

  getCachedFocusedRowVirtualY(
    _targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>,
    _targetRowIndex: number,
    _targetItemIndex: number,
    _direction: number,
  ): number {
    return 0;
  }
  getRowYPositionForItemIndex(
    _nextRow: BaseCollectionViewRow<BaseCollectionViewLayout>,
    _itemIndex: number,
    _cachedNextRowVirtualY: number,
  ): number {
    return 0;
  }

  onLayoutInvalidatedComplete(): void {
    // no-op
  }
}

/** Matches VerticalBaseFocusAnimationStrategy.getRenormalizedPercentToNextItem for single moves. */
function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

describe('VerticalBaseFocusAnimationStrategy', () => {
  it('stores collection view reference from constructor', () => {
    const mockCollectionView = { virtualY: 42 } as ICollectionView;
    const strategy = new TestVerticalFocusAnimationStrategy(mockCollectionView);

    expect((strategy as any).collectionView).toBe(mockCollectionView);
  });

  it('implements IVerticalFocusAnimationStrategy through concrete subclass', () => {
    const mockCollectionView = { virtualY: 0 } as ICollectionView;
    const strategy = new TestVerticalFocusAnimationStrategy(mockCollectionView);
    const mockRow = { focusedIndex: 0 } as BaseCollectionViewRow<BaseCollectionViewLayout>;

    expect(strategy.getRowYPositionForItemIndex(mockRow, 0, 0)).toBe(0);
    expect(strategy.getVirtualYPositionAtLayoutInvalidationForRowIndex(0)).toBe(0);
  });

  it('getRenormalizedPercentToNextItem eases progress when isSingleMove is true', () => {
    const strategy = new TestVerticalFocusAnimationStrategy({ virtualY: 0 } as ICollectionView);
    (strategy as any).isSingleMove = true;

    expect((strategy as any).getRenormalizedPercentToNextItem(0)).toBe(0);
    expect((strategy as any).getRenormalizedPercentToNextItem(1)).toBe(1);
    expect((strategy as any).getRenormalizedPercentToNextItem(0.5)).toBeCloseTo(easedPercentToNextItem(0.5));
  });

  it('getRenormalizedPercentToNextItem returns linear progress when isSingleMove is false', () => {
    const strategy = new TestVerticalFocusAnimationStrategy({ virtualY: 0 } as ICollectionView);
    (strategy as any).isSingleMove = false;

    expect((strategy as any).getRenormalizedPercentToNextItem(0.5)).toBe(0.5);
  });

  describe('getTopAreaPositionForNonStickyRow', () => {
    function createStrategy(overrides: Record<string, unknown> = {}): TestVerticalFocusAnimationStrategy {
      const mockCollectionView = {
        hasStickyRows: true,
        virtualY: 0,
        rowSpacing: 20,
        buildExpectedHeaderChain: () => [],
        ...overrides,
      } as unknown as ICollectionView;
      return new TestVerticalFocusAnimationStrategy(mockCollectionView);
    }

    const targetRow = { focusedIndex: 0 } as BaseCollectionViewRow<BaseCollectionViewLayout>;

    it('returns the focus area top when the collection has no sticky rows', () => {
      const strategy = createStrategy({
        hasStickyRows: false,
        getFocusAreaTop: () => 52,
      });

      expect((strategy as any).getTopAreaPositionForNonStickyRow(targetRow)).toBe(52);
    });

    it('returns 0 when the row has no expected sticky header chain', () => {
      const strategy = createStrategy({ buildExpectedHeaderChain: () => [] });

      expect((strategy as any).getTopAreaPositionForNonStickyRow(targetRow)).toBe(0);
    });

    it('adds rowSpacing below the last sticky row when it has a height', () => {
      const stickyRow = { screenYPosition: 100, getHeight: () => 120 };
      const strategy = createStrategy({
        rowSpacing: 20,
        buildExpectedHeaderChain: () => [{ screenYPosition: 0, getHeight: () => 60 }, stickyRow],
      });

      // 100 + 120 + 20 → the area starts one rowSpacing below the last sticky header.
      expect((strategy as any).getTopAreaPositionForNonStickyRow(targetRow)).toBe(240);
    });

    it('omits rowSpacing when the last sticky row has zero height', () => {
      const stickyRow = { screenYPosition: 150, getHeight: () => 0 };
      const strategy = createStrategy({
        rowSpacing: 20,
        buildExpectedHeaderChain: () => [stickyRow],
      });

      // Zero-height sticky row contributes no spacing: just its screenYPosition.
      expect((strategy as any).getTopAreaPositionForNonStickyRow(targetRow)).toBe(150);
    });
  });

  describe('getUpwardDependentRowVirtualYForStickyTarget', () => {
    const targetRow = { _hid: 'target' } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;

    function createStartRow(overrides: Record<string, unknown> = {}): BaseCollectionViewRow<BaseCollectionViewLayout> {
      return {
        _hid: 'start',
        isHidden: false,
        layout: { getVerticalCorrectedPositionForItemIndex: () => 314 },
        ...overrides,
      } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;
    }

    function createStrategy(overrides: Record<string, unknown> = {}): TestVerticalFocusAnimationStrategy {
      const startRow = createStartRow();
      const mockCollectionView = {
        hasStickyRows: true,
        virtualY: 0,
        startIndices: [0],
        getRowForIndex: () => startRow,
        getStickyRows: () => [],
        buildExpectedHeaderChain: () => [targetRow],
        ...overrides,
      } as unknown as ICollectionView;
      return new TestVerticalFocusAnimationStrategy(mockCollectionView);
    }

    it('returns undefined when direction is not upward (-1)', () => {
      const strategy = createStrategy();

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, 1)).toBeUndefined();
      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, 0)).toBeUndefined();
    });

    it('returns undefined when there is no start row', () => {
      const strategy = createStrategy({ getRowForIndex: () => undefined });

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1)).toBeUndefined();
    });

    it('returns undefined when the start row is the target row itself', () => {
      const strategy = createStrategy({ getRowForIndex: () => createStartRow({ _hid: 'target' }) });

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1)).toBeUndefined();
    });

    it('returns undefined when the start row is hidden', () => {
      const strategy = createStrategy({ getRowForIndex: () => createStartRow({ isHidden: true }) });

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1)).toBeUndefined();
    });

    it('returns undefined when the start row is already sticky', () => {
      const startRow = createStartRow();
      const strategy = createStrategy({
        getRowForIndex: () => startRow,
        getStickyRows: () => [startRow],
      });

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1)).toBeUndefined();
    });

    it('returns undefined when the target row is not in the start row header chain', () => {
      const strategy = createStrategy({ buildExpectedHeaderChain: () => [] });

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1)).toBeUndefined();
    });

    it('returns the start row first-item corrected position when moving up into a sticky target', () => {
      const startRow = createStartRow({
        layout: { getVerticalCorrectedPositionForItemIndex: (index: number) => (index === 0 ? 500 : -1) },
      });
      const strategy = createStrategy({
        getRowForIndex: () => startRow,
        buildExpectedHeaderChain: () => [targetRow],
      });

      expect((strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1)).toBe(500);
    });

    it('resolves the start row from the first entry of startIndices', () => {
      const startRow = createStartRow();
      const getRowForIndex = vi.fn(() => startRow);
      const strategy = createStrategy({ startIndices: [7, 9], getRowForIndex });

      (strategy as any).getUpwardDependentRowVirtualYForStickyTarget(targetRow, -1);

      expect(getRowForIndex).toHaveBeenCalledWith(7);
    });
  });

  describe('isStickyRowCandidate', () => {
    const strategy = new TestVerticalFocusAnimationStrategy({ virtualY: 0 } as ICollectionView);

    it('returns the truthy section header when the row has one', () => {
      const sectionHeader = {};
      const row = { sectionHeader } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;

      expect((strategy as any).isStickyRowCandidate(row)).toBe(sectionHeader);
    });

    it('returns false when the row has no section header', () => {
      const row = { sectionHeader: undefined } as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;

      expect((strategy as any).isStickyRowCandidate(row)).toBe(false);
    });
  });
});
