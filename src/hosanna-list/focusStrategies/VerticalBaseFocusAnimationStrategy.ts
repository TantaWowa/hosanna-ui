import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { IBaseCollectionViewRow, ICollectionView } from '../CollectionViewAPI';

export interface IVerticalFocusAnimationStrategy {
  getVirtualYPositionAtLayoutInvalidationForRowIndex(rowIndex: number): number;
  getTargetVirtualYPosition(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number;
  getCachedFocusedRowVirtualY(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number;
  getRowYPositionForItemIndex(nextRow: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number, cachedNextRowVirtualY: number): number;
  onLayoutInvalidatedComplete(): void;
  release?(): void;
}

export abstract class VerticalBaseFocusAnimationStrategy implements IVerticalFocusAnimationStrategy {
  protected collectionView: ICollectionView;
  protected isSingleMove = true;

  constructor(collectionView: ICollectionView) {
    this.collectionView = collectionView;
  }

  release(): void {
    this.collectionView = undefined as unknown as ICollectionView;
  }

  abstract getVirtualYPositionAtLayoutInvalidationForRowIndex(rowIndex: number): number;

  abstract getTargetVirtualYPosition(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number;

  abstract getCachedFocusedRowVirtualY(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number;

  // abstract getCachedNextRowVirtualYPosition(nextRow: BaseCollectionViewRow<BaseCollectionViewLayout>, nextRowIndex: number, nextItemIndex: number, direction: number): number;

  abstract getRowYPositionForItemIndex(nextRow: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number, cachedNextRowVirtualY: number): number;

  abstract onLayoutInvalidatedComplete(): void;

  protected getRenormalizedPercentToNextItem(percentToNextItem: number): number {
    return this.isSingleMove ? 1 - (1 - percentToNextItem) ** 2.5 : percentToNextItem;
  }

  protected getTopAreaPositionForNonStickyRow(targetRow: IBaseCollectionViewRow): number {
    const collectionView = this.collectionView;
    if (!collectionView.hasStickyRows) {
      return this.getFocusAreaTop();
    }
    const stickyRows = collectionView.buildExpectedHeaderChain(targetRow);
    const lastStickyRow = stickyRows.length > 0 ? stickyRows[stickyRows.length - 1] : undefined;
    if (lastStickyRow === undefined) {
      return this.getFocusAreaTop();
    }
    const lastStickyRowHeight = (lastStickyRow as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>).getHeight();
    if (lastStickyRowHeight === 0) {
      return Math.max(this.getFocusAreaTop(), lastStickyRow.screenYPosition + lastStickyRowHeight)
    } else {
      return Math.max(
        this.getFocusAreaTop(),
        lastStickyRow.screenYPosition + lastStickyRowHeight + collectionView.rowSpacing
      );
    }
  }

  protected getFocusAreaTop(): number {
    return this.collectionView.getFocusAreaTop?.() ?? 0;
  }

  protected getFocusAreaBottom(): number {
    return this.collectionView.getFocusAreaBottom?.()
      ?? this.collectionView.floatingFocusAreaHeight;
  }

  protected getInitialVirtualYPositionForRowIndex(
    rowIndex: number,
    useAuthoredScreenPosition: boolean
  ): number {
    const row = this.collectionView.getRowForIndex(rowIndex);
    if (row === undefined) {
      return this.collectionView.virtualY;
    }
    const authoredScreenY = useAuthoredScreenPosition ? row.screenYPosition : 0;
    const focusAreaTop = this.getFocusAreaTop();
    const initialScreenY = focusAreaTop > 0
      ? Math.max(authoredScreenY, focusAreaTop)
      : authoredScreenY;
    return initialScreenY === 0 ? 0 : -initialScreenY;
  }

  protected getSafeCorrectedVirtualY(
    row: BaseCollectionViewRow<BaseCollectionViewLayout>,
    itemIndex: number
  ): number {
    const corrected = row.layout.getVerticalCorrectedPositionForItemIndex(itemIndex);
    const focusAreaTop = this.getFocusAreaTop();
    const focusAreaBottom = this.getFocusAreaBottom();
    if (
      focusAreaTop === 0 &&
      focusAreaBottom === this.collectionView.floatingFocusAreaHeight
    ) {
      return corrected;
    }
    const rowHeight = row.getFloatingFocusAreaHeight(itemIndex);
    const safeScreenY = Math.max(
      focusAreaTop,
      Math.min(row.screenYPosition, focusAreaBottom - rowHeight)
    );
    return corrected + row.screenYPosition - safeScreenY;
  }

  /**
   * Returns the offset at which a dependent row reaches its first item while moving upward into
   * an already-sticky header. Retaining the current offset in this transition makes vertically
   * scrollable dependent rows snap back to their long-press starting position.
   */
  protected getUpwardDependentRowVirtualYForStickyTarget(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, direction: number): number | undefined {
    if (direction !== -1 || !this.collectionView.hasStickyRows) {
      return undefined;
    }

    const collectionView = this.collectionView;
    const startRow = collectionView.getRowForIndex(collectionView.startIndices[0]) as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (startRow === undefined || startRow._hid === targetRow._hid || startRow.isHidden || collectionView.getStickyRows().includes(startRow)) {
      return undefined;
    }

    const expectedHeaderChain = collectionView.buildExpectedHeaderChain(startRow);
    if (!expectedHeaderChain.includes(targetRow)) {
      return undefined;
    }

    return startRow.layout.getVerticalCorrectedPositionForItemIndex(0);
  }

  protected isStickyRowCandidate(row: BaseCollectionViewRow<BaseCollectionViewLayout>): boolean {
    const sectionHeader = row.sectionHeader;
    return sectionHeader !== undefined && sectionHeader;
  }
}
