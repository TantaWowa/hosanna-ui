import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { resolveWebPlatformCapabilities, type PlatformCapabilities } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { getHosannaWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/hosanna-web-launch-bootstrap';
import type {
  AppLifecycleListener,
  IAppLifecycleManager,
  INetworkManager,
  NetworkStatus,
  NetworkStatusListener,
} from '@hs-src/hosanna-bridge-lib/system-services';
import { createServiceSuccess } from '@hs-src/hosanna-bridge-lib/system-services';
import type {
  HosannaMemoryPressureEvent,
  HosannaMemoryPressureListener,
  IHosannaMemoryPressureManager,
} from '@hs-src/hosanna-bridge-lib/memory-pressure';
import { SharedDeeplinkInfo } from '@hs-src/hosanna-ui/deeplinking/SharedDeeplinkInfo';
import { DeeplinkMediaType, DeeplinkStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  appendDeviceSimulationCallback,
  DEVICE_SIMULATION_CALLBACK_LOG_LIMIT,
  DeviceSimulationCallbacksRigView,
  formatDeviceSimulationCallback,
} from './DeviceSimulationCallbacksRig';

interface TestServices {
  platformCapabilities: PlatformCapabilities;
  networkManager: INetworkManager;
  appLifecycleManager: IAppLifecycleManager;
  memoryPressureManager: IHosannaMemoryPressureManager;
  hosannaDevice: unknown;
}

class TestDeviceSimulationCallbacksRigView extends DeviceSimulationCallbacksRigView {
  services!: TestServices;

  protected override resolveService<T>(key: string): T | undefined {
    return this.services[key as keyof TestServices] as T | undefined;
  }

  startListeners(): void {
    this.registerEventListeners();
  }

  stopListeners(): void {
    this.unregisterEventListeners();
  }

  receiveDeeplink(): void {
    this.onObservableFieldUpdated('sharedDeeplinkInfo', 'status');
  }

}

describe('DeviceSimulationCallbacksRig', () => {
  let networkListener: NetworkStatusListener | undefined;
  let lifecycleListener: AppLifecycleListener | undefined;
  let memoryListener: HosannaMemoryPressureListener | undefined;

  let networkUnsubscribe: ReturnType<typeof vi.fn>;
  let lifecycleUnsubscribe: ReturnType<typeof vi.fn>;
  let removeMemoryListener: ReturnType<typeof vi.fn>;
  let services: TestServices;
  let sharedDeeplinkInfo: SharedDeeplinkInfo;

  beforeEach(() => {
    networkListener = undefined;
    lifecycleListener = undefined;
    memoryListener = undefined;

    networkUnsubscribe = vi.fn();
    lifecycleUnsubscribe = vi.fn();
    removeMemoryListener = vi.fn();

    const networkStatus: NetworkStatus = {
      connected: true,
      connectionType: 'wifi',
    };
    const networkManager: INetworkManager = {
      getStatus: () => createServiceSuccess(networkStatus),
      addStatusListener: listener => {
        networkListener = listener;
        listener(networkStatus);
        return createServiceSuccess(networkUnsubscribe);
      },
    };
    const appLifecycleManager: IAppLifecycleManager = {
      getState: () => createServiceSuccess('active'),
      getLaunchInfo: () => createServiceSuccess({}),
      addStateListener: listener => {
        lifecycleListener = listener;
        listener('active');
        return createServiceSuccess(lifecycleUnsubscribe);
      },
    };
    const memoryPressureManager = {
      revision: 0,
      currentLevel: 'normal',
      addListener: (listener: HosannaMemoryPressureListener) => {
        memoryListener = listener;
      },
      removeListener: removeMemoryListener,
      setCurrentLevel: vi.fn(),
      report: vi.fn(),
    } as unknown as IHosannaMemoryPressureManager;

    services = {
      platformCapabilities: resolveWebPlatformCapabilities({ search: getHosannaWebLaunchSearch('device=rokufhd') }),
      networkManager,
      appLifecycleManager,
      memoryPressureManager,
      hosannaDevice: {
        deviceInfo: { GetModel: () => 'Roku FHD' },
        devicePreset: 'rokufhd',
        resolutionInfo: { width: 1920, height: 1080 },
        deviceDpi: 1920,
        deviceLayoutOrientation: DeviceLayoutOrientation.Landscape,
        expression: Expression.TV,
      },
    };
    sharedDeeplinkInfo = new SharedDeeplinkInfo();

    prepareUITestEnv({
      __hs_container: {
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
        sharedDeeplinkInfo,
        hosannaDevice: services.hosannaDevice,
      },
    });
  });

  it('formats predictable prefixes and caps the oldest callback rows', () => {
    expect(formatDeviceSimulationCallback('network', 'connected=true connectionType=wifi'))
      .toBe('network: connected=true connectionType=wifi');

    let lines: string[] = [];
    for (let index = 0; index < DEVICE_SIMULATION_CALLBACK_LOG_LIMIT + 3; index++) {
      lines = appendDeviceSimulationCallback(lines, 'memory', `revision=${index}`);
    }

    expect(lines).toHaveLength(DEVICE_SIMULATION_CALLBACK_LOG_LIMIT);
    expect(lines[0]).toBe('memory: revision=3');
    expect(lines[lines.length - 1]).toBe(`memory: revision=${DEVICE_SIMULATION_CALLBACK_LOG_LIMIT + 2}`);
  });

  it('registers and unregisters every manual shared-service listener', () => {
    const rig = new TestDeviceSimulationCallbacksRigView();
    rig.services = services;

    rig.startListeners();

    expect(networkListener).toBeTypeOf('function');
    expect(lifecycleListener).toBeTypeOf('function');
    expect(memoryListener).toBeTypeOf('function');
    expect(rig.summary).toContain('device=rokufhd model=Roku FHD');
    expect(rig.summary).toContain(
      'surface=1920x1080 dpi=1920 expression=tv orientation=landscape',
    );

    const registeredMemoryListener = memoryListener;
    rig.stopListeners();

    expect(networkUnsubscribe).toHaveBeenCalledOnce();
    expect(lifecycleUnsubscribe).toHaveBeenCalledOnce();
    expect(removeMemoryListener).toHaveBeenCalledWith(registeredMemoryListener);
  });

  it('completes teardown when memory listener removal throws', () => {
    const rig = new TestDeviceSimulationCallbacksRigView();
    rig.services = services;
    removeMemoryListener.mockImplementation(() => {
      throw new Error('native listener removal failed');
    });

    rig.startListeners();

    expect(() => rig.stopListeners()).not.toThrow();
    expect(networkUnsubscribe).toHaveBeenCalledOnce();
    expect(lifecycleUnsubscribe).toHaveBeenCalledOnce();
    expect(removeMemoryListener).toHaveBeenCalledOnce();
  });

  it('renders all callback seams with stable, integration-friendly prefixes', () => {
    const rig = new TestDeviceSimulationCallbacksRigView();
    rig.services = services;
    rig.startListeners();

    networkListener?.({ connected: true, connectionType: 'ethernet' });
    lifecycleListener?.('background');
    const memoryEvent: HosannaMemoryPressureEvent = {
      level: 'low',
      source: 'web-emulator',
      scope: 'application',
      usagePercent: 72,
      revision: 4,
      simulated: true,
    };
    memoryListener?.(memoryEvent);

    sharedDeeplinkInfo.status = DeeplinkStatus.Resolving;
    sharedDeeplinkInfo.mediaType = DeeplinkMediaType.Episode;
    sharedDeeplinkInfo.contentId = 'episode-42';
    rig.receiveDeeplink();

    expect(rig.callbackLog).toContain('network: connected=true connectionType=ethernet');
    expect(rig.callbackLog).toContain('lifecycle: state=background');
    expect(rig.callbackLog).toContain(
      'memory: level=low source=web-emulator scope=application usagePercent=72 revision=4 simulated=true',
    );
    expect(rig.callbackLog).toContain(
      'deepLink: status=resolving mediaType=episode contentId=episode-42',
    );

  });

});
