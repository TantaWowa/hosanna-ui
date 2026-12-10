// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ImageRigViewStruct, ImageRig } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ImageRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/ImageRig-generated-struct';
export { ImageRigViewStruct, ImageRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

type ImageRigLocalState = ImageRigState & {
  localSuccessStatus?: string;
  remoteSuccessStatus?: string;
  localFailStatus?: string;
  remoteFailStatus?: string;
};

@view('ImageRig')
export class ImageRigView extends BaseExampleScreenView<ImageRigLocalState> {
  @state localSuccessStatus: string = 'Loading';
  @state remoteSuccessStatus: string = 'Loading';
  @state localFailStatus: string = 'Loading';
  @state remoteFailStatus: string = 'Loading';

  protected override getViews(): ViewStruct<ViewState>[] {
    const labelWidth = 360;
    const imageSize = 300;

    return [
      GridGroup([
        // Local success
        VGroup([
          Label({
            text: 'Local image (success)',
            color: '#ffffff',
            width: labelWidth,
            height: 40
          }),
          Image({
            id: 'localSuccess',
            imageUri: 'pkg:/assets/images/icons/eye@res.png',
            loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
            failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
            loadingBitmapOpacity: 1,
            failedBitmapOpacity: 1,
            width: imageSize,
            height: imageSize,
            onLoadStatusChange: (e) => this.setState({ localSuccessStatus: this.statusTextFor(e.status) })
          }),
          Label({
            text: this.localSuccessStatus,
            color: '#ffffff',
            width: labelWidth,
            height: 40
          })
        ]).itemSpacing(12),

        // Remote success
        VGroup([
          Label({
            text: 'Remote image (success)',
            color: '#ffffff',
            width: labelWidth,
            height: 40
          }),
          Image({
            id: 'remoteSuccess',
            imageUri: 'http://192.0.2.30:5173/assets/images/icons/eye@res.png',
            loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
            failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
            loadingBitmapOpacity: 1,
            failedBitmapOpacity: 1,
            width: imageSize,
            height: imageSize,
            onLoadStatusChange: (e) => this.setState({ remoteSuccessStatus: this.statusTextFor(e.status) })
          }),
          Label({
            text: this.remoteSuccessStatus,
            color: '#ffffff',
            width: labelWidth,
            height: 40
          })
        ]).itemSpacing(12),

        // Local failure
        VGroup([
          Label({
            text: 'Local image (failure)',
            color: '#ffffff',
            width: labelWidth,
            height: 40
          }),
          Image({
            id: 'localFail',
            imageUri: 'pkg:/assets/images/icons/does-not-exist@res.png',
            loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
            failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
            loadingBitmapOpacity: 1,
            failedBitmapOpacity: 1,
            width: imageSize,
            height: imageSize,
            onLoadStatusChange: (e) => this.setState({ localFailStatus: this.statusTextFor(e.status) })
          }),
          Label({
            text: this.localFailStatus,
            color: '#ffffff',
            width: labelWidth,
            height: 40
          })
        ]).itemSpacing(12),

        // Remote failure
        VGroup([
          Label({
            text: 'Remote image (failure)',
            color: '#ffffff',
            width: labelWidth,
            height: 40
          }),
          Image({
            id: 'remoteFail',
            imageUri: 'http://192.0.2.130:5173/assets/images/icons/NOT_THERE@res.png',
            loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
            failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
            loadingBitmapOpacity: 1,
            failedBitmapOpacity: 1,
            width: imageSize,
            height: imageSize,
            onLoadStatusChange: (e) => this.setState({ remoteFailStatus: this.statusTextFor(e.status) })
          }),
          Label({
            text: this.remoteFailStatus,
            color: '#ffffff',
            width: labelWidth,
            height: 40
          })
        ]).itemSpacing(12)
      ])
        .columns(2)
        .itemSpacing([80, 80])
        .translation([240, 180])
    ];
  }

  private statusTextFor(status: SGImageLoadStatus): string {
    switch (status) {
      case SGImageLoadStatus.None: return 'None';
      case SGImageLoadStatus.Loading: return 'Loading';
      case SGImageLoadStatus.Ready: return 'Ready';
      case SGImageLoadStatus.Failed: return 'Failed';
      default: return `${status}`;
    }
  }
}
