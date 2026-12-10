// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { PosterRigViewStruct, PosterRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/PosterRig-generated-struct';

export { PosterRigViewStruct, PosterRig };

import {
  SGHorizontalAlignment,
  SGImageLoadDisplayMode,
  SGVerticalAlignment,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface PosterRigState extends ViewState {}

@view('PosterRig')
export class PosterRigView extends BaseExampleScreenView<PosterRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    const left = 50;
    const top = 150;
    const contentWidth = 900;
    const gap = 50;
    const posterWidth = 250;
    const posterHeight = 300;

    return [
      VGroup([
        Label({
          id: 'posterPrimitiveTitle',
          text: 'Poster primitive parity',
          width: contentWidth,
          height: 72,
          color: '#FFFFFFFF',
          fontKey: `pkg:/assets/fonts/Poppins-Medium.ttf,${34}`,
        }),
        HGroup([
          Image({
            id: 'posterPrimitiveUntinted',
            imageUri: 'pkg:/assets/images/rigs/paris.jpg',
            width: posterWidth,
            height: posterHeight,
            loadDisplayMode: SGImageLoadDisplayMode.ScaleToFit,
          }),
          Image({
            id: 'posterPrimitiveGreenZoom',
            imageUri: 'pkg:/assets/images/rigs/london.jpg',
            color: '#00FF00FF',
            width: posterWidth,
            height: posterHeight,
            loadDisplayMode: SGImageLoadDisplayMode.ScaleToZoom,
          }),
          Image({
            id: 'posterPrimitiveBlueFill',
            imageUri: 'pkg:/assets/images/rigs/paris.jpg',
            color: '#0000FFFF',
            width: posterWidth,
            height: posterHeight,
            loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
          }),
        ]).itemSpacing(gap),
        Label({
          id: 'posterPrimitiveCaption',
          text: 'untinted fit / green zoom / blue fill',
          width: contentWidth,
          height: 56,
          wrap: true,
          color: '#CFE5FFFF',
          fontKey: 'pkg:/assets/fonts/Poppins-Regular.ttf,22',
          horizontalAlignment: SGHorizontalAlignment.Center,
          verticalAlignment: SGVerticalAlignment.Center,
        }),
      ])
        .itemSpacing(40)
        .translation([left, top]),
    ];
  }
}
