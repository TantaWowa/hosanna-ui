import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { VerticalBaseFocusAnimationStrategy } from './VerticalBaseFocusAnimationStrategy';

export class VerticalHybridFocusAnimationStrategy extends VerticalBaseFocusAnimationStrategy {
  private maxVerticalVirtualPosition: number = 0;
  private initialVirtualY: number = 0;

  getVirtualYPositionAtLayoutInvalidationForRowIndex(rowIndex: number): number {
    return this.getInitialVirtualYPositionForRowIndex(rowIndex, true);
  }

  getTargetVirtualYPosition(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number {
    const collectionView = this.collectionView;
    if (collectionView.hasStickyRows && collectionView.getStickyRows().includes(targetRow)) {
      const dependentRowVirtualY = this.getUpwardDependentRowVirtualYForStickyTarget(targetRow, direction);
      if (dependentRowVirtualY !== undefined) {
        return dependentRowVirtualY;
      }
      // This means the target row is already sticky, so we should not move the virtualY to avoid jumpiness.
      // (the case when sticky row is a ListRow or GridRow which can be scrolled vertically and become sticky. If target row is in stickyRows array, it means the target row is already positioned correctly, so we should not move the virtualY to avoid jumpiness.)
      return collectionView.virtualY;
    }

    const isStickyRowCandidate = collectionView.hasStickyRows && this.isStickyRowCandidate(targetRow);
    if (isStickyRowCandidate) {
      // If the target row is a sticky row candidate, we want to move it to the correct position which is determined by the layout (row's renderedListPosition and screenYPosition).
      return this.getSafeCorrectedVirtualY(targetRow, targetItemIndex);
    }

    const targetStickyRows = collectionView.hasStickyRows ? collectionView.buildExpectedHeaderChain(targetRow) : [];
    if (targetStickyRows.length > 0) {
      // This means there will still be sticky rows after moving to the target row.
      const virtualY = this.getSafeCorrectedVirtualY(targetRow, targetItemIndex);
      if (virtualY >= this.maxVerticalVirtualPosition) {
        // Here we need to make sure that the target row is positioned correctly relative to the last sticky row, so we need to get the last sticky row's target virtualY and compare it with the maxVerticalVirtualPosition.
        const lastStickyRow = targetStickyRows[targetStickyRows.length - 1] as unknown as BaseCollectionViewRow<BaseCollectionViewLayout>;
        const lastStickyRowTargetVirtualY = lastStickyRow.layout.getVerticalCorrectedPositionForItemIndex(0);
        return Math.max(lastStickyRowTargetVirtualY, this.maxVerticalVirtualPosition);
      } else {
        return virtualY;
      }
    }

    // This means there will be no sticky row after moving to the target row, so we can use the floating focus area.
    const virtualY = this.getSafeCorrectedVirtualY(targetRow, targetItemIndex);
    if (virtualY > this.maxVerticalVirtualPosition) {
      return this.maxVerticalVirtualPosition;
    } else {
      return virtualY;
    }
  }

  getCachedFocusedRowVirtualY(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number {
    const collectionView = this.collectionView;
    const startIndices = collectionView.startIndices;
    const startRow = collectionView.getRowForIndex(startIndices[0]) as BaseCollectionViewRow<BaseCollectionViewLayout>;
    if (!collectionView.hasStickyRows) {
      return startRow !== undefined ? this.getTargetVirtualYPosition(startRow, startIndices[0], startIndices[1], direction) : collectionView.virtualY;
    }
    const stickyRows = collectionView.getStickyRows();
    if (startRow && !stickyRows.includes(startRow)) {
      return this.getTargetVirtualYPosition(startRow, startIndices[0], startIndices[1], direction);
    } else {
      return collectionView.virtualY;
    }
  }

  getRowYPositionForItemIndex(nextRow: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number, cachedNextRowVirtualY: number): number {
    if (this.collectionView.getStickyRows().includes(nextRow)) {
      return nextRow.screenYPosition;
    }

    const verticalPosition = nextRow.layout.getVerticalPositionForItemIndex(itemIndex);
    return verticalPosition - cachedNextRowVirtualY;
  }

  onLayoutInvalidatedComplete(): void {
    this.initialVirtualY = this.getInitialVirtualYPosition();
    this.maxVerticalVirtualPosition = this.getMaxVerticalVirtualPosition();
  }
  //---------------------------------------------------------------------------------------------------
  // Private Methods
  //---------------------------------------------------------------------------------------------------

  private getMaxVerticalVirtualPosition(): number {
    const collectionView = this.collectionView;
    const rows = collectionView.getRows() as BaseCollectionViewRow<BaseCollectionViewLayout>[];
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (!row.isHidden) {
        // Scroll offset that pins the last visible row's bottom to the bottom of the focus area.
        const contentMax = row.renderedListPosition + row.getHeight() - this.getFocusAreaBottom();
        const targetSticky = collectionView.hasStickyRows ? collectionView.buildExpectedHeaderChain(row) : [];
        if (targetSticky.length > 0) {
          // With sticky headers, don't drop the cap below the current offset to avoid jumpiness.
          return Math.max(collectionView.virtualY, contentMax);
        }
        // Non-sticky: let the cap shrink when content shrinks (e.g. the last row is removed while
        // scrolled to the bottom) so the new last row re-pins to the bottom instead of leaving a gap.
        return Math.max(this.initialVirtualY, contentMax);
      }
    }
    return this.initialVirtualY;
  }

  private getInitialVirtualYPosition(): number {
    const collectionView = this.collectionView;
    const rows = collectionView.getRows() as BaseCollectionViewRow<BaseCollectionViewLayout>[];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.isHidden) {
        const focusAreaTop = this.getFocusAreaTop();
        const rowScreenYPosition = focusAreaTop > 0
          ? Math.max(row.screenYPosition, focusAreaTop)
          : row.screenYPosition;
        const targetSticky = collectionView.hasStickyRows ? collectionView.buildExpectedHeaderChain(row) : [];
        if (targetSticky.length > 0) {
          return Math.min(collectionView.virtualY, -rowScreenYPosition);
        }
        return -rowScreenYPosition;
      }
    }
    return 0;
  }
}
