// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ButtonGroupViewStruct, ButtonGroup } from '@hs-generated/hosanna-ui/views/controls/ButtonGroup-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ButtonGroupState } from '@hs-generated/hosanna-ui/views/controls/ButtonGroup-generated-struct';
export { ButtonGroupViewStruct, ButtonGroup };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HGroup } from '../groups/HGroup';
import { VGroup } from '../groups/VGroup';
import { Button } from './Button';
import { Orientation } from '@hs-src/hosanna-bridge-core/api';
import { JsonData } from '../../async/AsyncApi';
import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';

/**
 * ButtonGroupView is a composite view for displaying a group of buttons, either horizontally or vertically.
 *
 * @remarks
 * - Supports dynamic items, custom text fields, and button styles.
 * - Handles item selection events.
 * - Can be rendered as a horizontal or vertical group.
 */
export interface ButtonGroupEvent extends ViewEvent<ButtonGroupView> {
  item: IIdentifiable;
};


@view('ButtonGroup')
export class ButtonGroupView<T extends ButtonGroupState = ButtonGroupState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /** The array of items to display as buttons. */
  @state items: IIdentifiable[] = [
    { title: 'Button 1' },
    { title: 'Button 2' },
    { title: 'Button 3' },
    { title: 'Button 4' },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ] as any;
  /** The field name to use for button text. */
  @state textField = 'title';
  /** The layout orientation (horizontal or vertical). */
  @state layout: Orientation = Orientation.Vertical;
  /** The style key to apply to each button. */
  @state buttonStyleKey = 'controls.Button.primary';
  @state onItemSelected?: ViewEventHandler<ButtonGroupEvent>;

  /**
   * Returns the child views for the button group, mapping each item to a Button.
   * Handles item selection and applies the specified layout orientation.
   * @returns An array with a single HGroup or VGroup containing the buttons.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const items = this.getItems();
    const buttons = items.map(item =>
      Button({ text: (item as JsonData)[this.textField], styleKey: this.buttonStyleKey })
        .canReceiveFocus(true)
        .onClick(() => {
          if (this.onItemSelected) {
            this.onItemSelected({
              view: this,
              item: item,
              type: 'itemSelected'
            });
          }
        })
    );

    return [
      this.layout === Orientation.Horizontal ? HGroup(buttons) : VGroup(buttons)
    ];
  }

  /**
   * Ensures the items array has at least 4 elements, filling with empty items if needed.
   * @returns The items array, padded or sliced to length 4.
   */
  private getItems() {
    const items = [...this.items];
    while (items.length < 4) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      items.push({ title: '', id: '' } as any);
    }
    return items.slice(0, 4);
  }
}
