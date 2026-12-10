// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewRowCallbacksRigViewStruct, CollectionViewRowCallbacksRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRowCallbacksRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewRowCallbacksRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRowCallbacksRig-generated-struct';
export { CollectionViewRowCallbacksRigViewStruct, CollectionViewRowCallbacksRig };


/**
 * CollectionViewRowCallbacksRig - Test rig for row callback functionality in CollectionView
 *
 * Goal: Demonstrate and test the row callbacks feature, which allows executing custom logic
 * when rows are mounted or other lifecycle events occur. This rig specifically showcases
 * dynamic header height calculation and row layout updates triggered by callbacks.
 *
 * Examined Features:
 * - Row callback registration via `RowCallbacksProvider`
 * - `OnMount` callback type for row lifecycle events
 * - Multiple callbacks per row (single and multiple callback configurations)
 * - Dynamic header height calculation based on text content
 * - Row configuration updates via callbacks (`updateConfiguration`)
 * - Text measurement using `MeasurementUtils.getTextSizeByRenderer()`
 * - Custom header components with dynamic sizing
 * - Programmatic row layout updates after mount
 *
 * Callback Implementation Details:
 *
 * 1. **logRowMount Callback**:
 *    - Registered for: `RowCallbackType.OnMount`
 *    - Purpose: Logs row mount events to console
 *    - Handler: `(row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow) => void`
 *    - Visual Effect: Console logs appear when rows mount, showing row ID and data
 *    - Used by: First callback row (row1) and second callback row (row2)
 *
 * 2. **updateRowLayoutOnMount Callback**:
 *    - Registered for: `RowCallbackType.OnMount`
 *    - Purpose: Dynamically calculates and updates row header height based on actual text content
 *    - Implementation Steps:
 *      a. Accesses the row's header fragment and finds the `titleLabel` view (ISGNLabel)
 *      b. Resets label height to 0 to force re-layout
 *      c. Measures the actual text size using `measurementUtils.getTextSizeByRenderer()`
 *      d. Updates row configuration with calculated header height and total calculated height
 *    - Visual Effect: The row's header height adjusts to fit the text content, especially
 *      noticeable with long text that wraps to multiple lines
 *    - Used by: Second callback row (row2) with very long text
 *
 * Row Configurations:
 *
 * 1. **Header Row** (no callbacks):
 *    - Settings: `rows.regular`
 *    - Items: 4 items
 *    - Visual Effect: Standard row with fixed header height, no dynamic updates
 *
 * 2. **Single Callback Row** (row1):
 *    - Settings: `rows.grid`
 *    - Items: 5 items
 *    - Callbacks: `onMount: ['logRowMount']`
 *    - Visual Effect: Console log appears when row mounts, but no visual layout changes
 *
 * 3. **Multiple Callbacks Row** (row2):
 *    - Settings: `rows.rowCallbacks` (uses custom header component `headerComponents.rowCallbacks`)
 *    - Items: 6 items
 *    - Callbacks: `onMount: ['logRowMount', 'updateRowLayoutOnMount']`
 *    - Label Text: "Multiple Callbacks Row with very long text to test the header height calculation. This works for the case when header component is used instead of a label."
 *    - Visual Effects:
 *      a. On mount: Header height is dynamically calculated based on wrapped text content
 *         - The header label wraps to multiple lines due to long text
 *         - `updateRowLayoutOnMount` measures the actual text height
 *         - Row's `headerHeight` and `calculatedHeight` are updated to match
 *      b. After 3 seconds: Additional height update via `onAppear()` timeout
 *         - Header height increases by 30px: `headerHeight + 30`
 *         - Total row height increases by 30px: `calculatedHeight + 30`
 *         - Creates visible spacing/gap between header and row content
 *
 * Expected Visual Behavior:
 *
 * 1. **Initial Load**:
 *    - Header row displays with standard fixed height
 *    - First callback row (row1) displays with grid layout, console log appears
 *    - Second callback row (row2) displays with dynamically calculated header height
 *      that fits the wrapped text content
 *
 * 2. **On Mount (row2)**:
 *    - Console log: `[Callback] Row row2 mounted with data: { label: '...' }`
 *    - Console log: `[Callback] Updating row layout for row row2 with content: { label: '...' }`
 *    - Visual: Header height adjusts to accommodate the multi-line text
 *    - Visual: Row's total height adjusts accordingly (headerHeight + cellSize[1])
 *
 * 3. **After 3 Seconds**:
 *    - Visual: Header height increases by 30px
 *    - Visual: Row height increases by 30px
 *    - Visual: A gap appears between the header and the grid content below
 *    - This demonstrates programmatic layout updates after initial mount
 *
 * Technical Details:
 * - Callbacks are registered before rows are created (in constructor)
 * - Callbacks receive both the `IBaseCollectionViewRow` instance and the `ICollectionViewDataSourceRow` content
 * - The `updateRowLayoutOnMount` callback accesses the header fragment's label via `rowLayout.headerFragment.viewsById['titleLabel']`
 * - Text measurement uses `MeasurementUtils.getTextSizeByRenderer()` which calculates actual rendered text dimensions
 * - Row configuration updates use `row.updateConfiguration()` to modify `headerHeight` and `calculatedHeight`
 * - The delayed update in `onAppear()` uses `dataSource.UpdateRowConfiguration()` to modify row settings after mount
 *
 * Use Cases:
 * - Dynamic header sizing based on content (e.g., multi-line titles, localized text)
 * - Custom layout calculations triggered by row lifecycle events
 * - Row-specific initialization logic (e.g., analytics tracking, state updates)
 * - Conditional layout adjustments based on row data or context
 * - Integration with custom header components that need runtime measurement
 */


