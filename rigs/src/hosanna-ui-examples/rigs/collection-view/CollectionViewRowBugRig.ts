/* eslint-disable @typescript-eslint/no-explicit-any */
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewRowBugRigViewStruct, CollectionViewRowBugRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRowBugRig-generated-struct';

export { CollectionViewRowBugRigViewStruct, CollectionViewRowBugRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { NextViewFocus, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ICollectionViewDataSourceRow, IDataSourceChange } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewEvent, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * CollectionViewRowBugRig - Test rig for reproducing and testing CollectionView row bugs
 *
 * Goal: Isolate and test edge cases, bug scenarios, and problematic behaviors in CollectionView
 * row handling, particularly around sticky rows, dynamic row manipulation, and focus management.
 *
 * Examined Features:
 * - Sticky row insertion and removal at specific indices
 * - Dynamic row addition/removal via intervals
 * - Large dataset handling (100 rows)
 * - Focus management during row changes
 * - Data source change callbacks
 * - Row visibility and state transitions
 * - Edge cases in row manipulation operations
 *
 * Expected Behavior:
 * - Sticky rows should maintain position when inserted/removed
 * - Focus should be preserved correctly during row changes
 * - Row operations should not cause rendering errors or crashes
 * - Data source changes should trigger callbacks appropriately
 * - Large numbers of rows should render efficiently
 * - Row state should remain consistent during dynamic updates
 */
@view('CollectionViewRowBugRig')
export class CollectionViewRowBugRigView extends BaseExampleScreenView<ViewState> {
  @state private stickyRowPresent = true;
  private dataSource = new CollectionViewDataSource([]);
  private numRows = 100;
  private stickyRowId = 'sticky-continue-watching';
  private itemInterval?: ReturnType<typeof setInterval>;
  private removalDelay?: ReturnType<typeof setTimeout>;
  private toggleTimer?: ReturnType<typeof setTimeout>;
  private emptyRowTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    super();
    this.resetRows();
    this.dataSource.onDataSourceChanged(this.handleDataSourceChange);
  }

  private resetRows() {
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < this.numRows; i++) {
      rows.push(this.createRow('horizontalScrollRow', `row${i}`, 10));
    }
    if (this.stickyRowPresent) {
      rows.splice(2, 0, this.createStickyRow()); // Insert sticky row at index 2
    }
    this.dataSource.clear();
    this.dataSource.appendRows(rows, undefined, true);
  }

  private createRow(rowType: string, id: string, numItems = 1): ICollectionViewDataSourceRow<any, any> {
    const url = Math.random() < 0.5 ? 'pkg:/assets/images/rigs/paris.jpg' : "pkg:/assets/images/rigs/london.jpg"
    const items = [];
    for (let i = 0; i < numItems; i++) {
      items.push({
        id: `item${i}`,
        title: `Item ${i}`,
        imageUrl: url,
      });
    }
    return {
      id: id,
      settingsKey: 'rows.regular',
      data: { label: id },
      items: items
    };
  }

  private createStickyRow(): ICollectionViewDataSourceRow<any, any> {
    return {
      id: this.stickyRowId,
      settingsKey: 'rows.regular',
      data: { label: 'Continue Watching (Sticky Row)' },
      items: [
        { id: 'sticky1', title: 'Sticky 1', imageUrl: 'pkg:/assets/images/rigs/paris.jpg' },
        { id: 'sticky2', title: 'Sticky 2', imageUrl: 'pkg:/assets/images/rigs/london.jpg' },
      ]
    };
  }

  private handleDataSourceChange = (changes: IDataSourceChange[]) => {
    console.info('Data source changes:', changes);
  };

  override onUnmount(): void {
    this.stopItemChanges();
    if (this.toggleTimer !== undefined) clearTimeout(this.toggleTimer);
    if (this.emptyRowTimer !== undefined) clearTimeout(this.emptyRowTimer);
    this.toggleTimer = undefined;
    this.emptyRowTimer = undefined;
    super.onUnmount();
  }

  private stopItemChanges(): void {
    if (this.itemInterval !== undefined) clearInterval(this.itemInterval);
    if (this.removalDelay !== undefined) clearTimeout(this.removalDelay);
    this.itemInterval = undefined;
    this.removalDelay = undefined;
  }

  private startAppendRemoveProcessForStickyRow() {
    this.stopItemChanges();
    const countInfo = {
      appendCount: 0
    }
    this.itemInterval = setInterval(() => {
      const row = this.dataSource.getRowById(this.stickyRowId);
      if (row && countInfo.appendCount < 7) {
        const newItem = {
          id: `stickyItem${row.items.length}`,
          title: `Sticky Appended ${row.items.length}`,
          imageUrl: 'pkg:/assets/images/rigs/paris.jpg',
        };
        this.dataSource.appendItemsToRow(this.stickyRowId, [newItem], true);
        countInfo.appendCount++;
      } else {
        this.stopItemChanges();
        this.removalDelay = setTimeout(() => {
          this.removalDelay = undefined;
          this.startRemoveProcessForStickyRow();
        }, 3000);
      }
    }, 3000);
  }

  private startRemoveProcessForStickyRow() {
    this.itemInterval = setInterval(() => {
      const row = this.dataSource.getRowById(this.stickyRowId);
      const count = row?.items.length ?? 0;
      if (count > 0) this.dataSource.removeItemsFromRow(this.stickyRowId, count - 1, count - 1, true);
      if (count <= 1) this.stopItemChanges();
    }, 3000);
  }

  private rapidToggleStickyRow(times = 10, delay = 300): void {
    if (this.toggleTimer !== undefined) {
      clearTimeout(this.toggleTimer);
      this.toggleTimer = undefined;
    }
    this.stickyRowPresent = !this.stickyRowPresent;
    this.resetRows();
    if (times > 1) {
      this.toggleTimer = setTimeout(() => {
        this.toggleTimer = undefined;
        this.rapidToggleStickyRow(times - 1, delay);
      }, delay);
    }
  }

  private moveStickyRowToIndex(newIndex: number) {
    this.dataSource.moveRowToIndex(this.stickyRowId, newIndex, true);
  }

  private hideShowStickyRow() {
    const row = this.dataSource.getRowById(this.stickyRowId);
    if (row) {
      // Toggle visibility
      const isVisible = row['isHidden'] !== false;
      this.dataSource.ChangeRowHidden(this.stickyRowId, !isVisible, true);
    }
  }

  private updateStickyRowItems() {
    const row = this.dataSource.getRowById(this.stickyRowId);
    if (row) {
      const newItems = [
        { id: 'sticky1', title: 'Updated Sticky 1', imageUrl: 'pkg:/assets/images/rigs/paris.jpg' },
        { id: 'sticky2', title: 'Updated Sticky 2', imageUrl: 'pkg:/assets/images/rigs/london.jpg' },
        { id: 'sticky3', title: 'Updated Sticky 3', imageUrl: 'pkg:/assets/images/rigs/paris.jpg' },
      ];
      row.items = newItems;
      this.dataSource.applyUpdates();
    }
  }

  private removeAllItemsFromStickyRow() {
    // this.dataSource.removeRow(this.stickyRowId, true); // JUST THIS WORKS FINE

    const row = this.dataSource.getRowById(this.stickyRowId); // REPRODUCES THE BUG
    if (row && row.items.length > 0) {
      this.dataSource.removeItemsFromRow(this.stickyRowId, 0, row.items.length - 1, true);
      console.info('[StickyRowRig] Removed all items from sticky row, but not the row itself.');
      if (this.emptyRowTimer !== undefined) clearTimeout(this.emptyRowTimer);
      this.emptyRowTimer = setTimeout(() => {
        this.emptyRowTimer = undefined;
        const updatedRow = this.dataSource.getRowById(this.stickyRowId);
        if (updatedRow && updatedRow.items.length === 0) {
          this.dataSource.removeRow(this.stickyRowId, true);
          this.stickyRowPresent = false;
          console.info('[StickyRowRig] Sticky row was empty and has now been removed.');
        }
        this.logStickyRowState();
      }, 0);
    }
  }

  private removeStickyRowOffScreen() {
    // NOTE: No public scroll/animate-to-row method is available. This just removes the row and logs state.
    this.dataSource.removeRow(this.stickyRowId, true);
    console.info('[StickyRowRig] Removed sticky row (simulate off-screen, no public scroll API).');
    this.logStickyRowState();
  }

  private logStickyRowState() {
    const row = this.dataSource.getRowById(this.stickyRowId);
    const allRows: string[] = [];
    const dataSourceRows: ICollectionViewDataSourceRow[] = this.dataSource.getRows();
    for (const dataSourceRow of dataSourceRows) {
      allRows.push(dataSourceRow.id);
    }
    console.info('[StickyRowRig] Sticky row present in data source:', !!row, 'Row:', row);
    console.info('[StickyRowRig] All row IDs in data source:', allRows);
    // Try to log UI state if possible
    const collectionView = this.getSubView<CollectionViewView>('collectionViewSticky');
    if (collectionView) {
      const uiRows: string[] = [];
      const renderedRows = collectionView.getRows() as { content: { id: string } }[];
      for (const renderedRow of renderedRows) {
        uiRows.push(renderedRow.content.id);
      }
      console.info('[StickyRowRig] All row IDs in UI:', uiRows);
    }
  }

  private runAutomatedStickyRowTest() {
    // const delay = (ms: number) => new Promise(res => setTimeout(res, ms));
    console.info('[StickyRowRig] === Automated Sticky Row Test START ===');

    console.info('StickyRowRig 1. Remove all items from sticky row');
    this.removeAllItemsFromStickyRow();
    // await delay(1000);

    console.info('StickyRowRig 2. Remove sticky row off-screen');
    this.removeStickyRowOffScreen();
    // await delay(1000);

    console.info('StickyRowRig 3. Rapidly add/remove sticky row');
    for (let i = 0; i < 5; i++) {
      this.stickyRowPresent = !this.stickyRowPresent;
      this.resetRows();
      this.logStickyRowState();
      // await delay(300);
    }
    console.info('StickyRowRig 4. Ensure sticky row is present for next steps');
    this.stickyRowPresent = true;
    this.resetRows();
    this.logStickyRowState();
    // await delay(1000);

    console.info(' StickyRowRig 5. Hide/show sticky row');
    this.hideShowStickyRow();
    // await delay(500);
    this.hideShowStickyRow();
    // await delay(1000);

    console.info('StickyRowRig 6. Move sticky row to index 0, then remove');
    this.moveStickyRowToIndex(0);
    this.logStickyRowState();
    // await delay(1000);
    this.dataSource.removeRow(this.stickyRowId, true);
    this.stickyRowPresent = false;
    this.logStickyRowState();
    // await delay(1000);

    console.info('[StickyRowRig] === Automated Sticky Row Test END ===');
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      HGroup([
        // Button({
        //   text: 'Hide/Show Sticky Row',
        //   width: 500
        // }).onClick(() => {
        //   this.hideShowStickyRow();
        //   this.logStickyRowState();
        // }),
        // Button({
        //   text: 'Update Sticky Row Items',
        //   width: 500
        // }).onClick(() => {
        //   this.updateStickyRowItems();
        //   this.logStickyRowState();
        // }),
        // Button({
        //   text: 'Remove All Items (not row)',
        //   width: 500
        // }).onClick(() => {
        //   this.removeAllItemsFromStickyRow();
        // }),
        Button({
          text: 'Run Automated Sticky Row Test',
          width: 500
        }).onClick(() => {
          this.runAutomatedStickyRowTest();
        }),
        Button({
          text: 'Remove Sticky Row Off-Screen',
          width: 500
        }).onClick(() => {
          this.removeStickyRowOffScreen();
        }),
        Button({
          text: 'Log Sticky Row State',
          width: 500
        }).onClick(() => {
          this.logStickyRowState();
        }),
      ])
        .id('hGroup')
        .isInitialFocus(true)
        .nextFocusMap({
          down: 'hGroup2'
        }),
      HGroup([
        Button({
          text: this.stickyRowPresent ? 'Remove Sticky Row' : 'Add Sticky Row',
          width: 300
        }).onClick(() => {
          this.stickyRowPresent = !this.stickyRowPresent;
          this.resetRows();
          this.logStickyRowState();
        }),
        Button({
          text: 'Force Remove Sticky Row',
          width: 300
        }).onClick(() => {
          this.dataSource.removeRow(this.stickyRowId, true);
          this.stickyRowPresent = false;
          this.logStickyRowState();
        }),
        Button({
          text: 'Force Add Sticky Row',
          width: 300
        }).onClick(() => {
          if (!this.dataSource.getRowById(this.stickyRowId)) {
            this.dataSource.appendRows([this.createStickyRow()], 2, true);
            this.stickyRowPresent = true;
            this.logStickyRowState();
          }
        }),
        Button({
          text: 'Reset All Rows',
          width: 300
        }).onClick(() => {
          this.stickyRowPresent = true;
          this.resetRows();
          this.logStickyRowState();
        }),
        Button({
          text: 'Append/Remove Items (20s)',
          width: 300
        }).onClick(() => {
          this.startAppendRemoveProcessForStickyRow();
        }),
        Button({
          text: 'Rapid Toggle Sticky Row',
          width: 300
        }).onClick(() => {
          this.rapidToggleStickyRow();
          this.logStickyRowState();
        }),
        Button({
          text: 'Move Sticky Row to Index 0',
          width: 300
        }).onClick(() => {
          this.moveStickyRowToIndex(0);
          this.logStickyRowState();
        }),
      ])
        .id('hGroup2')
        .itemSpacing(20)
        .translation([100, 100])
        .nextFocusMap({
          up: 'hGroup',
          down: 'collectionViewSticky'
        }),

      CollectionView({
        id: 'collectionViewSticky',
        scrollSpeed: 0.75,
        fastScrollSpeed: 1,
        fastestScrollSpeed: 3

      })
        .translation([0, 200])
        .nextFocusMap({
          up: 'hGroup2',
          down: NextViewFocus.Maintain
        })
        .dataSource(this.dataSource)
        .onItemSelected((event: CollectionViewEvent) => {
          console.info(`Selected row ${event.rowIndex} item ${event.itemIndex}`);
          const item = event.view.getFocusedDataSourceItem();
          // hs:disable-next-line HS-1073
          console.info('selected item ', item?.id)

        }),
    ];
  }
}
