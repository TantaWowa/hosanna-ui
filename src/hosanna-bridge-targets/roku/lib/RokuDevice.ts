import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { DeviceQuality } from '@hs-src/hosanna-bridge-core/device-api';
import { BaseHosannaDevice } from '../../common/device/HosannaDevice';


export class RokuDevice extends BaseHosannaDevice {
  getDeviceQuality(): DeviceQuality {

    const forcedDeviceQuality = AppUtils.getDebugFlag<DeviceQuality>('device.forcedDeviceQuality');
    if (forcedDeviceQuality) {
      console.info('Using forced device quality:', forcedDeviceQuality);
      return forcedDeviceQuality;
    }

    const graphics = this.deviceInfo.GetGraphicsPlatform();
    const model = this.deviceInfo.GetModel();

    // If it's not OpenGL, it can't do nice graphics
    if (graphics !== 'opengl') {
      console.info('openGL not supported, defaulting to low quality');
      return DeviceQuality.Low;
    }

    const highDevices = [
      '^382', '^394', '^392', '^44', '^46', '^48',
      '^70', '^9', '^A', '^C', '^E', '^G'
    ];

    if (this.isDeviceMatch(highDevices, model)) {
      return DeviceQuality.High;
    }

    const lowDevices = [
      // Too old
      '^2', // any 2xxx models are out

      // Too low spec
      '^30', '^31', '^32', '^33', '^34', '^35', '^36', '^37',
      '^D', '^H', '^5', '^8', '^42',

      // Buggy devices
      '^3600'
    ];

    if (this.isDeviceMatch(lowDevices, model)) {
      return DeviceQuality.Low;
    }

    // Defaulting to high for unknown/newer devices
    console.info(`Device is not recognized, defaulting to high quality for newer/unknown device: ${model}`);
    return DeviceQuality.High;
  }

  isDeviceMatch(patterns: string[], model: string): boolean {
    return patterns.some(pattern => new RegExp(pattern, 'i').test(model));
  }

}
