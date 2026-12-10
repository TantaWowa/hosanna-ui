/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { HorizontalBaseFocusAnimationStrategy } from './HorizontalBaseFocusAnimationStrategy';
import { RenderEvent } from '../CollectionViewAPI';

class TestHorizontalFocusAnimationStrategy extends HorizontalBaseFocusAnimationStrategy {
  needsToScrollToTargetItem(): boolean {
    return false;
  }

  isNextItemAtTargetPosition(): boolean {
    return false;
  }

  getVirtualPositionWhileAnimateBetweenIndexesUsingTime(): number {
    return 0;
  }

  getTargetItemIndexForVerticalSingleMove(): number {
    return 0;
  }

  getTargetXTranslationForFocusInfo(_index: number, xOffset: number): number {
    return xOffset;
  }

  prepareForAnimationToItemIndex(_index: number, _fast: boolean): void {
    // no-op
  }

  prepareToFinishLongpressAnimation(_index: number, _fast: boolean): void {
    // no-op
  }

  configureForNextItem(_event: RenderEvent, _nextItemIndex: number): void {
    // no-op
  }

  getVirtualPositionAtJumpTo(targetItemIndex: number): number {
    return targetItemIndex * 100;
  }
}

/** Matches HorizontalBaseFocusAnimationStrategy.getRenormalizedPercentToNextItem for single moves. */
function easedPercentToNextItem(percentToNextItem: number): number {
  return 1 - (1 - percentToNextItem) ** 2.5;
}

describe('HorizontalBaseFocusAnimationStrategy', () => {
  it('stores row and layout references from constructor', () => {
    const mockRow = { focusedIndex: 3 } as BaseCollectionViewRow<BaseCollectionViewLayout>;
    const mockLayout = { virtualPosition: 42 } as BaseCollectionViewLayout;

    const strategy = new TestHorizontalFocusAnimationStrategy(mockRow, mockLayout);

    expect((strategy as any).row).toBe(mockRow);
    expect((strategy as any).rowLayout).toBe(mockLayout);
  });

  it('implements IHorizontalFocusAnimationStrategy through concrete subclass', () => {
    const mockRow = { focusedIndex: 0 } as BaseCollectionViewRow<BaseCollectionViewLayout>;
    const mockLayout = { virtualPosition: 0 } as BaseCollectionViewLayout;
    const strategy = new TestHorizontalFocusAnimationStrategy(mockRow, mockLayout);

    expect(strategy.getTargetXTranslationForFocusInfo(0, 10)).toBe(10);
    expect(strategy.isNextItemAtTargetPosition()).toBe(false);
  });

  it('getRenormalizedPercentToNextItem eases progress when isSingleMove is true', () => {
    const strategy = new TestHorizontalFocusAnimationStrategy(
      { focusedIndex: 0 } as BaseCollectionViewRow<BaseCollectionViewLayout>,
      { virtualPosition: 0 } as BaseCollectionViewLayout,
    );
    (strategy as any).isSingleMove = true;

    expect((strategy as any).getRenormalizedPercentToNextItem(0)).toBe(0);
    expect((strategy as any).getRenormalizedPercentToNextItem(1)).toBe(1);
    expect((strategy as any).getRenormalizedPercentToNextItem(0.5)).toBeCloseTo(easedPercentToNextItem(0.5));
  });

  it('getRenormalizedPercentToNextItem returns linear progress when isSingleMove is false', () => {
    const strategy = new TestHorizontalFocusAnimationStrategy(
      { focusedIndex: 0 } as BaseCollectionViewRow<BaseCollectionViewLayout>,
      { virtualPosition: 0 } as BaseCollectionViewLayout,
    );
    (strategy as any).isSingleMove = false;

    expect((strategy as any).getRenormalizedPercentToNextItem(0.5)).toBe(0.5);
  });
});
