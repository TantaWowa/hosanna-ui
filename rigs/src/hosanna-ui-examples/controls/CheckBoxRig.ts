// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CheckBoxRigViewStruct, CheckBoxRig } from '@hs-generated/hosanna-ui-examples/controls/CheckBoxRig-generated-struct';

export { CheckBoxRigViewStruct, CheckBoxRig };


import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { CheckBox, CheckBoxEvent } from '@hs-src/hosanna-ui/views/controls/CheckBox';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CheckBoxRigState extends ViewState {
}

@view('CheckBoxRig')
export class CheckBoxRigView extends BaseExampleScreenView<CheckBoxRigState> {
  @state isChecked1: boolean = false;
  @state isChecked2: boolean = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [

      VGroup([
        CheckBox({
          id: 'checkBox1',
          text: 'check me',
          isChecked: this.isChecked1,
          labelStyleKey: 'controls.Label.checkbox',
          height: 48,
        })
          .isInitialFocus()
          .onCheckChange((event) => {
            this.isChecked1 = event.isChecked;
          }),
        Label({
          id: 'checkBoxStatus',
          text: `Checked: ${this.isChecked1}, ${this.isChecked2}`,
        }),
        CheckBox({
          id: 'checkBox2',
          text: 'check me',
          isChecked: this.isChecked2,
          labelStyleKey: 'controls.Label.checkbox',
          height: 48,
        })
          .onCheckChange((event) => {
            this.isChecked2 = event.isChecked;
          }),
      ]).itemSpacing(200)
        .id('hGroup')
    ];
  }

  onControlChange(event: CheckBoxEvent): void {
    if (event.view.id === 'checkBox1') {
      this.isChecked1 = event.isChecked;
    }
    if (event.view.id === 'checkBox2') {
      this.isChecked2 = event.isChecked;
    }
  }

}
