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
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { RokuInputClock } from '@hs-src/hosanna-bridge-targets/roku/RokuInputClock';
import type { ISGNTimer } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ViewManager } from '../../../lib/ViewManager';
import type { IHosannaScene } from '../../../hosanna-api';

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

  override registerInputAdapters(manager: IInputAdapterManager, app: BaseApp): void {
    const remote = new RokuRemoteInputAdapter();
    manager.registerAdapter(remote);
    if (__ROKU__ && !__ROKU_RENDER_LOOP_EVENT__ && !__ROKU_RENDER_LOOP_MAIN_THREAD__) {
      if (AppUtils.getBuildConfig<boolean>('roku.inputDrivenClock', false) === true) {
        const scene = GetGlobalAA().scene as IHosannaScene;
        // Custom Scene hosts need no new XML interface. Every Main tick writes true.
        if (!scene.hasField('hsMainClock') && !scene.addField('hsMainClock', 'boolean', true)) return;
        const timer = this.getSceneTimer();
        if (!timer) return;
        const clock = new RokuInputClock(app.timerService, timer, scene);
        app.timerService.frameClock?.stop();
        app.timerService.frameClock = clock;
        AppUtils.resolve<ViewManager>('viewManager').frameClock = clock;
        remote.frameClock = clock;
        clock.start();
      }
    }
  }

  /** Some Scene hosts already drive hs_app_tick with their own repeating Timer. */
  private getSceneTimer(): ISGNTimer | undefined {
    const field = AppUtils.getBuildConfig<string>('roku.hostFrameTimerField', '');
    if (!field) return CreateObject<ISGNTimer>('roSGNode', 'Timer');

    const timer = GetGlobalAA()[field] as ISGNTimer | undefined;
    let isTimer = false;
    try {
      if (timer) isTimer = timer.subtype() === 'Timer';
    } catch {
      // A host can have a non-SceneGraph object under the configured name.
    }
    if (!timer || !isTimer) {
      console.warn('Expected a SceneGraph Timer in the configured hostFrameTimerField. Keeping the current clock.');
      return undefined;
    }
    // A host can observe fire by BrightScript function name. Removing a scoped
    // Hosanna observer leaves that callback active if the Timer is reused.
    const sceneTimer = CreateObject<ISGNTimer>('roSGNode', 'Timer');
    if (sceneTimer) timer.control = 'stop';
    return sceneTimer;
  }
}
