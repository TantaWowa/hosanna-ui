// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TwoLabelStyleRigViewStruct, TwoLabelStyleRig } from '@hs-generated/hosanna-ui-examples/rigs/styles/TwoLabelStyleRig-generated-struct';

// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { TwoLabelStyleRigState } from '@hs-generated/hosanna-ui-examples/rigs/styles/TwoLabelStyleRig-generated-struct';
export { TwoLabelStyleRigViewStruct, TwoLabelStyleRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';


import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

@view('TwoLabelStyleRig')
export class TwoLabelStyleRigView extends BaseExampleScreenView<TwoLabelStyleRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      HGroup([
        Label({
          text: 'Label 1',
          styleKey: 'controls.Label.TwoLabelStyleRig.Label1',
          id: 'label1',
          canReceiveFocus: true,
        })
          .isInitialFocus(true),

        Label({
          text: 'Label 2',
          styleKey: 'controls.Label.TwoLabelStyleRig.Label2',
          id: 'label2',
          canReceiveFocus: true,
        })
      ])
        .translation([300, 300])
    ];
  }
}