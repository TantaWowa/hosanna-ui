// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VoiceTextEditBoxRigViewStruct, VoiceTextEditBoxRig } from '@hs-generated/hosanna-ui-examples/rigs/controls/VoiceTextEditBoxRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VoiceTextEditBoxRigState } from '@hs-generated/hosanna-ui-examples/rigs/controls/VoiceTextEditBoxRig-generated-struct';
export { VoiceTextEditBoxRigViewStruct, VoiceTextEditBoxRig };
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { NativeVoiceTextEditBox, NativeVoiceTextEditBoxEvent, } from '@hs-src/hosanna-ui/views/controls/NativeVoiceTextEditBox';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';

@view('VoiceTextEditBoxRig')
export class VoiceTextEditBoxRigView extends BaseExampleScreenView<VoiceTextEditBoxRigState> {
  @state text = 'Initial text';
  @state cursorPosition = 0;
  @state secureMode = false;

  private textCycleIndex = 0;
  private readonly textCycleValues = ['a', 'some text', 'some really long text'];
  @state isDictating: boolean = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'VoiceTextEditBox Demo' }),
        //Can only have one text edit box on screen at once
        NativeVoiceTextEditBox({
          id: 'textEditBox',
          text: this.text,
          hintText: 'Enter text here',
          secureMode: this.secureMode,
          cursorPosition: this.cursorPosition,
          width: 900,
        }).onDictatingChange((event: NativeVoiceTextEditBoxEvent) => {
          this.isDictating = event.isDictating === true;
        }).onTextChange(event => {
          this.text = event.text!;
        }),
        Spacer({ height: 80 }),
        HGroup([
          Button({ text: 'Toggle Secure Mode' })
            .onClick(() => {
              this.secureMode = !this.secureMode;
            }).isInitialFocus(),
          Button({ text: 'Change Text' })
            .onClick(() => {
              this.textCycleIndex = (this.textCycleIndex + 1) % this.textCycleValues.length;
              const newText = this.textCycleValues[this.textCycleIndex];
              this.text = newText;
              this.cursorPosition = newText.length;
            }),
          Button({ text: 'Clear Text' })
            .onClick(() => {
              this.text = '';
              this.cursorPosition = 0;
            }),
          Button({ text: 'Set Cursor to End' })
            .onClick(() => {
              this.cursorPosition = this.text.length;
            })
        ])
          .itemSpacing(15),
        HGroup([
          Button({ text: 'Move Cursor Left' })
            .onClick(() => {
              this.cursorPosition = Math.max(0, this.cursorPosition - 1);
            }),
          Button({ text: 'Move Cursor Right' })
            .onClick(() => {
              this.cursorPosition = Math.min(this.text.length, this.cursorPosition + 1);
            })
        ])
          .itemSpacing(15),
        HGroup([
          Button({ text: 'Set Text Color' })
            .onClick(() => {
              // Toggle text color - would need renderer access
            }),
          Button({ text: 'Set Hint Color' })
            .onClick(() => {
              // Toggle hint color
            }),
          Button({ text: 'Toggle Clear on Down' })
            .onClick(() => {
              // TODO: Add clearOnDownKey state to rig if needed
            })
        ])
          .itemSpacing(15),
        Label({ text: `Text: ${this.text}` }),
        Label({ text: `Cursor: ${this.cursorPosition}` }),
        Label({ text: `Secure: ${this.secureMode}` }),
        Label({ text: `Dictating: ${this.isDictating}` })
      ])
        .itemSpacing(25)
        .translation([0, 200])
    ];
  }
}
