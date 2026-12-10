// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NestedFocusRigViewStruct, NestedFocusRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/NestedFocusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { NestedFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/NestedFocusRig-generated-struct';
export { NestedFocusRigViewStruct, NestedFocusRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { ScrollContainer, ScrollContainerView } from '@hs-src/hosanna-ui/views/controls/ScrollContainer';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';

const LONG_TEXT =
  'ScrollContainer demonstrates vertical scrolling with a fixed viewport. ' +
  'This label contains a long passage of text so you can scroll up and down using the remote or keyboard. ' +
  'The viewport height is set to 600 pixels. Use Up and Down keys to scroll the content. ' +
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ' +
  'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. ' +
  'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. ' +
  'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. ' +
  'The end of the scrollable content.';

@view('NestedFocusRig')
export class NestedFocusRigView extends BaseExampleScreenView<NestedFocusRigState> {

  @state text = '';

  protected override getViews(): ViewStruct<ViewState>[] {
    // return [
    //   VGroup([
    //     this.makeScrollContainer('1'),
    //     HGroup([
    //       Button({ text: ' button 1 ' }),
    //       Button({ text: ' button 2 ' }),
    //     ])
    //   ])
    // ];
    return [
      Group([
        Label({ text: 'Screen ' }),
        VGroup([
          Label({ text: 'hGroup ', height: 60 }),
          Button({ id: 'va_1' }),
          Button({ id: '' }),
          Button({ id: 'va_1' }),
          HGroup([
            Label({ text: 'hGroup ' }),
            Button({ id: 'ha_2' }),
            Button({ id: 'ha_3' }),
          ]).onInputEvent((keyEvent: HsInputEvent) => {
            this.addLogging(keyEvent, 'HGroup');
            return true;
          }),
          Label({ text: `messages: ${this.text}` })


        ]).nextFocusMap({
          right: 'rightVgroup',
          down: 'sc-2'
        }).id('leftVgroup')
          .translation([0, 60])

          //VGROUP KEY EVENT
          .onInputEvent((keyEvent) => {
            console.info(keyEvent.isFocusHandledByView); // true for up down focus inside
            this.addLogging(keyEvent, 'VGroup');
            return true;
          }),

        //right group
        VGroup([
          Label({ text: 'hGroup 2 ' }),
          Button({ id: 'hab_2' }),
          Button({ id: 'hab_3' }),
          this.makeScrollContainer('sc-1'),
          HGroup([
            Label({ text: 'hGroup ' }),
            Button({ id: 'hagb_2' }),
            Button({ id: 'hab_3' }),
          ]).onInputEvent((keyEvent: HsInputEvent) => {
            this.addLogging(keyEvent, 'HGroup');
            return true;
          }),
        ]).onInputEvent((keyEvent: HsInputEvent) => {
          this.addLogging(keyEvent, 'HGroup');
          return true;
        }).id('rightVgroup')
          .translation([800, 0])
          .nextFocusMap({
            left: 'leftVgroup',
            up: 'sc-1'
          }),
        this.makeScrollContainer('sc-2')
      ]).onInputEvent((keyEvent) => {
        this.addLogging(keyEvent, 'Group');
        return true;
      }),
    ];
  }
  makeScrollContainer(id: string): ViewStruct<ViewState> {
    return Group([
      Rectangle({
        id: 'background',
        width: 800,
        height: 600,
        color: '#000000',
        opacity: 0.5,
      }),

      ScrollContainer([
        VGroup([
          Label({
            text: LONG_TEXT,
            width: 600,
            wrap: true,
          }),

          Spacer({ height: 15 }),

          Rectangle({
            id: 'longRectangle',
            width: 1200,
            height: 300,
            color: '#FF0000',
          }),

          Spacer({ height: 15 }),
          VGroup([
            Button({ text: 'button 1' }),
            Button({ text: 'button 2' }),
          ]),
          HGroup([
            Button({
              id: 'scroll-up-button',
              text: 'Scroll Up',
              width: 300,
              height: 50,
              color: '#000000',
            })
              .isInitialFocus(true)
              .onClick(() => {
                console.debug('scroll up button clicked');
                const scrollContainer = this.getSubView<ScrollContainerView>('scroll-container', true);
                scrollContainer?.scrollToTop();
              }),

            Button({
              id: 'scroll-down-button',
              text: 'Scroll Down',
              width: 300,
              height: 50,
              color: '#000000',
            })
              .onClick(() => {
                console.debug('scroll down button clicked');
                const scrollContainer = this.getSubView<ScrollContainerView>('scroll-container', true);
                scrollContainer?.scrollToBottom();
              }),

            Button({
              id: 'reset-scroll-button',
              text: 'Reset Scroll',
              width: 300,
              height: 50,
              color: '#000000',
            })
              .onClick(() => {
                console.debug('reset scroll button clicked');
                const scrollContainer = this.getSubView<ScrollContainerView>('scroll-container', true);
                if (scrollContainer) {
                  scrollContainer.reset();
                }
              }),
          ])
            .itemSpacing(15),

          Spacer({ height: 30 }),

          Rectangle({
            id: 'scroll-indicator',
            width: 600,
            height: 200,
            color: '#FF0000',
            opacity: 0.5,
          }),
          Label({
            text: 'END OF CONTENT',
            width: 600,
          })
        ]).id(id)
      ])
        .viewportHeight(600)
        .scrollStep(120)
        .canReceiveFocus(true)
        .isInitialFocus()
    ])
      .clippingRect([0, 0, 800, 600])
      .translation([900, 300])
  }
  makeChild(index: number): ViewStruct<ViewState> {
    return Group([
      Rectangle({ width: 200, color: '#00ff00', height: 80 }),
      Label({ text: 'Child' }),
      Rectangle({ width: 0, height: 20 }),
    ])
  }
  getRandomColor(): string | undefined {
    return `#${Math.floor(Math.random() * 16777215).toString(16)}`;
  }

  override onInputEvent(keyEvent: HsInputEvent) {
    if (keyEvent.key === Key.Options) {
      this.text = '';
      return true;
    }
    this.addLogging(keyEvent, 'Screen');
    super.onInputEvent(keyEvent);
  }

  private addLogging(event: HsInputEvent, parent: string) {
    if (event.isKeyPress) {
      this.text += `[${parent}] : ${event.key} \n - HBV: ${event.isFocusHandledByView === true}`;
    }
  }
}