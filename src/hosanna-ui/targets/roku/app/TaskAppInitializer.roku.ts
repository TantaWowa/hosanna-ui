import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { RokuSystemService } from '@hs-src/hosanna-bridge-targets/common/lib/RokuSystemService';
import { RokuPlatformStore } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuPlatformStore';
import { RokuDevice } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuDevice';
import { BuildConfig } from '../../../views/lib/BuildConfig';
import {
  BaseAppInitializer,
} from '../../common/app/AppInitializer';
import { ConfigurationValidator } from '@hs-src/hosanna-ui/lib/ConfigurationValidator';
import { ConfigurationLoader } from '@hs-src/hosanna-ui/lib/ConfigurationLoader';
import { SystemMessageManager } from '@hs-src/hosanna-bridge-lib/SystemMessageManager';
import { HosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import { TextToSpeechManager } from '@hs-src/hosanna-bridge-lib/TextToSpeechManager';
import { SharedDeeplinkInfo } from '@hs-src/hosanna-ui/deeplinking/SharedDeeplinkInfo';
import {
  HosannaDeviceCapabilities,
  HosannaDeviceUpdateManager,
  HosannaNetworkInfo,
} from '@hs-src/hosanna-ui/lib/HosannaDeviceUpdateManager';
import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';

/**
 * @class PlatformTaskAppInitializer
 * @extends BaseAppInitializer
 * @description Handles the initialization of platform-specific services for the Roku platform.
 * This class is responsible for setting up the dependency injection container with Roku-specific services.
 */
export class PlatformTaskAppInitializer extends BaseAppInitializer {
  /**
   * @method getPlatformSpecificServices
   * @protected
   * @override
   * @returns {IOCServiceMap} Returns an array of service mappings for Roku-specific services
   * @description Provides the platform-specific service configurations for the Roku platform.
   * Includes services for development utilities, system operations, timing, device registry, and Roku device management.
   */
  protected override getPlatformSpecificServices(): IOCServiceMap {
    return [
      { key: 'configurationLoader', clazz: ConfigurationLoader },
      { key: 'configurationValidator', clazz: ConfigurationValidator },
      { key: 'buildConfig', clazz: BuildConfig },
      { key: 'developerUtils', func: () => AppUtils.resolve('buildConfig') },
      { key: 'developerutils', func: () => AppUtils.resolve('buildConfig') },
      { key: 'systemService', clazz: RokuSystemService },
      { key: 'timerService', clazz: TimerService },
      { key: 'fileSystem', roNode: 'roFileSystem' },
      { key: 'deviceRegistry', clazz: DeviceRegistry },
      { key: 'deviceLayout', clazz: HosannaDeviceLayoutInfo },
      { key: 'networkInfo', clazz: HosannaNetworkInfo },
      { key: 'deviceCapabilities', clazz: HosannaDeviceCapabilities },
      { key: 'memoryPressureManager', clazz: HosannaMemoryPressureManager },
      { key: 'deviceUpdateManager', clazz: HosannaDeviceUpdateManager },
      { key: 'hosannaDevice', clazz: RokuDevice },
      { key: 'platformStore', clazz: RokuPlatformStore },
      { key: 'sharedDeeplinkInfo', clazz: SharedDeeplinkInfo },
      { key: 'textToSpeechManager', clazz: TextToSpeechManager },
    ];
  }

  /**
   * @method getDefaultServices
   * @protected
   * @override
   * @returns {IOCServiceMap} Returns an array of default service mappings
   * @description Provides the default service configurations that are always required.
   * Currently includes only the RokuSystemService as a default service.
   */
  protected override getDefaultServices(): IOCServiceMap {
    return [
      { key: 'systemService', clazz: RokuSystemService },
      { key: 'systemMessageManager', clazz: SystemMessageManager },
    ];
  }
}
