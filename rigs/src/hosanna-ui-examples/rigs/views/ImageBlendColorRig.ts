// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageBlendColorRigViewStruct, ImageBlendColorRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageBlendColorRig-generated-struct';

export { ImageBlendColorRigViewStruct, ImageBlendColorRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ScrollView, ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';

@view('ImageBlendColorRig')
export class ImageBlendColorRigView extends BaseExampleScreenView<ViewState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    const testImageUri = 'pkg:/assets/images/icons/eye@res.png';
    const topOffset = 180;
    const contentWidth = 1440;
    const imageSize = 240;
    const sizes = { w: imageSize, h: imageSize };

    const samples: Array<{ label: string; color?: string }> = [
      { label: 'None (untinted)' },
      { label: '#ffffffff', color: '#ffffffff' },
      { label: '#ff0000ff', color: '#ff0000ff' },
      { label: '#00ff00ff', color: '#00ff00ff' },
      { label: '#0000ffff', color: '#0000ffff' },
      { label: '#000000ff', color: '#000000ff' },
      { label: '#808080ff', color: '#808080ff' },
      { label: '#ffff00ff', color: '#ffff00ff' },
      { label: '#00ffffff', color: '#00ffffff' },
      { label: '#ff00ffff', color: '#ff00ffff' }
    ];

    const cells = samples.map((sample, index) =>
      VGroup([
        Label({
          id: `imageBlendLabel${index}`,
          text: sample.label,
          color: '#ffffff',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,24',
          width: sizes.w,
          height: 52,
        }).canReceiveFocus(true),
        Image({
          id: `imageBlend${index}`,
          imageUri: testImageUri,
          width: sizes.w,
          height: sizes.h,
          ...(sample.color ? { color: sample.color } : {}),
          loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
          failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
          loadingBitmapOpacity: 1,
          failedBitmapOpacity: 1
        })
      ]).itemSpacing(12)
    );

    return [
      ScrollView([
        GridGroup(cells)
          .columns(3)
          .itemSpacing([60, 60])
      ])
        .horizontalAlignment(ScrollHorizontalAlignment.None)
        .verticalAlignment(ScrollVerticalAlignment.Floating)
        .viewportHeight(500)
        .viewportWidth(contentWidth)
        .translation([240, topOffset])
    ];
  }
}
