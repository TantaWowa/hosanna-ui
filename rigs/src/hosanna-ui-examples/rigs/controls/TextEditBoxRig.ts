// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TextEditBoxRigViewStruct, TextEditBoxRig } from '@hs-generated/hosanna-ui-examples/rigs/controls/TextEditBoxRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { TextEditBoxRigState } from '@hs-generated/hosanna-ui-examples/rigs/controls/TextEditBoxRig-generated-struct';
export { TextEditBoxRigViewStruct, TextEditBoxRig };
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { TextEditBox } from '@hs-src/hosanna-ui/views/controls/TextEditBox';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';

@view('TextEditBoxRig')
export class TextEditBoxRigView extends BaseExampleScreenView<TextEditBoxRigState> {
  @state text = 'Initial text';
  @state cursorPosition = 0;
  @state secureMode = false;
  @state multiline = false;

  private textCycleIndex = 0;
  private readonly textCycleValues = ['a', 'some text', 'some really long text'];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'TextEditBox Demo' }),
        TextEditBox({
          id: 'textEditBox',
          text: this.text,
          hintText: 'Enter text here',
          secureMode: this.secureMode,
          multiline: this.multiline,
          textFontSize: this.multiline ? 16 : 24,
          textPadding: 16,
          textLineHeight: 24,
          height: this.multiline ? 128 : 40,
          cursorPosition: this.cursorPosition,
          width: 400,
        }).onTextChange((event) => {
          this.text = event.text;
          this.cursorPosition = event.text.length;
        }),
        Spacer({ height: 40 }),
        HGroup([
          Button({ id: 'toggleMultiline', text: 'Toggle Multiline' })
            .onClick(() => {
              this.multiline = !this.multiline;
            }),
          Button({ id: 'toggleSecureMode', text: 'Toggle Secure Mode' })
            .onClick(() => {
              this.secureMode = !this.secureMode;
            }),
          Button({ id: 'changeText', text: 'Change Text' })
            .onClick(() => {
              this.textCycleIndex = (this.textCycleIndex + 1) % this.textCycleValues.length;
              const newText = this.textCycleValues[this.textCycleIndex];
              this.text = newText;
              this.cursorPosition = newText.length;
            }),
          Button({ id: 'clearText', text: 'Clear Text' })
            .onClick(() => {
              this.text = '';
              this.cursorPosition = 0;
            }),
          Button({ id: 'setCursorToEnd', text: 'Set Cursor to End' })
            .onClick(() => {
              this.cursorPosition = this.text.length;
            })
        ])
          .itemSpacing(15),
        HGroup([
          Button({ id: 'moveCursorLeft', text: 'Move Cursor Left' })
            .onClick(() => {
              this.cursorPosition = Math.max(0, this.cursorPosition - 1);
            }),
          Button({ id: 'moveCursorRight', text: 'Move Cursor Right' })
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
        Label({ id: this.text === 'Initial text' ? 'textValue' : 'textValue-updated', text: `Text: ${this.text}` }),
        Label({ id: 'cursorValue', text: `Cursor: ${this.cursorPosition}` }),
        Label({ id: 'secureValue', text: `Secure: ${this.secureMode}` })
      ])
        .itemSpacing(25)
        .translation([0, 200])
    ];
  }
}
