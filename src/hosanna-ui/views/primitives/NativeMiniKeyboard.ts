// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { NativeMiniKeyboardViewStruct, NativeMiniKeyboard } from '@hs-generated/hosanna-ui/views/primitives/NativeMiniKeyboard-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { NativeMiniKeyboardState } from '@hs-generated/hosanna-ui/views/primitives/NativeMiniKeyboard-generated-struct';
export { NativeMiniKeyboardViewStruct, NativeMiniKeyboard };

import { layoutState, state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IROSGNodeEvent, ISGNDynamicMiniKeyboard } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewEvent, ViewEventHandler } from '../lib/view-api';

export interface NativeMiniKebyoardEvent extends ViewEvent<NativeMiniKeyboardView> {
  text: string;
}

/**
 * NativeMiniKeyboardView is a primitive view for displaying and interacting with a compact native on-screen keyboard.
 *
 * @remarks
 * - Supports placeholder text and text change events.
 * - Integrates with the native renderer for dynamic mini keyboard functionality.
 * - Handles focus and layout management.
 *
 * @example
 * ```typescript
 * NativeMiniKeyboard({ id: 'mini', placeholderText: 'Hello, World!' })
 *   .onTextChange((event) => {
 *     console.info(event.text);
 *   }),
 * ```
 */
@view('NativeMiniKeyboard')
export class NativeMiniKeyboardView<T extends NativeMiniKeyboardState = NativeMiniKeyboardState, R extends ISGNDynamicMiniKeyboard = ISGNDynamicMiniKeyboard> extends BaseView<T, R> {
  canReceiveFocus = true;
  /** Whether this is a composite view. */
  compositeView = false;
  /** Whether this view can receive native focus. */
  canReceiveNativeFocus = true;

  /** Callback for text change events. */
  @state onTextChange?: ViewEventHandler<NativeMiniKebyoardEvent>;
  /** Placeholder text to display when input is empty. */
  @state placeholderText = '';

  /** Default width of the mini keyboard view. */
  @layoutState width = 575;
  /** Default height of the mini keyboard view. */
  @layoutState height = 721;

  /**
   * Creates the native renderer for the mini keyboard view and sets up text observation.
   * @returns The dynamic mini keyboard renderer instance.
   */
  protected override createRenderer(): R {
    const keyboard = this.reserveRenderer('DynamicMiniKeyboard') as R;
    keyboard.observeFieldScoped('text', this.onKeyboardTextChange.bind(this))
    return keyboard;
  }

  protected override onReleaseRenderer(renderer: R): void {
    renderer.unobserveFieldScoped('text');
  }

  /**
   * Renders the view with the given state changes.
   * @param changes Partial state changes to apply.
   */
  override render(changes: Partial<T>): void {
    if (this.renderer) {
      if (changes.placeholderText) {
        if (this.renderer!.text !== changes.placeholderText) {
          this.renderer!.text = changes.placeholderText;
        }
      }
      delete changes.placeholderText;
    }
    super.render(changes);
  }

  /**
   * Lays out the mini keyboard view at the specified position and size.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    super.layoutAt(x, y, parentWidth, parentHeight);
  }

  /**
   * Handles text change events from the native mini keyboard renderer.
   * @param event The keyboard text change event.
   */
  private onKeyboardTextChange(event: IROSGNodeEvent<string>) {
    if (this.onTextChange) {
      this.onTextChange({
        type: 'keyboardTextChange',
        text: event.getData(),
        view: this
      });
    }
  }
}
