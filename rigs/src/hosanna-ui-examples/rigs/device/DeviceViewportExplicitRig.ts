// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DeviceViewportExplicitRigViewStruct, DeviceViewportExplicitRig } from '@hs-generated/hosanna-ui-examples/rigs/device/DeviceViewportExplicitRig-generated-struct';

export { DeviceViewportExplicitRigViewStruct, DeviceViewportExplicitRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import {
  DeviceViewportMetrics,
  DeviceViewportRigBaseView,
  DeviceViewportRigState,
} from './DeviceViewportRigBase';
import { DevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';

@view('DeviceViewportExplicitRig')
export class DeviceViewportExplicitRigView extends DeviceViewportRigBaseView<DeviceViewportRigState> {
  protected readonly modeLabel = 'Device viewport';

  protected getMetrics(preset: DevicePreset): DeviceViewportMetrics {
    return this.getExplicitMetrics(preset);
  }
}
