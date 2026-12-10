// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VGroupMeasurementRigViewStruct, VGroupMeasurementRig } from '@hs-generated/hosanna-ui-examples/rigs/measurements/VGroupMeasurementRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VGroupMeasurementRigState } from '@hs-generated/hosanna-ui-examples/rigs/measurements/VGroupMeasurementRig-generated-struct';
export { VGroupMeasurementRigViewStruct, VGroupMeasurementRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

@view('VGroupMeasurementRig')
export class VGroupMeasurementRigView extends BaseExampleScreenView<VGroupMeasurementRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          id: 'label_1',
          text: 'And Solomon assigned seventy thousand men to bear burdens and eighty thousand to quarry in the hill country, and three thousand six hundred to oversee them.',
          width: 1101,
          wrap: true,
          fontStyleKey: "theme.fonts.bitter-medium-45",
        }),

        Label({
          id: 'label_2',
          text: 'him cedar to build himself a house to dwell in, so deal with me.',
          wrap: true,
          width: 1101,
          fontStyleKey: "theme.fonts.bitter-medium-45",
        })
      ])
        .itemSpacing(39)
    ];
  }
}