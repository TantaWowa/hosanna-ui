import type { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import type { ICollectionViewCell } from '@hs-src/hosanna-list/CollectionViewAPI';
import type { RecyclingListenerProbe } from './RecyclingFixture';

/** Feature-specific evidence; the disabled fixture does not import this module. */
export class FocusPercentRecyclingListenerProbe implements RecyclingListenerProbe {
  isRealized(collectionView: CollectionViewView): boolean {
    const row = collectionView.getRowForIndex(0);
    const cell = row?.layout.getRenderedCell(0) as ICollectionViewCell | undefined;
    return row?.isOnScreen === true && cell?.supportsFocusPercent === true
      && cell.supportsRowFocusPercent === true
      && row.layout.headerSupplementaryView?.supportsRowFocusPercent === true
      && row.layout.headerSupplementaryView.fragment?.view.visible === true;
  }

  isInitialized(collectionView: CollectionViewView): boolean {
    const row = collectionView.getRowForIndex(0);
    const cell = row?.layout.getRenderedCell(0) as ICollectionViewCell | undefined;
    return this.isRealized(collectionView) && cell?.focusPercent === 1 && cell.rowFocusPercent === 1
      && row?.layout.headerSupplementaryView?.rowFocusPercent === 1;
  }
}
