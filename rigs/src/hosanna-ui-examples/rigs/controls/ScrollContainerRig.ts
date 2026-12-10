// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScrollContainerRigViewStruct, ScrollContainerRig } from '@hs-generated/hosanna-ui-examples/rigs/controls/ScrollContainerRig-generated-struct';

export { ScrollContainerRigViewStruct, ScrollContainerRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { NextViewFocus, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ScrollContainer, ScrollContainerView } from '@hs-src/hosanna-ui/views/controls/ScrollContainer';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';

const LONG_TEXT =
  'ScrollContainer demonstrates vertical scrolling with a fixed viewport. ' +
  'This label contains a long passage of text so you can scroll up and down using the remote or keyboard. ' +
  'The viewport height is set to 600 pixels. Use Up and Down keys to scroll the content. ' +
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ' +
  'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. ' +
  'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. ' +
  'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. ' +
  'The end of the scrollable content.';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ScrollContainerRigState extends ViewState { }

@view('ScrollContainerRig')
export class ScrollContainerRigView extends BaseExampleScreenView<ScrollContainerRigState> {
  private touchProofAtBottom = false;

  private advanceTouchProof = (): void => {
    const scrollContainer = this.getSubView<ScrollContainerView>('scroll-container', true);
    if (!scrollContainer) {
      return;
    }
    if (this.touchProofAtBottom) {
      scrollContainer.reset();
    } else {
      scrollContainer.scrollToBottom();
    }
    this.touchProofAtBottom = !this.touchProofAtBottom;
  };

  protected override getViews(): ViewStruct<ViewState>[] {
    const contentWidth = 1200;
    const narrowWidth = 300;
    const wideWidth = 600;
    const viewportHeight = 600;
    const wideViewportWidth = 800;
    const leftX = 90;
    const topLabelY = 90;

    return [
      Group([
        Label({
          text: 'SCROLL CONTAINER\nThis is a scroll container that allows\nyou to scroll through the content.\nUse the up and down buttons to scroll the content.',
          width: contentWidth,
          wrap: true,
          translation: [leftX, topLabelY],
        }),

        Button({
          text: 'other focus',
          id: 'otherFocus'
        })
          .nextFocusMap({
            down: 'scroll-up-button'
          })
          .isInitialFocus()
          .translation([800, 100]),

        ...([]),

        Group([
          Rectangle({
            id: 'background',
            width: wideViewportWidth,
            height: viewportHeight,
            color: '#000000',
            opacity: 0.5,
          }),
        ])
          .clippingRect([0, 0, wideViewportWidth, viewportHeight])
          .translation([900, 300]),

        //scroll container

        Group([
          ScrollContainer([
            VGroup([
              Label({
                text: LONG_TEXT,
                width: narrowWidth,
                wrap: true,
              }),

              Spacer({ height: 15 }),

              Rectangle({
                id: 'leftLongRectangle',
                width: narrowWidth,
                height: 300,
                color: '#FF0000',
              }),

              Spacer({ height: 15 }),

              Rectangle({
                id: 'leftScrollIndicator',
                width: narrowWidth,
                height: 200,
                color: '#FF0000',
                opacity: 0.5,
              }),
              Label({
                text: 'END OF CONTENT',
                width: narrowWidth,
              })
            ])
          ])
            .nextFocusMap({
              up: 'otherFocus',
              left: 'otherFocus'
            })
            .id('scroll-container-left')
            .viewportHeight(viewportHeight)
            .width(330)
            .scrollStep(120)
            .canReceiveFocus(true),
        ])
          .translation([leftX, 300])
          .nextFocusMap({
            right: 'scroll-container',
            up: 'otherFocus',
            default: NextViewFocus.Maintain,
          }),

        Group([
          ScrollContainer([
            VGroup([
              Label({
                text: LONG_TEXT,
                width: wideWidth,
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

              (HGroup([
                Button({
                  id: 'scroll-up-button',
                  text: 'Scroll Up',
                  width: 300,
                  height: 50,
                  color: '#000000',
                })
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
                  })

              ]))
                .itemSpacing(15),

              Spacer({ height: 30 }),

              Rectangle({
                id: 'scroll-indicator',
                width: wideWidth,
                height: 200,
                color: '#FF0000',
                opacity: 0.5,
              }),
              Label({
                text: 'END OF CONTENT',
                width: wideWidth,
              })
            ])
          ])
            .nextFocusMap({
              up: 'otherFocus',
              right: 'otherFocus',
              left: 'scroll-container-left'
            })
            .id('scroll-container')
            .viewportHeight(viewportHeight)
            .width(wideViewportWidth)
            .scrollStep(120)
            .scrollbarFocusColor('#0000FFFF')
            .scrollbarUnfocusColor('#0000FF88')
            .scrollbarBackgroundFocusColor('#00FFFF55')
            .scrollbarBackgroundUnfocusColor('#00FFFF22')
            .scrollbarWidth(9)
            .scrollbarXOffset(9)
            .maxScrollBarHeight(30)
            .scrollbarYTopOffset(30)
            .scrollbarYBottomOffset(30)
            .scrollbarBackgroundWidth(21)
            .scrollbarBackgroundXOffset(3)
            .scrollbarBackgroundYTopOffset(15)
            .scrollbarBackgroundYBottomOffset(15)
            .canReceiveFocus(true),
        ]).translation([900, 300])
      ])
    ];
  }
}
