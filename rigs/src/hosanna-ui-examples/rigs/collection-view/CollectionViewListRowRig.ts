// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewListRowRigViewStruct, CollectionViewListRowRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewListRowRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewListRowRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewListRowRig-generated-struct';
export { CollectionViewListRowRigViewStruct, CollectionViewListRowRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * CollectionViewListRowRig - Test rig for list-style rows in CollectionView
 *
 * Goal: Demonstrate and test list row layout where items are displayed vertically
 * in a single-column list format within CollectionView rows.
 *
 * Examined Features:
 * - List row configuration (rows.list settingsKey)
 * - Vertical item layout within rows
 * - List row styling and spacing
 * - Focus navigation in list format
 * - CollectionView with list-style rows
 *
 * Expected Behavior:
 * - Items should be displayed vertically in a single column
 * - Focus should navigate up/down through list items
 * - List rows should have appropriate spacing and styling
 * - CollectionView should handle list rows correctly
 * - Multiple list rows should render properly
 */
@view('CollectionViewListRowRig')
export class CollectionViewListRowRigView extends BaseExampleScreenView<CollectionViewListRowRigState> {

  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeListRow('row1-list'));
    // rows.push(this.makeListRow('row2-list'));
    // rows.push(this.makeListRow('row3-list'));
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'CollectionView List Rows'
        }),

        CollectionView({
          id: 'collectionView',
          dataSource: this.dataSource,
          translation: [0, 120],
        })
      ])
    ];
  }


  makeListRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      // Use style preset from app.config.json → rows.regular
      settingsKey: 'rows.list',
      items,
      data: { label: id },
      // No per-row overrides here; rely on style config
    };
  }


  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }
}
