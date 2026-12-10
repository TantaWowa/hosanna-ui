// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageDisplayModeRigViewStruct, ImageDisplayModeRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageDisplayModeRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ImageDisplayModeRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageDisplayModeRig-generated-struct';
export { ImageDisplayModeRigViewStruct, ImageDisplayModeRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import {
  SGHorizontalAlignment,
  SGImageLoadDisplayMode,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';

@view('ImageDisplayModeRig')
export class ImageDisplayModeRigView extends BaseExampleScreenView<ImageDisplayModeRigState> {
  @state private imageUri: string = 'pkg:/assets/images/video/thumbnail-background-fhd.png';

  protected override getViews(): ViewStruct<ViewState>[] {
    const frameSize = 320;
    const items: Array<{
      label: string;
      mode: SGImageLoadDisplayMode;
      width: number;
      height: number;
      color?: string;
      opacity?: number;
    }> = [
      { label: 'LimitSize', mode: SGImageLoadDisplayMode.LimitSize, width: 280, height: 180 },
      { label: 'NoScale', mode: SGImageLoadDisplayMode.NoScale, width: 260, height: 160 },
      { label: 'ScaleToZoom', mode: SGImageLoadDisplayMode.ScaleToZoom, width: 340, height: 200 },
      { label: 'ScaleToFit', mode: SGImageLoadDisplayMode.ScaleToFit, width: 300, height: 220 },
      { label: 'ScaleToFill', mode: SGImageLoadDisplayMode.ScaleToFill, width: 300, height: 160 },
      {
        label: 'Centered + tint + opacity',
        mode: SGImageLoadDisplayMode.ScaleToFit,
        width: 180,
        height: 240,
        color: '#49D6C8CC',
        opacity: 0.72,
      },
    ];

    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111FFF' }),
        Label({
          id: 'renderingPostersTitle',
          text: 'Poster scale, size, centering, tint and opacity contracts',
          color: '#FFFFFFFF',
          width: 1760,
          height: 52,
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,34',
        }).translation([80, 28]),
        GridGroup(
          items.map(({ label, mode, width, height, color, opacity }, index) =>
            VGroup([
            Label({
              id: `imageDisplayModeLabel${index}`,
              text: label,
              color: '#CFE5FFFF',
              width: 360,
              height: 42,
              fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,22',
              horizontalAlignment: SGHorizontalAlignment.Center,
            }),
            Group([
              Rectangle({
                id: `imageDisplayModeFrame${index}`,
                width: frameSize,
                height: frameSize,
                color: '#263850FF',
              }),
              Image({
                id: `imageDisplayMode${index}`,
                imageUri: this.imageUri,
                width,
                height,
                color: color ?? '#FFFFFFFF',
                opacity: opacity ?? 1,
                loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
                failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
                loadingBitmapOpacity: 1,
                failedBitmapOpacity: 1,
                loadDisplayMode: mode,
              }).translation([
                Math.floor((frameSize - width) / 2),
                Math.floor((frameSize - height) / 2),
              ]),
            ]).id(`imageDisplayModeSurface${index}`).width(frameSize).height(frameSize),
          ]).width(360).itemSpacing(12)
          )
        )
          .id('renderingPostersGrid')
          .columns(3)
          .itemSpacing([180, 44])
          .translation([180, 110]),
      ]).id('renderingPostersRoot'),
    ];
  }
}
