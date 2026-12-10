import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IoCContainer, IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { RokuSystemService } from '@hs-src/hosanna-bridge-targets/common/lib/RokuSystemService';
import { getCurrentWebFileSystem, WebFileSystem } from '@hs-src/hosanna-bridge-targets/web/device/WebFileSystem';
import { RokuPlatformStore } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuPlatformStore';
import { RokuDevice } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuDevice';
import { BuildConfig } from '../../../views/lib/BuildConfig';
import { BaseAppInitializer } from '../../common/app/AppInitializer';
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
import { createWebAssetBundleTaskManager } from '@hs-src/hosanna-bridge-targets/web/lib/WebAssetBundleRuntime';
import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';

/**
 * PlatformTaskAppInitializer extends BaseAppInitializer to provide web-specific
 * and task-specific IoC services and initialization for async tasks.
 *
 * @remarks
 * - Registers platform-specific services for web async task execution.
 * - Emulates Roku device and system services for the web platform.
 * - Allows for custom service overrides.
 */
export class PlatformTaskAppInitializer extends BaseAppInitializer {
  /**
   * Returns the platform-specific services for the web async task platform.
   * @returns The IOCServiceMap of web-specific services.
   */
  protected override getPlatformSpecificServices(): IOCServiceMap {
    const appContainer = GetGlobalAA().__hs_parent_aa?.__hs_ioc as IoCContainer | undefined;
    const fileSystem = appContainer
      ? appContainer.resolve<WebFileSystem>('fileSystem')
      : getCurrentWebFileSystem() ?? new WebFileSystem();
    return [
      { key: 'configurationLoader', clazz: ConfigurationLoader },
      { key: 'buildConfig', clazz: BuildConfig },
      { key: 'developerUtils', func: () => AppUtils.resolve('buildConfig') },
      { key: 'systemService', clazz: RokuSystemService },
      { key: 'timerService', clazz: TimerService },
      // Virtual Tasks share the application's filesystem, as physical Roku Tasks do.
      // A separate store can delete or miss files written by another Task.
      { key: 'fileSystem', value: fileSystem },
      {
        key: 'assetBundleTaskManager',
        func: () => createWebAssetBundleTaskManager(AppUtils.resolve<WebFileSystem>('fileSystem')),
      },
      // Web, right now, is emulating the Roku device!
      // If we were to target a different web platform, we would need to
      // change this to a different device.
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

  override createIOCContainer(customServiceMap: IOCServiceMap = []): IoCContainer {
    const container = super.createIOCContainer(customServiceMap);
    // AssetBundleCommands supports every platform, but the web task needs its
    // cache hydration and concurrency policy installed before the first command.
    container.resolve('assetBundleTaskManager');
    return container;
  }

  /**
   * Returns the default set of services for the IoC container.
   * @returns The default IOCServiceMap.
   */
  protected override getDefaultServices(): IOCServiceMap {
    return [
      { key: 'systemService', clazz: RokuSystemService },
      { key: 'systemMessageManager', clazz: SystemMessageManager },
    ];
  }
}
