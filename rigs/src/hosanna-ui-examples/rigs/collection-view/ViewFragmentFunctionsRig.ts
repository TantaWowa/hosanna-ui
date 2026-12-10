// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewFragmentFunctionsRigViewStruct, ViewFragmentFunctionsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ViewFragmentFunctionsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ViewFragmentFunctionsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ViewFragmentFunctionsRig-generated-struct';
export { ViewFragmentFunctionsRigViewStruct, ViewFragmentFunctionsRig };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';

/**
 * ViewFragmentFunctionsRig - Test rig for ViewFragment function-based configuration
 *
 * Goal: Demonstrate and test ViewFragment function-based cell rendering in CollectionView,
 * where cells are created using functions rather than callbacks for more flexible rendering.
 *
 * Examined Features:
 * - ViewFragmentProvider integration with function-based fragments
 * - Function-based ViewFragment configuration (rows.regularWithFunction)
 * - Dynamic cell rendering through functions
 * - Function parameter passing (row data, item data, indices)
 * - ViewFragment function execution and return values
 *
 * Functions Configured (cells.regularWithFunction):
 * - **getProgressWidth(fullWidth, ...)**: Calculates progress bar foreground width dynamically
 *   - Formula: fullWidth * progress (where progress is 0-1 from item data)
 *   - Expected visual result: Red progress bar foreground rectangle that scales width based on item progress
 *   - Each cell shows a progress bar at the bottom with width proportional to item.progress value
 *   - Progress bar background is gray (258px wide), foreground is red and varies by progress
 *
 * - **getProgressHeight(height)**: Returns progress bar height
 *   - Returns: height argument (3px)
 *   - Expected visual result: Progress bar maintains consistent 3px height
 *
 * Visual Effects Expected:
 * - Each cell displays a poster image (384x216px)
 * - Progress bar appears at bottom of each cell (translation: [63, 231])
 * - Progress bar background: Gray rectangle, 258px wide, 3px tall
 * - Progress bar foreground: Red rectangle, width calculated by getProgressWidth function
 * - Progress values vary per item (0 to 1), creating visual progress bar lengths
 * - Console logs show function calls with calculated values when data changes
 *
 * Expected Behavior:
 * - ViewFragment functions should be called with correct parameters
 * - Functions should return valid view structures for cells
 * - Progress bar width should update dynamically based on item.progress value
 * - Cell rendering should update when data changes
 * - Function-based fragments should perform efficiently
 * - ViewFragmentProvider should handle function execution correctly
 * - Each cell should display a unique progress bar length based on its progress value
 */
interface IItem {
  id: string;
  title: string;
  imageUrl: string,
  progress: number
}


@view('ViewFragmentFunctionsRig')
export class ViewFragmentFunctionsRigView extends BaseExampleScreenView<ViewFragmentFunctionsRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  private deterministicTextIndex = 0;

  @inject() private viewFragmentProvider!: IViewFragmentProvider;

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHorizontalRow('row1-horz'));
    rows.push(this.makeHorizontalRow('row2-horz'));
    rows.push(this.makeHorizontalRow('row3-horz'));
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'CollectionView Mixed Rows (H, G, H, G)' }),
        CollectionView({ id: 'collectionView' })
          .translation([0, 120])
          .dataSource(this.dataSource)
      ])
    ];
  }

  private makeHorizontalRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      // Use style preset from app.config.json → rows.regular
      settingsKey: 'rows.regularWithFunction',
      items,
      data: { label: `${id}-${this.nextDeterministicText()}` },
      // No per-row overrides here; rely on style config
    };
  }

  private makeGridRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(30);
    return {
      id,
      // Use style preset from app.config.json → rows.grid
      settingsKey: 'rows.grid',
      items,
      data: { label: id },
      // No per-row overrides; styling comes from rows.grid
    };
  }

  private makeItems(count: number): IItem[] {
    const items: IItem[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}`, title: `Item ${i}: ${this.nextDeterministicText()}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`, progress: i / count });
    }
    return items;
  }

  private nextDeterministicText(): string {
    const value = `sample-${this.deterministicTextIndex.toString().padStart(2, '0')}`;
    this.deterministicTextIndex++;
    return value;
  }
}
