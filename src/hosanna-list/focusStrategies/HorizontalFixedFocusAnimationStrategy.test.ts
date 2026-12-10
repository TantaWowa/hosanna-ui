/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { RenderEvent } from '../CollectionViewAPI';
import { HorizontalFixedFocusAnimationStrategy } from './HorizontalFixedFocusAnimationStrategy';

function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

describe('HorizontalFixedFocusAnimationStrategy', () => {
  let strategy: HorizontalFixedFocusAnimationStrategy;
  let mockRow: any;
  let mockLayout: any;

  function setupNextItemAnimation(startIndex: number, nextItemIndex: number): void {
    mockRow.startIndex = startIndex;
    mockRow.nextItemIndex = nextItemIndex;
    strategy.prepareForAnimationToItemIndex(nextItemIndex, false);
    strategy.configureForNextItem({} as RenderEvent, nextItemIndex);
  }

  beforeEach(() => {
    mockLayout = {
      virtualPosition: 50,
      getHorizontalVirtualPositionForIndex: vi.fn((index: number) => index * 110),
    };

    mockRow = {
      focusedIndex: 5,
      startIndex: 0,
      nextItemIndex: 0,
      isFastScroll: false,
      horizontalDirectionMultiplier: 1,
      floatingFocusAreaWidth: 400,
      xOffset: 20,
      getCellWidthForIndex: vi.fn().mockReturnValue(100),
    };

    strategy = new HorizontalFixedFocusAnimationStrategy(
      mockRow as BaseCollectionViewRow<BaseCollectionViewLayout>,
      mockLayout as BaseCollectionViewLayout,
    );
  });

  describe('scroll and visibility', () => {
    it('always needs to scroll to target item', () => {
      expect(strategy.needsToScrollToTargetItem(3)).toBe(true);
    });

    it('reports next item is never at target position', () => {
      expect(strategy.isNextItemAtTargetPosition(0)).toBe(false);
      expect(strategy.isNextItemAtTargetPosition(10)).toBe(false);
    });
  });

  describe('prepareForAnimation and configureForNextItem', () => {
    it('stores start index when preparing for animation', () => {
      mockRow.startIndex = 2;

      strategy.prepareForAnimationToItemIndex(4, false);

      strategy.configureForNextItem({} as RenderEvent, 3);
      expect(mockLayout.getHorizontalVirtualPositionForIndex).toHaveBeenCalledWith(2);
    });

    it('configureForNextItem records next and local start item positions', () => {
      setupNextItemAnimation(0, 2);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime( 1)).toBe(220);
    });
  });

  describe('getVirtualPositionWhileAnimateBetweenIndexesUsingTime', () => {
    it('returns configured next item position when animation completes', () => {
      setupNextItemAnimation(0, 2);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(1)).toBe(220);
    });

    it('eases interpolation between local start and next item for single move', () => {
      setupNextItemAnimation(0, 2);

      const eased = easedPercentToNextItem(0.5);
      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBeCloseTo(220 * eased);
    });

    it('linearly interpolates when row is fast scrolling', () => {
      mockRow.isFastScroll = true;
      setupNextItemAnimation(0, 2);

      expect(strategy.getVirtualPositionWhileAnimateBetweenIndexesUsingTime(0.5)).toBe(110);
    });
  });

  describe('vertical navigation helpers', () => {
    it('returns focusedIndex for vertical single move', () => {
      mockRow.focusedIndex = 7;

      expect(strategy.getTargetItemIndexForVerticalSingleMove(1)).toBe(7);
      expect(strategy.getTargetItemIndexForVerticalSingleMove(-1)).toBe(7);
    });

    it('returns x offset unchanged for focus info target translation', () => {
      expect(strategy.getTargetXTranslationForFocusInfo(2, 20)).toBe(20);
    });

    it('anchors RTL focus info to the right edge of the focus area', () => {
      mockRow.horizontalDirectionMultiplier = -1;

      expect(strategy.getTargetXTranslationForFocusInfo(2, 20)).toBe(300);
    });
  });

  describe('getVirtualPositionAtJumpTo', () => {
    it('returns horizontal virtual position for target item index', () => {
      expect(strategy.getVirtualPositionAtJumpTo(2)).toBe(220);
      expect(mockLayout.getHorizontalVirtualPositionForIndex).toHaveBeenCalledWith(2);
    });

    it('allows the mirrored trailing item to scroll past zero so it stays right-anchored', () => {
      mockRow.horizontalDirectionMultiplier = -1;
      mockLayout.getHorizontalVirtualPositionForIndex.mockImplementation((index: number) => (3 - index) * 110);

      expect(strategy.getVirtualPositionAtJumpTo(0)).toBe(50);
      expect(strategy.getVirtualPositionAtJumpTo(3)).toBe(-280);
    });

    it.each([
      ['LTR', 1, (index: number) => index * 110, 70, 60],
      ['RTL', -1, (index: number) => (3 - index) * 110, -40, 280],
    ])('anchors %s targets to their interaction-safe leading edge', (
      _label,
      directionMultiplier,
      positionForIndex,
      expectedVirtualPosition,
      expectedTargetX,
    ) => {
      mockRow.horizontalDirectionMultiplier = directionMultiplier;
      mockRow.getFocusAreaLeft = vi.fn().mockReturnValue(60);
      mockRow.getFocusAreaRight = vi.fn().mockReturnValue(380);
      mockLayout.getHorizontalVirtualPositionForIndex.mockImplementation(positionForIndex);

      expect(strategy.getVirtualPositionAtJumpTo(1)).toBe(expectedVirtualPosition);
      expect(strategy.getTargetXTranslationForFocusInfo(1, 20)).toBe(expectedTargetX);
    });
  });
});
