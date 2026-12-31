import { ILoadingItem, RenderEvent } from '../CollectionViewAPI';
import { HorizontalBaseFocusAnimationStrategy } from './HorizontalBaseFocusAnimationStrategy';

export class HorizontalHybridFocusAnimationStrategy extends HorizontalBaseFocusAnimationStrategy {
  private nextItemPosition = 0;
  private localStartItemPosition = 0;
  private localStartIndex = 0;
  private cachedTrailingVirtualPosition = 0;

  shiftVirtualPosition(delta: number): void {
    this.localStartItemPosition += delta;
    this.nextItemPosition += delta;
    this.cachedTrailingVirtualPosition += delta;
  }

  needsToScrollToTargetItem(targetItemIndex: number): boolean {
    this.cachedTrailingVirtualPosition = this.getTrailingVirtualPositionLimit();
    const targetVirtualPosition = this.getTargetVirtualPosition(targetItemIndex);
    return targetVirtualPosition !== this.rowLayout.virtualPosition;
  }

  isNextItemAtTargetPosition(targetItemIndex: number): boolean {
    if (this.row.usesLeadingEdgeItemOnEntry) {
      return this.getTargetVirtualPosition(targetItemIndex) === this.rowLayout.virtualPosition;
    }
    const layout = this.rowLayout;
    if (this.row.direction === 1) {
      const lastItemIndex = layout.numberOfItems - 1;
      return layout.isIndexInModifiedFloatingFocusAreaAtPosition(lastItemIndex, layout.virtualPosition);
    } else {
      return layout.isIndexInModifiedFloatingFocusAreaAtPosition(targetItemIndex, layout.virtualPosition);
    }
  }

  getVirtualPositionWhileAnimateBetweenIndexesUsingTime(percentToNextItem: number): number {
    if (percentToNextItem === 1) {
      this.localStartIndex = this.row.nextItemIndex;
      return this.clampVirtualPositionAtTrailingEdge(
        this.nextItemPosition,
        this.cachedTrailingVirtualPosition
      );
    }

    const renormalizedPercentToNextItem = this.getRenormalizedPercentToNextItem(percentToNextItem);
    return this.clampVirtualPositionAtTrailingEdge(
      this.localStartItemPosition
        + (this.nextItemPosition - this.localStartItemPosition) * renormalizedPercentToNextItem,
      this.cachedTrailingVirtualPosition
    );
  }

  getTargetItemIndexForVerticalSingleMove(direction: number): number {
    return this.row.focusedIndex;
  }

  getTargetXTranslationForFocusInfo(index: number, xOffset: number): number {
    const rowLayout = this.rowLayout;
    if (index < 0 || index > rowLayout.numberOfItems - 1) {
      return 0; // Index out of bounds
    }

    // A vertical entry can focus a card away from its normal horizontal anchor.
    if (this.row.usesLeadingEdgeItemOnEntry && !this.row.isAnimating) {
      const item = this.row.content.items[index] as ILoadingItem | undefined;
      if (item && !item.isLoadingItem && rowLayout.getCellWidth(index) > 0
        && rowLayout.isIndexInModifiedFloatingFocusAreaAtPosition(index, rowLayout.virtualPosition)) {
        return this.getScreenXForIndexAtVirtualPosition(index, rowLayout.virtualPosition);
      }
    }

    const trailingVirtualPosition = this.getTrailingVirtualPositionLimit();
    const targetVirtualPosition = this.getTargetVirtualPosition(index, trailingVirtualPosition);
    return this.getScreenXForIndexAtVirtualPosition(index, targetVirtualPosition);
  }

  prepareForAnimationToItemIndex(index: number, fast: boolean): void {
    this.localStartIndex = this.row.startIndex;
  }

  prepareToFinishLongpressAnimation(index: number, fast: boolean): void {
    this.localStartIndex = this.row.startIndex;
  }

  configureForNextItem(event: RenderEvent, nextItemIndex: number): void {
    this.cachedTrailingVirtualPosition = this.getTrailingVirtualPositionLimit();
    this.nextItemPosition = this.getVirtualPositionForIndexAtLeadingFocusEdge(nextItemIndex);
    this.localStartItemPosition = this.row.usesLeadingEdgeItemOnEntry
      ? this.rowLayout.virtualPosition
      : this.getVirtualPositionForIndexAtLeadingFocusEdge(this.localStartIndex);
    this.isSingleMove = !this.row.isFastScroll;
  }

  getVirtualPositionAtJumpTo(targetItemIndex: number): number {
    this.cachedTrailingVirtualPosition = this.getTrailingVirtualPositionLimit();
    return this.getTargetVirtualPosition(targetItemIndex);
  }

  private getTargetVirtualPosition(index: number, trailingVirtualPosition = this.cachedTrailingVirtualPosition): number {
    return this.clampVirtualPositionAtTrailingEdge(
      this.getVirtualPositionForIndexAtLeadingFocusEdge(index),
      trailingVirtualPosition
    );
  }
}
