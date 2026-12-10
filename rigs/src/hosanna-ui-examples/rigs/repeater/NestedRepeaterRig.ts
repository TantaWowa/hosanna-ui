// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NestedRepeaterRigViewStruct, NestedRepeaterRig } from '@hs-generated/hosanna-ui-examples/rigs/repeater/NestedRepeaterRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { NestedRepeaterRigState } from '@hs-generated/hosanna-ui-examples/rigs/repeater/NestedRepeaterRig-generated-struct';
export { NestedRepeaterRigViewStruct, NestedRepeaterRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, FocusChildChangeEvent } from '@hs-src/hosanna-ui/views/lib/view-api';

import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { IRepeaterDebugInfo, RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { Repeater } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { IChannelCateogry, IChannelItem, IEPG, createEPG } from './example-repeater-utils';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';

@view('NestedRepeaterRig')
export class NestedRepeaterRigView extends BaseExampleScreenView<NestedRepeaterRigState> {


  @state epg?: IEPG = createEPG();

  @state repeaterDebugInfo?: IRepeaterDebugInfo;
  @state showBuffers: boolean = true;
  @state horizontalAlignment: ScrollHorizontalAlignment = ScrollHorizontalAlignment.Floating;
  @state direction: Direction = Direction.Horizontal;
  @state activeCategoryIndex: number = 0;
  @state verticalAlignment = ScrollVerticalAlignment.Floating;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([

        Label({
          text: 'EPG',
          height: 50
        }).translation([255, 100]),

        this.getEPGInfoView(this.epg).translation([255, 200]),
        this.getSelectedCategoryView(this.epg?.categories?.[this.activeCategoryIndex])
          .translation([255, 600]),
        Label({
          text: this.repeaterDebugInfo ? `Repeater Debug Info: ${prettyPrintRepeaterInfo(this.repeaterDebugInfo)}` : 'No Debug Info',
          maxLines: 10,
          width: 1800,
          wrap: true
        }).translation([1000, 200]),


      ]),

    ];
  }


  getEPGInfoView(epg: IEPG | undefined): ViewStruct<ViewState> {
    return VGroup([
      Label({
        text: epg?.title || 'EPG Title',
      }),
      Label({
        text: epg?.description || 'EPG Description',
      }),
      HGroup([
        Button({
          text: 'Category 1',
          onClick: () => {
            this.activeCategoryIndex = 0;
          }
        }).isInitialFocus(),

        Button({
          text: 'Category 2',
          onClick: () => {
            this.activeCategoryIndex = 0;
          }
        }).isInitialFocus(),
      ]).itemSpacing(20)

    ]).itemSpacing(50)
      .id('epgInfoView')
  }


  getSelectedCategoryView(category?: IChannelCateogry): ViewStruct<ViewState> {
    if (!category) {
      return Group([
        Label({
          text: 'No category selected',
        })
      ]).id('noCategorySelected');
    }

    return Group([
      Label({
        text: category.title || 'Category Title',
      }),
      ScrollView([
        Repeater({
          id: `channelRepeater-${category.id}`,
          items: category.channels || [],
          direction: Direction.Vertical,
          itemSpacing: 20,
          minNumberItemsBefore: 1,
          minNumberItemsAfter: 2,

          visibleSizeInDirection: 500,
          showBuffers: false,
          constantViewSize: [1700, 250],
        })
          .getView((item: JsonData, index: number) =>
            Group([
              Rectangle({
                color: '#ff0000',
                width: 300,
                height: 250,
              }),
              Label({
                text: `${item.title}`,
                width: 300,
                height: 30
              }),
              this.getChannelProgramsRow(item as IChannelItem, `channelRepeater-${category.id}`)
              // .canReceiveFocus(true)
            ])
              // .canReceiveFocus(true)
              .id(`${category.id}-${item.id}`)
              .customData(item),
          ).onFocusedChildChange((event: FocusChildChangeEvent) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            if (!(event as any).isEventClaimed) {
              const view = event.focusTarget;
              const repeater = this.getSubView<RepeaterView>(`channelRepeater-${category.id}`, true);
              repeater?.updateLayout([view.calculatedX, view.calculatedY]);
            }
          })



      ])
        .horizontalAlignment(ScrollHorizontalAlignment.None)
        .verticalAlignment(ScrollVerticalAlignment.Top)
        .animationDuration(100)
        .viewportWidth(1700)
        .canReceiveFocus(true)
        .viewportHeight(500)
        .id(`channelScrollView-${category.id}`)
    ])

      // .clippingRect([0, 0, 1700, 500])
      .id(`channelGroup-${category.id}`)
  }



  getChannelProgramsRow(channel: IChannelItem, ownerId: string): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        Repeater({
          id: `channelProgramRepeater-${channel.id}`,
          items: channel.programs || [],
          direction: this.direction,
          itemSpacing: 20,
          minNumberItemsBefore: 5,
          minNumberItemsAfter: 5,
          visibleSizeInDirection: 1700,
          showBuffers: this.showBuffers
        })
          .getViewSize((item: JsonData, index: number) => {
            if (!item) {
              console.warn(`Item at index ${index} is undefined or null.`);
              return [150, 100];
            }
            return item.size;
          })
          .getView((program: JsonData, index: number) =>
            Group([
              Rectangle({
                color: '#ff0000',
                width: program.size![0],
                height: program.size![1],
              }),
              Label({
                text: `${index}`,
                width: program.size![0],
                height: 30
              })
            ]).styleKey('focusableRectangle')
              .id(`${channel.id}-${program.id}`)
              .customData(program)
          )
          .onFocusedChildChange((event: FocusChildChangeEvent) => {
            const view = event.focusTarget;
            const repeater = this.getSubView<RepeaterView>(`channelProgramRepeater-${channel.id}`, true);

            repeater?.updateLayout([view.calculatedX, view.calculatedY]);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (event as any).isEventClaimed = true; // Mark the event as claimed to prevent further propagation
          })
      ])
        .translation([330, 0])

        .horizontalAlignment(this.horizontalAlignment)
        .verticalAlignment(this.verticalAlignment)
        .viewportWidth(1250)
        .viewportHeight(250)
        .animationDuration(100)
    ])
      .id(`channel-program-repeater-group-${channel.id}`);

  }

}

function prettyPrintRepeaterInfo(repeaterDebugInfo: IRepeaterDebugInfo): string {
  let formattedInfo = '';
  for (const key in repeaterDebugInfo) {
    formattedInfo += `${key}: ${JSON.stringify((repeaterDebugInfo as JsonData)[key])}\n`;
  }
  return formattedInfo;
}
