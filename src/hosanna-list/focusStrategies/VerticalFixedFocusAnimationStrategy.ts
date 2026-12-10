import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { VerticalBaseFocusAnimationStrategy } from './VerticalBaseFocusAnimationStrategy';

export class VerticalFixedFocusAnimationStrategy extends VerticalBaseFocusAnimationStrategy {

  getVirtualYPositionAtLayoutInvalidationForRowIndex(rowIndex: number): number {
    return this.getInitialVirtualYPositionForRowIndex(rowIndex, true);
  }

  getTargetVirtualYPosition(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number {
    const collectionView = this.collectionView;
    if (!collectionView.hasStickyRows) {
      return targetRow.layout.getVerticalCorrectedPositionForItemIndex(targetItemIndex);
    }
    const stickyRows = collectionView.getStickyRows();
    if (stickyRows.includes(targetRow)) {
      const dependentRowVirtualY = this.getUpwardDependentRowVirtualYForStickyTarget(targetRow, direction);
      if (dependentRowVirtualY !== undefined) {
        return dependentRowVirtualY;
      }
      return collectionView.virtualY;
    } else {
      return this.getSafeCorrectedVirtualY(targetRow, targetItemIndex);
    }
  }

  getCachedFocusedRowVirtualY(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number {
    const collectionView = this.collectionView;
    const startIndices = collectionView.startIndices;
    const startRow = collectionView.getRowForIndex(startIndices[0]) as BaseCollectionViewRow<BaseCollectionViewLayout>;
    if (!collectionView.hasStickyRows) {
      return startRow !== undefined ? startRow.layout.getVerticalCorrectedPositionForItemIndex(startIndices[1]) : collectionView.virtualY;
    }
    const stickyRows = collectionView.getStickyRows();
    if (startRow && !stickyRows.includes(startRow)) {
      return this.getSafeCorrectedVirtualY(startRow, startIndices[1]);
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
    // nothing to do
  }
}
