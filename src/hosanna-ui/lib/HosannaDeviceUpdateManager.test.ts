import { describe, expect, it, vi } from 'vitest';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import {
  createDefaultHosannaScreenInfo,
  HosannaDeviceLayoutInfo,
} from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import { SystemEventType } from '@hs-src/hosanna-ui/hosanna-api';
import {
  HosannaDeviceCapabilities,
  HosannaDeviceUpdateManager,
  HosannaNetworkInfo,
} from './HosannaDeviceUpdateManager';
import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';

function makeManager() {
  const screenInfo = createDefaultHosannaScreenInfo();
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
    layoutInfo: new HosannaDeviceLayoutInfo(screenInfo),
  };
  const networkInfo = new HosannaNetworkInfo();
  const deviceCapabilities = new HosannaDeviceCapabilities();
  const sharedDeeplinkInfo = { configure: vi.fn() };
  const textToSpeechManager = { setEnabled: vi.fn() };
  const memoryPressureManager = new HosannaMemoryPressureManager();
  new IoCContainer([
    { key: 'hosannaDevice', value: device },
    { key: 'networkInfo', value: networkInfo },
    { key: 'deviceCapabilities', value: deviceCapabilities },
    { key: 'sharedDeeplinkInfo', value: sharedDeeplinkInfo },
    { key: 'textToSpeechManager', value: textToSpeechManager },
    { key: 'memoryPressureManager', value: memoryPressureManager },
  ]);
  const manager = new HosannaDeviceUpdateManager();

  return {
    manager,
    device,
    networkInfo,
    deviceCapabilities,
    sharedDeeplinkInfo,
    textToSpeechManager,
    memoryPressureManager,
  };
}

