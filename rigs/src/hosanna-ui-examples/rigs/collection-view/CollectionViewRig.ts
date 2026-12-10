// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewRigViewStruct, CollectionViewRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewRig-generated-struct';

export { CollectionViewRigViewStruct, CollectionViewRig }


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ICollectionViewDataSourceRow, IDataSourceChange } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewEvent, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

/**
 * CollectionViewRig - Comprehensive test rig for CollectionView component
 *
 * Goal: Test and demonstrate CollectionView functionality including dynamic data manipulation,
 * row/item operations, layout variations, and event handling.
 *
 * Examined Features:
 * - Data source management: appendRows, removeItemsFromRow, updateItem, changeDataSource
 * - Row operations: add rows at various indices, remove rows, hide/show rows
 * - Item operations: add/remove items within rows, update individual items
 * - Layout types: grid rows and horizontal scroll rows
 * - Event handling: item selection events, data source change callbacks
 * - Focus navigation: multi-level focus maps between button groups and collection view
 * - Content updates: dynamic content replacement via setContent
 *
 * Expected Behavior:
 * - CollectionView displays initial grid row and horizontal scroll rows with items
 * - All button operations should update the CollectionView in real-time without errors
 * - Row additions/removals should maintain proper focus and layout
 * - Item updates should reflect immediately in the rendered view
 * - Hide/show operations should toggle row visibility correctly
 * - Selection events should fire with correct row/item indices
 * - Focus navigation should work seamlessly between interactive elements
 * - Data source changes should trigger appropriate callbacks
 */
export interface CollectionViewRigState extends ViewState {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rows?: ICollectionViewDataSourceRow<any, any>[];
}