import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow, IRowCallbacksProvider, RowCallbackType, IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { BaseCollectionViewRow } from '@hs-src/hosanna-list/BaseCollectionViewRow';
import { BaseCollectionViewLayout } from '@hs-src/hosanna-list/BaseCollectionViewLayout';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { ISGNLabel } from '@hs-src/hosanna-bridge-targets/common/sg-api';

@view('CollectionViewRowCallbacksRig')
export class CollectionViewRowCallbacksRigView extends BaseExampleScreenView<CollectionViewRowCallbacksRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  @inject() rowCallbacksProvider!: IRowCallbacksProvider;
  @inject() measurementUtils!: MeasurementUtils;

  private updatedHeaderHeight = 0;

  constructor() {
    super();
    console.debug('Row Callbacks Rig: Constructor called');

    // Register callback handlers before creating rows
    this.registerCallbacks();

    // Initialize data source with rows
    const rows: ICollectionViewDataSourceRow[] = [];

    // Create rows with different callback configurations
    rows.push(this.makeHeaderRow());
    rows.push(this.makeRowWithSingleCallback('row1', 'Single Callback Row'));
    rows.push(this.makeRowWithMultipleCallbacks('row2', 'Multiple Callbacks Row with very long text to test the header height calculation. This works for the case when header component is used instead of a label.'));

    console.debug('Row Callbacks Rig: Created', rows.length, 'rows');

    // Append rows to data source
    this.dataSource.appendRows(rows, undefined, true);
    console.debug('Row Callbacks Rig: Data source after appendRows has', this.dataSource.getRows().length, 'rows');
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    console.debug('Row Callbacks Rig: getViews called, dataSource has', this.dataSource.getRows().length, 'rows');
    return [
      VGroup([
        Label({ text: 'CollectionView Row Callbacks Demo - Check console for callback logs!' }),
        Label({ text: `The header height of 2nd row and row height itself are updated on row mount and  after 3 seconds (gap between row and header is added to the header height)` }),
        CollectionView({ id: 'collectionViewCollectionViewRowCallbacksRig' })
          .isInitialFocus(true)
          .dataSource(this.dataSource)
      ])
    ];
  }


  override onAppear(): void {
    super.onAppear();

    const collectionView = this.getSubView<CollectionViewView>('collectionViewCollectionViewRowCallbacksRig', true)
    if (!collectionView) {
      return;
    }
    const dataSource = collectionView.getDataSource();
    if (dataSource) {
      const row = collectionView.getRowForIndex(2) as BaseCollectionViewRow<BaseCollectionViewLayout>;
      setTimeout(() => {
        this.dataSource.UpdateRowConfiguration(row, {
          headerHeight: this.updatedHeaderHeight + 30,
          calculatedHeight: this.updatedHeaderHeight + row.cellSize[1] + 30,
        });
      }, 3000);
    }
  }

  /**
 * Registers all callback handlers with the RowCallbacksProvider.
 * These handlers will be invoked when rows with matching callback names are mounted.
 */
  private registerCallbacks(): void {
    // Simple logging callback
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnMount,
      'logRowMount',
      (row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow) => {
        console.info(`[Callback] Row ${row.id} mounted with data:`, content.data);
      }
    );

    // Row-specific action callback
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnMount,
      'updateRowLayoutOnMount',
      this.updateRowLayoutOnMount.bind(this)
    );

    console.debug('Row Callbacks Rig: Registered all callback handlers');
  }



  // Header row without callbacks
  private makeHeaderRow(): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(4, 'Header Without Callbacks');
    return {
      id: 'header',
      settingsKey: 'rows.regular',
      items,
      data: { label: 'Row Callbacks Demo' },
    };
  }

  // Row with a single callback
  private makeRowWithSingleCallback(id: string, label: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(5, 'Single');
    return {
      id,
      settingsKey: 'rows.grid',
      items,
      data: { label },
      callbacks: {
        onMount: ['logRowMount'], // Single callback
      },
    };
  }

  // Row with multiple callbacks
  private makeRowWithMultipleCallbacks(id: string, label: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(6, 'Multiple');
    return {
      id,
      settingsKey: 'rows.rowCallbacks',
      items,
      data: { label },
      callbacks: {
        onMount: ['logRowMount', 'updateRowLayoutOnMount'], // Multiple callbacks
      },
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

  private updateRowLayoutOnMount(row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow): void {
    if (!row) {
      console.error(`Row not found for updateRowLayoutOnMount callback`);
      return;
    }
    console.debug(`[Callback] Updating row layout for row ${row.id} with content:`, content.data);
    const rowLayout = (row as BaseCollectionViewRow<BaseCollectionViewLayout>).layout;
    const headerFragment = rowLayout.headerFragment;
    const headerLabel = headerFragment?.viewsById['titleLabel'] as ISGNLabel;
    if (headerLabel) {
      headerLabel.height = 0; // reset height to 0 to force re-layout
      const textSize = this.measurementUtils.getTextSizeByRenderer(headerLabel as ISGNLabel);
      this.updatedHeaderHeight = textSize.height;
      row.updateConfiguration({
        headerHeight: this.updatedHeaderHeight,
        calculatedHeight: this.updatedHeaderHeight + row.cellSize[1],
      });



    }
  }
}
