// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ComboBoxRigViewStruct, ComboBoxRig } from '@hs-generated/hosanna-ui-examples/controls/ComboBoxRig-generated-struct';

export { ComboBoxRigViewStruct, ComboBoxRig };





import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ComboBox } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

const PRIMARY_COMBO_ITEMS = [
  { label: 'foo', value: 'foo' },
  { label: 'bar', value: 'bar' },
  { label: 'baz', value: 'baz' },
];

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ComboBoxRigState extends ViewState {
}

@view('ComboBoxRig')
export class ComboBoxRigView extends BaseExampleScreenView<ComboBoxRigState> {
  @state private selectedValue = 'foo';
  @state private selectedIndex = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          ComboBox({
            id: 'comboBox1',
            selectedIndex: this.selectedIndex,
            width: 261,
          height: 63,
          placeholder: 'foo',
          items: PRIMARY_COMBO_ITEMS,
          styleKey: 'controls.ComboBox.default',
          isDropdownOpen: false
        }).isInitialFocus()
          .onSelectionChange((event) => {
            this.selectedIndex = event.index;
            this.selectedValue = PRIMARY_COMBO_ITEMS[event.index]?.value ?? '';
          }),
        ComboBox({
          id: 'comboBox2',
          selectedIndex: 1,
          width: 261,
          height: 63,
          translation: [0, 100],
          placeholder: 'language',
          items: [
            {
              label: 'english',
              value: 'en'
            },
            {
              label: 'french',
              value: 'fr'
            },
            {
              label: 'german',
              value: 'de'
            }

          ],
          styleKey: 'controls.ComboBox.default',
          isDropdownOpen: false
        }),
          HGroup([
            Button({
              text: 'another button'
          })
        ])
        ]).itemSpacing(50),
        Button({
          id: 'comboTrailingButton',
          text: 'another button'
        }),
        Label({ id: 'comboSelectionStatus', text: `Selected: ${this.selectedValue}` })
      ])
      // .isInitialFocus()
      // .isInitialFocus()
    ];
  }

}
