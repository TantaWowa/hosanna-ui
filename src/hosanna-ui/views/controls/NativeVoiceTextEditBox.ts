// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { NativeVoiceTextEditBoxViewStruct, NativeVoiceTextEditBox } from '@hs-generated/hosanna-ui/views/controls/NativeVoiceTextEditBox-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import type { NativeVoiceTextEditBoxState } from '@hs-generated/hosanna-ui/views/controls/NativeVoiceTextEditBox-generated-struct';
export { NativeVoiceTextEditBoxViewStruct, NativeVoiceTextEditBox };
import { layoutState, state, view } from '../../lib/decorators';
import { TextEditBoxView } from './TextEditBox';
import { IROSGNodeEvent, ISGNVoiceTextEditBox } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IHosannaView, ViewEvent, ViewEventHandler, ViewState } from '../lib/view-api';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';

export interface NativeVoiceTextEditBoxEvent extends ViewEvent<NativeVoiceTextEditBoxView> {
  isDictating?: boolean;
  text?: string;
}


/**
 * NativeVoiceTextEditBoxView is a primitive view for displaying and interacting with a native voice-enabled text edit box.
 *
 * @remarks
 * - Supports voice input with dictation state callbacks.
 * - Integrates with the native renderer for voice text edit box functionality.
 * - Handles focus and layout management.
 *
 * @example
 * ```typescript
 * NativeVoiceTextEditBox({ id: 'voice', voiceEnabled: true })
 *   .onDictatingChange((event) => {
 *     console.info('Dictating:', event.isDictating);
 *   }),
 * ```
 */
@view('NativeVoiceTextEditBox')
export class NativeVoiceTextEditBoxView<T extends NativeVoiceTextEditBoxState = NativeVoiceTextEditBoxState, R extends ISGNVoiceTextEditBox = ISGNVoiceTextEditBox> extends TextEditBoxView<T, R> {
  /** Whether this view can receive native focus. */
  canReceiveFocus = true;
  compositeView = false;
  canReceiveNativeFocus = true; // Not native like MiniKeyboard

  /** Callback for dictating state change events. */
  @state onDictatingChange?: ViewEventHandler<NativeVoiceTextEditBoxEvent>;
  /** Callback for text change events. */
  @state onTextChange?: ViewEventHandler<NativeVoiceTextEditBoxEvent>;

  /** Fired when the user submits via the keyboard's Return key (native IME platforms). */
  @state onSubmit?: ViewEventHandler<NativeVoiceTextEditBoxEvent>;
  /** Placeholder text to display when input is empty. */
  @state placeholderText?: string;
  /** Whether voice input is enabled. */
  @state voiceEnabled = true;
  /** Type of voice entry. */
  @state voiceEntryType = 'generic';
  /** Regex filter for voice input. */
  @state voiceInputRegexFilter = '';
  /** Width of voice tooltip. */
  @state voiceToolTipWidth = 321;
  /** Blend color for the background image (e.g. '#ff0000' for red tint). */
  @state backgroundBlendColor?: string;
  /** Font size in pixels for the text input (e.g. 32). */
  @state textFontSize?: number;

  /** Default width of the voice text edit box view. */
  @layoutState width = 400;
  /** Default height of the voice text edit box view. */
  @layoutState height = 50;

  private previousText: string = '';

