// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleRepeaterRigViewStruct, SimpleRepeaterRig } from '@hs-generated/hosanna-ui-examples/rigs/repeater/SimpleRepeaterRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SimpleRepeaterRigState } from '@hs-generated/hosanna-ui-examples/rigs/repeater/SimpleRepeaterRig-generated-struct';
export { SimpleRepeaterRigViewStruct, SimpleRepeaterRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, FocusChildChangeEvent, IHosannaView } from '@hs-src/hosanna-ui/views/lib/view-api';

import { getRowItems, ISimpleItem } from './example-repeater-utils';
import { IRepeaterDebugInfo, Repeater, RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Direction } from '@hs-src/hosanna-ui/hosanna-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ScrollHorizontalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';


@view('SimpleRepeaterRig')
export class SimpleRepeaterRigView extends BaseExampleScreenView<SimpleRepeaterRigState> {

  @state items?: ISimpleItem[] = getRowItems(50);
  @state repeaterDebugInfo?: IRepeaterDebugInfo;
  @state showBuffers: boolean = true;
  @state horizontalAlignment: ScrollHorizontalAlignment = ScrollHorizontalAlignment.Floating;
  @state direction: Direction = Direction.Vertical;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([

        Label({
          text: 'Horizontal Repeater Example - No scrollers',
          height: 50
        }).styleKey('titleLabel'),

        HGroup([
          Button({
            text: `Buffers: ${this.showBuffers ? 'ON' : 'OFF'}`,
            onClick: () => {
              this.showBuffers = !this.showBuffers;
            }
          })
            .isInitialFocus(),

          Button({
            text: `Direction: ${this.direction}`,
            width: 600,
            onClick: () => {
              this.direction = this.direction === Direction.Horizontal ? Direction.Vertical : Direction.Horizontal;
            }
          })
        ]),
        VGroup([
          Spacer({ height: 100 }),

          this.direction === Direction.Horizontal
            ? VGroup([
              this.repeaterRow(10, 'a'),
              this.repeaterRow(5, 'b'),
              this.repeaterRow(50, 'c'),
            ]).itemSpacing(100)
              .id('horizontalRepeaterGroup')
            : HGroup([
              this.repeaterRow(10, 'a'),
              this.repeaterRow(5, 'b'),
              this.repeaterRow(50, 'c')
            ]).itemSpacing(100)
              .id('verticalRepeaterGroup')

        ]),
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
      Repeater({
        id: `rowRepeater-${id}`,
        items: this.items?.filter((item: ISimpleItem, index: number) => index < numItems) || [],
        direction: this.direction,
        itemSpacing: 20,
        minNumberItemsBefore: 2,
        minNumberItemsAfter: 2,
        visibleSizeInDirection: 800,
        constantViewSize: [150, 100],
        showBuffers: this.showBuffers
      }).getView((item: JsonData, index: number) =>
        Group([
          Rectangle({
            color: '#ff0000',
            width: 150,
            height: 100
          }),
          Label({
            text: `${index}`,
            width: 150,
            height: 30
          })
        ]).styleKey('focusableRectangle')
          .id(`${id}-${item.id}`)
          .canReceiveFocus(true)
          .customData(item)
      )
    ]).scale([0.3, 0.3])
      .translation([0, 100])
      .onFocusedChildChange((event: FocusChildChangeEvent) => {
        this.setRepeaterPositionToView(event.focusTarget, id);
      });
  }
  setRepeaterPositionToIndex(index: number, id: string) {
    console.info(`Focused item index: ${index}`);

    const repeater = this.getSubView<RepeaterView>(`rowRepeater-${id}`, true);
    repeater?.updateLayout([-index * 150, 0]);
    this.repeaterDebugInfo = repeater?.getDebugInfo();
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
