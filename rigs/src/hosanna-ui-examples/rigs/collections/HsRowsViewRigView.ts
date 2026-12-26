// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HsRowsViewRigViewViewStruct, HsRowsViewRigView } from '@hs-generated/hosanna-ui-examples/rigs/collections/HsRowsViewRigView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HsRowsViewRigViewState } from '@hs-generated/hosanna-ui-examples/rigs/collections/HsRowsViewRigView-generated-struct';
export { HsRowsViewRigViewViewStruct, HsRowsViewRigView };


import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Repeater, RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

type RigRow = ICollectionViewDataSourceRow<{ title: string }>;

/**
 * HsRowsViewRigView - Test rig for nested Repeater components with horizontal rows
 *
 * Goal: Demonstrate and test nested scrolling layouts with outer vertical scroll
 * and inner horizontal scroll rows, including dynamic item removal and visibility toggling.
 *
 * Examined Features:
 * - Nested Repeater components (outer vertical, inner horizontal)
 * - Row and item visibility toggling (hideRowOne/Two/Three, hideItemOne/Two/Three)
 * - Dynamic item removal via key events (OK key on items)
 * - ScrollView integration with floating horizontal alignment
 * - ScrollView animation to position callbacks
 * - Focus management across nested scrollable areas
 * - Custom data binding for row and item tracking
 *
 * Expected Behavior:
 * - Outer Repeater should display rows vertically with spacing
 * - Inner Repeater should display items horizontally within each row
 * - Rows should be hideable/showable dynamically
 * - Items should be removable via OK key press
 * - ScrollView should handle nested scrolling correctly
 * - Focus should navigate correctly through rows and items
 * - Scroll animations should work smoothly
 */
@view('HsRowsViewRigView')
export class HsRowsViewRigViewView extends BaseExampleScreenView<HsRowsViewRigViewState> {

  @state updateCount = 0;
  @state initialStartIndex = 0; // what we want to see at the start of the screen
  @state initialEndIndex = 2; // what we want to see at the end of the screen
  @state currentStartIndex = this.initialStartIndex - 1;
  @state currentEndIndex = this.initialEndIndex + 1;

  @state hideRowOne: boolean = false;
  @state hideRowTwo: boolean = false;
  @state hideRowThree: boolean = false;

  @state hideItemOne: boolean = false;
  @state hideItemTwo: boolean = false;
  @state hideItemThree: boolean = false;


  private rowIndexes: JsonData[] = [];
  private rows = this.createRows();
  private rowTitleHeight = 30;
  private rowSpacing = 60;
  private rowHeight = 450;
  private itemWidth = 390;


  private numRows = 2;
  private numCols = 3;
  private focusedRowIndex = 0;
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Button({
          text: 'Update',
        })
          .isInitialFocus(),

        Group([
          ScrollView([
            Repeater({
              id: 'outerRepeater',
              items: this.rows.filter((item, index) => ((index !== 1 || !this.hideRowOne) && (index !== 2 || !this.hideRowTwo) && (index !== 3 || !this.hideRowThree))),
              visibleSizeInDirection: 900,
              itemSpacing: 21,
              direction: Direction.Vertical,
              constantViewSize: [1920, this.rowHeight],
              getView: (row: Partial<RigRow>, rowIndex: number) => {
                return VGroup([
                  Label({
                    text: row?.data?.title,
                    height: this.rowTitleHeight,
                  }),

                  Group([
                    ScrollView([
                      Repeater({
                        id: `innerRepeater-${row?.index}`,
                        items: row?.items,
                        visibleSizeInDirection: 1800,
                        itemSpacing: 9,
                        direction: Direction.Horizontal,
                        constantViewSize: [this.itemWidth, this.rowHeight],
                        getView: (item: JsonData, itemIndex: number) => {
                          if (itemIndex === 0 && item) {
                            return Image({
                              id: `item-${item.id}`,
                              imageUri: item.imageUri,
                              width: 360,
                              height: 360,
                              // opacity: 0.5,
                              styleKey: 'focusableImage',
                              canReceiveFocus: true,
                              customData: { item: item, rowIndex: rowIndex, itemIndex: itemIndex }
                            })
                              .isInitialFocus()
                          } else {
                            return Image({
                              id: `item-${item.id}`,
                              imageUri: item.imageUri,
                              width: 360,
                              height: 360,
                              // opacity: 0.5,
                              styleKey: 'focusableImage',
                              canReceiveFocus: true,
                              customData: { item: item, rowIndex: rowIndex, itemIndex: itemIndex }
                            })
                              .onInputEvent((event) => {
                                if (event.key === Key.Ok) {
                                  const data = event.view.getCustomData<JsonData>();
                                  const rowItems: JsonData[] = this.rows[data.rowIndex as number].items;
                                  rowItems.splice(data.itemIndex, 1);
                                  this.updateCount++;
                                }
                              })
                          }
                        }
                      })
                    ])
                      .id(`innerScrollView-${row.index}`)
                      .viewportWidth(1800)
                      .horizontalAlignment(ScrollHorizontalAlignment.Floating)
                      .verticalAlignment(ScrollVerticalAlignment.None)
                      .onAnimateToPosition((translation, duration) => this.onInnerScrollViewAnimateToPosition(`innerRepeater-${row.index}`, translation, duration))
                  ])
                ])
                  .id(`${row.id}`)
                  .customData({ itemIndex: rowIndex })
              }
            })
          ])
            .id('outerScrollView')
            .verticalAlignment(ScrollVerticalAlignment.Top)
            .horizontalAlignment(ScrollHorizontalAlignment.None)
            .onAnimateToPosition(this.onOuterScrollViewAnimateToPosition.bind(this)),

          // Rectangle({
          //   color: '#ff0000',
          //   width: 1800,
          //   height: 900,
          //   opacity: 0.2,
          // })
        ])
          .translation([60, 160])
      ])
    ];
  }

  private onOuterScrollViewAnimateToPosition(translation: [number, number], duration: number) {
    const outerRepeater = this.getSubView<RepeaterView>('outerRepeater');
    outerRepeater?.updateLayout(translation);
  }

  private onInnerScrollViewAnimateToPosition(repeaterId: string, translation: [number, number], duration: number) {
    const repeater = this.getSubView<RepeaterView>(repeaterId, true);
    repeater?.updateLayout(translation);
  }


  /*******************************************************************
   * Data
   *******************************************************************/

  private createRows() {
    const rows: RigRow[] = [];
    const numPerRow = 300;
    for (let i = 0; i < 100; i++) {
      this.rowIndexes.push({ startIndex: 0, endIndex: 5 });
      rows.push({
        data: { title: `ROW ${i}` },
        index: i,
        items: this.createItems(i * numPerRow, numPerRow),
        id: `row-${i}`,
      });
    }
    return rows;
  }

  private createItems(startIndex: number, numItems: number) {
    const items = [];
    let itemIndex = 0;
    for (let i = startIndex; i < startIndex + numItems; i++) {
      itemIndex++;
      items.push({
        id: `${i}`,
        title: `Item ${i}`,
        index: itemIndex,
        imageUri: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`
      });
    }
    return items;
  }
}
