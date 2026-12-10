// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DeviceViewportConstantsRigViewStruct, DeviceViewportConstantsRig } from '@hs-generated/hosanna-ui-examples/rigs/device/DeviceViewportConstantsRig-generated-struct';

export { DeviceViewportConstantsRigViewStruct, DeviceViewportConstantsRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import {
  DeviceViewportMetrics,
  DeviceViewportRigBaseView,
  DeviceViewportRigState,
} from './DeviceViewportRigBase';
import { DevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';

@view('DeviceViewportConstantsRig')
export class DeviceViewportConstantsRigView extends DeviceViewportRigBaseView<DeviceViewportRigState> {
  protected readonly modeLabel = 'Measured viewport';

  protected getMetrics(preset: DevicePreset): DeviceViewportMetrics {
    return this.getMeasuredMetrics(preset);
  }
}
