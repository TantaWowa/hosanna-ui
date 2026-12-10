// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewFloatingFocusRigViewStruct, CollectionViewFloatingFocusRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFloatingFocusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewFloatingFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFloatingFocusRig-generated-struct';
export { CollectionViewFloatingFocusRigViewStruct, CollectionViewFloatingFocusRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

/**
 * CollectionViewFloatingFocusRig - Test rig for floating focus behavior and row spacing changes
 *
 * Goal: Test floating focus functionality and dynamic row spacing updates in CollectionView,
 * particularly how focus behaves when row spacing changes at runtime.
 *
 * Examined Features:
 * - Floating focus behavior in CollectionView rows
 * - Dynamic row spacing changes (from 320 to 20 after 2 seconds)
 * - Focus preservation during layout changes
 * - Row spacing property updates at runtime
 * - CollectionView re-layout on property changes
 *
 * Expected Behavior:
 * - Focus should float correctly within horizontal scroll rows
 * - Row spacing change should trigger smooth layout update
 * - Focus should be preserved when row spacing changes
 * - CollectionView should re-render correctly with new spacing
 * - No visual glitches or focus loss during transitions
 */
@view('CollectionViewFloatingFocusRig')
export class CollectionViewFloatingFocusRigView extends BaseExampleScreenView<CollectionViewFloatingFocusRigState> {
  @state headerTitle = 'rowSpacing will change after 2 seconds';

  private dataSource: CollectionViewDataSource | undefined = undefined;
  private numRows = 20;


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        id: 'headerLabel',
        text: this.headerTitle,
        translation: [900, 30]
      }),

      CollectionView({
        id: 'CollectionViewFloatingFocusRig',
        rowSpacing: 320,
        dataSource: this.createDataSource(),
      })
    ];
  }

  private createDataSource(): CollectionViewDataSource {
    setTimeout(() => {
      const collectionView = this.getSubView<CollectionViewView>('CollectionViewFloatingFocusRig');
      if (collectionView) {
        collectionView.rowSpacing = 20;
        this.headerTitle = '';
      }
    }, 2000);
    if (this.dataSource) {
      return this.dataSource;
    }

    this.dataSource = new CollectionViewDataSource([]);
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < this.numRows; i++) {
      rows.push(this.createRow('horizontalScrollRow', `row${i}`, 10));
    }
    this.dataSource.appendRows(rows, undefined, true);
    return this.dataSource;
  }

  private createRow(rowType: string, id: string, numItems = 1): ICollectionViewDataSourceRow {
    const url = Math.random() < 0.5 ? 'pkg:/assets/images/rigs/paris.jpg' : "pkg:/assets/images/rigs/london.jpg"
    const items = [];
    for (let i = 0; i < numItems; i++) {
      items.push({
        id: `item${i}`,
        title: `Item ${i}`,
        imageUrl: url,
      });
    }
    return {
      id: id,
      settingsKey: 'rows.floatingWithDefaultHeight',
      data: { label: id },
      items: items
    };
  }
}