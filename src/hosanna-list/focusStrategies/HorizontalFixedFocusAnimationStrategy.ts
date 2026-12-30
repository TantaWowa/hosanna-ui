import { RenderEvent } from '../CollectionViewAPI';
import { HorizontalBaseFocusAnimationStrategy } from './HorizontalBaseFocusAnimationStrategy';

export class HorizontalFixedFocusAnimationStrategy extends HorizontalBaseFocusAnimationStrategy {
  private nextItemPosition = 0;
  private localStartItemPosition = 0;
  private localStartIndex = 0;

  shiftVirtualPosition(delta: number): void {
    this.localStartItemPosition += delta;
    this.nextItemPosition += delta;
  }

  needsToScrollToTargetItem(targetItemIndex: number): boolean {
    return true;
  }

  isNextItemAtTargetPosition(targetItemIndex: number): boolean {
    return false;
  }

  getVirtualPositionWhileAnimateBetweenIndexesUsingTime(percentToNextItem: number): number {
    if (percentToNextItem === 1) {
      this.localStartIndex = this.row.nextItemIndex;
      return this.nextItemPosition;
    }

    const renormalizedPercentToNextItem = this.getRenormalizedPercentToNextItem(percentToNextItem);
    return this.localStartItemPosition + (this.nextItemPosition - this.localStartItemPosition) * renormalizedPercentToNextItem;
  }

  getTargetItemIndexForVerticalSingleMove(direction: number): number {
    return this.row.focusedIndex;
  }

  getTargetXTranslationForFocusInfo(index: number, xOffset: number): number {
    return this.getFocusAreaLeadingXForIndex(index);
  }

  prepareForAnimationToItemIndex(index: number, fast: boolean): void {
    this.localStartIndex = this.row.startIndex;
  }

  prepareToFinishLongpressAnimation(index: number, fast: boolean): void {
    this.localStartIndex = this.row.startIndex;
  }

  configureForNextItem(event: RenderEvent, nextItemIndex: number): void {
    this.nextItemPosition = this.getFixedVirtualPosition(nextItemIndex);
    this.localStartItemPosition = this.getFixedVirtualPosition(this.localStartIndex);
    this.isSingleMove = !this.row.isFastScroll;
  }

  getVirtualPositionAtJumpTo(targetItemIndex: number): number {
    return this.getFixedVirtualPosition(targetItemIndex);
  }

  private getFixedVirtualPosition(index: number): number {
    return this.getVirtualPositionForIndexAtLeadingFocusEdge(index);
  }
}
