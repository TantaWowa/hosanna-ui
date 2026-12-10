import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceLayoutOrientation, Expression, IHosannaScreenInfo } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from './BaseApp';
import { SystemEventType } from '../hosanna-api';
import {
  HOSANNA_ORIENTATION_DID_CHANGE_NOTIFICATION,
  HOSANNA_ORIENTATION_WILL_CHANGE_NOTIFICATION,
  HosannaOrientationChangeEvent,
} from './orientation/orientation-api';
import { HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION } from './device-metrics-api';
import { HOSANNA_DISPLAY_SETUP_DID_CHANGE_NOTIFICATION, HOSANNA_HINGE_DID_CHANGE_NOTIFICATION } from './display-notifications';
import {
  copyHosannaScreenInfo,
  createDefaultHosannaScreenInfo,
  HosannaDeviceLayoutInfo,
  syncHosannaDeviceLayoutInfo,
} from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import { HosannaDeviceUpdateManager, IHosannaCurrentDesignResolution } from './HosannaDeviceUpdateManager';

class TestApp extends BaseApp {
  calls: string[] = [];

  setViewManagerForTest(viewManager: TestApp['viewManager']): void {
    this.viewManager = viewManager;
  }

  override onWillChangeOrientation(): void {
    this.calls.push('app-will');
  }

  override onDidChangeOrientation(): void {
    this.calls.push('app-did');
  }
}

function makeEvent(): HosannaOrientationChangeEvent {
  return {
    previous: { orientation: DeviceLayoutOrientation.Portrait, designWidth: 393, designHeight: 852 },
    current: { orientation: DeviceLayoutOrientation.Landscape, designWidth: 852, designHeight: 393 },
    source: 'web-emulation',
    target: DeviceLayoutOrientation.Landscape,
    isEmulated: true,
  };
}

function makeApp(): TestApp {
  const app = Object.create(TestApp.prototype) as TestApp;
  app.calls = [];
  return app;
}

interface TestMetricsDevice {
  expression: Expression;
  deviceLayoutOrientation: DeviceLayoutOrientation;
  devicePreset?: string;
  deviceDpi: number;
  resolutionInfo: {
    width: number;
    height: number;
  };
  screenInfo: IHosannaScreenInfo;
  layoutInfo: HosannaDeviceLayoutInfo;
}

function makeDeviceUpdateManager(device: TestMetricsDevice) {
  return {
    onSystemDeviceInfoEvent: vi.fn(),
    applyCurrentDesignResolution: vi.fn((update: IHosannaCurrentDesignResolution | undefined) => {
      const previousOrientation = device.deviceLayoutOrientation;
      if (update?.expression !== undefined) {
        device.expression = update.expression as Expression;
      }
      if (update?.orientation !== undefined) {
        device.deviceLayoutOrientation = update.orientation as DeviceLayoutOrientation;
      }
      if (update?.devicePreset !== undefined) {
        device.devicePreset = update.devicePreset;
      }
      if (update?.dpi !== undefined) {
        device.deviceDpi = update.dpi;
      }
      if (update?.designWidth !== undefined) {
        device.resolutionInfo.width = update.designWidth;
      }
      if (update?.designHeight !== undefined) {
        device.resolutionInfo.height = update.designHeight;
      }
      copyHosannaScreenInfo(device.screenInfo, update?.screenInfo);
      const layoutChanged = syncHosannaDeviceLayoutInfo(device as never);
      const reason = update?.reason ?? 'resolution';
      return {
        layoutChanged,
        reason,
        reasons: [reason === 'display-mode' ? 'expression' : reason === 'device' ? 'device-preset' : reason],
        orientationChanged: reason === 'orientation' && previousOrientation !== device.deviceLayoutOrientation,
      };
    }),
  };
}

