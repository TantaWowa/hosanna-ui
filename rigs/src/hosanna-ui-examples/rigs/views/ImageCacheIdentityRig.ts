// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageCacheIdentityRigViewStruct, ImageCacheIdentityRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageCacheIdentityRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ImageCacheIdentityRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageCacheIdentityRig-generated-struct';
export { ImageCacheIdentityRigViewStruct, ImageCacheIdentityRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('ImageCacheIdentityRig')
export class ImageCacheIdentityRigView extends BaseExampleScreenView<ImageCacheIdentityRigState> {
  @state iteration = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    const imageName = this.iteration % 2 === 0 ? 'red' : 'cyan';
    const imageUri = this.iteration % 2 === 0
      ? 'pkg:/assets/images/rigs/image-cache-red.png'
      : 'pkg:/assets/images/rigs/image-cache-cyan.png';
    return [
      VGroup([
        Label({
          id: 'imageCacheIteration',
          text: `Turn ${this.iteration}: ${imageName}`,
          color: '#ffffff',
          width: 0,
          height: 48,
        }),
        Image({
          id: 'imageCacheSubject',
          imageUri,
          color: '#ddddddff',
          width: 144,
          height: 144,
        }),
        Button({
          id: 'imageCacheNext',
          text: 'Replace image',
          styleKey: 'controls.Button.primary',
          width: 240,
          height: 56,
        }).isInitialFocus().onClick(() => { this.iteration += 1; }),
      ])
        .itemSpacing(28)
        .translation([240, 180]),
    ];
  }
}
