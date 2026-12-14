// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { VoiceTextButtonViewStruct, VoiceTextButton } from '@hs-generated/hosanna-ui/views/controls/VoiceTextButton-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import type { VoiceTextButtonState } from '@hs-generated/hosanna-ui/views/controls/VoiceTextButton-generated-struct';
export { VoiceTextButtonViewStruct, VoiceTextButton };
import { ViewStatus } from '../../hosanna-api';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ViewStruct, ViewState, ViewEventHandler } from '../lib/view-api';
import { Group } from '../groups/Group';
import { Label } from '../primitives/Label';
import { NativeVoiceTextEditBox, NativeVoiceTextEditBoxEvent } from './NativeVoiceTextEditBox';
import { Rectangle } from '../primitives/Rectangle';

@view('VoiceTextButton')
export class VoiceTextButtonView extends BaseView<VoiceTextButtonState> {
  @state text = '';
  @state onTextChange?: ViewEventHandler<NativeVoiceTextEditBoxEvent>;
  compositeView = false;

  protected override updateViewStatus(viewStatus: ViewStatus) {
    if (this.activeViewStatus === viewStatus) return;
    super.updateViewStatus(viewStatus);
    // The prompt and mic read focus directly, even when no style is applied.
    this.makeDirty('isFocused');
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          width: 400,
          height: 40,
          color: '#000000',
        }),
        Label({
          text: 'Press MIC button to speak, or type',
          width: 400,
          opacity: 0,
          color: '#ffffff',
          height: 40,
          translation: [0, 0],
        }).hidden(!this.isFocused),
        Rectangle({
          id: 'fakeMicButton',
          width: 40,
          height: 40,
          opacity: 0,
          color: this.isFocused ? '#aaaaaa' : '#ffffff',
          translation: [400 - 45, 5],
        }),
        NativeVoiceTextEditBox({
          id: 'voiceTextEditBox',
          text: this.text,
          hintText: 'Enter text here',
          secureMode: false,
          cursorPosition: 0,
          voiceEnabled: true,
          opacity: 1,
          width: 400,
        }).onTextChange(event => {
          this.onTextChange?.(event);
        })
      ])
    ];
  }
}