// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { PinPadViewStruct, PinPad } from '@hs-generated/hosanna-ui/views/controls/PinPad-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { PinPadState } from '@hs-generated/hosanna-ui/views/controls/PinPad-generated-struct';
export { PinPadViewStruct, PinPad };

import { IROSGNodeEvent, ISGNVoiceTextEditBox, ISGNDynamicPinPad } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewEvent, ViewEventHandler } from '../lib/view-api';

export interface PinPadEvent extends ViewEvent<PinPadView> {
  text: string;
}

/**
 * PinPadView is a primitive view for displaying a PIN pad input component.
 *
 * @remarks
 * - Supports domain configuration (e.g., 'generic').
 * - Emits text change events.
 * - Not a composite view.
 */
@view('PinPad')
export class PinPadView<T extends PinPadState = PinPadState, R extends ISGNDynamicPinPad = ISGNDynamicPinPad> extends BaseView<T, R> {
  /**
   * The current text value of the pin pad.
   */
  @state text = '';

  /**
   * The domain for the pin pad (e.g., 'generic').
   */
  @state domain = 'generic';

  /**
   * Event handler called when the text changes.
   */
  @state onTextChange?: ViewEventHandler<PinPadEvent>;

  /**
   * Indicates this is not a composite view.
   */
  compositeView = false;

  /**
   * Creates the native renderer for this pin pad view.
   * @returns The native dynamic pin pad renderer instance.
   */
  protected override createRenderer(): R {
    const renderer = this.reserveRenderer('DynamicPinPad') as R;
    const textEditBox: ISGNVoiceTextEditBox = renderer.textEditBox;
    textEditBox.voiceEnabled = true;
    textEditBox.maxTextLength = 5;
    textEditBox.secureMode = false;
    textEditBox.observeFieldScoped('test', this.onTextEditBoxChange.bind(this));
    return renderer;
  }

  protected override onReleaseRenderer(renderer: R): void {
    const textEditBox: ISGNVoiceTextEditBox = renderer.textEditBox;
    textEditBox.unobserveFieldScoped('test');
  }

  /**
   * Renders the pin pad view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  override render(changes: Partial<T>): void {
    if (changes.text !== undefined) {
      this.renderer!.text = changes.text;
    }
    if (changes.domain !== undefined) {
      this.renderer!.domain = changes.domain;
    }
    super.render(changes);
  }

  /**
   * Handles text edit box changes and emits the onTextChange event.
   * @param event The ROSG node event containing the new text.
   */
  private onTextEditBoxChange(event: IROSGNodeEvent<string>) {
    if (this.onTextChange) {
      this.onTextChange({
        view: this,
        type: 'textChange',
        text: event.getData()
      });
    }
  }
}
