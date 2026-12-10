/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { AppPerformanceManager } from './AppPerformanceManager';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { DeviceQuality } from '@hs-src/hosanna-bridge-core/device-api';
import {
  AggregateViewHibernationPolicy,
  IAppPerformanceConfig,
  IAppPerformanceSettings,
  IAppPerformanceSettingsJSON,
} from '@hs-src/hosanna-ui/hosanna-api';
import { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '../../../hosanna-bridge-core/AppUtils';

// Mock AppUtils
vi.mock('../../../hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    instance: {
      __hs_global: {},
    },
    register: vi.fn(),
    resolve: vi.fn(),
  },
}));

// Mock hs_getClassConstructor globally
const mockHsGetClassConstructor = vi.fn();
// Also mock hs_getClassByName which calls hs_getClassConstructor
const mockHsGetClassByName = vi.fn((name: string) => mockHsGetClassConstructor(name));
(global as any).hs_getClassConstructor = mockHsGetClassConstructor;
(globalThis as any).hs_getClassConstructor = mockHsGetClassConstructor;
(global as any).hs_getClassByName = mockHsGetClassByName;
(globalThis as any).hs_getClassByName = mockHsGetClassByName;

// Mock the require call that loads web globals
// Use importOriginal to keep addWebGlobals working but mock hs_initializeClassRegistry
vi.mock('@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web')>();
  return {
    ...actual,
    hs_initializeClassRegistry: vi.fn().mockResolvedValue(undefined),
  };
});

