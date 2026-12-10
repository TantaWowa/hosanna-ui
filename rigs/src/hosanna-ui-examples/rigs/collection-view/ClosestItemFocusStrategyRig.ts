// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ClosestItemFocusStrategyRigViewStruct, ClosestItemFocusStrategyRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ClosestItemFocusStrategyRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ClosestItemFocusStrategyRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ClosestItemFocusStrategyRig-generated-struct';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '@hs-src/hosanna-ui-examples/rigs/BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
export { ClosestItemFocusStrategyRigViewStruct, ClosestItemFocusStrategyRig };

/**
 * ClosestItemFocusStrategyRig - Test rig for "Closest Item" focus strategy in CollectionView
 *
 * Goal: Demonstrate and test the `ClosestItem` focus strategy for CollectionView,
 * where focus attempts to land on the item closest to the previous focus position
 * when navigating between rows or sections with varying item counts/layouts.
 *
 * Examined Features:
 * - `CollectionView` with `ClosestItem` focus strategy (implicitly via default or specific settings)
 * - Different row types and item counts to create varied layouts
 * - Focus navigation across rows with different item alignments and densities
 * - Interaction with DSL for tab switching (similar to `CollectionViewDSLTabRig`)
 *
 * How ClosestItem Strategy Works:
 *
 * The closest item focus strategy calculates the geometric distance between the previously
 * focused item's position and potential target items in the new row, then selects the
 * item that is closest. However, this strategy is only effective and visually observable
 * when rows support multiple horizontal positions for focus:
 *
 * 1. **Grid Rows** (`rows.gridDSLClosestItem`):
 *    - Grid rows have multiple columns, allowing items to be positioned at different
 *      horizontal positions across the row width.
 *    - The closest item strategy can calculate which column position is closest to
 *      the previous focus position.
 *    - **Visual Effect**: When navigating between grid rows with different column counts,
 *      focus will land on the item in the column that is horizontally closest to where
 *      focus was in the previous row.
 *
 * 2. **Horizontal Rows WITH Floating Focus** (`rows.regularHeaderDSLClosestItem`):
 *    - Floating focus (`horizAnimSettings: "floating"`) allows the focus indicator to
 *      smoothly animate to any horizontal position within the row, not just discrete
 *      item positions.
 *    - This enables the closest item strategy to work effectively, as focus can land at
 *      any horizontal offset that matches the previous position.
 *    - **Visual Effect**: When navigating between horizontal rows with floating focus,
 *      the focus indicator will smoothly move to the item whose horizontal position
 *      is closest to the previous focus position, creating a natural, continuous
 *      focus trail.
 *
 * 3. **Horizontal Rows WITHOUT Floating Focus** (`rows.regularDSLClosestItem`):
 *    - Without floating focus, horizontal rows constrain focus to a single horizontal
 *      position (typically the left edge or center).
 *    - Since all items align to the same horizontal position, there is no meaningful
 *      "closest" calculation - focus will simply move to the item at the same index
 *      or the first/last item.
 *    - **Visual Effect**: The closest item strategy is effectively disabled, as focus
 *      behavior is the same regardless of the previous focus position.
 *
 * 4. **List Rows** (`rows.listSelected`):
 *    - List rows display items vertically in a single column, with only one horizontal
 *      position for all items.
 *    - Similar to horizontal rows without floating focus, there is no horizontal
 *      variation, so the closest item strategy cannot meaningfully differentiate
 *      between items based on horizontal position.
 *    - **Visual Effect**: Focus will move to items based on vertical proximity only,
 *      but since all items share the same horizontal position, the strategy behaves
 *      similarly to index-based navigation.
 *
 * Expected Behavior:
 * - **Grid Rows**: When navigating between grid rows (e.g., from "Supplements" grid to
 *   "Categories" grid), focus should land on the item in the column that is horizontally
 *   closest to the previously focused item's column position. This is most observable
 *   when rows have different numbers of columns or different item spacing.
 * - **Horizontal Rows with Floating Focus**: When navigating between horizontal rows
 *   with floating focus enabled (e.g., tab selector row), focus should smoothly animate
 *   to the item whose horizontal position is closest to the previous focus position.
 *   The focus indicator will "float" to the optimal position.
 * - **Horizontal Rows without Floating Focus**: Focus behavior will be similar to
 *   index-based navigation, as all items share the same horizontal position.
 * - **List Rows**: Focus will move based on vertical proximity, but horizontal position
 *   is uniform, so the strategy's effect is minimal.
 * - Tab switching via DSL should work, revealing different sets of rows.
 * - Focus should transition smoothly, adhering to the `ClosestItem` logic where applicable.
 * - No unexpected focus jumps or navigation issues should occur.
 *
 * Key Takeaway:
 * The closest item focus strategy is most effective and visually observable when used
 * with **Grid rows** or **horizontal rows with floating focus enabled**, as these
 * row types support multiple horizontal positions, allowing the strategy to calculate
 * and visualize true geometric proximity.
 */
@view('ClosestItemFocusStrategyRig')
export class ClosestItemFocusStrategyRigView extends BaseExampleScreenView<ClosestItemFocusStrategyRigState> {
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

    rows.push(this.makeRegularRow('rows.regularSelected'));
    rows.push(this.makeRegularRow('rows.regularFootprint'));
    rows.push(this.makeListRow());

    console.debug('DSL Tab Rig: Created', rows.length, 'rows');

    // Use same pattern as working rig - append to existing dataSource
    this.dataSource.appendRows(rows, undefined, true);
    console.debug('DSL Tab Rig: Data source after appendRows has', this.dataSource.getRows().length, 'rows');
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    console.debug('DSL Tab Rig: getViews called, dataSource has', this.dataSource.getRows().length, 'rows');
    return [
      CollectionView({ id: 'cellSelectedStatusList' })
        .dataSource(this.dataSource)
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
      settingsKey: 'rows.regularHeaderDSLClosestItem',
      items: tabItems,
      data: { label: 'Tab Selector' },
      // DSL trigger when any tab item is selected
      selectTriggers: ['ds://selectTabItem:tabItems'],
      focusTriggers: ['ds://selectTabItem:tabItems'],
    };
  }

  // Supplements content row
  private makeSupplementsRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(8, 'Supplement');
    return {
      id: 'supplements',
      settingsKey: 'rows.gridDSLClosestItem',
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
      settingsKey: 'rows.regularDSLClosestItem',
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
      settingsKey: 'rows.gridDSLClosestItem',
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
      settingsKey: 'rows.gridDSLClosestItem',
      items,
      data: { label: 'Related Items' },
      isHidden: true, // Initially hidden
    };
  }

  private makeRegularRow(settingsKey: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(10, 'Regular');
    return {
      id: 'regular',
      settingsKey: settingsKey,
      items,
      data: { label: 'Regular Items' },
    };
  }

  private makeListRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(10, 'List');
    return {
      id: 'list',
      settingsKey: 'rows.listSelected',
      items,
      data: { label: 'List Items' },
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