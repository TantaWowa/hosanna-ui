// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { TextEditBoxViewStruct, TextEditBox } from '@hs-generated/hosanna-ui/views/controls/TextEditBox-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import type { TextEditBoxState } from '@hs-generated/hosanna-ui/views/controls/TextEditBox-generated-struct';
export { TextEditBoxViewStruct, TextEditBox };
import { ISGNTextEditBox } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseView } from '../lib/BaseView';
import { state, view, layoutState } from '../../lib/decorators';
import { IKeyboardInsetsService } from '../../lib/keyboard/keyboard-insets-api';
import { ViewEvent, ViewEventHandler } from '../lib/view-api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- NativeVoiceTextEditBox narrows this event to its own view type.
export interface TextEditBoxEvent extends ViewEvent<any> {
  text?: string;
  cursorPosition?: number;
}

/**
 * TextEditBoxView is a primitive view for displaying a text edit box.
 *
 * @remarks
 * - Supports text input, secure mode, cursor positioning, and styling.
 *
 * @example
 * ```typescript
 * TextEditBox({
 *   text: 'initial text',
 *   secureMode: false
 * })
 * ```
 */
@view('TextEditBox')
export class TextEditBoxView<T extends TextEditBoxState = TextEditBoxState, R extends ISGNTextEditBox = ISGNTextEditBox> extends BaseView<T, R> {
  canReceiveFocus = true;
  compositeView = false;
  canReceiveNativeFocus = true; // Not native like MiniKeyboard

  @state text = '';
  @state secureMode = false;
  /** Wrap and accept newlines in the browser. Secure and Roku inputs stay single-line. */
  @state multiline = false;
  /** Font size in design pixels. Zero or unset retains the platform's default font size. */
  @state textFontSize?: number;
  /** Uniform multiline text inset in design pixels; unset retains the host default. */
  @state textPadding?: number;
  /** Multiline line height in design pixels; zero/unset retains the host default. */
  @state textLineHeight?: number;
  @state hintText = '';
  @state cursorPosition = 0;
  @state maxTextLength?: number;
  @state clearOnDownKey = false;
  @state textColor?: string;
  @state hintTextColor?: string;
  @state backgroundColor?: string;
  @state backgroundUri?: string;
  @state onTextChange?: ViewEventHandler<TextEditBoxEvent>;
  /** Fired by Enter/Done in single-line mode. Multiline Return inserts a newline without submitting. */
  @state onSubmit?: ViewEventHandler<TextEditBoxEvent>;

  @layoutState width = 300;
  @layoutState height = 40;

  protected override createRenderer(): R {
    const textEditBox = this.reserveRenderer('TextEditBox') as R;
    textEditBox.observeFieldScoped('text', this.handlePlainTextChange.bind(this));
    textEditBox.observeFieldScoped('cursorPosition', this.handleCursorPositionChange.bind(this));
    // Roku's native TextEditBox has no submitCount field — addFields first so observing is safe there
    textEditBox.addFields({ submitCount: 0 });
    if (__ROKU__) {
      // Roku has no multiline editor; accept configuration while retaining its native single-line input.
      textEditBox.addFields({ multiline: false, textFontSize: 0, textPadding: 0, textLineHeight: 0 });
    }
    textEditBox.observeFieldScoped('submitCount', this.handlePlainSubmit.bind(this));
    this.observeIsEditing(textEditBox);
    return textEditBox;
  }

  /**
   * Web renderers report isEditing while their native field has focus; registering with
   * the keyboard insets service lets keyboard avoidance target the editing input even when
   * native first-responder focus diverges from focusManager. Roku has no such field.
   */
  protected observeIsEditing(renderer: R): void {
    if (__ROKU__) {
      return;
    }
    renderer.observeFieldScoped('isEditing', this.handleIsEditingChange.bind(this));
  }

  protected handleIsEditingChange(event: IROSGNodeEvent<boolean>): void {
    let service: IKeyboardInsetsService | undefined;
    try {
      service = AppUtils.resolve<IKeyboardInsetsService>('keyboardInsetsService');
    } catch {
      service = undefined;
    }
    if (!service) {
      return;
    }
    if (event.getData()) {
      service.setActiveTextInput(this);
    } else {
      service.setActiveTextInput(undefined);
    }
  }

  override render(changes: Partial<T>): void {
    super.render(changes);
  }

  protected override onReleaseRenderer(renderer: R): void {
    renderer.unobserveFieldScoped('text');
    renderer.unobserveFieldScoped('cursorPosition');
    renderer.unobserveFieldScoped('submitCount');
    if (!__ROKU__) {
      renderer.unobserveFieldScoped('isEditing');
    }
  }

  private handlePlainSubmit(_event: IROSGNodeEvent<number>): void {
    if (!this.onSubmit) return;
    this.onSubmit({
      text: this.renderer?.text ?? this.text,
      type: 'submit',
      view: this,
      preventDefault: false,
    });
  }

  private handlePlainTextChange(event: IROSGNodeEvent<string>): void {
    const text = event.getData();
    if (this.text === text) return;
    this.text = text;
    this.cursorPosition = text.length;
    this.onTextChange?.({
      type: 'textChange',
      text,
      view: this,
      preventDefault: false,
    });
  }

  private handleCursorPositionChange(event: IROSGNodeEvent<number>): void {
    this.cursorPosition = event.getData();
  }
}
