/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseHosannaDevice } from './HosannaDevice';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { DeviceQuality, IHosannaDevicePlaybackInfo, IResolutionInfo } from '@hs-src/hosanna-bridge-core/device-api';
import { HosannaDevicePlaybackInfo } from './HosannaDevicePlaybackInfo';
import { HosannaDeviceLayoutInfo } from './HosannaDeviceLayoutInfo';

// Mock CreateObject globally
const mockCreateObject = vi.fn();
(global as any).CreateObject = mockCreateObject;

// Mock AppUtils
vi.mock('../../../hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    instance: { __hs_global: {} },
    resolve: vi.fn().mockImplementation((key: string) => {
      if (key === 'developerUtils') {
        return {
          loadFlags: vi.fn(),
          notifyConfigurationChange: vi.fn(),
          getFlag: vi.fn().mockReturnValue(undefined),
          getMockResponse: vi.fn(),
          getMockResponseForHttpRequest: vi.fn(),
        };
      }
      if (key === 'sharedDeeplinkInfo') return { configure: vi.fn() };
      if (key === 'textToSpeechManager') return { setEnabled: vi.fn() };
      return undefined;
    }),
    getDebugFlag: vi.fn().mockReturnValue(undefined),
  },
}));

// Mock TextToSpeechManager
vi.mock('../../../hosanna-bridge-lib/TextToSpeechManager', () => ({
  TextToSpeechManager: {
    inject: vi.fn(),
  },
}));

// Mock SharedDeeplinkInfo
vi.mock('../../../hosanna-ui/deeplinking/SharedDeeplinkInfo', () => ({
  SharedDeeplinkInfo: {
    inject: vi.fn(),
  },
}));

// Mock AppPerformanceManager
vi.mock('./AppPerformanceManager', () => ({
  AppPerformanceManager: vi.fn().mockImplementation(() => ({
    configure: vi.fn(),
  })),
}));

