// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewStickyRowsRigViewStruct, CollectionViewStickyRowsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStickyRowsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewStickyRowsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStickyRowsRig-generated-struct';
export { CollectionViewStickyRowsRigViewStruct, CollectionViewStickyRowsRig };
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * CollectionViewStickyRowsRig - Test rig for sticky row behavior in CollectionView
 *
 * Goal: Demonstrate and test sticky row functionality where certain rows remain
 * visible at the top of the viewport while scrolling through other content.
 *
 * Examined Features:
 * - Sticky row configuration (header rows, tab content rows)
 * - Sticky row behavior during vertical scrolling
 * - Mixed row types with sticky rows (hero, header, grid, horizontal, list)
 * - Tab content rows with sticky behavior
 * - Focus navigation with sticky rows present
 * - Sticky row z-index and layering
 *
 * Expected Behavior:
 * - Sticky rows should remain visible at top when scrolling
 * - Other rows should scroll normally beneath sticky rows
 * - Focus should navigate correctly with sticky rows present
 * - Sticky rows should maintain proper z-index layering
 * - Tab content rows should stick appropriately
 * - No visual glitches when rows transition to/from sticky state
 */
@view('CollectionViewStickyRowsRig')
export class CollectionViewStickyRowsRigView extends BaseExampleScreenView<CollectionViewStickyRowsRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  private collectionViewId = 'collectionViewStickyRows';

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHCustomRow(`0-horz`));
    rows.push(this.makeHeaderRow(`1-header`));
    rows.push(this.makeTabsContentRow(`supplements`, 'rows.gridTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`collections`, 'rows.horizontalTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`categories`, 'rows.gridTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`related`, 'rows.horizontalTabsContentStickyRowsRig'));
    rows.push(this.makeHorizontalRow(`3-horz`));
    rows.push(this.makeListRow(`4-list`));
    rows.push(this.makeHorizontalRow(`5-horz`));
    rows.push(this.makeGridRow(`6-grid`));
    this.dataSource.appendRows(rows, undefined, true);
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Hosanna CV — CollectionView (rails + grid + sticky)' }),
        CollectionView({
          id: this.collectionViewId,
        })
          .dataSource(this.dataSource)
          .onItemSelected((item) => {
            console.info('item selected', item);
            this.present(CollectionViewStickyRowsRig());
          })
      ])
    ];
  }

  private makeHCustomRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = [] as { id: string; title: string; imageUrl: string }[];
    return {
      id,
      settingsKey: 'rows.heroStickyRowsRig',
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

  private makeHeaderRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const tabItems = [
      { id: 'supplementsTab', title: 'Supplements', text: 'Supplements', tabId: 'supplements', imageUrl: 'https://via.assets.so/movie.png?id=0&q=95&w=360&h=360' },
      { id: 'collectionsTab', title: 'Collections', text: 'Collections', tabId: 'collections', imageUrl: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360' },
      { id: 'categoriesTab', title: 'Categories', text: 'Categories', tabId: 'categories', imageUrl: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360' },
      { id: 'relatedTab', title: 'Related', text: 'Related', tabId: 'related', imageUrl: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360' },
    ];

    return {
      id,
      settingsKey: 'rows.tabsHeaderStickyRowsRig',
      items: tabItems,
      data: { label: id },
      focusTriggers: ['ds://selectTabItem:stickyRowsTabItems'],
    };
  }

  private makeTabsContentRow(id: string, settingsKey: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      settingsKey: settingsKey,
      items,
      data: { label: id },
    };
  }

  private makeGridRow(id: string, itemCount: number = 12, settingsKey: string = 'rows.grid'): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(itemCount);
    return {
      id,
      settingsKey: settingsKey,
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
