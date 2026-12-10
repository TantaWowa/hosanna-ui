// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HosannaStyledLabelsRigViewViewStruct, HosannaStyledLabelsRigView } from '@hs-generated/hosanna-ui-examples/rigs/views/HosannaStyledLabelsRigView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HosannaStyledLabelsRigViewState } from '@hs-generated/hosanna-ui-examples/rigs/views/HosannaStyledLabelsRigView-generated-struct';
export { HosannaStyledLabelsRigViewViewStruct, HosannaStyledLabelsRigView };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { NextViewFocus, ResizeEvent, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { TextInput, TextInputEvent } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { CheckBox } from '@hs-src/hosanna-ui/views/controls/CheckBox';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { CheckBoxEvent } from '@hs-src/hosanna-ui/views/controls/CheckBox';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('HosannaStyledLabelsRigView')
export class HosannaStyledLabelsRigViewView extends BaseExampleScreenView<HosannaStyledLabelsRigViewState> {
  focusId = 'button1';
  @state labelFontKey = 'theme.fonts.test-regular';
  @state text = '';
  @state checked = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        VGroup([
          HGroup([
            Button({
              id: 'button1', text: 'Regular',
              backgroundColor: '~theme.colors.white'
            })
              .styleKey('controls.Button.fontButtonNonExisting')
              // .styleKey('controls.Button.fontButton')
              .iconUri('https://www.google.com')
              .onFocus(() => {
                this.labelFontKey = 'theme.fonts.test-regular2';
              })
              .onClick(() => {
                throw new Error('button1 test error');
              }),
            Button({ id: 'button2', text: 'Light' })
              .styleKey('controls.Button.fontButton')
              .onFocus(() => {
                this.labelFontKey = 'theme.fonts.test-light';
              })
              .onClick(() => {
                throw new Error('button2 test error');
              }),
            Button({ id: 'button2', text: 'Bold' })
              .styleKey('controls.Button.fontButton')
              .onFocus(() => {
                this.labelFontKey = 'theme.fonts.test-bold';
              })
              .onClick(() => {
                throw new Error('button3 test error');
              }),
          ])
            .nextFocusMap({
              down: 'checkbox',
            })
            .onResize((event: ResizeEvent) => {
              console.info('HGROUP resized', event.width, event.height);
            }),
          Spacer({ height: 20 }),
          TextInput({ placeholderText: 'Enter text here', text: this.text })
            .height(80)
            .onTextChange((event: TextInputEvent) => {
              this.text = event.text;
            }),
          Spacer({ height: 20 }),
          Spacer({ height: 20 }),
          CheckBox({ id: 'checkbox', isChecked: this.checked, text: 'Check me' }).onCheckChange((event: CheckBoxEvent) => {
            this.checked = event.isChecked;
          }),
          Spacer({ height: 20 }),
          Label()
            .fontStyleKey(`${this.labelFontKey}1`)
            .onResize((event: ResizeEvent) => {
              console.info('Label resized', event.width, event.height);
            })
            .text(`${this.labelFontKey}1`),
          Label().fontStyleKey(`${this.labelFontKey}2`).text(`${this.labelFontKey}2`),
          Label().fontStyleKey(`${this.labelFontKey}3`).text(`${this.labelFontKey}3`),
          Label().fontStyleKey(`${this.labelFontKey}4`).text(`${this.labelFontKey}4`),
          Label({ id: 'LABEL' }).fontStyleKey(`${this.labelFontKey}5`).text(`${this.labelFontKey}5`),
        ])
          .onResize((event: ResizeEvent) => {
            console.info('VGROUP resized', event.width, event.height);
          })
          .nextFocusMap({
            down: 'checkbox',
            default: NextViewFocus.Maintain,
          }),
      ]),
    ];
  }
}
