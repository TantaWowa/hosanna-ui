// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewMixedRowsRigViewStruct, CollectionViewMixedRowsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewMixedRowsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewMixedRowsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewMixedRowsRig-generated-struct';
export { CollectionViewMixedRowsRigViewStruct, CollectionViewMixedRowsRig };
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { getUniqueViewId, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { RegressionDetailsScreen } from './RegressionDetailsScreen';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * Stacks a small nested proof screen so the mixed-rows rig can test
 * hibernation, view cleanup, and SG/node reuse when the collection stays under the stack.
 * Used by HeroRowView button 1 for this rig.
 */
export function pushDetailsScreenForHibernateTest(from: BaseView<ViewState>): void {
  from.present(RegressionDetailsScreen({ id: `detailsHibernate-${getUniqueViewId()}` }));
}

/**
 * CollectionViewMixedRowsRig - Test rig for CollectionView with multiple row types
 *
 * Goal: Demonstrate and test CollectionView's ability to handle different row types
 * (horizontal scroll, grid, list, hero, floating) within a single collection view.
 *
 * Examined Features:
 * - Mixed row types: horizontal scroll rows, grid rows, list rows, hero rows
 * - Floating row configuration (floatingWithDefaultHeight)
 * - Row type switching and layout transitions
 * - Data source with heterogeneous row configurations
 * - CollectionView rendering of different row layouts
 *
 * Expected Behavior:
 * - CollectionView should render all row types correctly
 * - Each row type should maintain its specific layout (horizontal scroll, grid, list)
 * - Focus should navigate correctly between different row types
 * - Layout transitions should be smooth when scrolling between row types
 * - Hero and floating rows should display with appropriate styling
 */
@view('CollectionViewMixedRowsRig')
export class CollectionViewMixedRowsRigView extends BaseExampleScreenView<CollectionViewMixedRowsRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHCustomRow(`0-horz`));
    rows.push(this.makeHorizontalRow(`1-horz`, true));
    rows.push(this.makeGridRow(`2-grid`, 11));
    rows.push(this.makeHorizontalRow(`3-horz`));
    rows.push(this.makeListRow(`4-list`));
    rows.push(this.makeHorizontalRow(`5-horz`));
    rows.push(this.makeGridRow(`6-grid`));
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'CollectionView Mixed Rows (H, G, H, G)' }),
        CollectionView({ id: 'collectionView-mixed-rows' })
          .dataSource(this.dataSource)
      ])
    ];
  }

  private makeHCustomRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = [] as { id: string; title: string; imageUrl: string }[];
    return {
      id,
      settingsKey: 'rows.hero',
      items,
      data: { label: id },
    };
  }

  private makeHorizontalRow(id: string, floating: boolean = false): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      settingsKey: floating ? 'rows.floatingWithDefaultHeight' : 'rows.regular',
      items,
      data: { label: id },
    };
  }

  private makeGridRow(id: string, itemCount: number = 12): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(itemCount);
    return {
      id,
      settingsKey: 'rows.grid',
      items,
      data: { label: id },
    };
  }
  private makeListRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(3);
    return {
      id,
      settingsKey: 'rows.list',
      items,
      data: { label: id },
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
