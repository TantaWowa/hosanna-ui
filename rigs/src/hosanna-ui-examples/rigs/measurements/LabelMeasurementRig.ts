// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LabelMeasurementRigViewStruct, LabelMeasurementRig } from '@hs-generated/hosanna-ui-examples/rigs/measurements/LabelMeasurementRig-generated-struct';

import { view } from '@hs-src/hosanna-ui/lib/decorators';


export { LabelMeasurementRigViewStruct, LabelMeasurementRig }
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LabelMeasurementRigState extends ViewState {
}

@view('LabelMeasurementRig')
export class LabelMeasurementRigView extends BaseExampleScreenView<LabelMeasurementRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    const labelStyle = {
      fontKey1: 'Medium,36',
      fontKey2: 'Medium,24',
      fontStyleKey1: 'theme.fonts.text-regular-24',
      fontStyleKey2: 'theme.fonts.text-bold-40',
    };
    return [
      Rectangle({
        width: 1920,
        height: 1080,
        color: '#000000',
      }),

      VGroup([
        Label({
          text: 'fontKey 1',
          fontKey: labelStyle.fontKey1,
        }),
        Label({
          text: 'fontKey 1',
          fontKey: labelStyle.fontKey1,
        }),
        Label({
          text: 'fontKey 2',
          fontKey: labelStyle.fontKey2,
        }),
        Label({
          text: 'fontStyleKey 1',
          fontStyleKey: labelStyle.fontStyleKey1,
        }),
        Label({
          text: 'fontStyleKey 1',
          fontStyleKey: labelStyle.fontStyleKey1,
        }),
        Label({
          text: 'No fontKey, no fontStyleKey',
        }),
        Label({
          text: 'fontStyleKey 2',
          fontStyleKey: labelStyle.fontStyleKey2,
        }),
        Label({
          text: 'fontKey 1, fontStyleKey 2',
          fontKey: labelStyle.fontKey1,
          fontStyleKey: labelStyle.fontStyleKey2,
        }),
        Label({
          text: 'fontStyleKey: theme.fonts.bitter-medium-45',
          fontStyleKey: 'theme.fonts.bitter-medium-45',
        }),
        Label({
          text: 'fontKey 1, fontStyleKey 2, fontKey 1, fontStyleKey 2, fontKey 1, fontStyleKey 2 fontKey 1, fontStyleKey 2 fontKey 1, fontStyleKey 2',
          color: '#ff6000',
          fontKey: labelStyle.fontKey1,
          fontStyleKey: labelStyle.fontStyleKey2,
          width: 700,
          lineSpacing: 3,
          wrap: true,
          maxLines: 2,
        }),
      ])
        .canReceiveFocus(true)
        .isInitialFocus()
        .itemSpacing(12)
        .translation([100, 100]),
    ];
  }
}