// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { DialogViewStruct, Dialog } from '@hs-generated/hosanna-ui/views/dialogs/Dialog-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { DialogState } from '@hs-generated/hosanna-ui/views/dialogs/Dialog-generated-struct';
export { DialogViewStruct, Dialog };

import { reuseClosures, state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewStruct, ViewState } from '../lib/view-api';

import { Rectangle } from '../primitives/Rectangle';
import { VGroup } from '../groups/VGroup';
import { Label } from '../primitives/Label';
import { Image } from '../primitives/Image';
import { Spacer } from '../groups/Spacer';
import { Button } from '../controls/Button';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IAggregateView } from '../aggregate-views/IAggregateView';
import { IAudioGuideItem } from '../../hosanna-api';

@view('Dialog')
export class DialogView extends BaseView<DialogState> {
  /* The title of the dialog. */
  @state title = '';

  /* The message to display in the dialog. */
  @state message = '';

  /* The background color of the dialog (fullscreen). */
  @state backgroundColor = '#222222';

  /* The content background image color of the dialog. */
  @state contentBackgroundColor = '#555555';

  /* The content background image URI of the dialog. */
  @state contentBackgroundUri = 'pkg:/assets/images/controls/button-background@res.9.png';

  /* The button texts for the dialog. */
  @state buttonTexts = [
    'OK',
    'Cancel'
  ];

  /* The button styles for the dialog. */
  @state buttonStyles = [
    'controls.Button.default',
    'controls.Button.default'
  ];

  /* The button callbacks for the dialog. */
  @state buttonCallbacks = [
    () => { },
    () => { }
  ];

  /* The item spacings for the dialog: between title and message (itemSpacings[0]), and message and buttons block (itemSpacings[1]). */
  @state itemSpacings = [30, 90];

  /* The button gap for the dialog. */
  @state buttonGap = 15;

  /* The content width of the dialog (for title, message). */
  @state contentWidth = 504;

  /* The horizontal padding around the content. */
  @state paddingX = 48;

  /* The vertical padding around the content. */
  @state paddingY = 48;

  /* The style key for the title label. */
  @state titleStyleKey = 'controls.Label.dialog.title';

  /* The style key for the message label. */
  @state messageStyleKey = 'controls.Label.dialog.message';

  /* The callback function to call when the dialog is dismissed. */
  @state onDismissed: () => void = () => { };

  /* Internal state to trigger re-render on content size changes. */
  @state update = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    const backgroundWidth = this.contentWidth + (this.paddingX * 2);
    const backgroundHeight = this.determineBackgroundHeight();
    const contentHeight = backgroundHeight - (this.paddingY * 2);
    return [
      Rectangle({
        id: 'background',
        color: this.backgroundColor,
        width: 1920,
        height: 1080,
      }),

      Image({
        id: 'dialogBackground',
        imageUri: this.contentBackgroundUri,
        color: this.contentBackgroundColor,
        width: backgroundWidth,
        height: backgroundHeight,
        translation: [960 - (backgroundWidth / 2), 540 - (backgroundHeight / 2)],
      }),

      VGroup([
        Label({
          id: 'dialogTitle',
          text: this.title,
          width: this.contentWidth,
          styleKey: this.titleStyleKey,
        }),

        Spacer({ height: this.itemSpacings[0] }),

        Label({
          id: 'dialogMessage',
          text: this.message,
          width: this.contentWidth,
          wrap: true,
          styleKey: this.messageStyleKey,
        }),

        Spacer({ height: this.itemSpacings[1] }),

        this.getButtonsBlock(),
      ])
        .id('dialogContent')
        .width(1920)
        .height(contentHeight)
        .onResize(() => {
          this.update++;
        })
        .translation([0, 540 - (contentHeight / 2)])
        .vertAlignment(SGVerticalAlignment.Center)
        .horizAlignment(SGHorizontalAlignment.Center),
    ];
  }

  private determineBackgroundHeight(): number {
    const dialogContent = this.getSubView('dialogContent', true);
    if (dialogContent) {
      return dialogContent.calculatedHeight + (this.paddingY * 2);
    }
    return this.paddingY * 2;
  }

  @reuseClosures
  private getButtonsBlock() {
    return VGroup([
      ...this.buttonTexts.map((text, index) => Button({
        id: `dialogButton${index}`,
        text,
        width: this.contentWidth,
        styleKey: this.buttonStyles?.[index] || 'controls.Button.default',
        audioGuideHint: `Button ${index + 1} of ${this.buttonTexts.length}`,
      })
        .isInitialFocus(index === 0)
        .onClick(() => {
          const callback = this.buttonCallbacks?.[index];
          if (callback) {
            callback();
          }
          this.dismiss();
        }),
      )
    ])
      .itemSpacing(this.buttonGap);
  }


  override onDidRemoveFromAggregateView(view: IAggregateView): void {
    this.onDismissed();
  }

  override getAudioGuideItem(): IAudioGuideItem | undefined {
    return {
      text: `${this.title} ${this.message}`,
      priority: 9,
      flushPrevious: true,
    };
  }
}