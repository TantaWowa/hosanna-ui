// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { LabelListViewStruct, LabelList } from '@hs-generated/hosanna-ui/views/controls/LabelList-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { LabelListState } from '@hs-generated/hosanna-ui/views/controls/LabelList-generated-struct';
export { LabelListViewStruct, LabelList };

import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { VGroup } from '../groups/VGroup';
import { Label } from '../primitives/Label';
import { JsonData } from '../../async/AsyncApi';

export interface LabelListEvent extends ViewEvent<LabelListView> {
  item: IIdentifiable;
};

/**
 * LabelListView is a composite view for displaying a list of labels.
 *
 * @remarks
 * - Renders a vertical group of labels from the provided items.
 * - Supports focus navigation and item selection.
 *
 */
@view('LabelList')
export class LabelListView<T extends LabelListState = LabelListState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  /**
   * The items to display in the label list.
   */
  @state items: IIdentifiable[] = [
    { title: 'I am with you', id: '1' },
    { title: 'Serra', id: '2' },
    { title: 'Mother Teresa All for Jesus', id: '3' },
    { title: 'J.R.R Tolkien', id: '4' },
    { title: 'ddd', id: '4' },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ] as any;

  /**
   * The field name to use for label text.
   */
  @state textField = 'title';

  /**
   * The font style key to use for labels.
   */
  @state labelFontStyleKey = 'theme.fonts.text-regular-24';

  /**
   * Event handler called when an item is selected.
   */
  @state onItemSelected?: ViewEventHandler<LabelListEvent>;
  // compositeView = false;

  /**
   * Returns the view structure for rendering the label list.
   * @returns An array containing a VGroup of Label views.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const items = this.getItems();
    return [
      VGroup(
        items.map(item =>
          Label({ text: (item as JsonData)[this.textField], fontStyleKey: this.labelFontStyleKey })
            .canReceiveFocus(true)
        )
      )
    ];
  }

  /**
   * Ensures the items array has at least 4 elements, filling with empty items if needed.
   * @returns The items to render, always at least 4.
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