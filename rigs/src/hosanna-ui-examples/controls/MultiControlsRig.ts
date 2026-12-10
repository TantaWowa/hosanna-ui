// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MultiControlsRigViewStruct, MultiControlsRig } from '@hs-generated/hosanna-ui-examples/controls/MultiControlsRig-generated-struct';

export { MultiControlsRigViewStruct, MultiControlsRig };


import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { CheckBox, CheckBoxEvent } from '@hs-src/hosanna-ui/views/controls/CheckBox';
import { ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { ComboBox } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

import { ViewState, ViewStruct, FocusChildChangeEvent } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { TextInput, TextInputType } from '@hs-src/hosanna-ui/views/controls/TextInput';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MultiControlsRigState extends ViewState {
}

@view('MultiControlsRig')
export class MultiControlsRigView extends BaseExampleScreenView<MultiControlsRigState> {
  @state isChecked1: boolean = false;
  @state isChecked2: boolean = false;


  protected override getViews(): ViewStruct<ViewState>[] {

    return [
      Rectangle({
        color: "#121B24",
        width: 1920,
        height: 1080
      }),

      Group([
        ScrollView([
          VGroup([
            Spacer({ height: 93 }),
            //Auto play and language
            HGroup([
              Label({
                text: 'Checkboxes ',
              }),

              VGroup([
                CheckBox({
                  text: "check me 1",
                  isChecked: this.isChecked1,
                  labelStyleKey: 'controls.Label.checkbox',
                  height: 48,
                })
                  .isInitialFocus()
                  .onCheckChange((event) => {
                    this.isChecked1 = event.isChecked;
                  }),
                CheckBox({
                  text: 'check me 2',
                  isChecked: this.isChecked2,
                  labelStyleKey: 'controls.Label.checkbox',
                  height: 48,
                })
                  .onCheckChange((event) => {
                    this.isChecked2 = event.isChecked;
                  }),
              ])
                .itemSpacing(24)
            ])
              .id('autoplay'),
            Spacer({ height: 81 }),
            HGroup([
              Label({
                text: "other label",
              }),

              ComboBox({
                selectedIndex: 0,
                width: 261,
                height: 63,
                placeholder: 'language',
                items: [{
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
              })
                .onSelectionChange((event) => {
                  this.onControlChange(event);
                })
              // .isInitialFocus()
            ])
              .id('language'),

            Spacer({ height: 81 }),

            Rectangle({
              color: '#2A323AD9',
              width: 925,
              height: 2
            }),

            Spacer({ height: 81 }),

            HGroup([
              Label({
                text: 'some buttons',
              }),

              HGroup([
                Button({
                  text: 'button2',
                  styleKey: 'controls.Button.primary',
                }),
                // .isInitialFocus(),

                Button({
                  text: 'button3',
                  styleKey: 'controls.Button.primary',
                }),
              ])
                .itemSpacing(3)
            ])
              .id('footer'),

            Spacer({ height: 80 }),
            VGroup([
              Label({
                text: 'some inputs',
              }),

              TextInput({
                placeholderText: 'Input',
                styleKey: 'controls.TextInput.default',
                height: 100,
                width: 800
              }),
              TextInput({
                placeholderText: 'Password',
                styleKey: 'controls.TextInput.default',
                inputType: TextInputType.Password,
                height: 100,
                width: 800
              }).onTextChange((event) => {
                console.info(event.text)
              }),
            ]).itemSpacing(20)
          ])
        ])
          .viewportHeight(861)
          .horizontalAlignment(ScrollHorizontalAlignment.None)
          .verticalAlignment(ScrollVerticalAlignment.Floating)
          .onFocusedChildChange((event: FocusChildChangeEvent) => {
            this.focusId = event.focusTarget.id;
            console.info('SCROLLABLE CHILD FOCUS CHANGE focus id');
          })
      ])
        .translation([576, 159])
    ];
  }


  onControlChange(event: ComboBoxEvent | CheckBoxEvent): void {
    console.info(`got event of type ${event.type}`);
  }
}