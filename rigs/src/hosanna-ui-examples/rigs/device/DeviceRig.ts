// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DeviceRigViewStruct, DeviceRig } from '@hs-generated/hosanna-ui-examples/rigs/device/DeviceRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DeviceRigState } from '@hs-generated/hosanna-ui-examples/rigs/device/DeviceRig-generated-struct';
export { DeviceRigViewStruct, DeviceRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { IHosannaDevicePlaybackInfo } from '@hs-src/hosanna-bridge-core/device-api';

@view('DeviceRig')
export class DeviceRigView extends BaseExampleScreenView<DeviceRigState> {

  @inject() hosannaDevice!: IHosannaDevice;
  @inject() sharedHosannaDevicePlaybackInfo!: IHosannaDevicePlaybackInfo;

  protected override getViews(): ViewStruct<ViewState>[] {
    const fourKSupport = this.sharedHosannaDevicePlaybackInfo.fourKSupportInfo;
    return [
      Label({
        text: `Device Info:
          Model: ${this.hosannaDevice.deviceInfo.GetModel()}
          UI Resolution: ${this.hosannaDevice.deviceInfo.GetUIResolution().name} (${this.hosannaDevice.deviceInfo.GetUIResolution().width}x${this.hosannaDevice.deviceInfo.GetUIResolution().height})\n\n
      4K Support:
            Supported: ${fourKSupport.isDeviceSupported}
            isCorrectOutputMode: ${fourKSupport.isCorrectOutputMode}
            isHDCPEnabled: ${fourKSupport.isHDCPEnabled}
            canDecode4KHEVC: ${fourKSupport.canDecode4KHEVC}
            canDecode4KVP9: ${fourKSupport.canDecode4KVP9}
          `,
        wrap: true,
        width: 1000,
        translation: [120, 120]
      })
    ];
  }
}