// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ButtonRigViewStruct, ButtonRig } from '@hs-generated/hosanna-ui-examples/controls/ButtonRig-generated-struct';

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

export { ButtonRigViewStruct, ButtonRig }

import { ViewState, ViewStruct, FocusEvent } from '@hs-src/hosanna-ui/views/lib/view-api';


import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
// import { HGroup } from '@hs-src/hosanna-ui/src/hosanna-ui/views/groups/HGroup';
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ButtonRigState extends ViewState {
}

@view('ButtonRig')
export class ButtonRigView extends BaseExampleScreenView<ButtonRigState> {
  @state private activationCount = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Spacer({ height: 100 }),
        HGroup([
          Button({ id: 'playButton' }).height(64).text('Continue').width(200)
            .onClick(() => this.activationCount++),
          Button({ id: 'restart' })
            .height(64)
            .collapsed(true)
            .text('Restart')
            .width(200),
        ]),
        HGroup([
          Button({ id: 'playButton2' }).height(64).text('Continue').width(200),
          Button({ id: 'restart2' })
            .height(64)
            .collapsed(true)
            .text('Restart')
            .width(200),
        ])
          .onFocus((event: FocusEvent) => {
            event.nextFocusId = 'playButton2';
          })
      ]).translation([300, 100])

        .itemSpacing(30),
      Label({
        id: 'buttonActivationStatus',
        text: `Activated: ${this.activationCount}`,
      }).translation([300, 500]),
    ];
  }
}
