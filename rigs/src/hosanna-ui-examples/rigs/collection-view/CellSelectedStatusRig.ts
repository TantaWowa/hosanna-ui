// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CellSelectedStatusRigViewStruct, CellSelectedStatusRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CellSelectedStatusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CellSelectedStatusRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CellSelectedStatusRig-generated-struct';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '@hs-src/hosanna-ui-examples/rigs/BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
export { CellSelectedStatusRigViewStruct, CellSelectedStatusRig };

/**
 * CellSelectedStatusRig - Test rig for cell selection status and styling
 *
 * Goal: Demonstrate and test cell selection states, selected styling, and footprint
 * indicators in CollectionView cells across different row types.
 *
 * Examined Features:
 * - Cell selection status (selected, focusSelected states)
 * - Selected cell styling (rows.regularSelected)
 * - Cell footprint indicators (rows.regularFootprint)
 * - Selection state across different row types (horizontal, list, grid)
 * - Tab-based content organization with selection
 * - Visual feedback for selected cells
 *
 * Visual Effects When Cell Status Changes:
 *
 * 1. **Normal State** (cells.regularSelected, cells.regularFootprint):
 *    - Poster image opacity: 0.8 (slightly dimmed)
 *    - Black overlay opacity: 0.2 (subtle darkening)
 *    - Label: light grey color, regular font size
 *
 * 2. **Focused State**:
 *    - Poster image opacity: 1.0 (fully bright)
 *    - Black overlay opacity: 0.2 (maintained)
 *    - Label: white color, larger font size (24px)
 *    - Focus indicator: white border/outline around the cell
 *
 * 3. **Selected State** (cells.regularSelected only):
 *    - Poster image opacity: 0.2 (very dimmed)
 *    - Poster blend color: magenta (#F000F0FF) - creates a pink/magenta tint
 *    - Black overlay opacity: 0.8 (strong darkening)
 *    - Label: white color, larger font size (24px)
 *    - Visual effect: Cell appears dimmed with a magenta/pink tint overlay
 *
 * 4. **FocusSelected State** (cells.regularSelected only):
 *    - Poster image opacity: 0.2 (very dimmed)
 *    - Poster blend color: magenta (#F000F0FF) - creates a pink/magenta tint
 *    - Black overlay opacity: 0.5 (moderate darkening)
 *    - Label: white color, larger font size (24px)
 *    - Visual effect: Similar to Selected but with less dark overlay, indicating
 *      the cell is both focused and selected
 *
 * 5. **FocusFootprint State** (cells.regularFootprint only):
 *    - Poster image opacity: 0.2 (very dimmed)
 *    - Poster blend color: magenta (#F000F0FF) - creates a pink/magenta tint
 *    - Black overlay opacity: 0.8 (strong darkening)
 *    - Label: white color, larger font size (24px)
 *    - Visual effect: Shows a "ghost" of where focus previously was, useful for
 *      tracking focus history as you navigate away from a cell
 *
 * Expected Behavior:
 * - When navigating with arrow keys, cells should transition smoothly between
 *   Normal → Focused states, with poster brightness and label color/font size changes.
 * - When pressing OK/Select on a cell in `rows.regularSelected` or `rows.listSelected`,
 *   the cell should transition to Selected or FocusSelected state, showing the
 *   magenta tint effect and dimmed appearance.
 * - In `rows.regularFootprint`, cells that previously had focus should show the
 *   FocusFootprint state (magenta tint) even after focus moves away, creating a
 *   visual trail of focus history.
 * - Tab selector row items should show Selected/FocusSelected states when selected.
 * - Selection state should persist during navigation (selected cells remain selected
 *   even when focus moves to other cells).
 * - Different row types (horizontal, grid, list) should handle selection consistently
 *   with the same visual effects.
 * - Visual transitions should be smooth and clear, making it easy to distinguish
 *   between Normal, Focused, Selected, FocusSelected, and FocusFootprint states.
 */
@view('CellSelectedStatusRig')
export class CellSelectedStatusRigView extends BaseExampleScreenView<CellSelectedStatusRigState> {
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
      settingsKey: 'rows.gridDSLClosestItemStatus',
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
      settingsKey: 'rows.regularDSLClosestItemStatus',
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
      settingsKey: 'rows.gridDSLClosestItemStatus',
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
      settingsKey: 'rows.gridDSLClosestItemStatus',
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