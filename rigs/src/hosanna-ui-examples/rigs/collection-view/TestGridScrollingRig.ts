// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TestGridScrollingRigViewStruct, TestGridScrollingRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/TestGridScrollingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { TestGridScrollingRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/TestGridScrollingRig-generated-struct';
export { TestGridScrollingRigViewStruct, TestGridScrollingRig };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { CollectionViewStickyRowsRig } from './CollectionViewStickyRowsRig';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

/**
 * TestGridScrollingRig — minimal CollectionView with one horizontal row (10 items)
 * and one 3-column grid row (50 items) for grid scrolling behavior.
 */
@view('TestGridScrollingRig')
export class TestGridScrollingRigView extends BaseExampleScreenView<TestGridScrollingRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  private collectionViewId = 'collectionView' + hs_GetRandomUUID();

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHeaderRow(`1-header`));
    rows.push(this.makeTabsContentRow(`supplements`, 'rows.gridTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`collections`, 'rows.horizontalTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`categories`, 'rows.gridTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`related`, 'rows.horizontalTabsContentStickyRowsRig'));

    rows.push(this.makeHCustomRow(`2-hero`));
    rows.push(this.makeGridRow(`3-grid`, 50));
    rows.push(this.makeListRow(`4-list`));
    rows.push(this.makeHorizontalRow(`5-horz`));
    this.dataSource.appendRows(rows, undefined, true);
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'CollectionView Mixed Rows (H, G, H, G)' }),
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
    const items = this.makeItems(50);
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
      items.push({ id: `item-${i}-${hs_GetRandomUUID()}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }
}
