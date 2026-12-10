// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { InlineKeyboardScreenViewStruct, InlineKeyboardScreen } from '@hs-generated/hosanna-ui-examples/rigs/controls/InlineKeyboardScreen-generated-struct';

import { view } from '@hs-src/hosanna-ui/lib/decorators';


export { InlineKeyboardScreenViewStruct, InlineKeyboardScreen }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { NativeKeyboard } from '@hs-src/hosanna-ui/views/primitives/NativeKeyboard';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { NativeMiniKeyboard } from '@hs-src/hosanna-ui/views/primitives/NativeMiniKeyboard';
import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { PinPad } from '@hs-src/hosanna-ui/views/controls/PinPad';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InlineKeyboardScreenState extends ViewState {
}

@view('InlineKeyboardScreen')
export class InlineKeyboardScreenView extends BaseExampleScreenView<InlineKeyboardScreenState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      ScrollView([
        VGroup([
          NativeMiniKeyboard({ id: 'mini', placeholderText: 'Hello, World!' })
            .onTextChange((event) => {
              console.info(event.text);
            }),
          NativeKeyboard({ id: 'full', placeholderText: 'Hello, World!' })
            .onTextChange((event) => {
              console.info(event.text);
            }),
          PinPad({ id: 'pin', text: '' })
            .onTextChange((event) => {
              console.info(event.text);
            })
            .width(360)
            .height(72),
          Button({ id: 'submit', text: 'Submit' })
            .width(200)

        ])
      ]).translation([0, 200])
    ];
  }

}
