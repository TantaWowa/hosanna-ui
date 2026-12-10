// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { GridRepeaterRigViewStruct, GridRepeaterRig } from '@hs-generated/hosanna-ui-examples/rigs/repeater/GridRepeaterRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { GridRepeaterRigState } from '@hs-generated/hosanna-ui-examples/rigs/repeater/GridRepeaterRig-generated-struct';
export { GridRepeaterRigViewStruct, GridRepeaterRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, FocusChildChangeEvent, IHosannaView } from '@hs-src/hosanna-ui/views/lib/view-api';

import { getRowItems, ISimpleItem } from './example-repeater-utils';
import { GridRepeater, IRepeaterDebugInfo } from '@hs-src/hosanna-ui/views/groups/GridRepeater';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { GridRepeaterView } from '@hs-src/hosanna-ui/views/groups/GridRepeater';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

@view('GridRepeaterRig')
export class GridRepeaterRigView extends BaseExampleScreenView<GridRepeaterRigState> {

  @state items?: ISimpleItem[] = getRowItems(100);
  @state showBuffers: boolean = true;
  @state repeaterDebugInfo?: IRepeaterDebugInfo;
  @state columnsCount: number = 3;
  @state direction: Direction = Direction.Vertical;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Label({
          text: 'GridRepeater Example',
          height: 50
        }).styleKey('titleLabel'),

        HGroup([

          Button({
            text: `Buffers: ${this.showBuffers ? 'ON' : 'OFF'}`,
            onClick: () => {
              this.showBuffers = !this.showBuffers;
            }
          }).isInitialFocus(),
          Button({
            text: `Cols(1,3,5)`,
            onClick: () => {
              this.changeColumnsCount();
            }
          }),
        ]).translation([0, 50]),

        Spacer({ height: 40 }),

        VGroup([
          Label({
            text: 'GridRepeater in Group',
            height: 50
          }).styleKey('titleLabel'),

          Spacer({ height: 50 }),

          Group([
            GridRepeater({
              id: 'gridRepeater',
              items: this.items || [],
              itemSpacing: 20,
              visibleSizeInDirection: 400,
              minNumberItemsBefore: 2,
              minNumberItemsAfter: 2,
              constantViewSize: [100, 50],
              columnsCount: this.columnsCount,
              showBuffers: this.showBuffers,
            }).getView((item: JsonData, index: number) =>
              Group([
                Rectangle({
                  color: '#00ff00',
                  width: 100,
                  height: 50
                }),
                Image({
                  imageUri: (item as ISimpleItem).imageUrl,
                  width: 100,
                  height: 50
                }),

                Label({
                  text: `${index}`,
                  width: 100,
                  height: 50
                })
              ]).styleKey('focusableRectangle')
                // hs:disable-next-line HS-1073
                .id(`cell-${(item as ISimpleItem).id}`)
                .canReceiveFocus(true)
                .customData(item)
            )
          ])

            .onFocusedChildChange((event: FocusChildChangeEvent) => {
              this.setRepeaterPositionToView(event.focusTarget, 'gridRepeater');
            })
            .scale([0.4, 0.4])
            .nextFocusMap({
              right: 'gridRepeaterScrollView',
            }),
        ])
          .translation([50, 150]),

        VGroup([
          Label({
            text: 'GridRepeater in ScrollView',
            height: 50
          }).styleKey('titleLabel'),

          ScrollView([
            GridRepeater({
              id: 'gridRepeaterScrollView',
              items: this.items || [],
              itemSpacing: 20,
              visibleSizeInDirection: 400,
              minNumberItemsBefore: 2,
              minNumberItemsAfter: 2,
              constantViewSize: [100, 50],
              columnsCount: this.columnsCount,
              showBuffers: this.showBuffers,
            }).getView((item: JsonData, index: number) =>
              Group([
                Rectangle({
                  color: '#00ff00',
                  width: 100,
                  height: 50
                }),
                Image({
                  imageUri: (item as ISimpleItem).imageUrl,
                  width: 100,
                  height: 50
                }),

                Label({
                  text: `${index}`,
                  width: 100,
                  height: 50
                })
              ]).styleKey('focusableRectangle')
                // hs:disable-next-line HS-1073
                .id(`cell-${(item as ISimpleItem).id}`)
                .canReceiveFocus(true)
                .customData(item)
            ).onFocusedChildChange((event: FocusChildChangeEvent) => {
              this.setRepeaterPositionToView(event.focusTarget, 'gridRepeaterScrollView');
            }).nextFocusMap({
              right: 'gridRepeater',
            })
          ]).horizontalAlignment(ScrollHorizontalAlignment.None)
            .verticalAlignment(ScrollVerticalAlignment.Top)
            .animationDuration(100)
            .viewportWidth(1700)
            .canReceiveFocus(true)
            .viewportHeight(500)
            .id(`ScrollView1`),

        ]).translation([500, 150]),

        Spacer({ height: 20 }),

        Label({
          text: this.repeaterDebugInfo ? `Repeater Debug Info: ${prettyPrintRepeaterInfo(this.repeaterDebugInfo)}` : 'No Debug Info',
          maxLines: 10,
          width: 1800,
          wrap: true
        }).translation([1000, 200]),
      ])
    ];
  }

  changeColumnsCount() {
    this.columnsCount = this.columnsCount === 1 ? 3 : this.columnsCount === 3 ? 5 : 1;
  }

  setRepeaterPositionToView(view: IHosannaView<ViewState>, id: string) {
    const grid = this.getSubView<GridRepeaterView>(id, true)

    if (!grid) return;

    const item = view.getCustomData<ISimpleItem>();
    if (!item || !this.items?.length) return;

    // hs:disable-next-line HS-1073
    const index = this.items.findIndex(itemCurrent => itemCurrent.id === item.id);
    if (index < 0) return;

    const columnsCount = Math.max(1, grid.columnsCount ?? 1);
    const rowIndex = Math.floor(index / columnsCount);
    const rowHeight = grid?.constantViewSize?.[1] ?? 0;
    const spacing = grid?.itemSpacing ?? 0;
    const padding = grid?.padding ?? 0;
    const deltaY = padding + rowIndex * (rowHeight + spacing);

    grid.updateLayout([10, deltaY]);
    this.repeaterDebugInfo = grid.getDebugInfo();
  }
}

function prettyPrintRepeaterInfo(repeaterDebugInfo: IRepeaterDebugInfo): string {
  let formattedInfo = '';
  for (const key in repeaterDebugInfo) {

    formattedInfo += `${key}: ${JSON.stringify((repeaterDebugInfo as JsonData)[key])}\n`;
  }
  return formattedInfo;
}
