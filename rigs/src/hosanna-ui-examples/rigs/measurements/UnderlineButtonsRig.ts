// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { UnderlineButtonsRigViewStruct, UnderlineButtonsRig } from '@hs-generated/hosanna-ui-examples/rigs/measurements/UnderlineButtonsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { UnderlineButtonsRigState } from '@hs-generated/hosanna-ui-examples/rigs/measurements/UnderlineButtonsRig-generated-struct';
export { UnderlineButtonsRigViewStruct, UnderlineButtonsRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { UnderlineButton } from './UnderlineButton';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('UnderlineButtonsRig')
export class UnderlineButtonsRigView extends BaseExampleScreenView<UnderlineButtonsRigState> {

  protected getViews(): ViewStruct<ViewState>[] {
    const buttons = [
      UnderlineButton({
        text: 'SIGN IN',
      }),
      UnderlineButton({
        text: 'CREATE ACCOUNT',
      }),
    ];

    return [
      Group([
        (HGroup(buttons))
          .itemSpacing(48)
          .id('buttonsGroup')
          .isInitialFocus()
          .translation([536, 90])
      ])
    ]
  }
}
