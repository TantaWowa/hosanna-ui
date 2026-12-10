import { WebFileSystem } from '@hs-src/hosanna-bridge-targets/web/device/WebFileSystem';
import { WebPersistentStore } from '@hs-src/hosanna-bridge-targets/web/device/WebPersistentStore';
import { WebAppLifecycleManager } from '@hs-src/hosanna-bridge-targets/web/device/WebAppLifecycleManager';
import { registerFont } from '@hs-src/hosanna-bridge-targets/web/lib/WebFontService';
import { WebSystemService } from '@hs-src/hosanna-bridge-targets/web/lib/WebSystemService';
import { BaseAppInitializer } from '../../common/app/AppInitializer';
import { MeasurementUtils } from '../../../lib/MeasurementUtils';
import type { BaseApp } from '../../../lib/BaseApp';
import type { IInputAdapterManager, IUIInputAdapter } from '../../../lib/input/input-api';
import { WebKeyboardInputAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/input/WebKeyboardInputAdapter';
import { WebKeyboardRokuInputAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/input/WebKeyboardRokuInputAdapter';
import { WebDebugInputAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/input/WebDebugInputAdapter';
import { WebMouseInputAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/input/WebMouseInputAdapter';
import { WebMouseTouchAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/input/WebMouseTouchAdapter';
import { WebTouchInputAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/input/WebTouchInputAdapter';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import { WebDevice } from '@hs-src/hosanna-bridge-targets/web/lib/WebDevice';
import { RokuPlatformStore } from '@hs-src/hosanna-bridge-targets/roku/lib/RokuPlatformStore';
import { RokuRemoteInputAdapter } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import { resolveWebPlatformCapabilities } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { resolveWebInputAdapterProfile } from './web-input-adapter-profile';
import { WebOrientationPlatformAdapter } from '@hs-src/hosanna-bridge-targets/web/lib/WebOrientationPlatformAdapter';
import { getCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { HosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import { notifyWebAppReady } from '@hs-src/hosanna-bridge-targets/web/lib/WebAssetBundleRuntime';
import { WebDeviceEmulationState } from '@hs-src/hosanna-bridge-targets/web/device-emulation/WebDeviceEmulationState';
import { WebEmulatedNetworkManager } from '@hs-src/hosanna-bridge-targets/web/device-emulation/WebEmulatedNetworkManager';
import { WebBrowserHistoryManager } from '@hs-src/hosanna-bridge-targets/web/lib/WebBrowserHistoryManager';

/**
 * PlatformAppInitializer extends BaseAppInitializer to provide web-specific IoC services and initialization.
 *
 * @remarks
 * - Registers platform-specific services for web, such as file system, persistent store, and font service.
 * - Emulates Roku device for web platform.
 * - Registers custom fonts before platform launch.
 */
export class WebPlatformAppInitializer extends BaseAppInitializer {
  /**
   * Returns the platform-specific services for the web platform.
   * @returns The IOCServiceMap of web-specific services.
   */
  protected override getPlatformSpecificServices(): IOCServiceMap {
    const platformCapabilities = resolveWebPlatformCapabilities();
    const services: IOCServiceMap = [
      { key: 'systemService', clazz: WebSystemService },
      { key: 'fileSystem', clazz: WebFileSystem },
      { key: 'persistentStore', clazz: WebPersistentStore },
      // WebDevice preserves Roku-emulation behavior while exposing browser screen metrics.
      { key: 'deviceRegistry', clazz: DeviceRegistry },
      { key: 'deviceLayout', clazz: HosannaDeviceLayoutInfo },
      { key: 'hosannaDevice', clazz: WebDevice },
      { key: 'platformStore', clazz: RokuPlatformStore },
      { key: 'measurementUtils', clazz: MeasurementUtils },
      { key: 'platformCapabilities', value: platformCapabilities },
      { key: 'appLifecycleManager', clazz: WebAppLifecycleManager },
      { key: 'orientationPlatformAdapter', clazz: WebOrientationPlatformAdapter },
      { key: 'browserHistoryManager', clazz: WebBrowserHistoryManager },
    ];
    if (__DEV__) {
      if (this.shouldRegisterWebDeviceEmulationInputs()) {
        // Development emulation is intentionally separate from immutable
        // PlatformCapabilities. Compile-time dead-code elimination removes the
        // state, profile catalog, and emulated managers from production builds.
        services.push(
          { key: 'webDeviceEmulationState', clazz: WebDeviceEmulationState },
          { key: 'networkManager', clazz: WebEmulatedNetworkManager },
        );
      }
    }
    return services;
  }

  protected shouldRegisterWebDeviceEmulationInputs(): boolean {
    return true;
  }

  /**
   * Called before the platform-specific launch sequence.
   * Registers custom fonts for the web platform.
   * @param app The application instance.
   */
  override beforePlatformLaunch(app: BaseApp): void {
    this.registerAvailableLegacyFonts();
  }

  override afterPlatformLaunch(_app: BaseApp): void {
    notifyWebAppReady();
  }

  /**
   * FIXME - this should be automatic.
   */
  override registerInputAdapters(manager: IInputAdapterManager, app: BaseApp): void {
    const adapterConfig = {
      getRootView: () => app.getInputRootView(),
      getRemoteDebugClient: () => (app as unknown as { remoteDebugClient: undefined }).remoteDebugClient,
    };

    const adapterProfile = resolveWebInputAdapterProfile(this.getAdapterSearch());

    for (const adapterName of ['rokuRemote', 'webKeyboardRoku', 'webKeyboard', 'webDebug', 'webMouse', 'webMouseTouch', 'webTouch', 'touch']) {
      manager.unregisterAdapter(adapterName);
    }

    const registeredAdapters = new Set<string>();
    const registerAdapter = (adapter: IUIInputAdapter, enabled = true): void => {
      if (registeredAdapters.has(adapter.name)) return;
      adapter.enabled = enabled;
      manager.registerAdapter(adapter);
      registeredAdapters.add(adapter.name);
    };

    if (adapterProfile.isRokuEmulationEnabled || adapterProfile.isKeyboardRokuEnabled) {
      registerAdapter(new RokuRemoteInputAdapter());
    }

    if (adapterProfile.isKeyboardRokuEnabled) {
      registerAdapter(new WebKeyboardRokuInputAdapter());
    }
    if (adapterProfile.isWebKeyboardEnabled) {
      registerAdapter(new WebKeyboardInputAdapter());
    }
    if (adapterProfile.isDebugEnabled) {
      registerAdapter(new WebDebugInputAdapter(adapterConfig));
    }
    if (adapterProfile.isMouseEnabled) {
      registerAdapter(new WebMouseInputAdapter(adapterConfig));
    }
    if (adapterProfile.isTouchEnabled) {
      registerAdapter(new WebTouchInputAdapter(adapterConfig));
    }
    if (adapterProfile.isMouseTouchEnabled) {
      registerAdapter(new WebMouseTouchAdapter(adapterConfig));
    }

    if (__DEV__) {
      if (this.shouldRegisterWebDeviceEmulationInputs()) {
        // The device-capability popup can switch these inputs at runtime. Attach
        // any source not selected by the launch URL in a disabled state; the
        // simulation bridge then enables exactly the active device topology.
        registerAdapter(new RokuRemoteInputAdapter(), false);
        registerAdapter(new WebKeyboardRokuInputAdapter(), false);
        registerAdapter(new WebKeyboardInputAdapter(), false);
        registerAdapter(new WebMouseInputAdapter(adapterConfig), false);
        registerAdapter(new WebTouchInputAdapter(adapterConfig), false);
        registerAdapter(new WebMouseTouchAdapter(adapterConfig), false);
      }
    }

    if (adapterProfile.enabledAdapters) {
      console.info(`Input adapters filtered by ?adapters= param: [${adapterProfile.enabledAdapters.join(', ')}]`);
    }
  }

  /**
   * Reads the ?adapters= query param to determine which input adapters to register.
   * Returns undefined if the param is not set (default Roku emulation profile).
   * Example: ?adapters=keyboard,mouse — registers only keyboard and mouse adapters.
   * Valid names:
   * - roku: web Roku emulation profile. Registers the Roku input manager plus web keyboard/touch shims.
   * - keyboard: browser keyboard events forwarded into the Roku input manager.
   * - webkeyboard: genuine browser keyboard input events, bypassing Roku remote semantics.
   * - debug: debug hover/highlight input.
   * - mouse: mouse pointer/wheel input.
   * - touch: touch pointer input. In browser web only, also registers mouse-touch emulation when `mouse` is not enabled.
   */
  private getAdapterSearch(): string | undefined {
    if (typeof window === 'undefined') return undefined;
    return getCurrentWebLaunchSearch() ?? window.location.search;
  }

  private registerAvailableLegacyFonts() {
    // These framework demo fonts are optional. Host apps should not request fonts
    // they do not ship in their own assets/fonts folder.
    const fontUrls = import.meta.glob('/assets/fonts/{Audiowide-Regular,National2-*}.ttf', {
      query: '?url',
      import: 'default',
      eager: true,
    }) as Record<string, string>;

    Object.values(fontUrls).forEach((fontUrl) => {
      registerFont(fontUrl, fontUrl);
    });
  }
}

// Backwards-compatible export for existing web host aliases.
export { WebPlatformAppInitializer as PlatformAppInitializer };
