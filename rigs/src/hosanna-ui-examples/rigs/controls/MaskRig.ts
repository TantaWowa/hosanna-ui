// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MaskRigViewStruct, MaskRig } from '@hs-generated/hosanna-ui-examples/rigs/controls/MaskRig-generated-struct';

export { MaskRigViewStruct, MaskRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Mask } from '@hs-src/hosanna-ui/views/groups/Mask';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MaskRigState extends ViewState {
}

@view('MaskRig')
export class MaskRigView extends BaseExampleScreenView<MaskRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    const bitmapMask = Mask([
        Rectangle({
          id: 'tvBitmapMaskSource',
          color: '#DCE7F2',
          width: 300,
          height: 150,
        }),

        Image({
          imageUri: 'pkg:/assets/images/hosanna-logo@res.jpg',
          width: 300,
          height: 150,
          translation: [100, 0],
        }),

        Label({
          text: 'We are the masked images',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,20',
          color: '#ff00ff',
          width: 300,
          height: 150,
          horizontalAlignment: SGHorizontalAlignment.Center,
          verticalAlignment: SGVerticalAlignment.Center,
          wrap: true,
        })
      ])
        .id('tvBitmapMask')
        .maskUri('pkg:/assets/images/mask.png')
        .maskSize([300, 150]);

      // Shape mask: rounded rect from theme.shapes.maskRounded
      // An exact-size solid background isolates shape-mask geometry from
      // platform-specific poster scaling behavior.
    const roundedMask = Mask([
        Rectangle({
          id: 'tvRoundedMaskSource',
          color: '#DCE7F2',
          width: 300,
          height: 150,
        }),

        Image({
          imageUri: 'pkg:/assets/images/hosanna-logo@res.jpg',
          width: 300,
          height: 150,
        }),

        Label({
          text: 'Rounded shape mask',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,20',
          color: '#ff00ff',
          width: 300,
          height: 150,
          horizontalAlignment: SGHorizontalAlignment.Center,
          verticalAlignment: SGVerticalAlignment.Center,
          wrap: true,
        })
      ])
        .id('tvRoundedMask')
        .shapeStyle('maskRounded')
        .maskSize([300, 150]);

      // Shape mask: circle (pill on square rect) from theme.shapes.maskCircle
    const circleMask = Mask([
        Rectangle({
          id: 'tvCircleMaskSource',
          color: '#DCE7F2',
          width: 150,
          height: 150,
        }),

        Image({
          imageUri: 'pkg:/assets/images/hosanna-logo@res.jpg',
          width: 150,
          height: 150,
        })
      ])
        .id('tvCircleMask')
        .shapeStyle('maskCircle')
        .maskSize([150, 150]);

      // Precedence: shapeStyle must win over the declared maskUri bitmap
    const precedenceMask = Mask([
        Rectangle({
          id: 'tvMaskPrecedenceSource',
          color: '#DCE7F2',
          width: 300,
          height: 150,
        }),

        Image({
          imageUri: 'pkg:/assets/images/hosanna-logo@res.jpg',
          width: 300,
          height: 150,
        }),

        Label({
          text: 'shapeStyle wins over maskUri',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,20',
          color: '#ff00ff',
          width: 300,
          height: 150,
          horizontalAlignment: SGHorizontalAlignment.Center,
          verticalAlignment: SGVerticalAlignment.Center,
          wrap: true,
        })
      ])
        .id('tvMaskPrecedence')
        .shapeStyle('maskRounded')
        .maskUri('pkg:/assets/images/mask.png')
        .maskSize([300, 150]);

    return [
      bitmapMask.translation([300, 120]),
      roundedMask.translation([300, 340]),
      circleMask.translation([700, 340]),
      precedenceMask.translation([300, 560]),
    ];
  }
}
