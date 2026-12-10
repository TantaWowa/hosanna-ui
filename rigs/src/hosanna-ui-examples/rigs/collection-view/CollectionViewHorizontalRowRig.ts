// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewHorizontalRowRigViewStruct, CollectionViewHorizontalRowRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewHorizontalRowRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewHorizontalRowRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewHorizontalRowRig-generated-struct';
export { CollectionViewHorizontalRowRigViewStruct, CollectionViewHorizontalRowRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * CollectionViewHorizontalRowRig - Test rig for horizontal scroll rows in CollectionView
 *
 * Goal: Demonstrate and test horizontal scroll row layout, scrolling behavior, focus navigation,
 * and observe dynamic row/cell rendering behavior during CollectionView scrolling.
 *
 * Examined Features:
 * - Horizontal scroll row configuration (rows.regular settingsKey)
 * - Multiple horizontal rows (20 rows) for observing rendering patterns
 * - Dynamic row and cell rendering: observe when, where, and how many rows/cells are added during scrolling
 * - Lazy loading behavior: rows and cells rendered on-demand as they enter viewport
 * - Render timing: track when rows become visible and cells are created
 * - Item spacing and layout within horizontal rows
 * - Focus navigation across horizontal rows
 * - CollectionView scaling and translation
 *
 * Expected Behavior:
 * - Each row should display items horizontally with scrolling capability
 * - Focus should navigate left/right within rows and up/down between rows
 * - Scrolling should work smoothly within each horizontal row
 * - Rows should be rendered dynamically as they scroll into view
 * - Cells should be created on-demand as rows become visible
 * - Rendering should be efficient (only visible rows/cells rendered)
 * - CollectionView should handle large numbers of rows efficiently
 * - Scaling should maintain proper proportions
 *
 * Use Cases:
 * - Observe lazy loading behavior: which rows render when scrolling
 * - Verify render efficiency: confirm only visible rows/cells are created
 * - Debug rendering issues: track when and where rendering occurs
 * - Test performance: measure rendering performance with many rows
 */
@view('CollectionViewHorizontalRowRig')
export class CollectionViewHorizontalRowRigView extends BaseExampleScreenView<CollectionViewHorizontalRowRigState> {

  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < 20; i++) {
      rows.push(this.makeHorizontalRow(`row${i}-hlist`));

    }
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'CollectionView List Rows' }),
        CollectionView({ id: 'collectionView' })
          .translation([0, 120])
          .dataSource(this.dataSource)
      ]).scale([0.3, 0.3])
    ];
  }

  private makeHorizontalRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      // Use style preset from app.config.json → rows.regular
      settingsKey: 'rows.regular',
      items,
      data: { label: id },
      // No per-row overrides here; rely on style config
    };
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
