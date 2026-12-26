// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { MiniKeyboardViewStruct, MiniKeyboard } from '@hs-generated/hosanna-ui/views/controls/MiniKeyboard-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { MiniKeyboardState } from '@hs-generated/hosanna-ui/views/controls/MiniKeyboard-generated-struct';
export { MiniKeyboardViewStruct, MiniKeyboard };

import { IROSGNodeEvent, ISGNTextEditBox, ISGNDynamicMiniKeyboard } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewEvent, ViewEventHandler } from '../lib/view-api';

export interface MiniKeyboardEvent extends ViewEvent<MiniKeyboardView> {
  text: string;
}

/**
 * MiniKeyboardView is a primitive view for displaying a mini on-screen keyboard.
 *
 * @remarks
 * - Supports domain configuration (e.g., 'generic', 'email', etc.).
 * - Emits text change events.
 * - Not a composite view.
 */
@view('MiniKeyboard')
export class MiniKeyboardView<T extends MiniKeyboardState = MiniKeyboardState, R extends ISGNDynamicMiniKeyboard = ISGNDynamicMiniKeyboard> extends BaseView<T, R> {
  /**
   * The current text value of the mini keyboard.
   */
  @state text = '';

  /**
   * The domain for the keyboard (e.g., 'generic', 'email').
   */
  @state domain = 'generic';

  /**
   * Event handler called when the text changes.
   */
  @state onTextChange?: ViewEventHandler<MiniKeyboardEvent>;

  /**
   * Indicates this is not a composite view.
   */
  compositeView = false;

  /**
   * Creates the native renderer for this mini keyboard view.
   * @returns The native dynamic mini keyboard renderer instance.
   */
  protected override createRenderer(): R {
    const renderer = this.reserveRenderer('DynamicMiniKeyboard') as R;
    const textEditBox: ISGNTextEditBox = renderer.textEditBox;
    textEditBox.observeFieldScoped('test', this.onTextEditBoxChange.bind(this));
    return renderer;
  }

  protected override onReleaseRenderer(renderer: R): void {
    const textEditBox: ISGNTextEditBox = renderer.textEditBox;
    textEditBox.unobserveFieldScoped('test');
  }

  /**
   * Renders the mini keyboard view with the given state changes.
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
