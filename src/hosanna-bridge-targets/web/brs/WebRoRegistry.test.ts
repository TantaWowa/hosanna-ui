/* eslint-disable @typescript-eslint/no-explicit-any */
import { WebRoRegistry } from './WebRoRegistry';
import { DeviceLayoutOrientation, Expression, IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { DeviceQuality } from '@hs-src/hosanna-bridge-core/device-api';
import { describe, beforeEach, it, expect, vi } from 'vitest';
import jest from 'jest-mock';
import { IWebPersistentStore } from '../device/WebPersistentStore';

describe('WebRoRegistry', () => {
  let mockPersistentStore: jest.Mocked<IWebPersistentStore>;
  let mockDevice: jest.Mocked<IHosannaDevice>;
  let registry: WebRoRegistry;

  beforeEach(() => {
    // Mock PersistentStore
    mockPersistentStore = {
      read: jest.fn(),
      readMulti: jest.fn(),
      write: jest.fn(),
      writeMulti: jest.fn(),
      delete: jest.fn(),
      getSectionList: jest.fn(),
      getKeyList: jest.fn(),
      flush: jest.fn(),
      clear: jest.fn(),
    };

    // Mock Device
    mockDevice = {
      configure: jest.fn(),
      onSystemDeviceInfoEvent: jest.fn(),
      deviceRegistry: {} as any,
      deviceInfo: {} as any,
      appInfo: {} as any,
      resolutionInfo: {} as any,
      deviceQuality: DeviceQuality.High,
      expression: Expression.TV,
      deviceLayoutOrientation: DeviceLayoutOrientation.Landscape,
      deviceDpi: 1920,
      screenInfo: {
        viewportWidth: 1920,
        viewportHeight: 1080,
        screenWidth: 1920,
        screenHeight: 1080,
        devicePixelRatio: 1,
        safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      },
      layoutInfo: {} as any,
      getScreenInfo: jest.fn(),
    };
    mockDevice.getScreenInfo.mockReturnValue(mockDevice.screenInfo);

    // Create a new registry instance and inject the mocked device
    registry = new WebRoRegistry();
    (registry as any).device = mockDevice;
    (registry as any).persistentStore = mockPersistentStore;
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Delete', () => {
    it('calls persistentStore.delete with the correct section', () => {
      const section = 'testSection';
      mockPersistentStore.delete.mockReturnValue(true);

      const result = registry.Delete(section);

      expect(mockPersistentStore.delete).toHaveBeenCalledWith(section);
      expect(result).toBe(true);
    });

    it('returns false when the section does not exist', () => {
      const section = 'nonExistentSection';
      mockPersistentStore.delete.mockReturnValue(false);

      const result = registry.Delete(section);

      expect(mockPersistentStore.delete).toHaveBeenCalledWith(section);
      expect(result).toBe(false);
    });
  });

  describe('Flush', () => {
    it('calls persistentStore.flush and returns true', () => {
      registry.Flush();
      expect(mockPersistentStore.flush).toHaveBeenCalled();
    });

    it('returns true after flushing', () => {
      const result = registry.Flush();
      expect(result).toBe(true);
    });
  });

  describe('GetSectionList', () => {
    it('returns the list of sections from persistentStore', () => {
      const sections = ['section1', 'section2'];
      mockPersistentStore.getSectionList.mockReturnValue(sections);

      const result = registry.GetSectionList();

      expect(mockPersistentStore.getSectionList).toHaveBeenCalled();
      expect(result).toEqual(sections);
    });

    it('returns an empty list when there are no sections', () => {
      mockPersistentStore.getSectionList.mockReturnValue([]);

      const result = registry.GetSectionList();

      expect(mockPersistentStore.getSectionList).toHaveBeenCalled();
      expect(result).toEqual([]);
    });
  });

  describe('GetSpaceAvailable', () => {
    it('returns 99999 as a placeholder value', () => {
      const result = registry.GetSpaceAvailable();
      expect(result).toBe(99999);
    });
  });
});
