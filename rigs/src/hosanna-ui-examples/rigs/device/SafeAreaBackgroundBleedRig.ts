// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SafeAreaBackgroundBleedRigViewStruct, SafeAreaBackgroundBleedRig } from '@hs-generated/hosanna-ui-examples/rigs/device/SafeAreaBackgroundBleedRig-generated-struct';

export { SafeAreaBackgroundBleedRigViewStruct, SafeAreaBackgroundBleedRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { SafeArea } from '@hs-src/hosanna-ui/views/groups/SafeArea';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SafeAreaPresentation } from '@hs-src/hosanna-ui/views/screens/SafeAreaScreen';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SafeAreaBackgroundBleedRig')
export class SafeAreaBackgroundBleedRigView extends BaseExampleScreenView<ViewState> {
  protected override showUniversalBackButton = false;
  protected override safeAreaPresentation = SafeAreaPresentation.FullBleed;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const contentWidth = Math.min(620, Math.max(280, width - 48));

    return [
      Group([
        Rectangle({ color: '#154C79', width, height }),
        Rectangle({ color: '#0E7490', width, height: Math.round(height * 0.48) }),
        Rectangle({ color: '#22D3EE33', width, height: 8 })
          .translation([0, Math.round(height * 0.48)]),
        SafeArea([
          VGroup([
            Label({
              text: 'FULL-BLEED BACKGROUND',
              color: '#A5F3FC',
              width: contentWidth,
              height: 36,
              fontKey: '~theme.fonts.text-bold-18',
            }),
            Label({
              text: 'Colour reaches every physical edge.',
              color: '#FFFFFF',
              width: contentWidth,
              height: 92,
              wrap: true,
              fontKey: '~theme.fonts.heading-32',
            }),
            Label({
              text: 'The background may draw under system UI. Labels and controls remain inside the interaction-safe area.',
              color: '#CFFAFE',
              width: contentWidth,
              height: 112,
              wrap: true,
              fontKey: '~theme.fonts.text-regular-16',
            }),
            Button({
              id: 'safeAreaBackgroundAction',
              text: 'Interactive content is safe',
              width: contentWidth,
              height: 58,
            }).isInitialFocus(),
          ])
            .itemSpacing(18)
            .translation([Math.round((width - contentWidth) / 2), Math.round(height * 0.16)]),
        ]).width(width).height(height),
      ]).width(width).height(height),
    ];
  }
}
