// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VariableSizeScrollingRepeaterRigViewStruct, VariableSizeScrollingRepeaterRig } from '@hs-generated/hosanna-ui-examples/rigs/repeater/VariableSizeScrollingRepeaterRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VariableSizeScrollingRepeaterRigState } from '@hs-generated/hosanna-ui-examples/rigs/repeater/VariableSizeScrollingRepeaterRig-generated-struct';
export { VariableSizeScrollingRepeaterRigViewStruct, VariableSizeScrollingRepeaterRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, FocusChildChangeEvent, IHosannaView } from '@hs-src/hosanna-ui/views/lib/view-api';

import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { IRepeaterDebugInfo, RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { Repeater } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ISimpleItem, getRowItems, horizontalAlignmentOptions, verticalAlignmentOptions } from './example-repeater-utils';

@view('VariableSizeScrollingRepeaterRig')
export class VariableSizeScrollingRepeaterRigView extends BaseExampleScreenView<VariableSizeScrollingRepeaterRigState> {


  @state items?: ISimpleItem[] = getRowItems(50, 100, 500, 100);
  @state repeaterDebugInfo?: IRepeaterDebugInfo;
  @state showBuffers: boolean = true;
  @state horizontalAlignment: ScrollHorizontalAlignment = ScrollHorizontalAlignment.Floating;
  @state direction: Direction = Direction.Horizontal;
  @state verticalAlignment = ScrollVerticalAlignment.Floating;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([

        Label({
          text: 'Horizontal Repeater Example - No scrollers',
          height: 50
        }),

        HGroup([
          Button({
            text: `Buffers: ${this.showBuffers ? 'ON' : 'OFF'}`,
            onClick: () => {
              this.showBuffers = !this.showBuffers;
            }
          })
            .isInitialFocus(),
          Button({
            text: `Horizontal Alignment: ${this.horizontalAlignment}`,
            width: 400,
            onClick: () => {
              const currentIndex = horizontalAlignmentOptions.indexOf(this.horizontalAlignment);
              const nextIndex = (currentIndex + 1) % horizontalAlignmentOptions.length;
              this.horizontalAlignment = horizontalAlignmentOptions[nextIndex];
            }
          }),
          Button({
            text: `Vertical Alignment: ${this.verticalAlignment}`,
            width: 400,
            onClick: () => {
              const currentIndex = verticalAlignmentOptions.indexOf(this.verticalAlignment);
              const nextIndex = (currentIndex + 1) % 4;
              this.verticalAlignment = verticalAlignmentOptions[nextIndex];
            }
          }),
          Button({
            text: `Direction: ${this.direction}`,
            width: 600,
            onClick: () => {
              this.direction = this.direction === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;
            }
          })
        ]),
        VGroup([
          Spacer({ height: 20 }),

          this.direction === Direction.Horizontal
            ? VGroup([
              this.repeaterRow(10, '1a'),
              this.repeaterRow(5, '2b'),
              this.repeaterRow(50, '3c'),
              this.repeaterRow(10, '4a'),
              this.repeaterRow(5, '5b'),
              this.repeaterRow(50, '6c'),
              this.repeaterRow(10, '7a'),
              this.repeaterRow(5, '8b'),
              this.repeaterRow(50, '9c'),
              this.repeaterRow(10, '10a'),
              this.repeaterRow(5, '11b'),
              this.repeaterRow(50, '12c'),
              this.repeaterRow(10, '13a'),
              this.repeaterRow(5, '14b'),
              this.repeaterRow(50, '15c'),
              this.repeaterRow(10, '16a'),
              this.repeaterRow(5, '17b'),
              this.repeaterRow(50, '18c'),
            ]).itemSpacing(100)
              .id('horizontalRepeaterGroup')
            : HGroup([
              this.repeaterRow(10, '1a'),
              this.repeaterRow(5, '2b'),
              this.repeaterRow(50, '3c'),
              this.repeaterRow(10, '4a'),
              this.repeaterRow(5, '5b'),
              this.repeaterRow(50, '6c'),
              this.repeaterRow(10, '7a'),
              this.repeaterRow(5, '8b'),
              this.repeaterRow(50, '9c'),
              this.repeaterRow(10, '10a'),
              this.repeaterRow(5, '11b'),
              this.repeaterRow(50, '12c'),
              this.repeaterRow(10, '13a'),
              this.repeaterRow(5, '14b'),
              this.repeaterRow(50, '15c'),
              this.repeaterRow(10, '16a'),
              this.repeaterRow(5, '17b'),
              this.repeaterRow(50, '18c'),
            ]).itemSpacing(100)
              .id('verticalRepeaterGroup')

        ]).translation([500, 0])
          .canReceiveFocus(true),
        Label({
          text: this.repeaterDebugInfo ? `Repeater Debug Info: ${prettyPrintRepeaterInfo(this.repeaterDebugInfo)}` : 'No Debug Info',
          maxLines: 10,
          width: 1800,
          wrap: true
        }).translation([1000, 200]),
      ])
    ];
  }

  repeaterRow(numItems: number, id: string): ViewStruct<ViewState> {
    return Group([
      ScrollView([
        Repeater({
          id: `rowRepeater-${id}`,
          items: this.items?.filter((item: ISimpleItem, index: number) => index < numItems) || [],
          direction: this.direction,
          itemSpacing: 20,
          minNumberItemsBefore: 5,
          minNumberItemsAfter: 1,
          visibleSizeInDirection: 800,
          showBuffers: this.showBuffers
        })
          .getViewSize((item: JsonData, index: number) => {
            if (!item) {
              console.warn(`Item at index ${index} is undefined or null.`);
              return [150, 100];
            }
            return item.size;
          })
          .getView((item: Partial<ISimpleItem>, index: number) =>
            Group([
              Rectangle({
                color: '#ff0000',
                width: item.size![0],
                height: item.size![0],
              }),
              Label({
                text: `${index}`,
                width: item.size![0],
                height: 30
              })
            ]).styleKey('focusableRectangle')
              .id(`${id}-${item.id}`)
              .canReceiveFocus(true)
              .customData(item)
          )
          .onFocusedChildChange((event: FocusChildChangeEvent) => {
            this.setRepeaterPositionToView(event.focusTarget, id);
          })
      ])
        // .scale([0.3, 0.3])
        .translation([0, 100])

        .horizontalAlignment(this.horizontalAlignment)
        .verticalAlignment(this.verticalAlignment)
        .viewportWidth(1240)
        .viewportHeight(100)
        .animationDuration(100)
    ]).id(`repeater-group-${id}`);

  }
  setRepeaterPositionToView(view: IHosannaView<ViewState>, id: string) {
    const repeater = this.getSubView<RepeaterView>(`rowRepeater-${id}`, true);

    repeater?.updateLayout([view.calculatedX, view.calculatedY]);
    this.repeaterDebugInfo = repeater?.getDebugInfo();
  }
}

function prettyPrintRepeaterInfo(repeaterDebugInfo: IRepeaterDebugInfo): string {
  let formattedInfo = '';
  for (const key in repeaterDebugInfo) {
    formattedInfo += `${key}: ${JSON.stringify((repeaterDebugInfo as JsonData)[key])}\n`;
  }
  return formattedInfo;
}