describe('BaseApp orientation lifecycle', () => {
  beforeEach(() => {
    vi.stubGlobal('hs_native_roku', () => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('delivers native display and hinge notifications after metrics commit, without duplicates', () => {
    const app = makeApp();
    const screenInfo = createDefaultHosannaScreenInfo();
    screenInfo.viewportWidth = 890;
    screenInfo.viewportHeight = 626;
    screenInfo.displayEnvironment = {
      displayId: 'inner', horizontalSizeClass: 'regular', verticalSizeClass: 'regular',
      reservedRegions: [{ id: 'fold', kind: 'division', active: true, frame: { x: 433, y: 0, width: 24, height: 626 } }],
      hinge: { status: 'partially-open', angle: 90 },
    };
    const device: TestMetricsDevice = {
      expression: Expression.TV, deviceLayoutOrientation: DeviceLayoutOrientation.Landscape,
      deviceDpi: 890, resolutionInfo: { width: 890, height: 626 }, screenInfo,
      layoutInfo: new HosannaDeviceLayoutInfo(screenInfo),
    };
    syncHosannaDeviceLayoutInfo(device as never);
    const manager = makeDeviceUpdateManager(device);
    const notifications: { name: string; data: unknown }[] = [];
    const receive = vi.fn((notification: { name: string; data: unknown }) => {
      if (notification.name === HOSANNA_HINGE_DID_CHANGE_NOTIFICATION) {
        expect(device.layoutInfo.displayEnvironment?.hinge?.angle).toBe(72);
      }
      notifications.push(notification);
    });
    app.setViewManagerForTest({ forceInvalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() } as never);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'hosannaDevice') return device;
      if (key === 'deviceUpdateManager') return manager;
      if (key === 'notificationCenter') return { dispatch: receive };
      return undefined;
    });
    const nextScreen = { ...screenInfo, displayEnvironment: {
      ...screenInfo.displayEnvironment,
      hinge: { status: 'partially-open' as const, angle: 72 },
    } };
    const update: IHosannaCurrentDesignResolution = { reason: 'hinge', source: 'native', screenInfo: nextScreen };
    app.onCurrentDesignResolutionChanged(update);
    expect(notifications.filter(n => n.name === HOSANNA_HINGE_DID_CHANGE_NOTIFICATION)).toEqual([{
      name: HOSANNA_HINGE_DID_CHANGE_NOTIFICATION,
      data: { previous: { status: 'partially-open', angle: 90 }, current: { status: 'partially-open', angle: 72 }, displayId: 'inner', source: 'system' },
    }]);
    expect(notifications.filter(n => n.name === HOSANNA_DISPLAY_SETUP_DID_CHANGE_NOTIFICATION)).toHaveLength(0);
    app.onCurrentDesignResolutionChanged(update);
    expect(notifications.filter(n => n.name === HOSANNA_HINGE_DID_CHANGE_NOTIFICATION)).toHaveLength(1);
    const setupScreen = { ...nextScreen, displayEnvironment: { ...nextScreen.displayEnvironment, reservedRegions: [] } };
    app.onCurrentDesignResolutionChanged({ reason: 'display-setup', source: 'native', screenInfo: setupScreen });
    expect(notifications.filter(n => n.name === HOSANNA_DISPLAY_SETUP_DID_CHANGE_NOTIFICATION)).toHaveLength(1);
    expect(notifications.filter(n => n.name === HOSANNA_HINGE_DID_CHANGE_NOTIFICATION)).toHaveLength(1);
    expect(device.layoutInfo.displayEnvironment?.reservedRegions).toEqual([]);
  });

  it('uses the visible root as an orientation veto point', () => {
    const app = makeApp();
    const event = makeEvent();
    app.rootView = {
      canChangeOrientation: vi.fn().mockReturnValue(false),
    } as unknown as TestApp['rootView'];

    expect(app.canChangeOrientation(event)).toBe(false);
  });

  it('uses the current nav controller view as an orientation veto point', () => {
    const app = makeApp();
    const event = makeEvent();
    const currentView = {
      canChangeOrientation: vi.fn().mockReturnValue(false),
    };
    const rootView = {
      canChangeOrientation: vi.fn().mockReturnValue(true),
      getNavController: vi.fn(() => ({ currentView })),
    };

    app.rootView = rootView as unknown as TestApp['rootView'];

    expect(app.canChangeOrientation(event)).toBe(false);
    expect(rootView.canChangeOrientation).toHaveBeenCalledWith(event);
    expect(currentView.canChangeOrientation).toHaveBeenCalledWith(event);
  });

  it('dispatches will/did hooks and invalidates the visible root through ViewManager', () => {
    const app = makeApp();
    const event = makeEvent();
    const notifications: string[] = [];
    const rootView = {
      onWillChangeOrientation: vi.fn(() => app.calls.push('root-will')),
      onDidChangeOrientation: vi.fn(() => app.calls.push('root-did')),
    } as unknown as TestApp['rootView'];
    const viewManager = {
      invalidateViewState: vi.fn(),
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };
    app.rootView = rootView;
    app.setViewManagerForTest(viewManager as unknown as TestApp['viewManager']);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'notificationCenter') {
        return {
          dispatch: (notification: { name: string }) => notifications.push(notification.name),
        };
      }
      if (key === 'hosannaDevice') {
        return undefined;
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    app.handleOrientationWillChange(event);
    app.handleOrientationDidChange(event);

    expect(app.calls).toEqual(['app-will', 'root-will', 'app-did', 'root-did']);
    expect(notifications).toEqual([
      HOSANNA_ORIENTATION_WILL_CHANGE_NOTIFICATION,
      HOSANNA_ORIENTATION_DID_CHANGE_NOTIFICATION,
      HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
    ]);
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(rootView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(rootView);
  });

  it('dispatches orientation hooks to the current nav controller view and invalidates it', () => {
    const app = makeApp();
    const event = makeEvent();
    const currentView = {
      onWillChangeOrientation: vi.fn(() => app.calls.push('current-will')),
      onDidChangeOrientation: vi.fn(() => app.calls.push('current-did')),
    };
    const rootView = {
      onWillChangeOrientation: vi.fn(() => app.calls.push('root-will')),
      onDidChangeOrientation: vi.fn(() => app.calls.push('root-did')),
      getNavController: vi.fn(() => ({ currentView })),
    };
    const viewManager = {
      invalidateViewState: vi.fn(),
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };

    app.rootView = rootView as unknown as TestApp['rootView'];
    app.setViewManagerForTest(viewManager as unknown as TestApp['viewManager']);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'notificationCenter') {
        return { dispatch: vi.fn() };
      }
      if (key === 'hosannaDevice') {
        return undefined;
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    app.handleOrientationWillChange(event);
    app.handleOrientationDidChange(event);

    expect(app.calls).toEqual(['app-will', 'root-will', 'current-will', 'app-did', 'root-did', 'current-did']);
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(rootView);
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(currentView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(rootView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(currentView);
  });

  it.each(['orientation', 'display-setup', 'hinge'] as const)('refreshes layoutInfo before orientation hooks for %s updates', reason => {
    const app = makeApp();
    const notifications: { name: string; data?: unknown }[] = [];
    const initialScreenInfo = {
      viewportWidth: 393,
      viewportHeight: 852,
      screenWidth: 1179,
      screenHeight: 2556,
      devicePixelRatio: 3,
      safeAreaInsets: { top: 24, right: 0, bottom: 34, left: 0 },
    };
    const screenInfo = createDefaultHosannaScreenInfo();
    const device = {
      expression: Expression.TV,
      deviceLayoutOrientation: DeviceLayoutOrientation.Portrait,
      deviceDpi: 1179,
      devicePreset: 'iphone-15',
      resolutionInfo: {
        suffix: 'fhd',
        scale: 1,
        width: 393,
        height: 852,
      },
      screenInfo,
      layoutInfo: new HosannaDeviceLayoutInfo(screenInfo),
      getScreenInfo: vi.fn(() => screenInfo),
      configure: vi.fn(),
      onSystemDeviceInfoEvent: vi.fn(),
    };
    copyHosannaScreenInfo(screenInfo, initialScreenInfo);
    syncHosannaDeviceLayoutInfo(device as never);
    const nextScreenInfo = {
      viewportWidth: 852,
      viewportHeight: 393,
      screenWidth: 2556,
      screenHeight: 1179,
      devicePixelRatio: 3,
      safeAreaInsets: { top: 0, right: 24, bottom: 21, left: 24 },
    };
    const rootView = {
      onDidChangeOrientation: vi.fn(() => {
        app.calls.push('root-did');
        expect(device.layoutInfo.orientation).toBe(DeviceLayoutOrientation.Landscape);
        expect(device.layoutInfo.viewportWidth).toBe(852);
        expect(device.layoutInfo.safeAreaRight).toBe(24);
      }),
    } as unknown as TestApp['rootView'];
    const viewManager = {
      invalidateViewState: vi.fn(),
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };
    const asyncCommandHandler = {
      broadcastSystemDeviceInfoEvent: vi.fn(),
      broadcastCurrentDesignResolution: vi.fn(),
    };

    app.rootView = rootView;
    app.setViewManagerForTest(viewManager as unknown as TestApp['viewManager']);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'hosannaDevice') return device;
      if (key === 'networkInfo') return {};
      if (key === 'deviceCapabilities') return {};
      if (key === 'sharedDeeplinkInfo') return { configure: vi.fn() };
      if (key === 'textToSpeechManager') return { setEnabled: vi.fn() };
      if (key === 'memoryPressureManager') return {};
      throw new Error(`Unexpected resolve ${key}`);
    });
    const deviceUpdateManager = new HosannaDeviceUpdateManager();
    vi.restoreAllMocks();
    Object.assign(deviceUpdateManager, { hosannaDevice: device });
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'notificationCenter') {
        return {
          dispatch: (notification: { name: string; data?: unknown }) => notifications.push(notification),
        };
      }
      if (key === 'hosannaDevice') {
        return device;
      }
      if (key === 'deviceUpdateManager') {
        return deviceUpdateManager;
      }
      if (key === 'asyncCommandHandler') {
        return asyncCommandHandler;
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    const update = {
      reason,
      source: 'web-emulation',
      expression: Expression.TV,
      orientation: DeviceLayoutOrientation.Landscape,
      devicePreset: 'iphone-15',
      designWidth: 852,
      designHeight: 393,
      dpi: 2556,
      screenInfo: nextScreenInfo,
    } as const;
    app.onCurrentDesignResolutionChanged(update);

    expect(asyncCommandHandler.broadcastCurrentDesignResolution).toHaveBeenCalledWith(update);
    expect(notifications.map(notification => notification.name)).toEqual([
      HOSANNA_ORIENTATION_DID_CHANGE_NOTIFICATION,
      HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
    ]);
    const metricsNotifications = notifications.filter(notification => notification.name === HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION);
    expect(metricsNotifications).toHaveLength(1);
    expect(metricsNotifications[0].data).toMatchObject({
      current: {
        orientation: DeviceLayoutOrientation.Landscape,
        designWidth: 852,
        designHeight: 393,
        viewportWidth: 852,
        viewportHeight: 393,
        safeAreaRight: 24,
      },
      reasons: [reason],
    });
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledTimes(1);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledTimes(1);
  });

  it('reads currentDesignResolution updates from the SceneGraph field event', () => {
    const app = makeApp();
    const update = {
      reason: 'orientation',
      source: 'web-emulation',
      expression: Expression.TV,
      orientation: DeviceLayoutOrientation.Landscape,
      designWidth: 852,
      designHeight: 393,
    } as const;
    const getData = vi.fn(() => update);
    const onCurrentDesignResolutionChanged = vi
      .spyOn(app, 'onCurrentDesignResolutionChanged')
      .mockImplementation(() => undefined);
    const appWithFieldCallback = app as unknown as {
      onCurrentDesignResolutionFieldChanged(event: { getData(): unknown }): void;
    };

    appWithFieldCallback.onCurrentDesignResolutionFieldChanged({ getData });

    expect(getData).toHaveBeenCalledTimes(1);
    expect(onCurrentDesignResolutionChanged).toHaveBeenCalledWith(update);
  });

  it('rejects malformed currentDesignResolution field-event data', () => {
    const app = makeApp();
    const onCurrentDesignResolutionChanged = vi
      .spyOn(app, 'onCurrentDesignResolutionChanged')
      .mockImplementation(() => undefined);
    const appWithFieldCallback = app as unknown as {
      onCurrentDesignResolutionFieldChanged(event: { getData(): unknown }): void;
    };

    appWithFieldCallback.onCurrentDesignResolutionFieldChanged({ getData: () => 'invalid' });

    expect(onCurrentDesignResolutionChanged).toHaveBeenCalledWith(undefined);
  });

  it('copies runtime screen metrics into stable device layout objects without configuring the device', () => {
    const app = makeApp();
    const notifications: { name: string; data?: unknown }[] = [];
    const runtimeScreenInfo = {
      viewportWidth: 393,
      viewportHeight: 852,
      screenWidth: 1179,
      screenHeight: 2556,
      devicePixelRatio: 3,
      safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
    };
    const screenInfo = createDefaultHosannaScreenInfo();
    const layoutInfo = new HosannaDeviceLayoutInfo(screenInfo);
    const device = {
      expression: Expression.TV,
      deviceLayoutOrientation: DeviceLayoutOrientation.Portrait,
      deviceDpi: 1179,
      devicePreset: 'iphone-15',
      resolutionInfo: {
        suffix: 'fhd',
        scale: 1,
        width: 393,
        height: 852,
      },
      screenInfo,
      layoutInfo,
      getScreenInfo: vi.fn(() => runtimeScreenInfo),
      configure: vi.fn(),
      onSystemDeviceInfoEvent: vi.fn(),
    };
    syncHosannaDeviceLayoutInfo(device as never);
    const rootView = {};
    const viewManager = {
      invalidateViewState: vi.fn(),
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };

    app.rootView = rootView as unknown as TestApp['rootView'];
    app.setViewManagerForTest(viewManager as unknown as TestApp['viewManager']);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'notificationCenter') {
        return {
          dispatch: (notification: { name: string; data?: unknown }) => notifications.push(notification),
        };
      }
      if (key === 'hosannaDevice') {
        return device;
      }
      if (key === 'deviceUpdateManager') {
        return makeDeviceUpdateManager(device);
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    app.onCurrentDesignResolutionChanged({
      reason: 'viewport',
      source: 'system',
      expression: Expression.TV,
      orientation: DeviceLayoutOrientation.Portrait,
      devicePreset: 'iphone-15',
      designWidth: 393,
      designHeight: 852,
      dpi: 1179,
      screenInfo: runtimeScreenInfo,
    });

    expect(device.configure).not.toHaveBeenCalled();
    expect(device.screenInfo).toBe(screenInfo);
    expect(device.layoutInfo).toBe(layoutInfo);
    expect(screenInfo.safeAreaInsets).toBe(layoutInfo.safeAreaInsets);
    expect(screenInfo).toMatchObject({
      viewportWidth: 393,
      viewportHeight: 852,
      screenWidth: 1179,
      screenHeight: 2556,
      devicePixelRatio: 3,
      safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
    });
    expect(layoutInfo).toMatchObject({
      revision: 2,
      mode: 'tv',
      expression: Expression.TV,
      orientation: DeviceLayoutOrientation.Portrait,
      designWidth: 393,
      designHeight: 852,
      viewportWidth: 393,
      hostScreenWidth: 1179,
      safeAreaTop: 59,
      safeAreaBottom: 34,
    });
    expect(notifications).toHaveLength(1);
    expect(notifications[0].name).toBe(HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION);
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(rootView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(rootView);
  });

  it('routes roDeviceInfoEvent to the device update manager without layout notifications', () => {
    const app = makeApp();
    const notifications: { name: string; data?: unknown }[] = [];
    const screenInfo = createDefaultHosannaScreenInfo();
    const layoutInfo = new HosannaDeviceLayoutInfo(screenInfo);
    const device = {
      expression: Expression.TV,
      deviceLayoutOrientation: DeviceLayoutOrientation.Landscape,
      deviceDpi: 1920,
      resolutionInfo: {
        suffix: 'fhd',
        scale: 1,
        width: 1920,
        height: 1080,
      },
      screenInfo,
      layoutInfo,
      getScreenInfo: vi.fn(() => screenInfo),
      configure: vi.fn(),
      onSystemDeviceInfoEvent: vi.fn(),
    };
    const deviceUpdateManager = makeDeviceUpdateManager(device);
    const asyncCommandHandler = {
      broadcastSystemDeviceInfoEvent: vi.fn(),
      broadcastCurrentDesignResolution: vi.fn(),
    };
    const rootView = {};
    const viewManager = {
      invalidateViewState: vi.fn(),
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };

    app.rootView = rootView as unknown as TestApp['rootView'];
    app.setViewManagerForTest(viewManager as unknown as TestApp['viewManager']);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'notificationCenter') {
        return {
          dispatch: (notification: { name: string; data?: unknown }) => notifications.push(notification),
        };
      }
      if (key === 'hosannaDevice') {
        return device;
      }
      if (key === 'deviceUpdateManager') {
        return deviceUpdateManager;
      }
      if (key === 'asyncCommandHandler') {
        return asyncCommandHandler;
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    const event = {
      type: SystemEventType.RoDeviceInfoEvent,
      data: { videoMode: '1080p' },
    };
    app.onSystemEvent(event);

    expect(deviceUpdateManager.onSystemDeviceInfoEvent).toHaveBeenCalledTimes(1);
    expect(asyncCommandHandler.broadcastSystemDeviceInfoEvent).toHaveBeenCalledWith(event);
    expect(device.configure).not.toHaveBeenCalled();
    expect(notifications).toHaveLength(0);
    expect(viewManager.forceInvalidateViewState).not.toHaveBeenCalled();
    expect(viewManager.invalidateViewLayout).not.toHaveBeenCalled();
  });

  it('dispatches for a duplicate currentDesignResolution transaction without bumping layout revision', () => {
    const app = makeApp();
    const notifications: { name: string; data?: unknown }[] = [];
    const screenInfo = createDefaultHosannaScreenInfo();
    copyHosannaScreenInfo(screenInfo, {
      viewportWidth: 393,
      viewportHeight: 852,
      screenWidth: 1179,
      screenHeight: 2556,
      devicePixelRatio: 3,
      safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
    });
    const layoutInfo = new HosannaDeviceLayoutInfo(screenInfo);
    const device = {
      expression: Expression.TV,
      deviceLayoutOrientation: DeviceLayoutOrientation.Portrait,
      deviceDpi: 1179,
      devicePreset: 'iphone-15',
      resolutionInfo: {
        suffix: 'fhd',
        scale: 1,
        width: 393,
        height: 852,
      },
      screenInfo,
      layoutInfo,
      getScreenInfo: vi.fn(() => screenInfo),
      configure: vi.fn(),
      onSystemDeviceInfoEvent: vi.fn(),
    };
    syncHosannaDeviceLayoutInfo(device as never);
    const previousRevision = layoutInfo.revision;
    const rootView = {};
    const viewManager = {
      invalidateViewState: vi.fn(),
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };

    app.rootView = rootView as unknown as TestApp['rootView'];
    app.setViewManagerForTest(viewManager as unknown as TestApp['viewManager']);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'notificationCenter') {
        return {
          dispatch: (notification: { name: string; data?: unknown }) => notifications.push(notification),
        };
      }
      if (key === 'hosannaDevice') {
        return device;
      }
      if (key === 'deviceUpdateManager') {
        return makeDeviceUpdateManager(device);
      }
      throw new Error(`Unexpected resolve ${key}`);
    });

    app.onCurrentDesignResolutionChanged({
      reason: 'viewport',
      source: 'system',
      expression: Expression.TV,
      orientation: DeviceLayoutOrientation.Portrait,
      devicePreset: 'iphone-15',
      designWidth: 393,
      designHeight: 852,
      dpi: 1179,
      screenInfo,
    });

    expect(layoutInfo.revision).toBe(previousRevision);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      name: HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
      data: {
        reasons: ['viewport'],
      },
    });
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(rootView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(rootView);
  });
});
