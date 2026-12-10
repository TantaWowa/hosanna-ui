// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VariableCellWidthRigViewStruct, VariableCellWidthRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VariableCellWidthRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VariableCellWidthRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VariableCellWidthRig-generated-struct';
export { VariableCellWidthRigViewStruct, VariableCellWidthRig };

/**
 * VariableCellWidthRig - Test rig for variable cell width functionality in CollectionView horizontal rows
 *
 * Goal: Demonstrate and test the variable cell width feature for horizontal rows, where each cell
 * can have a different width based on its content (text length) rather than using a fixed cell size.
 * This rig showcases how variable widths work with different focus animation styles, loading strategies,
 * and dynamic content updates.
 *
 * Examined Features:
 * - Variable cell width configuration (`isVariableWidth: true` in row settings)
 * - `OnVariableWidthContentReady` callback for calculating cell widths and positions
 * - Text measurement using `MeasurementUtils.getTextSize()` to determine cell widths
 * - Fixed focus animation style (snap-to-item focus indicator)
 * - Floating focus animation style (smooth, continuous focus indicator movement)
 * - Non-dynamic rows (inline items with immediate content)
 * - Dynamic rows with eager loading (loads immediately when row is added)
 * - Dynamic rows with lazy loading (loads when row becomes visible)
 * - Dynamic item manipulation (add, remove, update items at runtime)
 * - Visual viewport and content offset indicators
 *
 * How Variable Cell Width Works:
 *
 * 1. **Configuration**:
 *    - Row settings must have `isVariableWidth: true`
 *    - Row uses `rows.textDataSourceVariableWidth` (fixed focus) or
 *      `rows.textDataSourceVariableWidthFloating` (floating focus)
 *
 * 2. **Width Calculation**:
 *    - `OnVariableWidthContentReady` callback is invoked when row content is ready
 *    - For each item, `calculateWidthForItem()` measures the text width using `MeasurementUtils.getTextSize()`
 *    - Width = text width + padding (24px on each side = 48px total)
 *    - Items with longer text get wider cells, shorter text gets narrower cells
 *
 * 3. **Position Calculation**:
 *    - Positions array is calculated sequentially: each cell's position = sum of previous widths + spacing
 *    - Spacing between cells = `row.cellPadding`
 *    - Cells are positioned horizontally based on cumulative widths
 *
 * 4. **Layout Application**:
 *    - The callback returns `{ widths: number[], positions: number[] }`
 *    - CollectionView applies these arrays to the row layout
 *    - Layout uses these custom widths/positions instead of fixed `cellSize[0]`
 *
 * Visual Indicators:
 *
 * 1. **Viewport Edges** (Red):
 *    - Left edge: Red vertical line at x=0 (viewport left boundary)
 *    - Right edge: Red vertical line at x=1600 (viewport right boundary)
 *    - Title: "<-------------- Viewport Area --------------->" at top
 *    - Purpose: Shows the visible area where cells can be seen
 *
 * 2. **Content Offset Indicator** (Yellow):
 *    - Vertical line at x=255 (content offset position)
 *    - Label: "<-- Content -->\nOffset\nArea"
 *    - Purpose: Shows where row content starts (after header/offset area)
 *
 * Row Types and Visual Effects:
 *
 * 1. **Non-Dynamic Rows** (4 rows):
 *    - Row 1: 3 items, fixed focus style
 *    - Row 2: 6 items, floating focus style
 *    - Row 3: 9 items, fixed focus style
 *    - Row 4: 12 items, floating focus style
 *    - Items have varying text lengths: "Item 1 - NNNNNNNNNN" (10 N's) or "Item 2 - NNNNN" (5 N's)
 *    - Visual Effect: Cells have different widths based on text length
 *    - Fixed focus: Focus indicator snaps directly to each cell center
 *    - Floating focus: Focus indicator smoothly animates between cells, can land at any horizontal position
 *
 * 2. **Dynamic Eager Rows** (2 rows):
 *    - Row 5: Dynamic eager, fixed focus style
 *    - Row 6: Dynamic eager, floating focus style
 *    - Data loads immediately from `https://jsonplaceholder.typicode.com/posts`
 *    - Visual Effect: Row starts empty, then populates with variable-width cells as data arrives
 *    - Each cell width is calculated from the post title length
 *
 * 3. **Dynamic Lazy Rows** (2 rows):
 *    - Row 7: Dynamic lazy, fixed focus style
 *    - Row 8: Dynamic lazy, floating focus style
 *    - Data loads when row scrolls into view
 *    - Visual Effect: Row appears empty until scrolled into viewport, then loads and displays variable-width cells
 *
 * Focus Animation Styles:
 *
 * 1. **Fixed Focus** (`rows.textDataSourceVariableWidth`):
 *    - Focus indicator snaps directly to the center of each cell
 *    - Movement is discrete: jumps from cell to cell
 *    - Visual: Focus rectangle aligns perfectly with cell boundaries
 *    - Use case: Traditional grid/list navigation, predictable focus positions
 *
 * 2. **Floating Focus** (`rows.textDataSourceVariableWidthFloating`):
 *    - Focus indicator smoothly animates between cells
 *    - Can land at any horizontal position, not just cell centers
 *    - Visual: Yellow background rectangles behind cells (from `cells.textDataSourceVariableWidthFloating`)
 *    - Focus indicator "floats" smoothly as you navigate
 *    - Use case: More fluid, continuous navigation experience
 *
 * Dynamic Item Manipulation:
 *
 * The rig includes controls to modify rows at runtime:
 *
 * 1. **Add One Item**:
 *    - Adds a new item with random text length to the selected row
 *    - Visual Effect: New cell appears with width calculated from its text
 *    - Existing cells maintain their positions; new cell is appended
 *
 * 2. **Remove index 1 and 2**:
 *    - Removes items at indices 1 and 2 from the selected row
 *    - Visual Effect: Cells disappear, remaining cells maintain their widths
 *    - Positions are recalculated to fill the gap
 *
 * 3. **Update Item index1**:
 *    - Updates the item at index 1 with new random text
 *    - Visual Effect: Cell width changes to match new text length
 *    - Other cells shift positions if width increases/decreases
 *
 * Expected Visual Behavior:
 *
 * 1. **Initial Load**:
 *    - Non-dynamic rows display immediately with variable-width cells
 *    - Eager dynamic rows begin loading immediately
 *    - Lazy dynamic rows remain empty until scrolled into view
 *    - Red viewport indicators show visible area boundaries
 *    - Yellow content offset indicator shows where content starts
 *
 * 2. **Cell Width Variation**:
 *    - Cells with longer text ("Item X - NNNNNNNNNN") are wider
 *    - Cells with shorter text ("Item X - NNNNN") are narrower
 *    - Width differences are clearly visible, creating an irregular grid pattern
 *
 * 3. **Focus Navigation**:
 *    - Fixed focus: Focus jumps cleanly between cell centers
 *    - Floating focus: Focus smoothly glides between cells, can land anywhere
 *    - Floating focus rows have yellow cell backgrounds for visual distinction
 *
 * 4. **Dynamic Updates**:
 *    - Adding items: New cells appear with appropriate widths
 *    - Removing items: Cells disappear, layout adjusts
 *    - Updating items: Cell widths change, layout recalculates
 *    - All updates maintain proper spacing and positioning
 *
 * 5. **Scrolling Behavior**:
 *    - Variable-width cells scroll horizontally within their rows
 *    - Content offset (255px) is respected
 *    - Viewport boundaries (0-1600px) constrain visible content
 *
 * Technical Details:
 * - Width calculation: `textSize.width + 2 * padding` (padding = 24px per side)
 * - Text measurement uses `theme.fonts.heading-32` font
 * - Cell height is fixed at 90px (from `cellSize[1]`)
 * - Row height is 150px (includes header + content)
 * - Content offset is 255px (from `contentOffset[0]`)
 * - Viewport width for floating focus is 1600px
 * - Cell padding/spacing is applied between cells
 *
 * Use Cases:
 * - Text-based navigation menus with varying label lengths
 * - Tag/category lists where items have different text lengths
 * - Search result rows with variable-length titles
 * - User-generated content lists (usernames, comments, etc.)
 * - Localized content where translations have different lengths
 * - Dynamic content that changes at runtime (add/remove/update items)
 */

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import {
  ICollectionViewDataSourceRow,
  IRowCallbacksProvider,
  RowCallbackType,
  IBaseCollectionViewRow,
  CollectionViewDataSourceType,
  CollectionViewDataSourceLoadingStrategy,
  DataSourceParamType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { SGHorizontalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ComboBox } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';

@view('VariableCellWidthRig')
export class VariableCellWidthRigView extends BaseExampleScreenView<VariableCellWidthRigState> {
  private nextDynamicItemId = 0;
  @state dataSource = new CollectionViewDataSource([]);
  @state selectedRowId: string = '';

  @inject() rowCallbacksProvider!: IRowCallbacksProvider;
  @inject() measurementUtils!: MeasurementUtils;

  private comboBoxItems: IComboBoxItem[] = [];

  constructor() {
    super();
    this.initialize();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          id: 'viewportLeftEdge',
          width: 3,
          height: 1080,
          color: '#FF0000',
          opacity: 0.5,
          translation: [0, 0],
        }),

        Rectangle({
          id: 'viewportRightEdge',
          width: 3,
          height: 1080,
          color: '#FF0000',
          opacity: 0.5,
          translation: [1600, 0],
        }),

        Label({
          id: 'viewportTitle',
          text: '<-------------- Viewport Area --------------->',
          fontStyleKey: 'theme.fonts.heading-32',
          color: '#FF0000',
          opacity: 0.8,
          width: 1600,
          height: 100,
          horizontalAlignment: SGHorizontalAlignment.Center,
          translation: [0, 12],
        }),

        Rectangle({
          id: 'contentOffsetRightEdge',
          width: 3,
          height: 1080,
          color: '#FFFF00',
          opacity: 0.5,
          translation: [255, 90],
        }),

        Label({
          id: 'contentOffsetTitle',
          text: '<-- Content -->\nOffset\nArea',
          fontStyleKey: 'theme.fonts.text-bold-24',
          color: '#FFFF00',
          opacity: 0.8,
          width: 255,
          wrap: true,
          horizontalAlignment: SGHorizontalAlignment.Center,
          translation: [0, 801],
        }),
      ])
        .translation([228, 60]),

      HGroup([
        VGroup([
          Label({
            id: 'controlGroupTitle',
            text: 'Press "Back" to focus on this menu',
            fontStyleKey: 'theme.fonts.text-bold-20',
            color: '#ffffff',
            width: 330,
            wrap: true,
            horizontalAlignment: SGHorizontalAlignment.Center,
          }),

          Button({
            id: 'addItemButton',
            text: 'Add One Item',
            width: 390,
            onClick: () => {
              this.dataSource.appendItemsToRow(this.selectedRowId, [{
                id: `dynamic-item-${this.nextDynamicItemId}`,
                title: `New Item ${this.nextDynamicItemId++}`,
                color: '#00ff33',
              }], true);
            },
          }),

          Button({
            id: 'removeItemButton',
            text: 'Remove index 1 and 2',
            width: 390,
            onClick: () => {
              this.dataSource.removeItemsFromRow(this.selectedRowId, 1, 2, true);
            },
          }),

          Button({
            id: 'updateItemButton',
            text: 'Update Item index1',
            width: 390,
            onClick: () => {
              this.dataSource.updateItem(this.selectedRowId, 1, {
                id: `updated-item-${this.nextDynamicItemId}`,
                title: `Updated Item ${this.nextDynamicItemId++}`,
                color: '#00ff33',
              } as IIdentifiable, true);
            },
          }),

          Spacer({
            height: 120,
          }),

          Label({
            id: 'selectedRowIdLabel',
            text: 'Selected Row ID: ',
            fontKey: 'theme.fonts.text-bold-16',
            color: '#ffffff',
            width: 330,
            horizontalAlignment: SGHorizontalAlignment.Center,
          }),

          ComboBox({
            id: 'comboBox',
            width: 420,
            height: 63,
            placeholder: 'Select row index',
            selectedIndex: 0,
            items: this.comboBoxItems,
            styleKey: 'controls.ComboBox.default',
          })
            .onSelectionChange((event) => {
              const item = this.comboBoxItems?.[event.index];
              if (item?.label) {
                this.selectedRowId = item.label as string;
              }
            })
        ])
          .id('controlGroup')
          .itemSpacing(12)
          .width(210),

        Group([

          CollectionView({
            id: 'variableCellWidthList',
          })
            .isInitialFocus()
            .nextFocusMap({
              up: 'controlGroup',
            })
            .translation([0, 120])
            .dataSource(this.dataSource)
            .clippingRect([0, 0, 1920, 1080]),
        ])

      ])
        .itemSpacing(12)
        .translation([6, 60]),
    ];
  }

  private initialize() {
    console.debug('VariableCellWidthRig: Constructor called');

    // Register OnContentReady callback handlers before creating rows
    this.registerCallbacks();

    // Initialize data source with rows
    const rows: ICollectionViewDataSourceRow[] = [];

    // Non-dynamic rows with variable widths (1-10 items)
    for (let i = 1; i <= 4; i++) {
      rows.push(this.makeNonDynamicRow(i * 3, i % 2 === 0 ? 'floating' : 'fixed'));
    }

    // Dynamic rows with eager loading
    rows.push(this.makeDynamicEagerRow('dynamic-eager-fixed', 'fixed'));
    rows.push(this.makeDynamicEagerRow('dynamic-eager-floating', 'floating'));

    // Dynamic rows with lazy loading
    rows.push(this.makeDynamicLazyRow('dynamic-lazy-fixed', 'fixed'));
    rows.push(this.makeDynamicLazyRow('dynamic-lazy-floating', 'floating'));

    console.debug('VariableCellWidthRig: Created', rows.length, 'rows');
    this.dataSource.appendRows(rows, undefined, true);

    this.comboBoxItems = rows.map((row, index) => ({
      label: row.id,
      value: index,
    }));

    this.selectedRowId = rows[0].id;
  }

  /**
   * Registers OnContentReady callback handlers.
   * These handlers will be invoked when row content is ready (either immediately for non-dynamic rows,
   * or after data loads for dynamic rows).
   */
  private registerCallbacks(): void {
    // Register OnContentReady callback for all rows to set up variable cell widths and positions
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnContentReady,
      'setupVariableCellWidths',
      (row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow) => {
        console.debug(`[OnContentReady] Row ${row.id} content is ready. Implementation will be added later.`);
        return;
      }
    );
    this.rowCallbacksProvider.registerRowCallback(
      RowCallbackType.OnVariableWidthContentReady,
      'onVariableWidthContentReady',
      (row: IBaseCollectionViewRow, content: ICollectionViewDataSourceRow) => {
        console.debug(`[OnVariableWidthContentReady] Row ${row.id} content is ready. Implementation will be added later.`);
        const items = content.items ?? [];
        const widths: number[] = [];
        const positions: number[] = [];
        let currentPosition = 0;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          // hs:disable-next-line HS-1073
          item.id = `${row.id}-item-${i}`;
          const width = this.calculateWidthForItem(item);
          widths.push(width);
          positions.push(currentPosition);
          currentPosition += width + row.cellPadding;
        }
        return { widths: widths, positions: positions };
      }
    );
  }

  private calculateWidthForItem(item: JsonData): number {
    const padding = 24;
    const textSize = this.measurementUtils.getTextSize({
      text: item.title ?? '',
      fontKey: '',
      fontStyleKey: 'theme.fonts.heading-32',
      wrap: false,
      maxLines: 0,
      numLines: 0,
      size: [0, 0],
      lineSpacing: 0,
      monospacedDigits: false,
    });

    return textSize.width + 2 * padding;
  }

  /**
   * Creates a non-dynamic row with variable cell widths.
   * @param itemCount - Number of items in the row (1-10)
   * @param focusStyle - Focus animation style ('fixed' or 'floating')
   */
  private makeNonDynamicRow(itemCount: number, focusStyle: 'fixed' | 'floating'): ICollectionViewDataSourceRow {
    const items = Array.from({ length: itemCount }, (_, i) => ({
      id: `item-${focusStyle}-${itemCount}-${i}`,
      title: `Item ${i + 1} - ${'N'.repeat(i % 2 === 0 ? 10 : 5)}`,
      color: '#ffff00',
    }));

    return {
      id: `non-dynamic-${itemCount}-items-${focusStyle}`,
      settingsKey: focusStyle === 'fixed' ? 'rows.textDataSourceVariableWidth' : 'rows.textDataSourceVariableWidthFloating',
      items: items,
      data: { label: `Non-Dynamic (${itemCount} items, ${focusStyle} focus)` },
      callbacks: {
        onContentReady: ['setupVariableCellWidths'],
        onVariableWidthContentReady: 'onVariableWidthContentReady',
      },
    };
  }

  /**
   * Creates a dynamic row with eager loading strategy and variable cell widths.
   * @param id - Unique row ID
   * @param focusStyle - Focus animation style ('fixed' or 'floating')
   */
  private makeDynamicEagerRow(id: string, focusStyle: 'fixed' | 'floating'): ICollectionViewDataSourceRow {
    return {
      id: id,
      settingsKey: focusStyle === 'fixed' ? 'rows.textDataSourceVariableWidth' : 'rows.textDataSourceVariableWidthFloating',
      items: [], // Will be loaded dynamically
      data: { label: `Dynamic Eager (${focusStyle} focus)` },
      params: {
        route: {
          value: 'posts',
          type: DataSourceParamType.String,
        },
      },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://jsonplaceholder.typicode.com/{{route}}',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Eager,
      },
      callbacks: {
        onContentReady: ['setupVariableCellWidths'],
        onVariableWidthContentReady: 'onVariableWidthContentReady',
      },
    };
  }

  /**
   * Creates a dynamic row with lazy loading strategy and variable cell widths.
   * @param id - Unique row ID
   * @param focusStyle - Focus animation style ('fixed' or 'floating')
   */
  private makeDynamicLazyRow(id: string, focusStyle: 'fixed' | 'floating'): ICollectionViewDataSourceRow {
    return {
      id: id,
      settingsKey: focusStyle === 'fixed' ? 'rows.textDataSourceVariableWidth' : 'rows.textDataSourceVariableWidthFloating',
      items: [], // Will be loaded dynamically when row becomes visible
      data: { label: `Dynamic Lazy (${focusStyle} focus)` },
      params: {
        route: {
          value: 'posts',
          type: DataSourceParamType.String,
        },
      },
      dataSourceConfig: {
        type: CollectionViewDataSourceType.Dynamic,
        url: 'https://jsonplaceholder.typicode.com/{{route}}',
        loadingStrategy: CollectionViewDataSourceLoadingStrategy.Lazy,
      },
      callbacks: {
        onContentReady: ['setupVariableCellWidths'],
        onVariableWidthContentReady: 'onVariableWidthContentReady',
      },
    };
  }

  override onInputEvent(event: HsInputEvent): void {
    if (event.key === Key.Back && event.isKeyPress) {
      const controlGroup = this.getSubView('controlGroup', true);
      if (controlGroup && !controlGroup.isInFocusChain()) {
        this.setFocusedSubview(controlGroup.id);
        return;
      }
    }
    super.onInputEvent(event);
  }
}