describe('BaseHosannaDevice', () => {
  let device: BaseHosannaDevice;
  let mockDeviceRegistry: any;
  let mockAppInfo: any;
  let mockDeviceInfo: any;
  let mockAppUtils: any;
  let mockTextToSpeechManager: any;
  let mockSharedDeeplinkInfo: any;
  let mockAppPerformanceManager: any;
  let _mockDeveloperUtils: any;
  let sharedHosannaDevicePlaybackInfo: IHosannaDevicePlaybackInfo;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {},
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: {
                isDescendantOf: vi.fn().mockReturnValue(false)
              }
            };
          }
          if (key === 'developerUtils') {
            return {
              loadFlags: vi.fn(),
              notifyConfigurationChange: vi.fn(),
              getFlag: vi.fn().mockReturnValue(undefined), // Default to undefined for flags
              getMockResponse: vi.fn(),
              getMockResponseForHttpRequest: vi.fn(),
            };
          }
          if (key === 'sharedDeeplinkInfo') {
            return {
              configure: vi.fn(),
            };
          }
          if (key === 'textToSpeechManager') {
            return {
              setEnabled: vi.fn(),
            };
          }
          return undefined;
        })
      }
    });

    // Mock window.confirm to prevent JSDOM errors
    (global as any).confirm = vi.fn().mockReturnValue(true);
  });

  beforeEach(async () => {
    // Reset mocks
    vi.clearAllMocks();

    // Create mock device registry
    mockDeviceRegistry = {
      read: vi.fn(),
      write: vi.fn(),
      delete: vi.fn(),
      readAll: vi.fn(),
      writeAll: vi.fn(),
      deleteAll: vi.fn(),
    };

    // Create mock app info
    mockAppInfo = {
      GetDevID: vi.fn().mockReturnValue('test-dev-id'),
      GetID: vi.fn().mockReturnValue('test-app-id'),
      GetSubtitle: vi.fn().mockReturnValue('Test App Subtitle'),
      GetTitle: vi.fn().mockReturnValue('Test App'),
      GetValue: vi.fn().mockReturnValue('test-value'),
      GetVersion: vi.fn().mockReturnValue('1.0.0'),
      IsDev: vi.fn().mockReturnValue(true),
    };

    // Create mock device info
    mockDeviceInfo = {
      GetUIResolution: vi.fn().mockReturnValue({ name: 'FHD', width: 1920, height: 1080 }),
      GetModel: vi.fn().mockReturnValue('Test Model'),
      GetGraphicsPlatform: vi.fn().mockReturnValue('Test Platform'),
      GetSupportedGraphicsResolutions: vi.fn().mockReturnValue([
        { width: 1280, height: 720, name: 'HD', ui: true, preferred: false },
        { width: 1920, height: 1080, name: 'FHD', ui: false, preferred: true },
      ]),
      GetVideoMode: vi.fn().mockReturnValue('1080p'),
      GetModelType: vi.fn().mockReturnValue('STB'),
      // Return shape that matches BaseHosannaDevice.canDecodeVideo usage
      CanDecodeVideo: vi.fn().mockImplementation((_fmt: any) => ({ result: true })),
      GetDrmInfoEx: vi.fn().mockReturnValue({ playready: true, widevine: false }),
    };

    // Ensure CreateObject returns an HDMI status object and other ro* as needed
    mockCreateObject.mockImplementation((type: string) => {
      if (type === 'roHdmiStatus') {
        return { IsHdcpActive: vi.fn().mockReturnValue(true) };
      }
      if (type === 'roAppInfo') {
        return mockAppInfo;
      }
      if (type === 'roDeviceInfo') {
        return mockDeviceInfo;
      }
      return {};
    });

    // Mock AppUtils.resolve
    mockAppUtils = {
      resolve: vi.fn(),
    };

    // Mock TextToSpeechManager
    mockTextToSpeechManager = {
      setEnabled: vi.fn(),
    };

    // Create mock developer utils
    _mockDeveloperUtils = {
      loadFlags: vi.fn(),
      notifyConfigurationChange: vi.fn(),
      getFlag: vi.fn().mockReturnValue(undefined), // Default to undefined for flags
      getMockResponse: vi.fn(),
      getMockResponseForHttpRequest: vi.fn(),
    };

    // Mock SharedDeeplinkInfo
    mockSharedDeeplinkInfo = {
      configure: vi.fn(),
    };

    // Mock AppPerformanceManager
    mockAppPerformanceManager = {
      configure: vi.fn(),
    };

    // Create device instance
    device = new BaseHosannaDevice();
    device.layoutInfo = new HosannaDeviceLayoutInfo(device.screenInfo);

    // Manually set the values that would normally come from CreateObject calls
    (device as any).appInfo = mockAppInfo;
    (device as any).deviceInfo = mockDeviceInfo;

    // Inject mock device registry
    (device as any).deviceRegistry = mockDeviceRegistry;

    // Initialize shared playback info expected by configure()
    sharedHosannaDevicePlaybackInfo = new HosannaDevicePlaybackInfo();
    (device as any).sharedHosannaDevicePlaybackInfo = sharedHosannaDevicePlaybackInfo;

    // Inject mock AppPerformanceManager
    (device as any).appPerformanceManager = mockAppPerformanceManager;

    const globalAA = GetGlobalAA() as Record<string, unknown>;
    delete globalAA.__hs_design_width;
    delete globalAA.__hs_design_height;
    delete globalAA.__hs_device_dpi;
    delete globalAA.__hs_device_orientation;
    delete globalAA.__hs_device_preset;
    delete globalAA.__hs_expression;
    delete globalAA.__hs_screen_info;
  });

  describe('constructor', () => {
    it('should create device with default values', () => {
      expect(device.deviceQuality).toBe(DeviceQuality.High);
      expect(device.resolutionInfo).toEqual({
        suffix: 'fhd',
        scale: 1.0,
        width: 1920,
        height: 1080,
      });
    });

    it('should log creation message', () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      new BaseHosannaDevice();

      expect(consoleSpy).toHaveBeenCalledWith('Created BaseHosannaDevice');
      consoleSpy.mockRestore();
    });
  });

  describe('configure', () => {
    it('should configure device with resolution and quality info', () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      device.configure();

      expect(consoleSpy).toHaveBeenCalledWith('Configuring hosanna device:', 'BaseHosannaDevice');
      expect(device.resolutionInfo.suffix).toBe('fhd');
      expect(device.resolutionInfo.scale).toBe(1.0);
      expect(device.resolutionInfo.width).toBe(1920);
      expect(device.resolutionInfo.height).toBe(1080);
      expect(device.deviceDpi).toBe(1920);
      expect(device.deviceQuality).toBe(DeviceQuality.High);
      expect(mockDeviceInfo.GetSupportedGraphicsResolutions).toHaveBeenCalled();
      expect(mockDeviceInfo.GetVideoMode).toHaveBeenCalled();
      expect(mockDeviceInfo.GetModelType).toHaveBeenCalled();
      expect(mockDeviceInfo.CanDecodeVideo).toBeDefined();
      // Note: AppPerformanceManager.configure() is now called by BaseApp.runAppLaunchSequence(),
      // not by HosannaDevice.configure(), so we don't expect it to be called here

      consoleSpy.mockRestore();
    });

    it('should configure device dpi from global platform data', () => {
      const globalAA = GetGlobalAA() as Record<string, unknown>;
      globalAA.__hs_design_width = 393;
      globalAA.__hs_design_height = 852;
      globalAA.__hs_device_dpi = 1179;

      device.configure();

      expect(device.resolutionInfo.width).toBe(393);
      expect(device.resolutionInfo.height).toBe(852);
      expect(device.deviceDpi).toBe(1179);
    });

    it('mutates the injected layoutInfo and screenInfo objects in place with revision changes only for exposed layout changes', () => {
      const layoutInfo = device.layoutInfo;
      const layoutSafeAreaInsets = layoutInfo.safeAreaInsets;
      const screenInfo = device.screenInfo;
      const safeAreaInsets = screenInfo.safeAreaInsets;
      const globalAA = GetGlobalAA() as Record<string, unknown>;
      globalAA.__hs_design_width = 393;
      globalAA.__hs_design_height = 852;
      globalAA.__hs_device_dpi = 1179;
      globalAA.__hs_device_orientation = DeviceLayoutOrientation.Portrait;
      globalAA.__hs_device_preset = 'iphone-15';
      device.expression = Expression.TV;
      vi.spyOn(device, 'getScreenInfo').mockReturnValue({
        viewportWidth: 393,
        viewportHeight: 852,
        screenWidth: 1179,
        screenHeight: 2556,
        devicePixelRatio: 3,
        safeAreaInsets: { top: 24, right: 0, bottom: 34, left: 0 },
      });

      device.configure();

      expect(device.layoutInfo).toBe(layoutInfo);
      expect(device.screenInfo).toBe(screenInfo);
      expect(device.screenInfo.safeAreaInsets).toBe(safeAreaInsets);
      expect(layoutInfo.revision).toBe(1);
      expect(layoutInfo).toMatchObject({
        mode: 'tv',
        expression: Expression.TV,
        orientation: DeviceLayoutOrientation.Portrait,
        devicePreset: 'iphone-15',
        isCompact: false,
        isPortrait: true,
        designWidth: 393,
        designHeight: 852,
        viewportWidth: 393,
        viewportHeight: 852,
        hostScreenWidth: 1179,
        hostScreenHeight: 2556,
        devicePixelRatio: 3,
        dpi: 1179,
        safeAreaTop: 24,
        safeAreaBottom: 34,
        horizontalPadding: 0,
        verticalPadding: 0,
        topPadding: 24,
        bottomPadding: 34,
        contentX: 0,
        contentY: 24,
        contentWidth: 393,
        contentHeight: 794,
        contentBottomInset: 34,
      });
      expect(layoutInfo.safeAreaInsets).toBe(layoutSafeAreaInsets);
      expect(layoutInfo.safeAreaInsets).toEqual(device.screenInfo.safeAreaInsets);

      device.configure();

      expect(device.layoutInfo).toBe(layoutInfo);
      expect(device.screenInfo).toBe(screenInfo);
      expect(layoutInfo.revision).toBe(1);
    });
  });

  describe('getUIResolutionInfo', () => {
    it('should return correct resolution info for FHD device', () => {
      mockDeviceInfo.GetUIResolution.mockReturnValue({
        name: 'FHD',
        width: 1920,
        height: 1080,
      });

      // Access private method through any cast
      const getUIResolutionInfo = (device as any).getUIResolutionInfo.bind(device);

      const result = getUIResolutionInfo();

      expect(result).toEqual({
        suffix: 'fhd',
        scale: 1.0,
        width: 1920,
        height: 1080,
      });
    });

    it('should return correct resolution info for HD device', () => {
      mockDeviceInfo.GetUIResolution.mockReturnValue({
        name: 'HD',
        width: 1280,
        height: 720,
      });

      // Access private method through any cast
      const getUIResolutionInfo = (device as any).getUIResolutionInfo.bind(device);

      const result = getUIResolutionInfo();

      expect(result).toEqual({
        suffix: 'hd',
        scale: 2 / 3,
        width: 1280,
        height: 720,
      });
    });

    it('should return correct resolution info for SD device', () => {
      mockDeviceInfo.GetUIResolution.mockReturnValue({
        name: 'SD',
        width: 640,
        height: 480,
      });

      // Access private method through any cast
      const getUIResolutionInfo = (device as any).getUIResolutionInfo.bind(device);

      const result = getUIResolutionInfo();

      expect(result).toEqual({
        suffix: 'sd',
        scale: 1 / 3,
        width: 640,
        height: 480,
      });
    });

    it('should handle unknown resolution names', () => {
      mockDeviceInfo.GetUIResolution.mockReturnValue({
        name: 'UNKNOWN',
        width: 800,
        height: 600,
      });

      // Access private method through any cast
      const getUIResolutionInfo = (device as any).getUIResolutionInfo.bind(device);

      const result = getUIResolutionInfo();

      expect(result).toEqual({
        suffix: 'unknown',
        scale: 1 / 3, // Default to lowest scale for unknown
        width: 800,
        height: 600,
      });
    });

    it('should override suffix based on device quality for low quality', () => {
      // Debug flags are no longer injected on Roku; mock getDebugFlag to return Low for this test
      vi.mocked(AppUtils.getDebugFlag).mockReturnValueOnce(DeviceQuality.Low);

      mockDeviceInfo.GetUIResolution.mockReturnValue({
        name: 'FHD',
        width: 1920,
        height: 1080,
      });

      // Access private method through any cast
      const getUIResolutionInfo = (device as any).getUIResolutionInfo.bind(device);

      const result = getUIResolutionInfo();

      expect(result.suffix).toBe('hd'); // Low quality maps to HD suffix (not SD)
      expect(result.scale).toBe(1.0); // Scale should remain based on actual resolution
    });
  });

  describe('getDeviceQuality', () => {
    it('should return forced device quality when getDebugFlag returns a value', () => {
      // Debug flags are no longer injected on Roku due to timing; when they are available, getDebugFlag returns the value
      vi.mocked(AppUtils.getDebugFlag).mockReturnValueOnce(DeviceQuality.Medium);

      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      // Access private method through any cast
      const getDeviceQuality = (device as any).getDeviceQuality.bind(device);

      const result = getDeviceQuality();

      expect(result).toBe(DeviceQuality.Medium);
      expect(consoleSpy).toHaveBeenCalledWith('Using forced device quality:', DeviceQuality.Medium);

      consoleSpy.mockRestore();
    });

    it('should return default quality when no forced quality is set (no debug flag injection on Roku)', () => {
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      // Access private method through any cast
      const getDeviceQuality = (device as any).getDeviceQuality.bind(device);

      const result = getDeviceQuality();

      // The @injectFlag decorator is injecting 'medium', so we expect that message
      // No debug flag injection on Roku (timing) - falls back to default High
      expect(result).toBe(DeviceQuality.High);
      expect(consoleSpy).toHaveBeenCalledWith('BaseHosannaDevice.getDeviceQuality called, but not implemented in subclass - returning default quality of High');

      consoleSpy.mockRestore();
    });
  });

  describe('onSystemDeviceInfoEvent', () => {
    it('accepts deeplink-shaped events without routing them', () => {
      const event = {
        data: {
          mediaType: 'video',
          url: 'https://example.com/video.mp4',
        },
      };

      const result = device.onSystemDeviceInfoEvent(event as any);

      expect(result).toBeUndefined();
      expect(mockAppUtils.resolve).not.toHaveBeenCalled();
      expect(mockSharedDeeplinkInfo.configure).not.toHaveBeenCalled();
    });

    it('accepts text-to-speech enabled events without routing them', () => {
      const event = {
        data: {
          textToSpeechEnabled: true,
        },
      };

      const result = device.onSystemDeviceInfoEvent(event as any);

      expect(result).toBeUndefined();
      expect(mockTextToSpeechManager.setEnabled).not.toHaveBeenCalled();
    });

    it('accepts text-to-speech disabled events without routing them', () => {
      const event = {
        data: {
          textToSpeechEnabled: false,
        },
      };

      const result = device.onSystemDeviceInfoEvent(event as any);

      expect(result).toBeUndefined();
      expect(mockTextToSpeechManager.setEnabled).not.toHaveBeenCalled();
    });

    it('should handle events without mediaType or textToSpeechEnabled', () => {
      const event = {
        data: {
          otherProperty: 'value',
        },
      };

      const result = device.onSystemDeviceInfoEvent(event as any);

      expect(result).toBeUndefined();
      expect(mockAppUtils.resolve).not.toHaveBeenCalled();
      expect(mockSharedDeeplinkInfo.configure).not.toHaveBeenCalled();
      expect(mockTextToSpeechManager.setEnabled).not.toHaveBeenCalled();
    });

    it('does not apply layout metrics from device-info-shaped payloads', () => {
      const screenInfo = device.screenInfo;
      const safeAreaInsets = screenInfo.safeAreaInsets;
      const previousExpression = device.expression;
      const previousOrientation = device.deviceLayoutOrientation;
      const previousWidth = device.resolutionInfo.width;
      const previousHeight = device.resolutionInfo.height;
      const previousDpi = device.deviceDpi;

      const result = device.onSystemDeviceInfoEvent({
        data: {
          designWidth: 393,
          designHeight: 852,
          screenInfo: {
            viewportWidth: 393,
            viewportHeight: 852,
            screenWidth: 1179,
            screenHeight: 2556,
            devicePixelRatio: 3,
            safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
          },
        },
      } as any);

      expect(result).toBeUndefined();
      expect(device.expression).toBe(previousExpression);
      expect(device.deviceLayoutOrientation).toBe(previousOrientation);
      expect(device.devicePreset).toBeUndefined();
      expect(device.resolutionInfo.width).toBe(previousWidth);
      expect(device.resolutionInfo.height).toBe(previousHeight);
      expect(device.deviceDpi).toBe(previousDpi);
      expect(device.screenInfo).toBe(screenInfo);
      expect(device.screenInfo.safeAreaInsets).toBe(safeAreaInsets);
    });

    it('should handle events with null data', () => {
      const event = {
        data: null,
      };

      expect(() => {
        device.onSystemDeviceInfoEvent(event as any);
      }).not.toThrow();
    });

    it('should handle events with undefined data', () => {
      const event = {
        data: undefined,
      };

      expect(() => {
        device.onSystemDeviceInfoEvent(event as any);
      }).not.toThrow();
    });
  });

  // Note: Debug flags are no longer injected on Roku due to timing; forced device quality uses AppUtils.getDebugFlag when available

  describe('inject decorator', () => {
    it('should support device registry injection', () => {
      expect(device.deviceRegistry).toBe(mockDeviceRegistry);
    });
  });

  // Note: CreateObject calls are not tested since we manually set the values in test setup

  describe('DeviceQuality enum', () => {
    it('should have correct enum values', () => {
      expect(DeviceQuality.Low).toBe('low');
      expect(DeviceQuality.Medium).toBe('medium');
      expect(DeviceQuality.High).toBe('high');
    });
  });

  describe('IResolutionInfo interface', () => {
    it('should have correct structure', () => {
      const resolutionInfo: IResolutionInfo = {
        suffix: 'fhd',
        scale: 1.0,
        width: 1920,
        height: 1080,
      };

      expect(resolutionInfo.suffix).toBe('fhd');
      expect(resolutionInfo.scale).toBe(1.0);
      expect(resolutionInfo.width).toBe(1920);
      expect(resolutionInfo.height).toBe(1080);
    });
  });

  describe('error handling', () => {
    it('should handle GetUIResolution errors gracefully', () => {
      mockDeviceInfo.GetUIResolution.mockImplementation(() => {
        throw new Error('GetUIResolution failed');
      });

      expect(() => {
        device.configure();
      }).toThrow('GetUIResolution failed');
    });

    it('should handle AppUtils.resolve gracefully', () => {
      const event = {
        data: {
          mediaType: 'video',
        },
      };

      // The method should handle the event without throwing an error
      const result = device.onSystemDeviceInfoEvent(event as any);
      expect(result).toBeUndefined();
    });
  });

  describe('internals - 4K and DRM helpers', () => {
    it('getIsDevice4KSupported returns true when any supported resolution height > 720', () => {
      mockDeviceInfo.GetSupportedGraphicsResolutions.mockReturnValue([
        { width: 1280, height: 720 },
        { width: 1920, height: 1080 },
      ]);
      const getIsDevice4KSupported = (device as any).getIsDevice4KSupported.bind(device);
      expect(getIsDevice4KSupported()).toBe(true);
    });

    it('getIsDevice4KSupported returns false when all supported resolutions are <= 720p', () => {
      mockDeviceInfo.GetSupportedGraphicsResolutions.mockReturnValue([
        { width: 854, height: 480 },
        { width: 1280, height: 720 },
      ]);
      const getIsDevice4KSupported = (device as any).getIsDevice4KSupported.bind(device);
      expect(getIsDevice4KSupported()).toBe(false);
    });

    it('getIsCorrectOutputMode is true for 2160p/4320p and false otherwise', () => {
      mockDeviceInfo.GetVideoMode.mockReturnValue('2160p60');
      const getIsCorrectOutputMode = (device as any).getIsCorrectOutputMode.bind(device);
      expect(getIsCorrectOutputMode()).toBe(true);

      mockDeviceInfo.GetVideoMode.mockReturnValue('4320p30');
      expect(getIsCorrectOutputMode()).toBe(true);

      mockDeviceInfo.GetVideoMode.mockReturnValue('1080p');
      expect(getIsCorrectOutputMode()).toBe(false);
    });

    it('getIsHDCPEnabled returns false on STB when HDCP 2.2 not active, otherwise true', () => {
      mockDeviceInfo.GetModelType.mockReturnValue('STB');
      // Ensure CreateObject returns hdmi status with inactive HDCP
      (global as any).CreateObject = vi.fn().mockImplementation((type: string) => {
        if (type === 'roHdmiStatus') {
          return { IsHdcpActive: vi.fn().mockReturnValue(false) };
        }
        if (type === 'roDeviceInfo') return mockDeviceInfo;
        if (type === 'roAppInfo') return mockAppInfo;
        return {};
      });

      const getIsHDCPEnabled = (device as any).getIsHDCPEnabled.bind(device);
      expect(getIsHDCPEnabled()).toBe(false);

      // Non-STB devices should return true regardless
      mockDeviceInfo.GetModelType.mockReturnValue('TV');
      expect(getIsHDCPEnabled()).toBe(true);

      // STB with active HDCP 2.2 should return true
      mockDeviceInfo.GetModelType.mockReturnValue('STB');
      (global as any).CreateObject = vi.fn().mockImplementation((type: string) => {
        if (type === 'roHdmiStatus') {
          return { IsHdcpActive: vi.fn().mockReturnValue(true) };
        }
        if (type === 'roDeviceInfo') return mockDeviceInfo;
        if (type === 'roAppInfo') return mockAppInfo;
        return {};
      });
      expect(getIsHDCPEnabled()).toBe(true);
    });

    it('canDecodeVideo reflects device capability for given formats', () => {
      mockDeviceInfo.CanDecodeVideo.mockImplementation((fmt: any) => {
        if (fmt.Codec === 'hevc') return { result: true };
        if (fmt.Codec === 'vp9') return { result: false };
        return { result: false };
      });
      const canDecodeVideo = (device as any).canDecodeVideo.bind(device);
      expect(canDecodeVideo({ Codec: 'hevc', Profile: 'main', Level: '5.1' })).toBe(true);
      expect(canDecodeVideo({ Codec: 'vp9', Profile: 'profile 0' })).toBe(false);
    });

    it('requires an explicit true result and preserves both native and emulated DRM values', () => {
      const playready = { version: '4.0', multikey: true };
      mockDeviceInfo.CanDecodeVideo.mockReturnValueOnce(true).mockReturnValueOnce({ result: 1 });
      mockDeviceInfo.GetDrmInfoEx.mockReturnValue({ playready, widevine: false, other: true });

      device.configure();

      expect(sharedHosannaDevicePlaybackInfo.fourKSupportInfo).toMatchObject({
        canDecode4KHEVC: false,
        canDecode4KVP9: false,
      });
      expect(sharedHosannaDevicePlaybackInfo.drmSupportInfo).toEqual({ playready, widevine: false });
      expect(sharedHosannaDevicePlaybackInfo.drmSupportInfo.playready).toBe(playready);
    });

    it('getFourKSupportInfo aggregates fields from helpers', () => {
      mockDeviceInfo.GetSupportedGraphicsResolutions.mockReturnValue([{ width: 1920, height: 1080 }, { width: 3840, height: 2160 }]);
      mockDeviceInfo.GetVideoMode.mockReturnValue('2160p60');
      mockDeviceInfo.GetModelType.mockReturnValue('STB');
      (global as any).CreateObject = vi.fn().mockImplementation((type: string) => {
        if (type === 'roHdmiStatus') {
          return { IsHdcpActive: vi.fn().mockReturnValue(true) };
        }
        if (type === 'roDeviceInfo') return mockDeviceInfo;
        if (type === 'roAppInfo') return mockAppInfo;
        return {};
      });
      mockDeviceInfo.CanDecodeVideo.mockImplementation((fmt: any) => ({ result: fmt.Codec === 'hevc' }));

      const getFourKSupportInfo = (device as any).getFourKSupportInfo.bind(device);
      const info = getFourKSupportInfo();
      expect(info.isDeviceSupported).toBe(true);
      expect(info.isCorrectOutputMode).toBe(true);
      expect(info.isHDCPEnabled).toBe(true);
      expect(info.canDecode4KHEVC).toBe(true);
      expect(info.canDecode4KVP9).toBe(false);
    });

    it('getDRMSupportInfo returns DRM flags from device', () => {
      mockDeviceInfo.GetDrmInfoEx = vi.fn().mockReturnValue({ playready: false, widevine: true });
      const getDRMSupportInfo = (device as any).getDRMSupportInfo.bind(device);
      const drm = getDRMSupportInfo();
      expect(drm).toEqual({ playready: false, widevine: true });
    });
  });
});
