import { RokuSystemService } from '@hs-src/hosanna-bridge-targets/common/lib/RokuSystemService';
import {
  BaseAppInitializer,
} from '../../common/app/AppInitializer';
import { MeasurementUtils } from '../../../lib/MeasurementUtils';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import { RokuDevice } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuDevice';
import { RokuPlatformStore } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuPlatformStore';
import { RokuNetworkManager } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuNetworkManager';
import { RokuRemoteInputAdapter } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import type { IInputAdapterManager } from '../../../lib/input/input-api';
import type { BaseApp } from '../../../lib/BaseApp';
import { PlatformId, resolvePlatformCapabilitiesForId } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { HosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';

/**
 * @class PlatformAppInitializer
 * @extends BaseAppInitializer
 * @description Handles the initialization of platform-specific services for Roku devices.
 * This class is responsible for registering and configuring Roku-specific services
 * in the application's dependency injection container.
 */
export class PlatformAppInitializer extends BaseAppInitializer {
  /**
   * @method getPlatformSpecificServices
   * @protected
   * @override
   * @returns {IOCServiceMap} Returns an array of service configurations for Roku-specific services
   * @description Provides the platform-specific service configurations for Roku devices.
   * Registers the following services:
   * - systemService: RokuSystemService for handling Roku system operations
   * - deviceRegistry: DeviceRegistry for managing device registrations
   * - hosannaDevice: RokuDevice for Roku-specific device operations
   * - measurementUtils: MeasurementUtils for handling measurements and metrics
   */
  protected override getPlatformSpecificServices(): IOCServiceMap {
    return [
      { key: 'systemService', clazz: RokuSystemService },
      { key: 'deviceRegistry', clazz: DeviceRegistry },
      { key: 'deviceLayout', clazz: HosannaDeviceLayoutInfo },
      { key: 'hosannaDevice', clazz: RokuDevice },
      { key: 'platformStore', clazz: RokuPlatformStore },
      { key: 'networkManager', clazz: RokuNetworkManager },
      { key: 'measurementUtils', clazz: MeasurementUtils },
      { key: 'platformCapabilities', func: () => resolvePlatformCapabilitiesForId(PlatformId.Roku) },
    ];
  }

  override registerInputAdapters(manager: IInputAdapterManager, _app: BaseApp): void {
    manager.registerAdapter(new RokuRemoteInputAdapter());
  }
}
