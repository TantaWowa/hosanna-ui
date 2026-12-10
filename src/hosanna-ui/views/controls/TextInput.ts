// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { TextInputViewStruct, TextInput } from '@hs-generated/hosanna-ui/views/controls/TextInput-generated-struct';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { TextInputState } from '@hs-generated/hosanna-ui/views/controls/TextInput-generated-struct';
export { TextInputViewStruct, TextInput };

import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';
import {
  IROSGNodeEvent,
  ISGNGroup,
  ISGNStandardKeyboardDialog,
  SGHorizontalAlignment,
  SGVerticalAlignment,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseView } from '../lib/BaseView';
import { state, view } from '../../lib/decorators';
import { Label } from '../primitives/Label';
import type { IFocusManager, HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyboardDialogEvent, KeyboardDialogResult, KeyboardDialogUtil } from '../../lib/keyboard-utils';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { IAudioGuideItem, ITextToSpeechManager, ViewStatus } from '../../hosanna-api';
import { AnimationFieldBinding } from '../../lib/animation';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { TextEditBox } from './TextEditBox';

/**
 * Supported input types for {@link TextInputView}.
 */
export enum TextInputType {
  Text = 'text',
  Password = 'password',
  Number = 'number',
  Email = 'email',
}

export type TextInputRenderMode = 'auto' | 'tv' | 'web';

/**
 * Event type for text change in {@link TextInputView}.
 */
export interface TextInputEvent extends ViewEvent<TextInputView> {
  /** The new text value. */
  text: string;
}

/**
 * TextInputView is a composite view for displaying a text input field.
 *
 * @remarks
 * - Supports placeholder, password, icon, and custom styles.
 * - Handles keyboard dialog and text change events.
 *
 * @example
 * TextInput({
 *   placeholderText: 'Input text or JWT/cipher...',
 *   styleKey: 'controls.TextInput.default',
 *   height: 100,
 *   width: 800
 * }).onTextChange((event) => this.inputText = event.text)
 */
