// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { EPG2RigViewStruct, EPG2Rig } from '@hs-generated/hosanna-ui-examples/rigs/repeater/EPG2Rig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { EPG2RigState } from '@hs-generated/hosanna-ui-examples/rigs/repeater/EPG2Rig-generated-struct';
export { EPG2RigViewStruct, EPG2Rig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, FocusChildChangeEvent } from '@hs-src/hosanna-ui/views/lib/view-api';

import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment, ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { IRepeaterDebugInfo, RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { Repeater } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { IEPG, createEPG, IChannelCateogry, IChannelItem, createTimeHeaderDataItems } from './example-repeater-utils';

@view('EPG2Rig')
export class EPG2RigView extends BaseExampleScreenView<EPG2RigState> {

  @state epg?: IEPG = createEPG();
  @state times: JsonData[] = createTimeHeaderDataItems(24, 30);

  @state repeaterDebugInfo?: IRepeaterDebugInfo;
  @state showBuffers: boolean = false;
  // @state horizontalAlignment: ScrollHorizontalAlignment = ScrollHorizontalAlignment.Floating;
  @state horizontalAlignment: ScrollHorizontalAlignment = ScrollHorizontalAlignment.Left;
  @state direction: Direction = Direction.Horizontal;
  @state activeCategoryIndex: number = 0;
  @state verticalAlignment = ScrollVerticalAlignment.Top;


  private secondsToPixelCoefficient = 200 / 30 / 60; // 300px -> 30 minutes
  private rowHeight = 100;
  private rowSpacing = 10;
  private epgScale: number = 1.0;
  private viewportSize = [1700, 300];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([

        Label({
          text: 'EPG',
          height: 50
        }).translation([255, 100]),

        this.getEPGInfoView(this.epg).translation([255, 200]),
        this.getSelectedCategoryView(this.epg?.categories?.[this.activeCategoryIndex])
          .scale([this.epgScale, this.epgScale])
          .translation([255, 450]),
        Label({
          text: this.repeaterDebugInfo ? `Repeater Debug Info: ${prettyPrintRepeaterInfo(this.repeaterDebugInfo)}` : 'No Debug Info',
          maxLines: 10,
          width: 1800,
          wrap: true
        }).translation([1000, 200])
      ])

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
      this.getEPGComponent(category)
        .translation([0, 100])

    ])
      .id(`channelGroup-${category.id}`)
  }

  getEPGComponent(category: IChannelCateogry) {
    //Has 3 parts to it.
    //HAS 2 parts to it
    // 1 - A scroll view that contains a repeater of channels headings
    // 2 - A scroll view that contains the times
    // 3 - A scroll view that contains a repeater of programs for each and every channel


    return Group([
      //Program headers
      Group([
        this.getChannelHeaderView(category),
      ])
        .canReceiveFocus(false)
        .clippingRect([0, 0, 400, this.viewportSize[1] - 20]),

      //Time strip
      Group([
        this.getHeaderView(),
      ])
        .canReceiveFocus(false)
        .clippingRect([300, 0, this.viewportSize[0], 50]),
      //Channels
      Group([
        this.getChannelsScrollView(category),
      ])
        .clippingRect([300, 50, this.viewportSize[0], this.viewportSize[1]])
    ])
  }

  // ****************************************************************************************
  // EPG titles
  // ****************************************************************************************


  getChannelHeaderView(category: IChannelCateogry): ViewStruct<ViewState> {
    return ScrollView([
      Repeater({
        id: `channelHeaderRepeater`,
        items: category.channels || [],
        direction: Direction.Vertical,
        itemSpacing: this.rowSpacing,
        minNumberItemsBefore: 1,
        minNumberItemsAfter: 1,
        visibleSizeInDirection: this.viewportSize[1] - 20,
        showBuffers: this.showBuffers,
        constantViewSize: [this.secondsToPixelCoefficient * 30 * 60, this.rowHeight]
      })
        .getView((channel: JsonData, index: number) =>
          Label({
            text: channel.title || `Channel ${index + 1}`,
            width: 250,
            height: this.rowHeight
          }).id(`channelHeading-${channel.id}`)
            .customData(channel)
            .styleKey('focusableLabel')
        )
    ])
      .translation([0, 50])
      .id('channelHeaderScrollView')
      .autoScroll(false)
      .horizontalAlignment(this.horizontalAlignment)
      .verticalAlignment(this.verticalAlignment)
      .viewportWidth(300)
      .viewportHeight(this.viewportSize[1] - 20) // Avoid perfect height and leave some vertical padding to make transition visible
      .animationDuration(100);
  }


  getHeaderView(): ViewStruct<ViewState> {
    const titleWidth = this.secondsToPixelCoefficient * 30 * 60;

    return ScrollView([
      Repeater({
        id: `headerRepeater`,
        items: this.times, // Here the times should be filled with the calculated time data
        direction: Direction.Horizontal,
        itemSpacing: 20,
        minNumberItemsBefore: 1,
        minNumberItemsAfter: 1,
        visibleSizeInDirection: this.viewportSize[0],
        showBuffers: this.showBuffers,
        constantViewSize: [titleWidth, 20]
      })
        .getView((time: JsonData, index: number) =>
          Label({
            text: `${time.text}`,
            width: titleWidth,
            height: 20
          }).id(time.id)
            .styleKey('focusableLabel')
        )
    ])
      .translation([300, 0])
      .id('timeHeadingsScrollView')
      .autoScroll(false)
      .horizontalAlignment(this.horizontalAlignment)
      .verticalAlignment(this.verticalAlignment)
      .viewportWidth(this.viewportSize[0])
      .viewportHeight(20)
      .animationDuration(100)
      .onAnimateToPosition((translation: [number, number], duration: number) => {
        this.getSubView<RepeaterView>('headerRepeater', true)!.updateLayout([translation[0], 0]);
      });
  }

  // ********************************************************************************
  // Channel contents
  // ********************************************************************************

  getChannelsScrollView(category: IChannelCateogry): ViewStruct<ViewState> {
    return ScrollView([
      Repeater({
        id: `channelsRepeater`,
        items: category.channels || [],
        direction: Direction.Vertical,
        itemSpacing: this.rowSpacing,
        minNumberItemsBefore: 1,
        minNumberItemsAfter: 1,
        visibleSizeInDirection: this.viewportSize[1],
        showBuffers: this.showBuffers,
        constantViewSize: [this.viewportSize[0], this.rowHeight] // TODO: I would like to animate the size better for now it is 330 in width and 500 in height
      })
        // .getViewSize((item: JsonData, index: number) => {
        //   if (!item) {
        //     console.warn(`Item at index ${index} is undefined or null.`);
        //     return [150, 100];
        //   }
        //   return item.size;
        // })
        .getView((channel: JsonData, index: number) =>
          // this.getChannelProgramsRow(channel as IChannelItem, category.id)
          //   .id(channel.id)
          //   .customData(channel)
          //   .styleKey('focusableGroup')
          // Group([

          //   // Rectangle({
          //   //   id: `epg-${channel.id}-${index}`,
          //   //   color: '#555555',
          //   //   width: 1700,
          //   //   opacity: 0.5,
          //   //   height: this.rowHeight
          //   // }),
          //   this.getChannelProgramsRowRepeater(channel as IChannelItem, category.id)
          //     .onFocusedChildChange((event: FocusChildChangeEvent) => {
          //       event.preventDefault = true;
          //     })
          // ]).id(`channelGroup-${channel.id}-${index}`)
          //   .canReceiveFocus(false)
          this.getChannelProgramsRowRepeater(channel as IChannelItem, category.id)
        // .onFocusedChildChange((event: FocusChildChangeEvent) => {
        //   event.preventDefault = true;
        // })
        )
        .onFocusedChildChange((event: FocusChildChangeEvent) => {
          const view = event.focusTarget;
          // const view = event.focusTarget?.parent?.parent?.parent;
          if (view?.calculatedY === 20) {
            return;
          }
          // this.getSubView<RepeaterView>(`channelHeaderRepeater`, true)!.updateLayout([0, view?.calculatedY || 0]);
          // this.getSubView<RepeaterView>(`channelsRepeater`, true)!.updateLayout([0, view?.calculatedY || 0]);
        })
    ])
      .id('channelsScrollView')
      .translation([300, 50])

      .horizontalAlignment(this.horizontalAlignment)
      .verticalAlignment(this.verticalAlignment)
      .viewportWidth(this.viewportSize[0])
      .viewportHeight(this.viewportSize[1])

      .onAnimateToPosition((translation: [number, number], duration) => {
        this.getSubView<ScrollViewView>('channelHeaderScrollView', true)!.animateToPosition([0, translation[1]], duration);
        this.getSubView<ScrollViewView>('timeHeadingsScrollView', true)!.animateToPosition([translation[0], 0], duration);

        const channelsRepeater = this.getSubView<RepeaterView>('channelsRepeater', true)!;
        console.info(channelsRepeater.getDebugInfo());
        for (const child of channelsRepeater.getRepeatedViews()) {
          if (child.children.length > 0) {

            const childRepeaterId = child.children[0].id!;
            const childRepeater = this.getSubView<RepeaterView>(childRepeaterId, true);
            console.info(`Telling chlid repeater to update ${childRepeaterId} with translation `);
            childRepeater?.updateLayout([translation[0], 0]);

            if (this.lastYPosition !== translation[1]) {
              // Update the Y position only if it has changed
              //Tell the channels repeater, and rows repeater to update their layouts
              this.getSubView<RepeaterView>('channelHeaderRepeater', true)?.updateLayout([0, translation[1]]);
              this.getSubView<RepeaterView>('channelsRepeater', true)?.updateLayout([0, translation[1]]);
              this.lastYPosition = translation[1];
            }
          } else {
            console.warn('what');
          }
        }
      })
      .animationDuration(100);
  }

  private lastYPosition = 0;

  getChannelProgramsRowRepeater(channel: IChannelItem, ownerId: string): ViewStruct<ViewState> {
    return Group([
      Repeater({
        id: `channelProgramRepeater-${channel.id}`,
        items: channel.programs || [],
        direction: this.direction,
        itemSpacing: 5,
        minNumberItemsBefore: 1,
        minNumberItemsAfter: 1,
        visibleSizeInDirection: this.viewportSize[0],
        showBuffers: this.showBuffers
      })
        .getViewSize((item: JsonData, index: number) => {
          if (!item) {
            console.warn(`Item at index ${index} is undefined or null.`);
            return [150, this.rowHeight];
          }
          return item.size;
        })
        .getView((program: JsonData, index: number) =>
          Group([
            Rectangle({
              color: '#ff0000',
              width: program.size![0],
              height: this.rowHeight,
            }),
            // Label({
            //   text: `${index}`,
            //   width: program.size![0],
            //   height: 30
            // })
          ]).styleKey('focusableRectangle')
            .id(`${channel.id}-${program.id}`)
            .canReceiveFocus(true)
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
