import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { RenderEvent } from '../CollectionViewAPI';

export interface IHorizontalFocusAnimationStrategy {
  /** Rebase cached absolute positions when a page moves the RTL origin mid-step. */
  shiftVirtualPosition?(delta: number): void;
  needsToScrollToTargetItem(targetItemIndex: number): boolean;
  isNextItemAtTargetPosition(targetItemIndex: number): boolean;
  getVirtualPositionWhileAnimateBetweenIndexesUsingTime(percentToNextItem: number): number;
  getTargetItemIndexForVerticalSingleMove(direction: number): number;
  getTargetXTranslationForFocusInfo(index: number, xOffset: number): number;
  prepareForAnimationToItemIndex(index: number, fast: boolean): void;
  prepareToFinishLongpressAnimation(index: number, fast: boolean): void;
  configureForNextItem(event: RenderEvent, nextItemIndex: number): void;
  getVirtualPositionAtJumpTo(targetItemIndex: number): number;
}

export abstract class HorizontalBaseFocusAnimationStrategy implements IHorizontalFocusAnimationStrategy {
  protected row: BaseCollectionViewRow<BaseCollectionViewLayout>;
  protected rowLayout: BaseCollectionViewLayout;
  protected isSingleMove = true;

  constructor(row: BaseCollectionViewRow<BaseCollectionViewLayout>, rowLayout: BaseCollectionViewLayout) {
    this.row = row;
    this.rowLayout = rowLayout;
  }

  abstract needsToScrollToTargetItem(targetItemIndex: number): boolean;

  /**
   * Returns true if the next item is on screen, false otherwise.
   * @param targetItemIndex - The target item index.
   * @returns True if the next item is on screen, false otherwise.
   * Next item is the item that will be focused after the current item.
   */
  abstract isNextItemAtTargetPosition(targetItemIndex: number): boolean;

  abstract getVirtualPositionWhileAnimateBetweenIndexesUsingTime(percentToNextItem: number): number;

  abstract getTargetItemIndexForVerticalSingleMove(direction: number): number;

  abstract getTargetXTranslationForFocusInfo(index: number, xOffset: number): number;

  abstract prepareForAnimationToItemIndex(index: number, fast: boolean): void;

  abstract prepareToFinishLongpressAnimation(index: number, fast: boolean): void;

  abstract configureForNextItem(event: RenderEvent, nextItemIndex: number): void;

  abstract getVirtualPositionAtJumpTo(targetItemIndex: number): number;

  protected getRenormalizedPercentToNextItem(percentToNextItem: number): number {
    return this.isSingleMove ? 1 - (1 - percentToNextItem) ** 2.5 : percentToNextItem;
  }

  protected getFocusAreaLeft(): number {
    return this.row.getFocusAreaLeft?.() ?? this.row.xOffset;
  }

  protected getFocusAreaRight(): number {
    return this.row.getFocusAreaRight?.() ?? this.row.floatingFocusAreaWidth;
  }

  protected getFocusAreaLeadingXForIndex(index: number): number {
    if (this.row.horizontalDirectionMultiplier === -1) {
      return this.getFocusAreaRight() - this.row.getCellWidthForIndex(index);
    }
    return this.getFocusAreaLeft();
  }

  protected getVirtualPositionForIndexAtLeadingFocusEdge(index: number): number {
    return this.rowLayout.getHorizontalVirtualPositionForIndex(index)
      + this.row.xOffset
      - this.getFocusAreaLeadingXForIndex(index);
  }

  protected getTrailingVirtualPositionLimit(): number {
    const layout = this.rowLayout;
    const itemCount = layout.numberOfItems;
    if (itemCount <= 0) {
      return 0;
    }
    if (this.row.horizontalDirectionMultiplier === -1) {
      const trailingIndex = itemCount - 1;
      const trailingOffset = layout.getHorizontalVirtualPositionForIndex(trailingIndex)
        + this.row.xOffset
        - this.getFocusAreaLeft();
      return Math.min(layout.getInitialHorizontalVirtualPosition(), trailingOffset);
    }
    return layout.getMaxHorizontalVirtualPosition(this.getFocusAreaRight());
  }

  protected clampVirtualPositionAtTrailingEdge(virtualPosition: number, trailingLimit: number): number {
    return this.row.horizontalDirectionMultiplier === -1
      ? Math.max(virtualPosition, trailingLimit)
      : Math.min(virtualPosition, trailingLimit);
  }

  protected getScreenXForIndexAtVirtualPosition(index: number, virtualPosition: number): number {
    return this.rowLayout.getHorizontalVirtualPositionForIndex(index)
      - virtualPosition
      + this.row.xOffset;
  }
}