  /**
   * Creates the native renderer for the voice text edit box view and sets up observation.
   * @returns The voice text edit box renderer instance.
   */
  protected override createRenderer(): R {
    const voiceBox = this.reserveRenderer('VoiceTextEditBox') as R;
    voiceBox.observeFieldScoped('isDictating', this.onDictatingStateChange.bind(this));
    voiceBox.observeFieldScoped('text', this.handleTextChange.bind(this));
    voiceBox.observeFieldScoped('cursorPosition', this.onCursorPositionChange.bind(this));
    voiceBox.observeFieldScoped('submitCount', this.handleSubmit.bind(this));
    this.observeIsEditing(voiceBox);
    //assign initial state

    return voiceBox;
  }

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    const voiceBox = this.renderer as R;
    this.focusManager.setNativeFocus(voiceBox);
    voiceBox.voiceEnabled = this.voiceEnabled;
    voiceBox.voiceEntryType = this.voiceEntryType;
    voiceBox.voiceInputRegexFilter = this.voiceInputRegexFilter;
    // Roku VoiceTextEditBox does not support voiceToolTipWidth
    if (!__ROKU__) {
      if (this.voiceToolTipWidth !== undefined) {
        voiceBox.voiceToolTipWidth = this.voiceToolTipWidth;
      }
    }
    voiceBox.width = this.width;
    (voiceBox as Record<string, unknown>).height = this.height;
    voiceBox.text = this.text;
    voiceBox.hintText = this.hintText;
    voiceBox.secureMode = this.secureMode;
    voiceBox.cursorPosition = this.cursorPosition;
    voiceBox.maxTextLength = this.maxTextLength;
    voiceBox.textColor = this.textColor;
    voiceBox.hintTextColor = this.hintTextColor;
    if (this.backgroundUri !== undefined) {
      voiceBox.backgroundUri = this.backgroundUri;
    }
    // Roku VoiceTextEditBox does not support backgroundBlendColor or textFontSize
    if (!__ROKU__) {
      if (this.backgroundBlendColor !== undefined) {
        (voiceBox as Record<string, unknown>).backgroundBlendColor = this.backgroundBlendColor;
      }
      if (this.textFontSize !== undefined) {
        (voiceBox as Record<string, unknown>).textFontSize = this.textFontSize;
      }
    }
    this.focusManager.setNativeFocus(undefined);
  }
  /**
   * Focus the browser input. Typical use: chaining fields from onSubmit.
   */
  focusNativeInput(): void {
    if (this.renderer) {
      this.renderer.focused = true;
    }
  }

  /** Dismiss the system keyboard if this field is editing. */
  blurNativeInput(): void {
    if (this.renderer) {
      this.renderer.focused = false;
    }
  }

  protected override onReleaseRenderer(renderer: R): void {
    renderer.unobserveFieldScoped('isDictating');
    renderer.unobserveFieldScoped('text');
    renderer.unobserveFieldScoped('cursorPosition');
    renderer.unobserveFieldScoped('submitCount');
    if (!__ROKU__) {
      renderer.unobserveFieldScoped('isEditing');
    }
  }

  /**
   * Renders the view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  override render(changes: Partial<T>): void {
    this.previousText = this.renderer?.text || '';
    super.render(changes);

    if (this.renderer) {
      if (changes.text !== undefined && this.cursorPosition !== undefined) {
        this.renderer.cursorPosition = this.cursorPosition;
      }
      if (changes.width !== undefined) {
        this.renderer.width = this.width;
      }
      if (changes.height !== undefined) {
        (this.renderer as Record<string, unknown>).height = this.height;
      }
      if (changes.maxTextLength !== undefined) {
        this.renderer.maxTextLength = this.maxTextLength;
      }
      if (this.backgroundUri !== undefined) {
        this.renderer.backgroundUri = this.backgroundUri;
      }
      // Roku VoiceTextEditBox does not support backgroundBlendColor or textFontSize
      if (!__ROKU__) {
        if (this.backgroundBlendColor !== undefined) {
          (this.renderer as Record<string, unknown>).backgroundBlendColor = this.backgroundBlendColor;
        }
        if (this.textFontSize !== undefined) {
          (this.renderer as Record<string, unknown>).textFontSize = this.textFontSize;
        }
      }
    }
  }

  /**
   * Lays out the voice text edit box view at the specified position and size.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    super.layoutAt(x, y, parentWidth, parentHeight);
  }

  /**
   * Handles dictating state change events from the native voice text edit box renderer.
   * @param event The dictating state change event.
   */
  private onDictatingStateChange(event: IROSGNodeEvent<boolean>) {
    if (this.onDictatingChange) {
      this.onDictatingChange({
        type: 'dictatingStateChange',
        isDictating: event.getData(),
        view: this
      });
    }
  }

  /**
   * Handles text change events from the renderer.
   * @param event The text change event.
   */
  private handleSubmit(_event: IROSGNodeEvent<number>) {
    if (!this.onSubmit) return;
    this.onSubmit({
      text: this.renderer?.text ?? this.text,
      type: 'submit',
      view: this,
      preventDefault: false,
    });
  }

  private handleTextChange(event: IROSGNodeEvent<string>) {
    let newText = event.getData();
    console.debug('[NativeVoiceTextEditBox] handleTextChange. text:', newText);
    const currentText = this.previousText;
    const currentPlaceholderText = this.placeholderText || '';

    this.cursorPosition = newText.length;
    if (this.renderer) {
      this.renderer.cursorPosition = newText.length;
    }
    if (currentText === newText) {
      console.debug('[NativeVoiceTextEditBox] handleTextChange end. text is the same');
      return;
    }

    if (newText.startsWith(currentPlaceholderText)) {
      newText = newText.replace(currentPlaceholderText, '');
    }

    this.text = newText;

    if (this.onTextChange) {
      this.onTextChange({
        type: 'textChange',
        text: newText,
        view: this
      });
    }
  }

  /**
   * Handles cursor position change events from the renderer.
   * @param event The cursor position change event.
   */
  private onCursorPositionChange(event: IROSGNodeEvent<number>) {
    this.cursorPosition = event.getData();
  }

  onFocus(): void {
    this.focusManager.setNativeFocus(this.renderer);
  }

  onBlur(): void {
    this.focusManager.setNativeFocus(undefined);
  }
}
