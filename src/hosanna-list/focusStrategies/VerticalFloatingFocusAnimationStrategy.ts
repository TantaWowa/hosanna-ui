import { BaseCollectionViewLayout } from '../BaseCollectionViewLayout';
import { BaseCollectionViewRow } from '../BaseCollectionViewRow';
import { VerticalBaseFocusAnimationStrategy } from './VerticalBaseFocusAnimationStrategy';

export class VerticalFloatingFocusAnimationStrategy extends VerticalBaseFocusAnimationStrategy {
  private isTargetRowItemOnScreen: boolean = false;

  getVirtualYPositionAtLayoutInvalidationForRowIndex(rowIndex: number): number {
    return this.getInitialVirtualYPositionForRowIndex(rowIndex, false);
  }

  getTargetVirtualYPosition(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number {
    const collectionView = this.collectionView;
    if (collectionView.hasStickyRows && collectionView.getStickyRows().includes(targetRow)) {
      const dependentRowVirtualY = this.getUpwardDependentRowVirtualYForStickyTarget(targetRow, direction);
      if (dependentRowVirtualY !== undefined) {
        return dependentRowVirtualY;
      }
      return collectionView.virtualY;
    }

    const isStickyRowCandidate = collectionView.hasStickyRows && this.isStickyRowCandidate(targetRow);
    if (isStickyRowCandidate) {
      return this.getSafeCorrectedVirtualY(targetRow, targetItemIndex);
    }

    const topAreaPosition = this.getTopAreaPositionForNonStickyRow(targetRow);
    this.isTargetRowItemOnScreen = this.isRowItemWithinFloatingFocusArea(targetRow, targetItemIndex, topAreaPosition);
    if (this.isTargetRowItemOnScreen) {
      return collectionView.virtualY;
    } else {
      return this.targetVirtualYToFitRowInFloatingFocusArea(targetRow, targetItemIndex, topAreaPosition);
    }
  }

  getCachedFocusedRowVirtualY(targetRow: BaseCollectionViewRow<BaseCollectionViewLayout>, targetRowIndex: number, targetItemIndex: number, direction: number): number {
    const collectionView = this.collectionView;
    return collectionView.virtualY;
  }

  getRowYPositionForItemIndex(nextRow: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number, cachedNextRowVirtualY: number): number {
    const isSectionHeader = this.collectionView.hasStickyRows && nextRow.sectionHeader;
    if (isSectionHeader) {
      return nextRow.screenYPosition;
    }
    const verticalPosition = nextRow.layout.getVerticalPositionForItemIndex(itemIndex);
    return verticalPosition - cachedNextRowVirtualY;
  }

  onLayoutInvalidatedComplete(): void {
    // nothing to do
  }

  //---------------------------------

  /**
  * Returns the offset required to bring the row fully into the
  * floating focus area.
  *
  * @param row - The row to check.
  * @returns
  * Negative if the row is above the floating focus area,
  * positive if below, or `0` if already inside.
  */
  private distanceToFloatingFocusAreaEdge(row: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number): number {
    const collectionView = this.collectionView;
    const virtualY = collectionView.virtualY;
    const topEdge = row.layout.getVerticalTopEdgePositionForItemIndex(itemIndex) - virtualY;
    const focusAreaTop = this.getFocusAreaTop();
    const focusAreaBottom = this.getFocusAreaBottom();
    const bottomEdge = topEdge + row.getFloatingFocusAreaHeight(itemIndex);
    if (topEdge < focusAreaTop) {
      return topEdge - focusAreaTop;
    }
    if (bottomEdge > focusAreaBottom) {
      return bottomEdge - focusAreaBottom;
    }
    return 0;
  }

  private isRowItemWithinFloatingFocusArea(row: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number, areaTop = this.getFocusAreaTop(), areaBottom = this.getFocusAreaBottom()): boolean {
    const collectionView = this.collectionView;
    const topEdge = row.layout.getVerticalTopEdgePositionForItemIndex(itemIndex) - collectionView.virtualY;
    const bottomEdge = topEdge + row.getFloatingFocusAreaHeight(itemIndex);
    return topEdge >= areaTop && bottomEdge <= areaBottom;
  }

  private targetVirtualYToFitRowInFloatingFocusArea(row: BaseCollectionViewRow<BaseCollectionViewLayout>, itemIndex: number, topAreaPosition: number): number {
    const collectionView = this.collectionView;
    const topEdge = row.layout.getVerticalTopEdgePositionForItemIndex(itemIndex);
    const rowHeight = row.getFloatingFocusAreaHeight(itemIndex);
    if (topAreaPosition !== 0 && topEdge - collectionView.virtualY < topAreaPosition) {
      return topEdge - topAreaPosition;
    }
    const targetVirtualY = collectionView.direction === 1
      ? topEdge + rowHeight - this.getFocusAreaBottom()
      : topEdge - topAreaPosition;
    return targetVirtualY;
  }
}