describe('AppPerformanceManager', () => {
  let manager: AppPerformanceManager;
  let mockAppConfig: IAppConfig;
  let mockHosannaDevice: IHosannaDevice;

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
          return undefined;
        })
      }
    });

    // Override the functions set by addWebGlobals with our mocks
    (globalThis as any).hs_getClassConstructor = mockHsGetClassConstructor;
    (globalThis as any).hs_getClassByName = mockHsGetClassByName;
    (global as any).hs_getClassConstructor = mockHsGetClassConstructor;
    (global as any).hs_getClassByName = mockHsGetClassByName;

    // Mock window.confirm to prevent JSDOM errors
    (global as any).confirm = vi.fn().mockReturnValue(true);
  });

  beforeEach(() => {
    vi.clearAllMocks();

    // Re-set mocks on globalThis for each test (in case they were cleared)
    (globalThis as any).hs_getClassConstructor = mockHsGetClassConstructor;
    (global as any).hs_getClassConstructor = mockHsGetClassConstructor;
    (globalThis as any).hs_getClassByName = mockHsGetClassByName;
    (global as any).hs_getClassByName = mockHsGetClassByName;

    // Create mock AppConfig
    mockAppConfig = {
      get: vi.fn(),
      set: vi.fn(),
      setConfig: vi.fn(),
      translate: vi.fn(),
      setLocale: vi.fn(),
      resetCache: vi.fn(),
      resolveRowStyle: vi.fn(),
      configure: vi.fn(),
    } as unknown as IAppConfig;

    // Create mock HosannaDevice
    mockHosannaDevice = {
      deviceQuality: DeviceQuality.High,
    } as unknown as IHosannaDevice;

    // Create manager instance
    manager = new AppPerformanceManager();
    (manager as any).appConfig = mockAppConfig;
    (manager as any).hosannaDevice = mockHosannaDevice;

    // Reset mock class constructor
    mockHsGetClassConstructor.mockImplementation((name: string) => {
      // Return a mock class constructor
      // Note: Cannot set static name property as it's read-only, so we create a named function instead
      const MockClass = function MockClass() { } as any;
      // Store the name in a custom property if needed
      MockClass.className = name;
      return MockClass;
    });

    // Ensure mockHsGetClassByName calls mockHsGetClassConstructor
    mockHsGetClassByName.mockImplementation((name: string) => mockHsGetClassConstructor(name));
  });

  describe('configure', () => {
    it('should load performance config from app.config.json and resolve classes', async () => {
      const mockPerformanceConfig: {
        low: IAppPerformanceSettingsJSON;
        medium: IAppPerformanceSettingsJSON;
        high: IAppPerformanceSettingsJSON;
      } = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.low', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.medium', className: 'TestClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 3 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      expect(mockAppConfig.get).toHaveBeenCalledWith('performance');
      expect(mockHsGetClassByName).toHaveBeenCalledWith('TestClass');
      expect(AppUtils.register).toHaveBeenCalledWith('performanceConfig', expect.any(Object));
      expect(AppUtils.register).toHaveBeenCalledWith('performanceSettings', expect.any(Object));
    });

    it('should use defaults when performance config is missing', async () => {
      (mockAppConfig.get as any).mockReturnValue(undefined);

      await manager.configure();

      expect(mockAppConfig.get).toHaveBeenCalledWith('performance');
      expect(AppUtils.register).toHaveBeenCalledWith('performanceConfig', expect.objectContaining({
        low: expect.objectContaining({
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        }),
        medium: expect.objectContaining({
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        }),
        high: expect.objectContaining({
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        }),
      }));
    });

    it('should create independent copies for each tier in default config', async () => {
      (mockAppConfig.get as any).mockReturnValue(undefined);

      await manager.configure();

      const config = manager.getPerformanceConfig();

      // Verify that each tier has its own independent object reference
      expect(config.low).not.toBe(config.medium);
      expect(config.low).not.toBe(config.high);
      expect(config.low).not.toBe(config.active);
      expect(config.medium).not.toBe(config.high);
      expect(config.medium).not.toBe(config.active);
      expect(config.high).not.toBe(config.active);

      // Mutate one tier's arrays and verify others are not affected
      const originalLowLength = config.low.cellPoolSettings.length;
      const originalMediumLength = config.medium.cellPoolSettings.length;
      const originalHighLength = config.high.cellPoolSettings.length;

      config.low.cellPoolSettings.push({ styleKey: 'test', clazz: class TestClass { }, count: 1 } as any);
      config.low.instancePoolSettings.push({ styleKey: 'test', clazz: class TestClass { }, count: 1 } as any);
      config.low.animationsEnabled = false;
      config.low.forceHDGraphics = true;

      // Verify other tiers are not affected
      expect(config.medium.cellPoolSettings.length).toBe(originalMediumLength);
      expect(config.medium.instancePoolSettings.length).toBe(originalMediumLength);
      expect(config.medium.animationsEnabled).toBe(true);
      expect(config.medium.forceHDGraphics).toBe(false);

      expect(config.high.cellPoolSettings.length).toBe(originalHighLength);
      expect(config.high.instancePoolSettings.length).toBe(originalHighLength);
      expect(config.high.animationsEnabled).toBe(true);
      expect(config.high.forceHDGraphics).toBe(false);

      expect(config.active.cellPoolSettings.length).toBe(originalLowLength);
      expect(config.active.instancePoolSettings.length).toBe(originalLowLength);
      expect(config.active.animationsEnabled).toBe(true);
      expect(config.active.forceHDGraphics).toBe(false);
    });

    it('should handle errors and fallback to defaults', async () => {
      (mockAppConfig.get as any).mockImplementation(() => {
        throw new Error('Config error');
      });

      await manager.configure();

      expect(AppUtils.register).toHaveBeenCalledWith('performanceConfig', expect.any(Object));
      expect(AppUtils.register).toHaveBeenCalledWith('performanceSettings', expect.any(Object));
    });

    it('should resolve classes for both cellPoolSettings and instancePoolSettings', async () => {
      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [
            { styleKey: 'cell.test', className: 'CellClass', count: 1 },
          ],
          instancePoolSettings: [
            { styleKey: 'instance.test', className: 'InstanceClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      expect(mockHsGetClassByName).toHaveBeenCalledWith('CellClass');
      expect(mockHsGetClassByName).toHaveBeenCalledWith('InstanceClass');
    });

    it('should skip invalid classes and continue with others', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.valid', className: 'ValidClass', count: 1 },
            { styleKey: 'test.invalid', className: 'InvalidClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);
      mockHsGetClassConstructor.mockImplementation((name: string) => {
        if (name === 'InvalidClass') {
          throw new Error('Class not found');
        }
        // Create a class with a custom name property that doesn't conflict
        const MockClass = class { };
        Object.defineProperty(MockClass, 'name', { value: name, writable: false });
        return MockClass;
      });

      await manager.configure();

      expect(mockHsGetClassByName).toHaveBeenCalledWith('ValidClass');
      expect(mockHsGetClassByName).toHaveBeenCalledWith('InvalidClass');
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to resolve class InvalidClass'),
        expect.any(Error)
      );
      expect(AppUtils.register).toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });

    it('should select active tier based on device quality (Low)', async () => {
      (mockHosannaDevice as any).deviceQuality = DeviceQuality.Low;
      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.low', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.medium', className: 'TestClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 3 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.active.instancePoolSettings).toEqual(config.low.instancePoolSettings);
    });

    it('should select active tier based on device quality (Medium)', async () => {
      (mockHosannaDevice as any).deviceQuality = DeviceQuality.Medium;
      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.low', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.medium', className: 'TestClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 3 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.active.instancePoolSettings).toEqual(config.medium.instancePoolSettings);
    });

    it('should select active tier based on device quality (High)', async () => {
      (mockHosannaDevice as any).deviceQuality = DeviceQuality.High;
      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.low', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.medium', className: 'TestClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 3 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.active.instancePoolSettings).toEqual(config.high.instancePoolSettings);
    });

    it('should use explicit active config if provided', async () => {
      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.low', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.medium', className: 'TestClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 3 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        active: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.active', className: 'TestClass', count: 4 },
          ],
          animationsEnabled: false,
          forceHDGraphics: true,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.active.instancePoolSettings).toHaveLength(1);
      expect(config.active.instancePoolSettings[0].styleKey).toBe('test.active');
      expect(config.active.animationsEnabled).toBe(false);
      expect(config.active.forceHDGraphics).toBe(true);
    });

    it('should default to High quality when device quality cannot be determined', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      // Make deviceQuality throw an error
      Object.defineProperty(mockHosannaDevice, 'deviceQuality', {
        get: () => {
          throw new Error('Cannot access deviceQuality');
        },
      });

      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.low', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.medium', className: 'TestClass', count: 2 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 3 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.active.instancePoolSettings).toEqual(config.high.instancePoolSettings);
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Could not determine device quality'),
        expect.any(Error)
      );

      consoleWarnSpy.mockRestore();
    });

    it('should handle default values for animationsEnabled and forceHDGraphics', async () => {
      const mockPerformanceConfig: {
        low: IAppPerformanceSettingsJSON;
        medium: IAppPerformanceSettingsJSON;
        high: IAppPerformanceSettingsJSON;
      } = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          // Missing animationsEnabled and forceHDGraphics
        } as Partial<IAppPerformanceSettingsJSON> as IAppPerformanceSettingsJSON,
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.low.animationsEnabled).toBe(true); // Default
      expect(config.low.forceHDGraphics).toBe(false); // Default
    });
  });

  describe('getPerformanceConfig', () => {
    it('should throw error if not configured', () => {
      expect(() => {
        manager.getPerformanceConfig();
      }).toThrow('AppPerformanceManager not configured. Call configure() first.');
    });

    it('should return config after configure()', async () => {
      (mockAppConfig.get as any).mockReturnValue({
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      });

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config).toBeDefined();
      expect(config.low).toBeDefined();
      expect(config.medium).toBeDefined();
      expect(config.high).toBeDefined();
      expect(config.active).toBeDefined();
    });
  });

  describe('getActiveSettings', () => {
    it('should throw error if not configured', () => {
      expect(() => {
        manager.getActiveSettings();
      }).toThrow('AppPerformanceManager not configured. Call configure() first.');
    });

    it('should return active settings after configure()', async () => {
      (mockAppConfig.get as any).mockReturnValue({
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test.high', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      });

      await manager.configure();

      const settings = manager.getActiveSettings();
      expect(settings).toBeDefined();
      expect(settings.instancePoolSettings).toBeDefined();
    });
  });

  describe('class resolution', () => {
    it('should resolve classes correctly', async () => {
      const MockClass = class TestClass { };
      mockHsGetClassConstructor.mockReturnValue(MockClass);
      mockHsGetClassByName.mockReturnValue(MockClass);

      const mockPerformanceConfig = {
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [
            { styleKey: 'test', className: 'TestClass', count: 1 },
          ],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      };

      (mockAppConfig.get as any).mockReturnValue(mockPerformanceConfig);

      await manager.configure();

      const config = manager.getPerformanceConfig();
      expect(config.low.instancePoolSettings[0].clazz).toBe(MockClass);
    });
  });

  describe('aggregateViewHibernationPolicy', () => {
    it('defaults to Never when key is absent from JSON', async () => {
      (mockAppConfig.get as any).mockReturnValue({
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
      });

      await manager.configure();

      expect(manager.getActiveSettings().aggregateViewHibernationPolicy).toBe(AggregateViewHibernationPolicy.Never);
    });

    it('parses aggregateViewHibernationPolicy from JSON', async () => {
      (mockAppConfig.get as any).mockReturnValue({
        low: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        medium: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
        },
        high: {
          cellPoolSettings: [],
          instancePoolSettings: [],
          animationsEnabled: true,
          forceHDGraphics: false,
          aggregateViewHibernationPolicy: 'Balanced',
        },
      });

      await manager.configure();

      expect(manager.getActiveSettings().aggregateViewHibernationPolicy).toBe(AggregateViewHibernationPolicy.Balanced);
    });
  });
});
