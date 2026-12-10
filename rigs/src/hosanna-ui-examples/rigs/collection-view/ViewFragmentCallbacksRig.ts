// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewFragmentCallbacksRigViewStruct, ViewFragmentCallbacksRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ViewFragmentCallbacksRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ViewFragmentCallbacksRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/ViewFragmentCallbacksRig-generated-struct';
export { ViewFragmentCallbacksRigViewStruct, ViewFragmentCallbacksRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';

/**
 * ViewFragmentCallbacksRig - Test rig for ViewFragment callback functionality
 *
 * Goal: Demonstrate and test ViewFragment callbacks in CollectionView cells,
 * including lifecycle callbacks and event handling through the ViewFragmentProvider.
 *
 * Examined Features:
 * - ViewFragmentProvider integration with CollectionView
 * - Callback-based ViewFragment configuration (rows.regularWithCallbacks)
 * - Cell lifecycle callbacks (onMount, onUnmount, onApplyViewStatus, onDataChange)
 * - Dynamic data binding with callbacks
 * - ViewFragment callback execution and timing
 *
 * Callbacks Configured (cells.regularWithCallbacks):
 * - **logMountEvent** (onMount): Logs to console when a cell fragment is mounted/created
 *   - Expected result: Console messages showing fragment IDs and data when cells first appear
 * - **logUnmountEvent** (onUnmount): Logs to console when a cell fragment is unmounted/destroyed
 *   - Expected result: Console messages when cells are removed/recycled during scrolling
 * - **logApplyViewStatusEvent** (onApplyViewStatus): Logs when view status changes (normal/focused/selected)
 *   - Expected result: Console messages showing status transitions as focus moves between cells
 * - **adjustFragmentLayout** (onDataChange): Dynamically adjusts label background width based on text content
 *   - Expected result: Label background rectangles resize to fit text width (width = text width + 40px)
 * - **logDataChangeEvent** (onDataChange): Logs when cell data changes
 *   - Expected result: Console messages when cell data is updated
 *
 * Expected Behavior:
 * - ViewFragment callbacks should fire at appropriate lifecycle stages
 * - Console should show mount/unmount events as cells scroll into/out of view
 * - Status change callbacks should fire when cells gain/lose focus
 * - Label backgrounds should automatically resize to fit text content
 * - Callbacks should receive correct parameters (row data, item data, status)
 * - Cell updates should trigger data change callbacks
 * - Callbacks should not cause performance issues
 * - ViewFragmentProvider should manage callback execution correctly
 *
 * Visual/Console Observations:
 * - Watch console for mount/unmount logs as you scroll through rows
 * - Observe label background rectangles adjusting width based on text length
 * - Notice status change logs when navigating focus between cells
 * - Verify callbacks fire in correct order (mount → dataChange → applyViewStatus)
 */
@view('ViewFragmentCallbacksRig')
export class ViewFragmentCallbacksRigView extends BaseExampleScreenView<ViewFragmentCallbacksRigState> {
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
      settingsKey: 'rows.regularWithCallbacks',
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

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}`, title: `Item ${i}: ${this.nextDeterministicText()}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }

  private nextDeterministicText(): string {
    const value = `sample-${this.deterministicTextIndex.toString().padStart(2, '0')}`;
    this.deterministicTextIndex++;
    return value;
  }
}
