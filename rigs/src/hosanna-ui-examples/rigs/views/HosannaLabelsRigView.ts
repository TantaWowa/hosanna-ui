// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HosannaLabelsRigViewViewStruct, HosannaLabelsRigView } from '@hs-generated/hosanna-ui-examples/rigs/views/HosannaLabelsRigView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HosannaLabelsRigViewState } from '@hs-generated/hosanna-ui-examples/rigs/views/HosannaLabelsRigView-generated-struct';
export { HosannaLabelsRigViewViewStruct, HosannaLabelsRigView };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('HosannaLabelsRigView')
export class HosannaLabelsRigViewView extends BaseExampleScreenView<HosannaLabelsRigViewState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label()
          .id('fontLabelLarge')
          .fontKey('Large, 30')
          .color('#FF0000')
          .text('Large valid key'),
        Label()
          .fontKey('LargeBold')
          .color('#000000')
          .text('LargeBold valid key'),
        Label()
          .fontKey('Large, 55')
          .color('#00FF00')
          .text('Large, 55: valid key'),
        Label()
          .fontKey('LargeBold, 24')
          .color('#0000FF')
          .text('LargeBold, 24: valid key'),
        Label()
          .id('fontLabelCustom')
          .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf,42')
          .color('#FF00FF')
          .text('pkg:/assets/fonts/Roboto-Medium.ttf,42: valid key'),
        Label()
          .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf,18')
          .color('#FFFF00')
          .text('pkg:/assets/fonts/Roboto-Medium.ttf,18: valid key'),
        Label()
          .fontKey('pkg:/assets/fonts/Montserrat-Black.ttf,40')
          .color('#00FFFF')
          .text('pkg:/assets/fonts/Montserrat-Black.ttf,40: valid key'),
        Label()
          .fontKey('pkg:/assets/fonts/Montserrat-Light.ttf,40')
          .color('#000000')
          .text('pkg:/assets/fonts/Montserrat-Light.ttf,40: valid key'),
        Label()
          .fontKey('pkg:/assets/fonts/Roboto-Medium.ttf')
          .color('#FF0000')
          .text('pkg:/assets/fonts/Roboto-Medium.ttf: INVALID'),
        Label()
          .fontKey('')
          .color('#000000')
          .text('"": INVALID'),
        Label()
          .fontKey('pkg:/assets/fonts/Montserrat-Black.ttf')
          .color('#00FF00')
          .text('pkg:/assets/fonts/Montserrat-Black.ttf: INVALID'),
        Label()
          .fontKey('pkg:/assets/fonts/Montserrat-Light.ttf')
          .color('#0000FF')
          .text('pkg:/assets/fonts/Montserrat-Light.ttf: INVALID'),
      ])
        .height(800)
        .horizAlignment(SGHorizontalAlignment.Right)
        .vertAlignment(SGVerticalAlignment.Center),
    ];
  }
}
