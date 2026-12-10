// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { NativeKeyboardViewStruct, NativeKeyboard } from '@hs-generated/hosanna-ui/views/primitives/NativeKeyboard-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { NativeKeyboardState } from '@hs-generated/hosanna-ui/views/primitives/NativeKeyboard-generated-struct';
export { NativeKeyboardViewStruct, NativeKeyboard };

import { layoutState, state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IROSGNodeEvent, ISGNDynamicKeyboard } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewEvent, ViewEventHandler } from '../lib/view-api';

/**
 * Event object for keyboard text change events in {@link NativeKeyboardView}.
 */
export interface NativeKebyoardEvent extends ViewEvent<NativeKeyboardView> {
  text: string;
}

/**
 * NativeKeyboardView is a primitive view for displaying a native on-screen keyboard.
 *
 * @remarks
 * - Supports placeholder text and text change events.
 * - Can receive native focus.
 *
 * @example
 * NativeKeyboard()
 *   .placeholderText('Enter text...')
 *   .onTextChange(event => {
 *     console.info('Text changed:', event.text);
 *   })
 */
@view('NativeKeyboard')
export class NativeKeyboardView<T extends NativeKeyboardState = NativeKeyboardState, R extends ISGNDynamicKeyboard = ISGNDynamicKeyboard> extends BaseView<T, R> {
  canReceiveFocus = true;
  /** Whether this is a composite view. */
  compositeView = false;
  /** Whether this view can receive native focus. */
  canReceiveNativeFocus = true;

  /** Callback for text change events. */
  @state onTextChange?: ViewEventHandler<NativeKebyoardEvent>;
  /** Placeholder text to display when input is empty. */
  @state placeholderText = '';

  /** Default width of the keyboard view. */
  @layoutState width = 1395;
  /** Default height of the keyboard view. */
  @layoutState height = 570;

  /**
   * Creates the native renderer for the keyboard view and sets up text observation.
   * @returns The dynamic keyboard renderer instance.
   */
  protected override createRenderer(): R {
    const keyboard = this.reserveRenderer('DynamicKeyboard') as R;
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
    super.render(changes);
  }

  /**
   * Lays out the keyboard view at the specified position and size.
   * @param x The x-coordinate.
   * @param y The y-coordinate.
   * @param parentWidth The width of the parent container.
   * @param parentHeight The height of the parent container.
   */
  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    super.layoutAt(x, y, parentWidth, parentHeight);
  }

  /**
   * Handles text change events from the native keyboard renderer.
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