@view('CollectionViewRig')
export class CollectionViewRigView extends BaseExampleScreenView<CollectionViewRigState> {
  @state rows?: ICollectionViewDataSourceRow[] = undefined;
  @state dataSource = new CollectionViewDataSource([]);
  private rowIdCounter = 0;
  private numRows = 3;
  private numItemsPerRow = 1;
  private idCounter = 0;

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeGridRow(`grid`, 3));
    for (let i = 0; i < this.numRows; i++) {
      rows.push(this.createRow('horizontalScrollRow', `row${i}`, this.numItemsPerRow));
    }
    this.rows = rows;
    this.dataSource.appendRows(rows, undefined, true);
    this.dataSource.onDataSourceChanged(this.handleDataSourceChange);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          VGroup([
            Button({
              text: 'Row 0 + 1 item',
              width: 300
            }).onClick(() => {
              this.dataSource.appendItemsToRow(this.dataSource.getRow(0).id, this.addRowItems(1), true);
            }),
            Button({
              text: 'Row 0 - 1 item',
              width: 300
            }).onClick(() => {
              this.dataSource.removeItemsFromRow(this.dataSource.getRow(0).id, 0, 0, true);
            }),
            Button({
              text: 'Row 1 + 1 item',
              width: 300
            }).onClick(() => {
              this.dataSource.appendItemsToRow(this.dataSource.getRow(1).id, this.addRowItems(1), true);
            }),
            Button({
              text: 'Row 1 - 1 item',
              width: 300
            }).onClick(() => {
              this.dataSource.removeItemsFromRow(this.dataSource.getRow(1).id, 0, 0, true);
            }),
          ]),
          VGroup([
            Button({
              text: 'Hide/Show row 0',
            }).onClick(() => {
              this.dataSource.ChangeRowHidden(this.dataSource.getRow(0).id, this.dataSource.getRows()[0].isHidden ? false : true, true);
            }),
            Button({
              text: 'Hide/Show row 1',
            }).onClick(() => {
              this.dataSource.ChangeRowHidden(this.dataSource.getRow(1).id, this.dataSource.getRows()[1].isHidden ? false : true, true);
            }),
          ]),
          VGroup([
            Button({
              text: 'Add row'
            }).onClick(() => {
              this.rowIdCounter = this.dataSource.getRows().length - 1
              this.rowIdCounter++;
              this.dataSource.appendRows([
                this.createRow('horizontalScrollRow', `row-${this.rowIdCounter}`)
              ], undefined, true);
            }),
            Button({
              width: 300,
              text: '+ Row @ 1 '
            }).onClick(() => {
              this.dataSource.appendRows([
                this.createRow('horizontalScrollRow', `inserted new row`)
              ], 1, true)
            }),
            Button({
              width: 300,
              text: '+ Row @ 2 '
            }).onClick(() => {
              this.dataSource.appendRows([
                this.createRow('horizontalScrollRow', `inserted new row`)
              ], 2, true)
            }),
            Button({
              width: 300,
              text: 'Change data source'
            }).onClick(() => {
              this.changeDataSource();
            }),
          ])

        ])
          .id('hGroup')
          .itemSpacing(10)
          .nextFocusMap({
            down: 'hGroup2',
          })
          .isInitialFocus(),
        HGroup([
          Button({
            text: 'Remove first 3 items from row1',
            width: 500
          })
            .onClick(() => {
              this.dataSource.removeItemsFromRow(this.dataSource.getRow(1).id, 0, 2, true);
            }),
          Button({
            text: 'Remove items 4,5,6  from row0',
            width: 500
          })
            .onClick(() => {
              this.dataSource.removeItemsFromRow(this.dataSource.getRow(0).id, 4, 6, true);
            }),

          Button({
            text: 'Set content to data source',
            width: 500
          })
            .onClick(() => {
              this.setNewContent();
            }),

          Button({
            text: 'Insert 2 rows at index 1',
            width: 500
          })
            .onClick(() => {
              this.dataSource.appendRows([
                this.createRow('horizontalScrollRow', `inserted new row`),
                this.createRow('horizontalScrollRow', `inserted second new row`)
              ], 1, true);
            })
        ])
          .id('hGroup2')
          .translation([100, 200])
          .itemSpacing(10)
          .nextFocusMap({
            up: 'hGroup',
            down: 'hGroup3',
          }),
        HGroup([
          Button({
            text: 'Add row to index0',
            width: 300
          }).onClick(() => {
            this.dataSource.appendRows([
              this.createRow('horizontalScrollRow', `Inserted row at index0`)
            ], 0, true);
          }),
          Button({
            text: 'Update item 0 in row0',
            width: 500
          }).onClick(() => {
            const item = {
              id: 'itemnew',
              title: 'Updated Item 0 on row0',
              imageUrl: 'https://placebear.com/200/300',
            }
            this.dataSource.updateItem(this.dataSource.getRow(0).id, 0, item, true);
          }),
          Button({
            text: 'Update item 2 in row3',
            width: 500
          }).onClick(() => {
            const item = {
              id: 'itemnew',
              title: 'Updated Item 2 on row 3',
              imageUrl: 'https://placebear.com/200/300',
            }
            this.dataSource.updateItem('row3', 2, item, true);
          }),
        ])
          .id('hGroup3')
          .nextFocusMap({
            up: 'hGroup2',
            down: 'collectionView',
          })
          .translation([100, 300]),
        CollectionView({ id: 'collectionView' })
          .translation([0, 400])
          .dataSource(this.dataSource)
          .nextFocusMap({
            up: 'hGroup3',
          })
          .onItemSelected((event: CollectionViewEvent) => {
            console.info(`Selected row ${event.rowIndex} item ${event.itemIndex}`);
            const item = event.view.getFocusedDataSourceItem();
            // hs:disable-next-line HS-1073
            console.info('selected item ', item?.id)
          })
          .scale([0.3, 0.3])
      ])
    ];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private createRow(rowType: string, id: string, numItems = 1): ICollectionViewDataSourceRow<any, any> {
    const url = Math.random() < 0.5 ? 'pkg:/assets/images/rigs/paris.jpg' : 'pkg:/assets/images/rigs/london.jpg'

    const items = [];
    for (let i = 0; i < numItems; i++) {
      this.idCounter++;
      items.push({
        id: `item${this.idCounter}`,
        title: `Item ${this.idCounter} `,
        imageUrl: url,
      });
    }
    return {
      id: id || `row-${this.rowIdCounter}`,
      settingsKey: 'rows.regular',
      // settingsKey: 'rows.list',
      // settingsKey: 'rows.grid',
      data: {
        label: id,
      },
      items: items

    };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private addRowItems(numItems: number): any[] {
    const items = [];
    for (let i = 0; i < numItems; i++) {
      this.idCounter++;
      const index = this.idCounter;
      items.push({
        id: `item${index}`,
        title: `Item ${index} `,
        imageUrl: `https://via.assets.so/movie.png?id=${index}&q=95&w=360&h=360`,
      });
    }
    return items;
  }

  private handleDataSourceChange = (changes: IDataSourceChange[]) => {
    console.info('Data source changes:', changes);
    // this.applyCollectionViewUpdates();
  };

  private changeDataSource() {
    // const collectionView = this.getSubView<CollectionViewView>('collectionView');
    this.dataSource = this.makeNewDataSource();
    // if (collectionView) {
    //   collectionView.dataSource = this.makeNewDataSource();
    // }
  }

  private makeNewDataSource(): CollectionViewDataSource {
    const newDataSource = new CollectionViewDataSource([]);
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < 5; i++) {
      this.rowIdCounter++;
      rows.push(this.createRow('horizontalScrollRow', `new-datasource-row${this.rowIdCounter}`));
    }
    newDataSource.appendRows(rows, undefined, true);
    return newDataSource;
  }

  private setNewContent() {
    const collectionView = this.getSubView<CollectionViewView>('collectionView');
    if (collectionView) {
      collectionView.setContent(this.getNewContent())
    }
  }

  private getNewContent(): ICollectionViewDataSourceRow[] {
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < 20; i++) {
      this.rowIdCounter++;
      rows.push(this.createRow('horizontalScrollRow', `new-content-row${this.rowIdCounter}`));
    }
    return rows;
  }

  private makeGridRow(id: string, itemCount: number = 12): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(itemCount);
    return {
      id,
      settingsKey: 'rows.grid',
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