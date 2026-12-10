// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MaskGroupRigViewStruct, MaskGroupRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/MaskGroupRig-generated-struct';

export { MaskGroupRigViewStruct, MaskGroupRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ISGNGroup, ISGNMaskGroup, ISGNPoster, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MaskGroupRigState extends ViewState {
}

@view('MaskGroupRig')
export class MaskGroupRigView extends BaseExampleScreenView<MaskGroupRigState> {

  protected override createRenderer(): ISGNGroup {
    return this.createMaskedImages();
  }

  createMaskedImages() {
    const maskGroup1 = CreateObject<ISGNMaskGroup>('roSGNode', 'MaskGroup');
    maskGroup1.id = 'maskGroup1';
    maskGroup1.maskUri = 'pkg:/assets/images/mask.png';
    maskGroup1.maskSize = [300, 150];
    maskGroup1.translation = [120, 120];

    const poster1 = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    poster1.id = 'poster1';
    poster1.uri = 'pkg:/assets/images/pixel.png';
    poster1.blendColor = '#ff0000';
    poster1.width = 300;
    poster1.height = 150;
    maskGroup1.appendChild(poster1);

    const maskGroup2 = CreateObject<ISGNMaskGroup>('roSGNode', 'MaskGroup');
    maskGroup2.id = 'maskGroup1';
    maskGroup2.maskUri = 'pkg:/assets/images/mask.png';
    maskGroup2.maskSize = [200, 150];
    // maskGroup2.maskOffset = [50, 50];
    maskGroup2.translation = [450, 120];

    const poster2 = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    poster2.id = 'poster1';
    poster2.uri = 'pkg:/images/pixel.png';
    poster2.blendColor = '#fff000';
    poster2.width = 300;
    poster2.height = 150;
    maskGroup2.appendChild(poster2);

    const maskGroup3 = CreateObject<ISGNMaskGroup>('roSGNode', 'MaskGroup');
    maskGroup3.id = 'maskGroup1';
    maskGroup3.maskUri = 'pkg:/images/mask.png';
    maskGroup3.maskSize = [300, 150];
    maskGroup3.translation = [780, 120];

    const poster3 = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    poster3.id = 'poster1';
    poster3.uri = 'pkg:/images/pixel.png';
    poster3.blendColor = '#ff0fff';
    poster3.width = 300;
    poster3.height = 150;
    poster3.translation = [50, 0];
    maskGroup3.appendChild(poster3);

    const group1 = CreateObject<ISGNGroup>('roSGNode', 'Group');
    group1.translation = [120, 480];

    const poster4 = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    poster4.uri = 'pkg:/images/pixel.png';
    poster4.blendColor = '#ff0000';
    poster4.width = 300;
    poster4.height = 150;
    group1.appendChild(poster4);

    const group2 = CreateObject<ISGNGroup>('roSGNode', 'Group');
    group2.translation = [450, 480];

    const poster5 = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    poster5.id = 'poster1';
    poster5.uri = 'pkg:/images/pixel.png';
    poster5.blendColor = '#fff000';
    poster5.width = 300;
    poster5.height = 150;
    group2.appendChild(poster5);

    const group3 = CreateObject<ISGNGroup>('roSGNode', 'Group');
    group3.translation = [780, 480];

    const poster6 = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    poster6.id = 'poster1';
    poster6.uri = 'pkg:/images/pixel.png';
    poster6.blendColor = '#ff0fff';
    poster6.width = 300;
    poster6.height = 150;
    poster6.translation = [50, 0];
    group3.appendChild(poster6);

    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    rectangle.color = '#ded4d4';
    rectangle.id = 'testRectangle';
    rectangle.width = 1920;
    rectangle.height = 1080;

    rectangle.appendChild(maskGroup1);
    rectangle.appendChild(maskGroup2);
    rectangle.appendChild(maskGroup3);
    rectangle.appendChild(group1);
    rectangle.appendChild(group2);
    rectangle.appendChild(group3);
    return rectangle;
  }
}
