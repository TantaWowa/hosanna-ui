// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ComboBoxCardViewStruct, ComboBoxCard } from '@hs-generated/hosanna-ui/views/controls/ComboBox/ComboBoxCard-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ComboBoxCardState } from '@hs-generated/hosanna-ui/views/controls/ComboBox/ComboBoxCard-generated-struct';
export { ComboBoxCardViewStruct, ComboBoxCard };

import { state, view } from '../../../lib/decorators';
import { BaseView } from '../../lib/BaseView';
import { ViewState, ViewStruct } from '../../lib/view-api';
import { Label } from '../../primitives/Label';
import { Image } from '../../primitives/Image';
import { IComboBoxItem } from '../../../hosanna-api';
import { ISGNGroup, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * ComboBoxCardView is a primitive view for displaying a single item in a ComboBox dropdown.
 *
 * @remarks
 * - Renders a label and an optional focus indicator.
 * - Supports custom text, color, alignment, and focus visuals.
 *
 * @example
 * ComboBoxCard({
 *   id: `comboBoxCard_${index}`,
 *   item,
 *   focusUri: this.getItemFocusUri(index),
 *   styleKey: 'controls.ComboBoxItem.default',
 *   width: this.width,
 *   height: this.height,
 *   customData: index,
 * })
 */
@view('ComboBoxCard')
export class ComboBoxCardView<T extends ComboBoxCardState = ComboBoxCardState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The ComboBox item to display. */
  @state item: IComboBoxItem = { label: '', value: '' };
  /** The text color for the label. */
  @state color = '';
  /** The horizontal alignment for the label. */
  @state horizontalAlignment = SGHorizontalAlignment.Left;
  /** The horizontal padding for the label. */
  @state horizPadding = { left: 0, right: 0 };
  /** The font key for the label. */
  @state titleFontKey = 'theme.fonts.text-bold-24';
  /** The focus indicator image URI. */
  @state focusUri = '';
  /** The focus indicator color. */
  @state focusColor = '';

  /** Indicates this is not a composite view. */
  compositeView = false;

  /**
   * Returns the view structure for rendering the ComboBoxCard.
   * @returns An array containing the label and focus indicator image.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        text: this.item.label,
        color: this.color,
        fontKey: this.titleFontKey,
        height: this.height,
        width: this.width - this.horizPadding.left - this.horizPadding.right,
        horizontalAlignment: this.horizontalAlignment,
        verticalAlignment: SGVerticalAlignment.Center,
        translation: [this.horizPadding.left, 0],
      }),

      Image({
        imageUri: this.focusUri,
        color: this.focusColor,
        width: this.width,
        height: this.height,
      })
    ];
  }
}