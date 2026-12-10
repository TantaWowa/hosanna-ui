// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MeasureRigViewStruct, MeasureRig } from '@hs-generated/hosanna-ui-examples/rigs/views/MeasureRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { MeasureRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/MeasureRig-generated-struct';
export { MeasureRigViewStruct, MeasureRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ResizeEvent, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Button, ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';

import { Http } from '@hs-generated-async/AsyncManagerCommands';

enum ButtonActionType {
  Play = 'play',
  Pause = 'pause',
  Stop = 'stop',
}

interface IActionButtonItem {
  id: string;
  text: string;
  actionType: ButtonActionType;
}

@view('MeasureRig')
export class MeasureRigView extends BaseExampleScreenView<MeasureRigState> {
  @state activeText = 'none';

  private items: IActionButtonItem[] = [
    { id: '1', text: 'play', actionType: ButtonActionType.Play },
    { id: '2', text: 'pause', actionType: ButtonActionType.Pause },
    { id: '3', text: 'stop', actionType: ButtonActionType.Stop },
  ];

  protected override getViews(): ViewStruct<ViewState>[] {
    const contentWidth = 1000;
    const buttonGroup = HGroup;

    return [
      VGroup([

        Group([
          buttonGroup([
            Label({
              text: `The text is : ${this.activeText}`,
              wrap: true,
              numLines: 4,
              width: 800,
            }),
            Button({
              text: 'button 1',
              styleKey: 'controls.Button.default',
            })
              .isInitialFocus()
              .onClick(() => {
                console.info('I clicked button 1');
                this.activeText = 'I clicked button 1';
              })
            ,
            Button({
              text: 'button 2',
              styleKey: 'controls.Button.default',
            })
              .onClick(() => {
                this.activeText = 'I clicked button 1 - really long lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.';
              }),
            Rectangle({ color: '#00ff00' })
              .size(100, 80)
              .onResize((event: ResizeEvent) => {
                console.info('>> RESIZE EVENT: Rectangle resized', event.width, event.height);
              }),
            Label({ text: 'some text longer' }).height(80),
            Label({ text: 'some text longer longest' })
              .onResize((event: ResizeEvent) => {
                console.info('>> RESIZE EVENT: Label', event.width, event.height);
              }),
          ])
            .itemSpacing(30)
            .onResize((event: ResizeEvent) => {
              console.info('>> RESIZE EVENT: button group', event.width, event.height);
            }),
        ]),

        buttonGroup([
          Label({ text: 'BBB some text' }).height(80),
          Rectangle({ color: '#ff0000' }).width(contentWidth).height(80),
          // Label({ text: 'BBB some text longer' }),
          // Label({ text: 'BBB some text longer longest' })
        ]).itemSpacing(30)
          .canReceiveFocus(false),

        buttonGroup(this.items.map((item) =>
          Button({
            id: item.id,
            text: item.text,
            customData: item,
            styleKey: 'controls.Button.default',
          }).onClick((event: ButtonEvent) => {

            console.info('I clicked button ?', event.view);
            this.activeText = `I clicked button ${event.view.getCustomData<IActionButtonItem>()?.actionType}`;
            this.commitAction(event.view.getCustomData<IActionButtonItem>());
          })
        ))
      ])
    ];
  }
  commitAction(item: IActionButtonItem) {
    const url = 'https://jsonplaceholder.typicode.com/posts?userId=1'

    return this.dispatch<IHsFetchResponse>(Http.Get, {
      url
    })
      .then<void>((response: IHsFetchResponse) => {
        console.info('Response:', response);
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .catch((reason: any): void => {
        console.error('Failed to fetch data', reason);
      });
  }

}