@view('TextInput')
export class TextInputView<T extends TextInputState = TextInputState & { inputErrorHint?: string }, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The current text value. */
  @state text = '';
  /** Whether the input is active (inactive inputs ignore OK key). */
  @state isActive = true;
  /** The text color. */
  @state color = 'white';
  /** Placeholder text when input is empty. */
  @state placeholderText = 'Enter text';
  /** Font key for the label. */
  @state titleFontKey = 'Medium, 30';
  /** Background color of the input. */
  @state backgroundColor = 'black';
  /** Background image URI. */
  @state backgroundUri = '';
  /** Focus indicator image URI. */
  @state focusIndicatorUri = '';
  /** Focus indicator color. */
  @state focusIndicatorColor = '';
  /** Icon image URI (e.g., for password). */
  @state iconUri = '';
  /** Icon color. */
  @state iconColor = '';
  /** Icon size as [width, height]. */
  @state iconSize = [36, 36];
  /** Input type (text, password, number, email). */
  @state inputType = TextInputType.Text;
  /** Horizontal alignment of the text. */
  @state horizontalAlign = SGHorizontalAlignment.Left;
  /** Horizontal padding for the input. */
  @state horizPadding = { left: 33, right: 33 };
  /** Event handler called when the text changes. */
  @state onTextChange?: ViewEventHandler<TextInputEvent>;
  /** Fired when the user submits via the keyboard's Return key. The app decides what receives focus next. */
  @state onSubmit?: ViewEventHandler<TextInputEvent>;
  /** Error message for audio guide when the input is in error state. */
  @state inputErrorHint = '';
  /** Render mode. tv uses the keyboard dialog; web uses browser text entry. */
  @state renderMode: TextInputRenderMode = 'auto';

  /** Utility for showing keyboard dialogs. */
  keyboardDialogUtil = new KeyboardDialogUtil();
  private observedKeyboardDialog?: ISGNStandardKeyboardDialog;

  protected resolveRenderMode(): TextInputRenderMode {
    return this.renderMode === 'auto' ? 'tv' : this.renderMode;
  }

  /** Default style key for the input. */
  protected defaultStyleKey? = 'controls.TextInput.default';
  /** Indicates this is not a composite view. */
  compositeView = false;
  /** Gap between text and icon. */
  private textIconGap = 12;
  /** The text to show (masked or placeholder). */
  private textToShow = '';

  /**
   * Returns the view structure for rendering the text input.
   * @returns An array of image and label views.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const renderMode = this.resolveRenderMode();
    if (renderMode === 'web') {
      return this.getWebInputViews();
    }

    let labelWidth = this.width - (this.horizPadding.right ?? 0) - (this.horizPadding.left ?? 0);
    if (this.inputType === TextInputType.Password) {
      labelWidth -= this.iconSize[0] + this.textIconGap;
    }

    const text = this.inputType === TextInputType.Password ? '*'.repeat(this.text.length) : this.text
    this.textToShow = text || this.placeholderText;

    return [
      Image({
        id: 'background',
        color: this.backgroundColor,
        translation: [0, 0],
        imageUri: this.backgroundUri,
        width: this.width,
        height: this.height,
      }),

      Image({
        id: 'focusIndicator',
        color: this.focusIndicatorColor,
        translation: [0, 0],
        imageUri: this.focusIndicatorUri,
        width: this.width,
        height: this.height,
      }),

      Image({
        id: 'secureIcon',
        color: this.iconColor,
        imageUri: this.iconUri,
        width: this.iconSize[0],
        height: this.iconSize[1],
        translation: [this.width - this.horizPadding.right - this.iconSize[0], (this.height - this.iconSize[1]) / 2],
      })
        .hidden(this.inputType !== TextInputType.Password),

      Label({
        id: 'label',
        text: this.textToShow,
        fontKey: this.titleFontKey,
        width: labelWidth,
        height: this.height,
        translation: [this.horizPadding.left ?? 0, 0],
        horizontalAlignment: this.horizontalAlign,
        verticalAlignment: SGVerticalAlignment.Center,
        color: this.color,
      })
    ];
  }

  private getWebInputViews(): ViewStruct<ViewState>[] {
    const input = TextEditBox({
      id: 'nativeTextEditBox',
      text: this.text,
      hintText: this.placeholderText,
      hintTextColor: this.color,
      secureMode: this.inputType === TextInputType.Password,
      width: this.width,
      height: this.height,
      textColor: this.color,
      backgroundColor: this.backgroundColor,
      backgroundUri: this.backgroundUri,
      cursorPosition: this.text.length,
    }) as unknown as ViewStruct<ViewState>;

    return [this.attachNativeTextChange(input)];
  }

  focusNativeInput(): void {}

  blurNativeInput(): void {}

  private attachNativeTextChange(view: ViewStruct<ViewState>): ViewStruct<ViewState> {
    type NativeEditHandlers = ViewStruct<ViewState> & {
      onTextChange?: (handler: ViewEventHandler<{ text?: string } & ViewEvent<TextInputView>>) => ViewStruct<ViewState>;
      onSubmit?: (handler: ViewEventHandler<{ text?: string } & ViewEvent<TextInputView>>) => ViewStruct<ViewState>;
    };
    const structWithTextChange = view as NativeEditHandlers;
    if (structWithTextChange.onTextChange) {
      structWithTextChange.onTextChange((event) => this.handleNativeTextChange(event.text ?? ''));
    }
    if (structWithTextChange.onSubmit) {
      structWithTextChange.onSubmit((event) => {
        if (!this.onSubmit) return;
        this.onSubmit({
          text: event.text ?? this.text,
          type: 'submit',
          view: this,
          preventDefault: false,
        });
      });
    }
    return view;
  }

  private handleNativeTextChange(text: string): void {
    this.text = text;
    if (!this.onTextChange) return;
    this.onTextChange({
      text,
      type: 'textChange',
      view: this,
      preventDefault: false,
    });
  }

  override onUnmount(): void {
    // A TV keyboard dialog is owned by this input. Retire it before the input
    // leaves its screen so the dialog cannot outlive the view that requested it.
    this.stopObservingKeyboardDialogText();
    this.keyboardDialogUtil.dismissKeyboardDialog();
    super.onUnmount();
  }

  /**
   * Sets the view status for the input.
   * @param viewStatus The new view status.
   * @param errorHint (optional) The error hint to speak when the view is in error status.
   */
  setViewStatus(viewStatus: ViewStatus, errorHint?: string): void {
    this.updateViewStatus(viewStatus);
    if (viewStatus === ViewStatus.Error && errorHint) {
      this.inputErrorHint = errorHint;
    }
  }

  /**
   * Handles key events for the input (shows keyboard dialog on OK).
   * @param keyEvent The key event.
   */
  override onInputEvent(keyEvent: HsInputEvent): void {
    if (this.resolveRenderMode() !== 'tv') {
      return;
    }
    if (keyEvent.key === Key.Ok && keyEvent.isKeyPress) {
      if (!this.isActive) {
        keyEvent.preventDefault = true;
        return;
      }
      this.stopObservingKeyboardDialogText();
      const dialog = this.keyboardDialogUtil.showKeyboardDialog(`Enter your ${this.inputType.toLowerCase()}`, [], this.text, (dialogEvent: KeyboardDialogEvent) => {
        this.stopObservingKeyboardDialogText();
        this.text = dialogEvent.text !== "" ? dialogEvent.text : this.text
        if (dialogEvent.result === KeyboardDialogResult.Continue && this.onTextChange) {
          const event: TextInputEvent = {
            text: dialogEvent.text,
            type: 'textChange',
            view: this,
            preventDefault: false
          }
          this.onTextChange(event);
          keyEvent.preventDefault = event?.preventDefault !== true
        }
        this.handleAudioGuideWhenDialogClose();
      }, this.inputType === TextInputType.Password);
      if (dialog) {
        this.observedKeyboardDialog = dialog;
        dialog.observeFieldScoped('text', this.onKeyboardDialogTextChanged.bind(this));
      }
    }
  }

  private onKeyboardDialogTextChanged(event: IROSGNodeEvent<string>): void {
    const text = event.getData();
    this.text = typeof text === 'string' ? text : '';
  }

  private stopObservingKeyboardDialogText(): void {
    this.observedKeyboardDialog?.unobserveFieldScoped('text');
    this.observedKeyboardDialog = undefined;
  }
  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || `Text Input: ${this.audioGuideHint} ${this.textToShow}. Select this input to enter text.`);
  }

  private handleAudioGuideWhenDialogClose(): void {
    console.debug('[TextInputView] handleAudioGuideWhenDialogClose');
    const focusManager = AppUtils.resolve<IFocusManager>('focusManager');
    const tts = AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager');

    if (tts) {
      setTimeout(() => {
        tts.flush();
        console.debug('[TextInputView] - flushed text to speech queue');

        const audioGuideItemText = (focusManager.focusedView as TextInputView<TextInputState, ISGNGroup>)?.getAudioGuideItem?.()?.text;
        const errorHint = this.inputErrorHint;

        let textToSay = '';

        if (this.activeViewStatus === ViewStatus.Error && errorHint) {
          console.debug('[TextInputView] handleAudioGuideWhenDialogClose - errorHint', errorHint);
          textToSay = errorHint;
        } else if (audioGuideItemText) {
          console.debug('[TextInputView] handleAudioGuideWhenDialogClose - audioGuideItemText', audioGuideItemText);
          textToSay = audioGuideItemText;
        }

        if (textToSay) {
          console.debug('[TextInputView] handleAudioGuideWhenDialogClose - textToSay', textToSay);
          HosannaAppUtils.sayText(textToSay, 10, this, true);
        } else {
          console.warn('[TextInputView] handleAudioGuideWhenDialogClose - no text to say');
        }
      }, 300);
    } else {
      console.warn('[TextInputView] handleAudioGuideWhenDialogClose - text to speech manager is not available');
    }
  }

  override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (prop === 'backgroundColor') {
      return [{ view: this.getSubView('background')!, field: 'color' }];
    } else if (prop === 'focusIndicatorColor') {
      return [{ view: this.getSubView('focusIndicator')!, field: 'color' }];
    } else if (prop === 'iconColor') {
      return [{ view: this.getSubView('secureIcon')!, field: 'color' }];
    } else if (prop === 'color') {
      return [{ view: this.getSubView('label')!, field: 'color' }];
    }
    return super.getAnimationPropsForStateProperty(prop);
  }
}