describe('HosannaDeviceUpdateManager', () => {
  it.each(['display-setup', 'hinge'] as const)('reports orientation transitions without replacing the %s reason', reason => {
    const { manager, device } = makeManager();
    const update = { reason, orientation: DeviceLayoutOrientation.Portrait, designWidth: 626, designHeight: 890 };
    expect(manager.applyCurrentDesignResolution(update)).toMatchObject({
      reason, reasons: [reason], orientationChanged: true,
    });
    expect(device.layoutInfo.orientation).toBe(DeviceLayoutOrientation.Portrait);
    expect(manager.applyCurrentDesignResolution(update).orientationChanged).toBe(false);
    expect(manager.applyCurrentDesignResolution({ reason, orientation: DeviceLayoutOrientation.Landscape }).orientationChanged).toBe(true);
  });

  it('splits roDeviceInfoEvent data into network info and device capabilities', () => {
    const {
      manager,
      networkInfo,
      deviceCapabilities,
      sharedDeeplinkInfo,
      textToSpeechManager,
    } = makeManager();

    const result = manager.onSystemDeviceInfoEvent({
      type: SystemEventType.RoDeviceInfoEvent,
      data: {
        internetStatus: true,
        linkStatus: false,
        connectionType: 'wifi',
        audioGuideEnabled: true,
        generalMemoryLevel: 'normal',
        videoCodecCapabilityChanged: true,
        mediaType: 'movie',
        contentId: 'abc-123',
      } as never,
    });

    expect(result).toEqual({ networkUpdated: true, capabilitiesUpdated: true });
    expect(networkInfo).toMatchObject({
      revision: 1,
      internetStatus: true,
      linkStatus: false,
      connectionType: 'wifi',
    });
    expect(deviceCapabilities).toMatchObject({
      revision: 1,
      audioGuideEnabled: true,
      generalMemoryLevel: 'normal',
      videoCodecCapabilityChanged: true,
    });
    expect(deviceCapabilities.rawDeviceInfo.internetStatus).toBeUndefined();
    expect(deviceCapabilities.rawDeviceInfo.linkStatus).toBeUndefined();
    expect(sharedDeeplinkInfo.configure).toHaveBeenCalledWith(expect.objectContaining({
      mediaType: 'movie',
      contentId: 'abc-123',
    }));
    expect(textToSpeechManager.setEnabled).toHaveBeenCalledWith(true);
  });

  it('normalizes memory warnings and reports repeats through the typed manager', () => {
    const { manager, deviceCapabilities, memoryPressureManager } = makeManager();
    const listener = vi.fn();
    memoryPressureManager.addListener(listener);

    const event = {
      type: SystemEventType.RoDeviceInfoEvent,
      data: {
        eventType: 'lowGeneralMemory',
        generalMemoryLevel: 'Critical',
        memoryPressureSource: 'roku-app-memory',
        memoryPressureScope: 'application',
        memoryUsagePercent: 95,
        nativeMemoryLevel: 95,
      },
    } as const;
    manager.onSystemDeviceInfoEvent(event);
    manager.onSystemDeviceInfoEvent(event);

    expect(deviceCapabilities.generalMemoryLevel).toBe('Critical');
    expect(memoryPressureManager).toMatchObject({
      revision: 2,
      currentLevel: 'critical',
      lastEvent: {
        level: 'critical',
        source: 'roku-app-memory',
        scope: 'application',
        usagePercent: 95,
        nativeLevel: 95,
        simulated: false,
        revision: 2,
      },
    });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('collapses task replays of one transport delivery without suppressing independent managers or genuine repeats', () => {
    const main = makeManager();
    const independentTask = makeManager();
    const mainListener = vi.fn();
    const taskListener = vi.fn();
    main.memoryPressureManager.addListener(mainListener);
    independentTask.memoryPressureManager.addListener(taskListener);
    const firstDelivery = {
      type: SystemEventType.RoDeviceInfoEvent,
      data: {
        eventType: 'lowGeneralMemory',
        generalMemoryLevel: 'Low',
        memoryPressureSource: 'web-emulator',
        memoryPressureScope: 'application',
        nativeMemoryLevel: 10,
        memoryPressureDeliveryId: 'native-memory-pressure-1',
      },
    } as const;

    for (let replay = 0; replay < 5; replay += 1) {
      main.manager.onSystemDeviceInfoEvent(firstDelivery);
    }
    independentTask.manager.onSystemDeviceInfoEvent(firstDelivery);

    expect(mainListener).toHaveBeenCalledTimes(1);
    expect(main.memoryPressureManager.revision).toBe(1);
    expect(main.deviceCapabilities.revision).toBe(5);
    expect(main.deviceCapabilities.rawDeviceInfo.memoryPressureDeliveryId).toBeUndefined();
    expect(taskListener).toHaveBeenCalledTimes(1);
    expect(independentTask.memoryPressureManager.revision).toBe(1);

    main.manager.onSystemDeviceInfoEvent({
      ...firstDelivery,
      data: {
        ...firstDelivery.data,
        memoryPressureDeliveryId: 'native-memory-pressure-2',
      },
    });

    expect(mainListener).toHaveBeenCalledTimes(2);
    expect(main.memoryPressureManager.revision).toBe(2);
  });

  it('clears emulated IP state explicitly when a network goes offline', () => {
    const { manager, networkInfo } = makeManager();
    manager.onSystemDeviceInfoEvent({
      type: SystemEventType.RoDeviceInfoEvent,
      data: { connectionType: 'WiFi', ipAddrs: { en0: '192.0.2.9' }, externalIp: '203.0.113.9' },
    });

    manager.onSystemDeviceInfoEvent({
      type: SystemEventType.RoDeviceInfoEvent,
      data: { connectionType: 'None', ipAddrs: {}, externalIp: '' },
    });

    expect(networkInfo).toMatchObject({
      revision: 2,
      connectionType: 'None',
      ipAddrs: {},
      externalIp: '',
    });
  });

  it('infers a legacy low-memory report when roDeviceInfo omits the level', () => {
    const { manager, memoryPressureManager } = makeManager();

    manager.onSystemDeviceInfoEvent({
      type: SystemEventType.RoDeviceInfoEvent,
      data: { eventType: 'lowGeneralMemory' },
    });

    expect(memoryPressureManager.lastEvent).toMatchObject({
      level: 'low',
      source: 'unknown',
      scope: 'system',
      revision: 1,
    });
  });

  it('applies currentDesignResolution payloads into the device and stable layout objects', () => {
    const { manager, device } = makeManager();
    const screenInfo = device.screenInfo;
    const safeAreaInsets = screenInfo.safeAreaInsets;

    const result = manager.applyCurrentDesignResolution({
      reason: 'orientation',
      source: 'web-emulation',
      expression: Expression.TV,
      orientation: DeviceLayoutOrientation.Portrait,
      devicePreset: 'iphone-15',
      designWidth: 393,
      designHeight: 852,
      dpi: 1179,
      screenInfo: {
        viewportWidth: 393,
        viewportHeight: 852,
        screenWidth: 1179,
        screenHeight: 2556,
        devicePixelRatio: 3,
        safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
      },
    });

    expect(result).toMatchObject({
      layoutChanged: true,
      reason: 'orientation',
      reasons: ['orientation'],
      orientationChanged: true,
    });
    expect(device.screenInfo).toBe(screenInfo);
    expect(device.screenInfo.safeAreaInsets).toBe(safeAreaInsets);
    expect(device.layoutInfo.safeAreaInsets).toBe(safeAreaInsets);
    expect(device).toMatchObject({
      expression: Expression.TV,
      deviceLayoutOrientation: DeviceLayoutOrientation.Portrait,
      devicePreset: 'iphone-15',
      deviceDpi: 1179,
      resolutionInfo: {
        width: 393,
        height: 852,
      },
    });
    expect(device.layoutInfo).toMatchObject({
      revision: 1,
      mode: 'tv',
      designWidth: 393,
      designHeight: 852,
      viewportWidth: 393,
      hostScreenWidth: 1179,
      safeAreaTop: 59,
      safeAreaBottom: 34,
    });
  });

  it('normalizes Roku currentDesignResolution width and height when no screenInfo is supplied', () => {
    const { manager, device } = makeManager();

    const result = manager.applyCurrentDesignResolution({
      reason: 'resolution',
      source: 'roku-scene',
      width: 1280,
      height: 720,
      resolution: 'HD',
    });

    expect(result).toMatchObject({
      layoutChanged: true,
      reason: 'resolution',
      reasons: ['resolution'],
      orientationChanged: false,
    });
    expect(device.resolutionInfo).toMatchObject({
      suffix: 'hd',
      width: 1280,
      height: 720,
    });
    expect(device.screenInfo).toMatchObject({
      viewportWidth: 1280,
      viewportHeight: 720,
      screenWidth: 1280,
      screenHeight: 720,
    });
    expect(device.layoutInfo).toMatchObject({
      revision: 1,
      designWidth: 1280,
      designHeight: 720,
      viewportWidth: 1280,
      viewportHeight: 720,
    });
  });
});
