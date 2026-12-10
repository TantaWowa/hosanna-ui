// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SafeAreaHeroBleedRigViewStruct, SafeAreaHeroBleedRig } from '@hs-generated/hosanna-ui-examples/rigs/device/SafeAreaHeroBleedRig-generated-struct';

export { SafeAreaHeroBleedRigViewStruct, SafeAreaHeroBleedRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { SafeArea } from '@hs-src/hosanna-ui/views/groups/SafeArea';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SafeAreaPresentation } from '@hs-src/hosanna-ui/views/screens/SafeAreaScreen';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SafeAreaHeroBleedRig')
export class SafeAreaHeroBleedRigView extends BaseExampleScreenView<ViewState> {
  protected override showUniversalBackButton = false;
  protected override safeAreaPresentation = SafeAreaPresentation.FullBleed;

  protected override getViews(): ViewStruct<ViewState>[] {
    const width = this.getRigDesignWidth();
    const height = this.getRigDesignHeight();
    const heroHeight = Math.round(height * 0.55);
    const contentWidth = Math.min(620, Math.max(280, width - 48));

    return [
      Group([
        Rectangle({ color: '#05070D', width, height }),
        Image({
          imageUri: 'pkg:/assets/images/rigs/paris.jpg',
          width,
          height: heroHeight,
          loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
        }),
        Rectangle({ color: '#05070DDD', width, height: Math.round(height * 0.5) })
          .translation([0, Math.round(height * 0.5)]),
        SafeArea([
          VGroup([
            Label({
              text: 'FULL-BLEED HERO',
              color: '#F4C9FF',
              width: contentWidth,
              height: 36,
              fontKey: '~theme.fonts.text-bold-18',
            }),
            Label({
              text: 'Let the image continue beneath the notch.',
              color: '#FFFFFF',
              width: contentWidth,
              height: 96,
              wrap: true,
              fontKey: '~theme.fonts.heading-32',
            }),
            Button({
              id: 'safeAreaHeroAction',
              text: 'Play safely',
              width: contentWidth,
              height: 58,
            }).isInitialFocus(),
          ])
            .itemSpacing(18)
            .translation([Math.round((width - contentWidth) / 2), Math.round(height * 0.58)]),
        ]).width(width).height(height),
      ]).width(width).height(height),
    ];
  }
}
