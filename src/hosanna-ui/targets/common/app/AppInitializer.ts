import { AsyncCommandHandler } from '../../../async/AsyncCommandHandler';
import { FocusManager } from '@hs-src/hosanna-bridge-lib/FocusManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IoCContainer, IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { RokuSystemService } from '@hs-src/hosanna-bridge-targets/common/lib/RokuSystemService';
import { InstancePool } from '../../../lib/InstancePool';
import { NodePool } from '../../../lib/NodePool';
import { ViewManager } from '../../../lib/ViewManager';
import { ViewBuilder } from '../../../views/lib/ViewBuilder';
import { ViewFragmentProvider } from '../../../views/lib/ViewFragmentProvider';
import { AppConfig } from '../../../views/lib/AppConfig';
import { NotificationCenter } from '../../../lib/NotificationCenter';
import { BuildConfig } from '../../../views/lib/BuildConfig';
import { ThumbnailManager } from '../../../lib/video/ThumbnailManager';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { BaseApp } from '../../../lib/BaseApp';
import { SharedRemoteDebugState } from '../../../lib/SharedRemoteDebugState';
import { TextToSpeechManager } from '@hs-src/hosanna-bridge-lib/TextToSpeechManager';
import { SharedDeeplinkInfo } from '../../../deeplinking/SharedDeeplinkInfo';
import { RokuDevice } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuDevice';
import { RemoteDebugClient } from '../../../lib/debugger/RemoteDebugClient';
import { RokuPlatformStore } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuPlatformStore';
import { HosannaDevicePlaybackInfo } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDevicePlaybackInfo';
import { AppPerformanceManager } from '@hs-src/hosanna-bridge-targets/common/device/AppPerformanceManager';
import { ConfigurationLoader } from '../../../lib/ConfigurationLoader';
import { ConfigurationValidator } from '../../../lib/ConfigurationValidator';
import { CollectionViewDSLManager } from '@hs-src/hosanna-list/CollectionViewDSLManager';
import { DataSourceRowLoadingManager } from '@hs-src/hosanna-list/DataSourceRowLoadingManager';
import { DummyObject } from '@hs-src/hosanna-ui/lib/DummyObject';
import { SystemMessageManager } from '@hs-src/hosanna-bridge-lib/SystemMessageManager';
import { RowCallbacksProvider } from '@hs-src/hosanna-list/RowCallbacksProvider';
import type { IInputAdapterManager } from '../../../lib/input/input-api';
import { AssetBundleManager } from '../../../lib/assets/AssetBundleManager';
import { FileManager } from '../../../lib/files/FileManager';
import { ImageCacher } from '../../../lib/images/ImageCacher';
import { RiveManager } from '../../../lib/rive/RiveManager';
import { OrientationController, UnsupportedOrientationPlatformAdapter } from '../../../lib/orientation/OrientationController';
import { KeyboardInsetsService, UnsupportedKeyboardInsetsPlatformAdapter } from '../../../lib/keyboard/KeyboardInsetsService';
import {
  HosannaDeviceCapabilities,
  HosannaDeviceUpdateManager,
  HosannaNetworkInfo,
} from '../../../lib/HosannaDeviceUpdateManager';
import {
  BasicAppLifecycleManager,
  BasicNetworkManager,
  SceneGraphFileTransferManager,
} from '@hs-src/hosanna-bridge-lib/system-services';
import { HosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { UnsupportedBrowserHistoryManager } from '@hs-src/hosanna-bridge-lib/browser-history';
import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';
import { MemoryPressureResponder } from '../../../lib/MemoryPressureResponder';

/**
 * BaseAppInitializer is the base class for initializing the app's IoC container and core services.
 *
 * @remarks
 * - Provides a default set of services for the application.
 * - Supports platform-specific and custom service overrides.
 * - Designed to be extended for platform-specific initialization.
 */
export class BaseAppInitializer {

  /**
   * Returns the default set of services for the IoC container.
   * @returns The default IOCServiceMap.
   */
  protected getDefaultServices(): IOCServiceMap {
    return [
      { key: 'configurationLoader', clazz: ConfigurationLoader },
      { key: 'configurationValidator', clazz: ConfigurationValidator },
      { key: 'buildConfig', clazz: BuildConfig },
      { key: 'developerUtils', func: () => AppUtils.resolve('buildConfig') },
      { key: 'systemService', clazz: RokuSystemService },
      { key: 'timerService', clazz: TimerService },
      { key: 'systemMessageManager', clazz: SystemMessageManager },
      { key: 'instancePool', clazz: InstancePool },
      { key: 'viewManager', clazz: ViewManager },
      { key: 'viewBuilder', clazz: ViewBuilder },
      { key: 'sharedHosannaDevicePlaybackInfo', clazz: HosannaDevicePlaybackInfo },
      { key: 'deviceLayout', clazz: HosannaDeviceLayoutInfo },
      { key: 'networkInfo', clazz: HosannaNetworkInfo },
      { key: 'deviceCapabilities', clazz: HosannaDeviceCapabilities },
      { key: 'memoryPressureManager', clazz: HosannaMemoryPressureManager },
      { key: 'memoryPressureResponder', clazz: MemoryPressureResponder },
      { key: 'deviceUpdateManager', clazz: HosannaDeviceUpdateManager },
      { key: 'deviceRegistry', clazz: DeviceRegistry },
      { key: 'hosannaDevice', clazz: RokuDevice },
      { key: 'platformStore', clazz: RokuPlatformStore },
      { key: 'remoteDebugClient', clazz: RemoteDebugClient },
      { key: 'textToSpeechManager', clazz: TextToSpeechManager },
      { key: 'focusManager', clazz: FocusManager },
      { key: 'appConfig', clazz: AppConfig },
      { key: 'fontManager', clazz: FontManager },
      { key: 'viewFragmentProvider', clazz: ViewFragmentProvider },
      { key: 'nodePool', clazz: NodePool },
      { key: 'notificationCenter', clazz: NotificationCenter },
      { key: 'asyncCommandHandler', clazz: AsyncCommandHandler },
      { key: 'thumbnailManager', clazz: ThumbnailManager },
      { key: 'sharedRemoteDebugState', clazz: SharedRemoteDebugState },
      { key: 'sharedDeeplinkInfo', clazz: SharedDeeplinkInfo },
      { key: 'collectionViewDSLManager', clazz: CollectionViewDSLManager },
      { key: 'dataSourceRowLoadingManager', clazz: DataSourceRowLoadingManager },
      { key: 'dummyObject', clazz: DummyObject },
      { key: 'appPerformanceManager', clazz: AppPerformanceManager },
      { key: 'rowCallbacksProvider', clazz: RowCallbacksProvider },
      { key: 'assetBundleManager', clazz: AssetBundleManager },
      { key: 'fileManager', clazz: FileManager },
      { key: 'imageCacher', clazz: ImageCacher },
      { key: 'riveManager', clazz: RiveManager },
      { key: 'orientationController', clazz: OrientationController },
      { key: 'orientationPlatformAdapter', clazz: UnsupportedOrientationPlatformAdapter },
      { key: 'keyboardInsetsService', clazz: KeyboardInsetsService },
      { key: 'keyboardInsetsPlatformAdapter', clazz: UnsupportedKeyboardInsetsPlatformAdapter },
      { key: 'fileTransferManager', clazz: SceneGraphFileTransferManager },
      { key: 'networkManager', clazz: BasicNetworkManager },
      { key: 'appLifecycleManager', clazz: BasicAppLifecycleManager },
      { key: 'browserHistoryManager', clazz: UnsupportedBrowserHistoryManager },
    ];
  }

  /**
   * Creates the IoC container, merging default, platform-specific, and custom services.
   * @param customServiceMap Custom services to override or extend the defaults.
   * @returns The initialized IoCContainer.
   */
  createIOCContainer(customServiceMap: IOCServiceMap = []): IoCContainer {
    const baseServices = this.getDefaultServices();
    const platformOverrides = this.getPlatformSpecificServices();

    // Merge in order: base <- platform <- custom
    const merged = this.mergeServices(
      this.mergeServices(baseServices, platformOverrides),
      customServiceMap
    );

    return new IoCContainer(merged);
  }

  /**
   * Merges the target service map into the source, replacing or appending services by key.
   * @param source The source IOCServiceMap.
   * @param target The target IOCServiceMap to merge in.
   * @returns The merged IOCServiceMap.
   */
  protected mergeServices(source: IOCServiceMap, target: IOCServiceMap): IOCServiceMap {
    const indexMap = new Map<string, number>();
    for (const [index, item] of source.entries()) {
      indexMap.set(item.key, index);
    }

    for (const item of target) {
      const index = indexMap.get(item.key);
      if (index !== undefined) {
        source[index].clazz = item.clazz;
        source[index].sgNode = item.sgNode;
        source[index].roNode = item.roNode;
        source[index].value = item.value;
        source[index].func = item.func;
      } else {
        source.push(item);
      }
    }

    return source;
  }

  /**
   * Returns platform-specific service overrides.
   * Override this method in subclasses to provide platform-specific services.
   * @returns The IOCServiceMap of platform-specific services.
   */
  protected getPlatformSpecificServices(): IOCServiceMap {
    return [];
  }

  /**
   * Hook called before the platform-specific launch sequence.
   * Override to perform additional initialization.
   * @param app The application instance.
   */
  beforePlatformLaunch(app: BaseApp): void {
    // Override in subclass if needed
  }

  /**
   * Hook called after the application launch sequence and app-owned onLaunch
   * work have completed.
   */
  afterPlatformLaunch(app: BaseApp): void {
    // Override in subclass if needed
  }

  /**
   * Registers platform-specific input adapters with the InputAdapterManager.
   * Override in platform subclasses to register adapters that import from
   * target-specific paths so Roku builds do not import browser modules.
   */
  registerInputAdapters?(manager: IInputAdapterManager, app: BaseApp): void;
}
