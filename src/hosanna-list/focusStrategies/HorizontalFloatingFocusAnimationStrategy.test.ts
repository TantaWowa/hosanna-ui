/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { CollectionViewRowFocusStrategy, RenderEvent } from '../CollectionViewAPI';
import { HorizontalFloatingFocusAnimationStrategy } from './HorizontalFloatingFocusAnimationStrategy';

function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

describe('HorizontalFloatingFocusAnimationStrategy', () => {
  let strategy: HorizontalFloatingFocusAnimationStrategy;
  let mockRow: any;
  let mockLayout: any;

  beforeEach(() => {
    mockLayout = {
      virtualPosition: 50,
      getInitialHorizontalVirtualPosition: BaseCollectionViewLayout.prototype.getInitialHorizontalVirtualPosition,
      numberOfItems: 10,
      isIndexInModifiedFloatingFocusAreaAtPosition: vi.fn().mockReturnValue(false),
      getClosestItemIndexToXPosition: vi.fn().mockReturnValue(3),
      getHorizontalVirtualPositionForIndex: vi.fn((index: number) => index * 110),
      getCellWidth: vi.fn().mockReturnValue(100),
    };

    mockRow = {
      focusedIndex: 5,
      selectedIndex: -1,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      nextItemIndex: 0,
      xOffset: 20,
      floatingFocusAreaWidth: 1920,
      cellSize: [100, 100],
      cellPadding: 10,
      isFastScroll: false,
      horizontalDirectionMultiplier: 1,
      getCellWidthForIndex: vi.fn().mockReturnValue(100),
    };
    mockLayout.row = mockRow;
    mockLayout.getMaxHorizontalVirtualPosition = vi.fn((viewportWidth: number) => {
      if (mockLayout.numberOfItems <= 0) return 0;
      const lastIndex = mockLayout.numberOfItems - 1;
      return Math.max(0, mockLayout.getHorizontalVirtualPositionForIndex(lastIndex)
        + mockRow.getCellWidthForIndex(lastIndex) - viewportWidth + mockRow.xOffset);
    });

    strategy = new HorizontalFloatingFocusAnimationStrategy(
      mockRow as BaseCollectionViewRow<BaseCollectionViewLayout>,
      mockLayout as BaseCollectionViewLayout,
    );
  });

  describe('scroll and visibility', () => {
    it('needs scroll when target item is outside modified floating focus area', () => {
      mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition.mockReturnValue(false);

      expect(strategy.needsToScrollToTargetItem(4)).toBe(true);
      expect(mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition).toHaveBeenCalledWith(4, 50);
    });

    it('does not need scroll when target item is inside modified floating focus area', () => {
      mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition.mockReturnValue(true);

      expect(strategy.needsToScrollToTargetItem(4)).toBe(false);
    });

    it('delegates isNextItemAtTargetPosition to layout floating focus area check', () => {
      mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition.mockReturnValue(true);

      expect(strategy.isNextItemAtTargetPosition(2)).toBe(true);
      expect(mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition).toHaveBeenCalledWith(2, 50);
    });
  });

  describe('configureForNextItem and getVirtualPositionWhileAnimateBetweenIndexesUsingTime', () => {
    it('keeps layout virtual position when next item fits in floating focus area', () => {
      mockLayout.virtualPosition = 50;
      mockRow.nextItemIndex = 1;
      strategy.configureForNextItem({} as RenderEvent, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 0.5)).toBe(50);
    });

    it('scrolls when next item right edge is past floating focus area', () => {
      mockRow.floatingFocusAreaWidth = 200;
      mockRow.xOffset = 0;
      mockLayout.virtualPosition = 0;
      mockRow.nextItemIndex = 1;
      strategy.configureForNextItem({} as RenderEvent, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBeCloseTo(10 * easedPercentToNextItem(0.5));
    });

    it('scrolls when next item left edge is before scroll position', () => {
      mockLayout.virtualPosition = 50;
      mockRow.nextItemIndex = 0;
      strategy.configureForNextItem({} as RenderEvent, 0);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBeCloseTo(
        50 - 50 * easedPercentToNextItem(0.5),
      );
    });

    it('uses linear scroll progress when row is fast scrolling', () => {
      mockRow.isFastScroll = true;
      mockRow.floatingFocusAreaWidth = 200;
      mockRow.xOffset = 0;
      mockLayout.virtualPosition = 0;
      mockRow.nextItemIndex = 1;
      strategy.configureForNextItem({} as RenderEvent, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBe(5);
    });
  });

  describe('getTargetItemIndexForVerticalSingleMove', () => {
    it('returns focusedIndex for FocusOnPreviousItem strategy', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnPreviousItem;
      mockRow.focusedIndex = 5;

      expect(strategy.getTargetItemIndexForVerticalSingleMove(1)).toBe(5);
    });

    it('returns selectedIndex for FocusOnSelectedItem when selectedIndex is valid', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      mockRow.selectedIndex = 8;
      mockRow.focusedIndex = 5;

      expect(strategy.getTargetItemIndexForVerticalSingleMove(-1)).toBe(8);
    });

    it('falls back to focusedIndex for FocusOnSelectedItem when selectedIndex is -1', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnSelectedItem;
      mockRow.selectedIndex = -1;
      mockRow.focusedIndex = 5;

      expect(strategy.getTargetItemIndexForVerticalSingleMove(1)).toBe(5);
    });

    it('delegates to layout for FocusOnClosestItem strategy', () => {
      mockRow.focusStrategy = CollectionViewRowFocusStrategy.FocusOnClosestItem;

      expect(strategy.getTargetItemIndexForVerticalSingleMove(1)).toBe(3);
      expect(mockLayout.getClosestItemIndexToXPosition).toHaveBeenCalledWith(1);
    });
  });

  describe('getTargetXTranslationForFocusInfo', () => {
    it('computes screen X from virtual position', () => {
      const result = strategy.getTargetXTranslationForFocusInfo(2, 20);

      expect(mockLayout.getHorizontalVirtualPositionForIndex).toHaveBeenCalledWith(2);
      expect(mockLayout.getCellWidth).toHaveBeenCalledWith(2);
      // virtualX = 220, screenX = 220 - 50 + 20 = 190
      expect(result).toBe(190);
    });

    it('returns 0 for out-of-bounds index', () => {
      expect(strategy.getTargetXTranslationForFocusInfo(-1, 20)).toBe(0);
      expect(strategy.getTargetXTranslationForFocusInfo(10, 20)).toBe(0);
    });

    it('clamps screen X to x offset and floating focus area width', () => {
      mockLayout.getHorizontalVirtualPositionForIndex.mockReturnValue(0);
      mockLayout.virtualPosition = 100;
      mockRow.xOffset = 20;
      mockRow.floatingFocusAreaWidth = 200;

      expect(strategy.getTargetXTranslationForFocusInfo(0, 20)).toBe(20);

      mockLayout.getHorizontalVirtualPositionForIndex.mockReturnValue(500);
      mockLayout.virtualPosition = 0;
      // screenX = 500 + 20 = 520, clamp to 200 - 100 = 100
      expect(strategy.getTargetXTranslationForFocusInfo(0, 20)).toBe(100);
    });
  });

  describe('prepareForAnimation hooks', () => {
    it('allows prepare hooks without error', () => {
      expect(() => strategy.prepareForAnimationToItemIndex(2, false)).not.toThrow();
      expect(() => strategy.prepareToFinishLongpressAnimation(2, true)).not.toThrow();
    });
  });

  describe('getVirtualPositionAtJumpTo', () => {
    it('returns item position when within max scroll', () => {
      mockRow.floatingFocusAreaWidth = 300;
      mockRow.xOffset = 20;

      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(110);
    });

    it('caps jump position at computed max scroll', () => {
      mockLayout.numberOfItems = 4;
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;

      // last item virtualX 330 + width 100 - ffa 400 = 30
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(30);
    });

    it('does not require configureForNextItem before jump', () => {
      mockLayout.numberOfItems = 4;
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;

      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(30);
    });

    it('returns 0 when layout has no items', () => {
      mockLayout.numberOfItems = 0;

      expect(strategy.getVirtualPositionAtJumpTo(0)).toBe(0);
    });

    it('uses variable last-item width when computing max scroll cap', () => {
      mockLayout.numberOfItems = 4;
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      mockRow.getCellWidthForIndex.mockImplementation((index: number) => (index === 3 ? 150 : 100));

      // last virtualX 330 + width 150 - ffa 400 = 80
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(80);
    });

    it('jumps to the interaction-safe left target with a safe right clamp', () => {
      mockLayout.numberOfItems = 4;
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);

      // max = 330 + 100 + xOffset(20) - safeRight(380) = 70
      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(70);
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(70);

      mockLayout.virtualPosition = 70;
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(60);
      expect(strategy.getTargetXTranslationForFocusInfo(3, 20)).toBe(280);
    });

    it('mirrors safe-leading jump targets and the trailing clamp for RTL', () => {
      mockLayout.numberOfItems = 4;
      mockRow.horizontalDirectionMultiplier = -1;
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);
      mockLayout.getHorizontalVirtualPositionForIndex.mockImplementation((index: number) => (3 - index) * 110);

      expect(strategy.getVirtualPositionAtJumpTo(0)).toBe(70);
      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(-40);
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(-40);

      mockLayout.virtualPosition = 70;
      expect(strategy.getTargetXTranslationForFocusInfo(0, 20)).toBe(280);
      mockLayout.virtualPosition = -40;
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(280);
      expect(strategy.getTargetXTranslationForFocusInfo(3, 20)).toBe(60);
    });
  });
});
