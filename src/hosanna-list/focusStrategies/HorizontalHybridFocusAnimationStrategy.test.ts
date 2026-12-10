/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { RenderEvent } from '../CollectionViewAPI';
import { HorizontalHybridFocusAnimationStrategy } from './HorizontalHybridFocusAnimationStrategy';

function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

describe('HorizontalHybridFocusAnimationStrategy', () => {
  let strategy: HorizontalHybridFocusAnimationStrategy;
  let mockRow: any;
  let mockLayout: any;

  /** Last item (index 3): max(0, 330 + lastWidth - floatingFocusAreaWidth + xOffset) */
  function expectedMaxVirtualPosition(
    floatingFocusAreaWidth = 1920,
    xOffset = 20,
    lastWidth = 100,
  ): number {
    return Math.max(0, 330 + lastWidth - floatingFocusAreaWidth + xOffset);
  }

  function setupNextItemAnimation(startIndex: number, nextItemIndex: number): void {
    mockRow.startIndex = startIndex;
    mockRow.nextItemIndex = nextItemIndex;
    strategy.prepareForAnimationToItemIndex(nextItemIndex, false);
    strategy.configureForNextItem({} as RenderEvent, nextItemIndex);
  }

  beforeEach(() => {
    mockLayout = {
      virtualPosition: 50,
      getInitialHorizontalVirtualPosition: BaseCollectionViewLayout.prototype.getInitialHorizontalVirtualPosition,
      numberOfItems: 4,
      isIndexInModifiedFloatingFocusAreaAtPosition: vi.fn().mockReturnValue(false),
      getHorizontalVirtualPositionForIndex: vi.fn((index: number) => index * 110),
      getCellWidth: vi.fn().mockReturnValue(100),
    };

    mockRow = {
      focusedIndex: 1,
      direction: 1,
      startIndex: 0,
      nextItemIndex: 0,
      xOffset: 20,
      floatingFocusAreaWidth: 1920,
      cellSize: [100, 50],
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

    strategy = new HorizontalHybridFocusAnimationStrategy(
      mockRow as BaseCollectionViewRow<BaseCollectionViewLayout>,
      mockLayout as BaseCollectionViewLayout,
    );
  });

  describe('scroll and visibility', () => {
    it('needs scroll when capped target position differs from layout virtualPosition', () => {
      mockLayout.virtualPosition = 50;
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;

      expect(strategy.needsToScrollToTargetItem(3)).toBe(true);
      expect(mockLayout.getHorizontalVirtualPositionForIndex).toHaveBeenCalledWith(3);
    });

    it('does not need scroll when capped target position equals layout virtualPosition', () => {
      mockLayout.virtualPosition = 30;
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;

      expect(strategy.needsToScrollToTargetItem(3)).toBe(false);
    });

    it('does not need scroll when target item position equals layout virtualPosition within max scroll', () => {
      mockLayout.virtualPosition = 110;
      mockRow.floatingFocusAreaWidth = 300;
      mockRow.xOffset = 20;

      expect(strategy.needsToScrollToTargetItem(1)).toBe(false);
    });

    it('caches max virtual position when checking scroll need for jump', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      mockLayout.virtualPosition = 0;

      strategy.needsToScrollToTargetItem(3);

      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(30);
    });

    it('checks last item floating focus area when moving forward', () => {
      mockRow.direction = 1;
      mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition.mockReturnValue(true);

      expect(strategy.isNextItemAtTargetPosition(1)).toBe(true);
      expect(mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition).toHaveBeenCalledWith(3, 50);
    });

    it('checks target item floating focus area when moving backward', () => {
      mockRow.direction = -1;
      mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition.mockReturnValue(false);

      expect(strategy.isNextItemAtTargetPosition(1)).toBe(false);
      expect(mockLayout.isIndexInModifiedFloatingFocusAreaAtPosition).toHaveBeenCalledWith(1, 50);
    });
  });

  describe('configureForNextItem and getVirtualPositionWhileAnimateBetweenIndexesUsingTime', () => {
    it('returns min of next item position and max virtual position when animation completes', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      setupNextItemAnimation(0, 3);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 1)).toBe(30);
    });

    it('eases interpolation toward next item capped at max virtual position', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      setupNextItemAnimation(0, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBe(30);
    });

    it('linearly interpolates when row is fast scrolling', () => {
      mockRow.isFastScroll = true;
      mockRow.floatingFocusAreaWidth = 280;
      mockRow.xOffset = 20;
      mockRow.startIndex = 1;
      strategy.prepareForAnimationToItemIndex(2, false);
      strategy.configureForNextItem({} as RenderEvent, 2);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBe(165);
    });

    it('uses max virtual position cached at configureForNextItem while interpolating', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      setupNextItemAnimation(0, 3);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 0.5)).toBe(30);

      mockRow.getCellWidthForIndex.mockReturnValue(200);
      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 0.5)).toBe(30);
    });

    it('caps virtual position at zero when max scroll is floored', () => {
      mockRow.floatingFocusAreaWidth = 2000;
      mockRow.xOffset = 0;
      setupNextItemAnimation(0, 1);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 1)).toBe(0);
    });

    it('returns next item position when below max virtual position on completion', () => {
      mockRow.floatingFocusAreaWidth = 300;
      mockRow.xOffset = 20;
      setupNextItemAnimation(0, 1);

      // maxVirtualPosition = 150, next item at 110
      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 1)).toBe(110);
    });

    it('uses local start index from prepareForAnimation when configuring next item', () => {
      mockRow.floatingFocusAreaWidth = 280;
      mockRow.xOffset = 20;
      mockRow.startIndex = 1;
      strategy.prepareForAnimationToItemIndex(3, false);
      strategy.configureForNextItem({} as RenderEvent, 2);

      // local start at 110, next at 220; max = 170 — eased single move hits cap before midpoint
      const eased = easedPercentToNextItem(0.5);
      const uncapped = 110 + (220 - 110) * eased;
      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBe(Math.min(uncapped, 170));
    });

    it('animates the target item to the interaction-safe left edge', () => {
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);
      setupNextItemAnimation(0, 1);

      // index 1 target = virtualX(110) + xOffset(20) - safeLeft(60) = 70
      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(1)).toBe(70);
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(60);
    });

    it('allows the first item to animate to a negative safe-left offset', () => {
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);
      setupNextItemAnimation(1, 0);

      // index 0 target = virtualX(0) + xOffset(20) - safeLeft(60) = -40
      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(1)).toBe(-40);
      expect(strategy.getTargetXTranslationForFocusInfo(0, 20)).toBe(60);
    });
  });

  describe('vertical navigation and focus translation', () => {
    it('returns focusedIndex for vertical single move', () => {
      mockRow.focusedIndex = 7;

      expect(strategy.getTargetItemIndexForVerticalSingleMove(1)).toBe(7);
    });

    it('returns x offset unchanged when item virtual X is at or before max scroll position', () => {
      mockRow.floatingFocusAreaWidth = 450;
      mockRow.xOffset = 20;

      expect(strategy.getTargetXTranslationForFocusInfo(0, 20)).toBe(20);
    });

    it('shifts screen X when item virtual X is past max scroll position', () => {
      mockRow.floatingFocusAreaWidth = 460;
      mockRow.xOffset = 20;

      // maxVirtualPosition = 0; index 1 virtualX = 110, delta = -110 -> xOffset - delta
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(130);
    });

    it('returns 0 for out-of-bounds index', () => {
      expect(strategy.getTargetXTranslationForFocusInfo(-1, 20)).toBe(0);
      expect(strategy.getTargetXTranslationForFocusInfo(4, 20)).toBe(0);
    });

    it('uses variable last-item width when computing max scroll for focus translation', () => {
      mockRow.floatingFocusAreaWidth = 460;
      mockRow.xOffset = 20;
      mockRow.getCellWidthForIndex.mockImplementation((index: number) => (index === 3 ? 150 : 100));

      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(90);
    });
  });

  describe('prepareForAnimation hooks', () => {
    it('stores row start index when preparing for animation', () => {
      mockRow.startIndex = 2;

      strategy.prepareForAnimationToItemIndex(4, false);
      strategy.configureForNextItem({} as RenderEvent, 3);

      expect(mockLayout.getHorizontalVirtualPositionForIndex).toHaveBeenCalledWith(2);
    });
  });

  describe('getVirtualPositionAtJumpTo', () => {
    it('computes the max scroll position for a direct jump', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;

      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(30);
    });

    it('returns item position when within max scroll after cache is primed', () => {
      mockRow.floatingFocusAreaWidth = 300;
      mockRow.xOffset = 20;
      mockLayout.virtualPosition = 0;

      strategy.needsToScrollToTargetItem(1);

      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(110);
    });

    it('caps jump position at cached max scroll', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      mockLayout.virtualPosition = 0;

      strategy.needsToScrollToTargetItem(3);

      // last item virtualX 330 + width 100 - ffa 400 = 30
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(30);
    });

    it('returns 0 when layout has no items', () => {
      mockLayout.numberOfItems = 0;

      strategy.needsToScrollToTargetItem(0);

      expect(strategy.getVirtualPositionAtJumpTo(0)).toBe(0);
    });

    it('uses variable last-item width when cache is primed via needsToScrollToTargetItem', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      mockLayout.virtualPosition = 0;
      mockRow.getCellWidthForIndex.mockImplementation((index: number) => (index === 3 ? 150 : 100));

      strategy.needsToScrollToTargetItem(3);

      // last virtualX 330 + width 150 - ffa 400 = 80
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(80);
    });

    it('uses max scroll cached at configureForNextItem', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      setupNextItemAnimation(0, 1);

      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(30);
    });

    it('refreshes a stale configure cache when jumping', () => {
      mockRow.floatingFocusAreaWidth = 400;
      mockRow.xOffset = 0;
      setupNextItemAnimation(0, 1);
      mockRow.getCellWidthForIndex.mockImplementation((index: number) => (index === 3 ? 150 : 100));
      mockLayout.virtualPosition = 0;

      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(80);

      strategy.needsToScrollToTargetItem(3);

      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(80);
    });

    it('jumps to the safe left target and retains the safe right clamp', () => {
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);

      // index 1 lands at x=60; index 3 is capped so its 100px cell ends at x=380.
      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(70);
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(60);
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(70);
      expect(strategy.getTargetXTranslationForFocusInfo(3, 20)).toBe(280);
    });

    it('mirrors safe-leading targets and the trailing clamp for RTL', () => {
      mockRow.horizontalDirectionMultiplier = -1;
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);
      mockLayout.getHorizontalVirtualPositionForIndex.mockImplementation((index: number) => (3 - index) * 110);

      // Logical item zero is right-anchored; item one can also reach that leading edge.
      expect(strategy.getVirtualPositionAtJumpTo(0)).toBe(70);
      expect(strategy.getTargetXTranslationForFocusInfo(0, 20)).toBe(280);
      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(-40);
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(280);

      // At the trailing end, the row stops with its physical left edge at safe-left.
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(-40);
      expect(strategy.getTargetXTranslationForFocusInfo(3, 20)).toBe(60);
    });

    it('uses the mirrored RTL trailing clamp throughout animation', () => {
      mockRow.horizontalDirectionMultiplier = -1;
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);
      mockLayout.getHorizontalVirtualPositionForIndex.mockImplementation((index: number) => (3 - index) * 110);
      setupNextItemAnimation(0, 2);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(1)).toBe(-40);
    });
  });
});
