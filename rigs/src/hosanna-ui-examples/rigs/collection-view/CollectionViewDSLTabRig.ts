// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewDSLTabRigViewStruct, CollectionViewDSLTabRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDSLTabRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewDSLTabRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewDSLTabRig-generated-struct';
export { CollectionViewDSLTabRigViewStruct, CollectionViewDSLTabRig };


/**
 * CollectionViewDSLTabRig - Test rig for DSL (Domain Specific Language) tab switching functionality
 *
 * Goal: Demonstrate and test DSL-based automatic interactions in CollectionView, specifically
 * tab switching where selecting a tab item automatically shows/hides corresponding content rows
 * without manual event handling code.
 *
 * Examined Features:
 * - DSL command system: context://verb:arg1:arg2 format
 * - Focus triggers: focusTriggers array with DSL commands (ds://selectTabItem)
 * - Tab group organization: tabGroupName for grouping related content rows
 * - Automatic row visibility: DSL automatically shows matching row and hides others
 * - Multiple tab content rows: supplements, collections, categories, related
 * - Mixed row types: grid and horizontal scroll rows for different tab content
 * - DSL contexts: ds:// (DataSource), cv:// (CollectionView), app:// (Application)
 *
 * Expected Behavior:
 * - Selecting a tab item should automatically show the corresponding content row
 * - Other content rows should be automatically hidden when a tab is selected
 * - Tab selection should work via focus triggers without manual event handlers
 * - Content rows should display with correct layout (grid or horizontal)
 * - Focus should navigate correctly between tabs and content
 * - DSL commands should execute reliably and consistently
 * - Tab state should persist during navigation
 *
 * How DSL Works:
 * 1. Rows can have `focusTriggers` - an array of DSL commands
 * 2. When an item in that row receives focus, the DSL commands execute
 * 3. Commands follow format: `context://verb:arg1:arg2:argN`
 * 4. Tab switching uses: `ds://selectTabItem:tabGroupName` command
 * 5. Content rows with matching `tabGroupName` are shown/hidden automatically
 */


import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('CollectionViewDSLTabRig')
export class CollectionViewDSLTabRigView extends BaseExampleScreenView<CollectionViewDSLTabRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    console.debug('DSL Tab Rig: Constructor called');

    // Initialize data source with rows
    const rows: ICollectionViewDataSourceRow[] = [];

    // Tab selector row with DSL triggers
    rows.push(this.makeTabRow());

    // Content rows for each tab - supplements is visible by default
    rows.push(this.makeSupplementsRow()); // This should be visible
    rows.push(this.makeCollectionsRow()); // Hidden initially
    rows.push(this.makeCategoriesRow());  // Hidden initially
    rows.push(this.makeRelatedRow());     // Hidden initially

    console.debug('DSL Tab Rig: Created', rows.length, 'rows');

    // Use same pattern as working rig - append to existing dataSource
    this.dataSource.appendRows(rows, undefined, true);
    console.debug('DSL Tab Rig: Data source after appendRows has', this.dataSource.getRows().length, 'rows');
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    console.debug('DSL Tab Rig: getViews called, dataSource has', this.dataSource.getRows().length, 'rows');
    return [
      VGroup([
        Label({ text: 'CollectionView DSL Tab Demo - Click tabs to switch content!' }),
        CollectionView({ id: 'collectionView' })
          .dataSource(this.dataSource)
      ])
    ];
  }

  // Tab selector row with DSL triggers
  private makeTabRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; text: string }> {
    const tabItems = [
      { id: 'supplementsTab', title: 'Supplements', text: 'Supplements', tabId: 'supplements', imageUrl: 'https://via.assets.so/movie.png?id=0&q=95&w=360&h=360' },
      { id: 'collectionsTab', title: 'Collections', text: 'Collections', tabId: 'collections', imageUrl: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360' },
      { id: 'categoriesTab', title: 'Categories', text: 'Categories', tabId: 'categories', imageUrl: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360' },
      { id: 'relatedTab', title: 'Related', text: 'Related', tabId: 'related', imageUrl: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360' },
    ];

    return {
      id: 'tabRow',
      settingsKey: 'rows.regularHeaderDSL',
      items: tabItems,
      data: { label: 'Tab Selector' },
      // DSL trigger when any tab item is selected
      focusTriggers: ['ds://selectTabItem:tabItems'],
    };
  }

  // Supplements content row
  private makeSupplementsRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(8, 'Supplement');
    return {
      id: 'supplements',
      settingsKey: 'rows.gridDSLTabRig',
      items,
      data: { label: 'Supplements' },
      isHidden: false, // Explicitly visible
    };
  }

  // Collections content row
  private makeCollectionsRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(6, 'Collection');
    return {
      id: 'collections',
      settingsKey: 'rows.regularDSLTabRig',
      items,
      data: { label: 'Collections' },
      isHidden: true, // Initially hidden
    };
  }

  // Categories content row
  private makeCategoriesRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12, 'Category');
    return {
      id: 'categories',
      settingsKey: 'rows.gridDSLTabRig',
      items,
      data: { label: 'Categories' },
      isHidden: true, // Initially hidden
    };
  }

  // Related content row
  private makeRelatedRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(4, 'Related');
    return {
      id: 'related',
      settingsKey: 'rows.gridDSLTabRig',
      items,
      data: { label: 'Related Items' },
      isHidden: true, // Initially hidden
    };
  }

  private makeItems(count: number, prefix: string = 'Item'): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        id: `${prefix.toLowerCase()}-${i}`,
        title: `${prefix} ${i + 1}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`
      });
    }
    return items;
  }

}
