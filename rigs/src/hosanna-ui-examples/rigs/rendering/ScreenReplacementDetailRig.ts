// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScreenReplacementDetailRigViewStruct, ScreenReplacementDetailRig } from '@hs-generated/hosanna-ui-examples/rigs/rendering/ScreenReplacementDetailRig-generated-struct';

export { ScreenReplacementDetailRigViewStruct, ScreenReplacementDetailRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('ScreenReplacementDetailRig')
export class ScreenReplacementDetailRigView extends BaseExampleScreenView<ViewState> {
  protected override showUniversalBackButton = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const margin = 80;
    const buttonStyleKey = 'controls.Button.springboard';

    return [
      Group([
        Rectangle({ width, height, color: '#172554FF' }),
        Label({
          id: 'screenReplacementDetailTitle',
          text: 'REPLACEMENT SCREEN',
          width: width - margin * 2,
          height: 72,
          color: '#FFFFFFFF',
          fontKey: '~theme.fonts.heading-32',
        }).translation([margin, 120]),
        Label({
          id: 'screenReplacementDetailStatus',
          text: 'Local deterministic detail. Back must restore the prior screen and focus.',
          width: width - margin * 2,
          height: 112,
          color: '#BFDBFEFF',
          wrap: true,
          fontKey: '~theme.fonts.text-regular-16',
        }).translation([margin, 220]),
        Button({
          id: 'screenReplacementBack',
          text: 'Back',
          width: Math.min(420, width - margin * 2),
          height: 64,
        })
          .styleKey(buttonStyleKey)
          .translation([margin, 370])
          .onClick(() => this.dismiss())
          .isInitialFocus(),
      ]).id('screenReplacementDetailRoot').width(width).height(height),
    ];
  }
}
