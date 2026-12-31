import { CollectionViewRowFocusStrategy, RenderEvent } from '../CollectionViewAPI';
import { HorizontalBaseFocusAnimationStrategy } from './HorizontalBaseFocusAnimationStrategy';

export class HorizontalFloatingFocusAnimationStrategy extends HorizontalBaseFocusAnimationStrategy {
  private prevLayoutVirtualPosition = 0;
  private nextItemLeftEdgeToFloatingFocusAreaDistance = 0;
  private nextItemRightEdgeToFloatingFocusAreaDistance = 0;

  shiftVirtualPosition(delta: number): void {
    this.prevLayoutVirtualPosition += delta;
  }

  needsToScrollToTargetItem(targetItemIndex: number): boolean {
    return !this.rowLayout.isIndexInModifiedFloatingFocusAreaAtPosition(targetItemIndex, this.rowLayout.virtualPosition);
  }

  isNextItemAtTargetPosition(targetItemIndex: number): boolean {
    return this.rowLayout.isIndexInModifiedFloatingFocusAreaAtPosition(targetItemIndex, this.rowLayout.virtualPosition);
  }

  getVirtualPositionWhileAnimateBetweenIndexesUsingTime(percentToNextItem: number): number {
    if (this.nextItemLeftEdgeToFloatingFocusAreaDistance < this.getFocusAreaLeft()) {
      const renormalizedPercentToNextItem = this.getRenormalizedPercentToNextItem(percentToNextItem);
      return this.prevLayoutVirtualPosition + (this.nextItemLeftEdgeToFloatingFocusAreaDistance - this.getFocusAreaLeft()) * renormalizedPercentToNextItem;
    }

    if (this.nextItemRightEdgeToFloatingFocusAreaDistance > this.getFocusAreaRight()) {
      const renormalizedPercentToNextItem = this.getRenormalizedPercentToNextItem(percentToNextItem);
      return this.prevLayoutVirtualPosition + (this.nextItemRightEdgeToFloatingFocusAreaDistance - this.getFocusAreaRight()) * renormalizedPercentToNextItem;
    }

    return this.rowLayout.virtualPosition;
  }

  getTargetItemIndexForVerticalSingleMove(direction: number): number {
    const row = this.row;
    switch (row.focusStrategy) {
      case CollectionViewRowFocusStrategy.FocusOnSelectedItem:
        return row.selectedIndex > -1 ? row.selectedIndex : row.focusedIndex;
      case CollectionViewRowFocusStrategy.FocusOnPreviousItem:
        return row.focusedIndex;
      case CollectionViewRowFocusStrategy.FocusOnClosestItem:
        return this.rowLayout.getClosestItemIndexToXPosition(direction);
      default:
        console.warn('Unknown focus strategy');
        return row.focusedIndex;
    }
  }

  getTargetXTranslationForFocusInfo(index: number, xOffset: number): number {
    const rowLayout = this.rowLayout;
    if (index < 0 || index > rowLayout.numberOfItems - 1) {
      return 0; // Index out of bounds
    }

    const virtualX = rowLayout.getHorizontalVirtualPositionForIndex(index);

    const row = this.row;
    let screenX = virtualX - rowLayout.virtualPosition + row.xOffset;

    const cellWidth = rowLayout.getCellWidth(index);
    if (screenX < this.getFocusAreaLeft()) {
      screenX = this.getFocusAreaLeft();
    } else if (screenX + cellWidth > this.getFocusAreaRight()) {
      screenX = this.getFocusAreaRight() - cellWidth;
    }
    return screenX;
  }

  prepareForAnimationToItemIndex(index: number, fast: boolean): void {
  }

  prepareToFinishLongpressAnimation(index: number, fast: boolean): void {
  }

  configureForNextItem(event: RenderEvent, nextItemIndex: number): void {
    const row = this.row;
    const rowLayout = this.rowLayout;
    const nextItemPosition = rowLayout.getHorizontalVirtualPositionForIndex(nextItemIndex);
    const prevLayoutVirtualPosition = rowLayout.virtualPosition;
    const nextItemRightEdge = nextItemPosition + row.getCellWidthForIndex(row.nextItemIndex);

    this.prevLayoutVirtualPosition = prevLayoutVirtualPosition;
    this.nextItemLeftEdgeToFloatingFocusAreaDistance = nextItemPosition - prevLayoutVirtualPosition + row.xOffset;
    this.nextItemRightEdgeToFloatingFocusAreaDistance = nextItemRightEdge - prevLayoutVirtualPosition + row.xOffset;
    this.isSingleMove = !this.row.isFastScroll;
  }

  getVirtualPositionAtJumpTo(targetItemIndex: number): number {
    const trailingVirtualPosition = this.getTrailingVirtualPositionLimit();
    return this.clampVirtualPositionAtTrailingEdge(
      this.getVirtualPositionForIndexAtLeadingFocusEdge(targetItemIndex),
      trailingVirtualPosition
    );
  }
}
