// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ComboBoxButtonViewStruct, ComboBoxButton } from '@hs-generated/hosanna-ui/views/controls/ComboBox/ComboBoxButton-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ComboBoxButtonState } from '@hs-generated/hosanna-ui/views/controls/ComboBox/ComboBoxButton-generated-struct';
export { ComboBoxButtonViewStruct, ComboBoxButton }

import { layoutState, state, view } from '../../../lib/decorators';
import { BaseView } from '../../lib/BaseView';
import { ViewState, ViewStruct } from '../../lib/view-api';
import { Image } from '../../primitives/Image';
import { Rectangle } from '../../primitives/Rectangle';
import { Label } from '../../primitives/Label';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { ISGNGroup, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { DropdownPosition } from '../../../hosanna-api';
import { AnimationFieldBinding } from '../../../lib/animation';

/**
 * ComboBoxButtonView is a primitive view for displaying a button in a ComboBox.
 *
 * @remarks
 * - Renders a button with text, icon, and background.
 * - Supports focus, click, and dropdown open state.
 *
 * @example
 * ComboBoxButton({
 *   id: 'button',
 *   text: buttonText,
 *   width: this.width,
 *   height: this.height,
 *   titleFontKey: this.buttonTitleFontKey,
 *   color: this.color,
 *   backgroundColor: this.backgroundColor,
 *   backgroundUri: this.backgroundUri,
 *   focusUri: this.buttonFocusUri,
 *   focusColor: this.buttonFocusColor,
 *   isOpened: this.isDropdownOpen,
 *   horizPadding: this.horizPadding,
 *   iconUri: this.iconUri,
 *   iconColor: this.iconColor,
 *   dropdownPosition: this.dropdownPosition,
 * })
 *   .isInitialFocus()
 *   .onClick(() => this.isDropdownOpen = !this.isDropdownOpen)
 *   .focusMap({
 *     down: this.dropdownPosition === DropdownPosition.Bottom ? 'cardsContainer' : undefined,
 *     up: this.dropdownPosition === DropdownPosition.Top ? 'cardsContainer' : undefined,
 *     default: undefined
 *   })
 */
@view('ComboBoxButton')
export class ComboBoxButtonView<T extends ComboBoxButtonState = ComboBoxButtonState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The button text. */
  @state text = '';
  /** The text color. */
  @state color = '#ffffff';
  /** The icon image URI. */
  @state iconUri = '';
  /** The icon color. */
  @state iconColor = '#ffffff';
  /** The icon size as [width, height]. */
  @state iconSize = [21, 21];
  /** The background image URI. */
  @state backgroundUri = '';
  /** The background color. */
  @state backgroundColor = '#ffffff';
  /** The focus color. */
  @state focusColor = '';
  /** The focus image URI. */
  @state focusUri = '';
  /** The font key for the button title. */
  @state titleFontKey = 'Medium,30';
  /** The button width. */
  @layoutState width = 261;
  /** The button height. */
  @layoutState height = 63;
  /** The horizontal padding for the button. */
  @layoutState horizPadding = { right: 33, left: 33 };
  /** Whether the dropdown is opened. */
  @state isOpened = false;
  /** The dropdown position (top or bottom). */
  @state dropdownPosition = DropdownPosition.Bottom;
  /** Event handler for button click. */
  @state onClick = () => { };

  /** Indicates this is not a composite view. */
  compositeView = false;
  /** Gap between label and icon. */
  private labelIconGap = 9;

  /**
   * Returns the view structure for rendering the ComboBoxButton.
   * @returns An array of image and label views.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.width;
    const height = this.height;
    const initialRotation = this.dropdownPosition === DropdownPosition.Top ? 0 : 3.1415926;
    return [
      this.backgroundUri ? Image({
        id: 'backgroundImage',
        imageUri: this.backgroundUri,
        color: this.backgroundColor,
        width: width,
        height: height,
      }) : Rectangle({
        id: 'backgroundImage',
        color: this.backgroundColor,
        width,
        height,
      }),

      this.iconUri ? Image({
        id: 'iconImage',
        imageUri: this.iconUri,
        color: this.iconColor,
        width: this.iconSize[0],
        height: this.iconSize[1],
        scaleRotateCenter: [this.iconSize[0] / 2, this.iconSize[1] / 2],
        rotation: this.isOpened ? initialRotation : initialRotation + 3.1415926,
        translation: [width - this.iconSize[0] - this.horizPadding.right, (height - this.iconSize[1]) / 2],
      }) : Label({
        id: 'iconImage',
        text: this.isOpened ? '▴' : '▾',
        color: this.iconColor,
        fontKey: this.titleFontKey,
        width: this.iconSize[0],
        height,
        verticalAlignment: SGVerticalAlignment.Center,
        translation: [width - this.iconSize[0] - this.horizPadding.right, 0],
      }),

      //FIXME - there's some funky focus stuff going on
      // Image({
      //   imageUri: this.focusUri,
      //   color: this.focusColor,
      //   width: width,
      //   height: height,
      // }),

      Label({
        id: 'label',
        text: this.text,
        color: this.color,
        fontKey: this.titleFontKey,
        width: width - this.horizPadding.right - this.horizPadding.left - this.iconSize[0] - this.labelIconGap,
        height: height,
        verticalAlignment: SGVerticalAlignment.Center,
        translation: [this.horizPadding.left, 0],
      })
    ];
  }

  /**
   * Measures the ComboBoxButton view.
   */
  override measure() {
    this.calculatedWidth = this.width;
    this.calculatedHeight = this.height;
  }

  /**
   * Handles key events for the ComboBoxButton (triggers click on OK).
   * @param keyEvent The key event.
   */
  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Ok && keyEvent.isKeyPress) {
      if (this.onClick) {
        this.onClick();
        keyEvent.preventDefault = true;
      }
    }
    super.onInputEvent(keyEvent);
  }

  override getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (prop === 'color') {
      return [{ view: this.getSubView('label')!, field: 'color' }];
    } else if (prop === 'backgroundColor') {
      return [{ view: this.getSubView('backgroundImage')!, field: 'color' }];
    } else if (prop === 'iconColor') {
      return [{ view: this.getSubView('iconImage')!, field: 'color' }];
    }
    return super.getAnimationPropsForStateProperty(prop);
  }

}
