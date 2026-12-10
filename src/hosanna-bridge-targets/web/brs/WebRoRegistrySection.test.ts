/* eslint-disable @typescript-eslint/no-explicit-any */
import { WebRoRegistrySection } from './WebRoRegistrySection';
import { DeviceLayoutOrientation, Expression, IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { DeviceQuality } from '@hs-src/hosanna-bridge-core/device-api';
import { describe, beforeEach, it, expect, vi } from 'vitest';
import jest from 'jest-mock';
import { IWebPersistentStore } from '../device/WebPersistentStore';

describe('WebRoRegistrySection', () => {
  let mockPersistentStore: jest.Mocked<IWebPersistentStore>
    ;
  let mockDevice: jest.Mocked<IHosannaDevice>;
  let registrySection: WebRoRegistrySection;
  const sectionName = 'testSection';

  beforeEach(() => {
    // Mock the PersistentStore
    mockPersistentStore = {
      read: jest.fn(),
      readMulti: jest.fn(),
      write: jest.fn(),
      writeMulti: jest.fn(),
      // @ts-expect-error ignore this
      delete: jest
        .fn()
        // @ts-expect-error ignore this
        .mockImplementation((section: string, key?: string): boolean => {
          if (key === '') {
            return false;
          }
          return true;
        }),
      getSectionList: jest.fn(),
      getKeyList: jest.fn(),
      flush: jest.fn(),
      clear: jest.fn(),
    };

    // Mock the Device
    mockDevice = {
      configure: jest.fn(),
      onSystemDeviceInfoEvent: jest.fn(),
      deviceInfo: {} as any, // Mock device info if needed
      appInfo: {} as any, // Mock app info if needed
      deviceRegistry: {} as any, // Mock registry if needed
      resolutionInfo: {} as any, // Mock resolution info if needed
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

    // Create a new registry section
    registrySection = new WebRoRegistrySection(sectionName);
    // Inject the mocked device
    (registrySection as any).device = mockDevice;
    (registrySection as any).persistentStore = mockPersistentStore;
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Delete', () => {
    it('calls persistentStore.delete with the correct section and key', () => {
      const key = 'sampleKey';
      mockPersistentStore.delete.mockReturnValue(true);

      const result = registrySection.Delete(key);

      expect(mockPersistentStore.delete).toHaveBeenCalledWith(sectionName, key);
      expect(result).toBe(true);
    });

    it('returns false if the key does not exist', () => {
      const key = 'nonExistentKey';
      mockPersistentStore.delete.mockReturnValue(false);

      const result = registrySection.Delete(key);

      expect(mockPersistentStore.delete).toHaveBeenCalledWith(sectionName, key);
      expect(result).toBe(false);
    });

    it('returns false if the section is incorrect', () => {
      const key = 'sampleKey';
      const incorrectSection = 'incorrectSection';
      mockPersistentStore.delete.mockReturnValue(false);

      const result = registrySection.Delete.call(
        { section: incorrectSection, persistentStore: mockPersistentStore },
        key
      );

      expect(mockPersistentStore.delete).toHaveBeenCalledWith(
        incorrectSection,
        key
      );
      expect(result).toBe(false);
    });

    it('returns false if both the key and section are incorrect', () => {
      const key = 'nonExistentKey';
      const incorrectSection = 'incorrectSection';
      mockPersistentStore.delete.mockReturnValue(false);

      const result = registrySection.Delete.call(
        { section: incorrectSection, persistentStore: mockPersistentStore },
        key
      );

      expect(mockPersistentStore.delete).toHaveBeenCalledWith(
        incorrectSection,
        key
      );
      expect(result).toBe(false);
    });
  });

  describe('Exists', () => {
    it('returns true if the key exists in persistentStore', () => {
      const key = 'existingKey';
      mockPersistentStore.read.mockReturnValue('value');

      const result = registrySection.Exists(key);

      expect(mockPersistentStore.read).toHaveBeenCalledWith(sectionName, key);
      expect(result).toBe(true);
    });

    it('returns false if the key does not exist in persistentStore', () => {
      const key = 'missingKey';
      mockPersistentStore.read.mockReturnValue(null);

      const result = registrySection.Exists(key);

      expect(mockPersistentStore.read).toHaveBeenCalledWith(sectionName, key);
      expect(result).toBe(false);
    });

    it('should check if a key exists', () => {
      jest.spyOn(mockPersistentStore, 'read').mockReturnValue('value');
      expect(registrySection.Exists('testKey')).toBe(true);
      expect(mockPersistentStore.read).toHaveBeenCalledWith(
        'testSection',
        'testKey'
      );
    });

    it('returns false if the section is incorrect', () => {
      const key = 'existingKey';
      const incorrectSection = 'incorrectSection';
      mockPersistentStore.read.mockReturnValue(null);

      const result = registrySection.Exists.call(
        { section: incorrectSection, persistentStore: mockPersistentStore },
        key
      );

      expect(mockPersistentStore.read).toHaveBeenCalledWith(
        incorrectSection,
        key
      );
      expect(result).toBe(false);
    });

    it('returns false if both the key and section are incorrect', () => {
      const key = 'nonExistentKey';
      const incorrectSection = 'incorrectSection';
      mockPersistentStore.read.mockReturnValue(null);

      const result = registrySection.Exists.call(
        { section: incorrectSection, persistentStore: mockPersistentStore },
        key
      );

      expect(mockPersistentStore.read).toHaveBeenCalledWith(
        incorrectSection,
        key
      );
      expect(result).toBe(false);
    });
  });

  describe('Flush', () => {
    it('calls persistentStore.flush', () => {
      registrySection.Flush();
      expect(mockPersistentStore.flush).toHaveBeenCalled();
    });

    it('returns true after flushing', () => {
      const result = registrySection.Flush();
      expect(result).toBe(true);
    });
  });

  describe('GetKeyList', () => {
    it('returns the list of keys from persistentStore for the section', () => {
      const keys = ['key1', 'key2'];
      mockPersistentStore.getKeyList.mockReturnValue(keys);

      const result = registrySection.GetKeyList();

      expect(mockPersistentStore.getKeyList).toHaveBeenCalledWith(sectionName);
      expect(result).toEqual(keys);
    });
  });

  describe('Read', () => {
    it('reads the specified key from persistentStore and returns its value', () => {
      const key = 'readKey';
      const value = 'value';
      mockPersistentStore.read.mockReturnValue(value);

      const result = registrySection.Read(key);

      expect(mockPersistentStore.read).toHaveBeenCalledWith(sectionName, key);
      expect(result).toEqual(value);
    });

    it('returns an empty string if the key does not exist', () => {
      const key = 'missingKey';
      mockPersistentStore.read.mockReturnValue(null);

      const result = registrySection.Read(key);

      expect(mockPersistentStore.read).toHaveBeenCalledWith(sectionName, key);
      expect(result).toEqual('');
    });

    it('returns an empty string if the section is incorrect', () => {
      const key = 'existingKey';
      const incorrectSection = 'incorrectSection';
      mockPersistentStore.read.mockReturnValue(null);

      const result = registrySection.Read.call(
        { section: incorrectSection, persistentStore: mockPersistentStore },
        key
      );

      expect(mockPersistentStore.read).toHaveBeenCalledWith(
        incorrectSection,
        key
      );
      expect(result).toEqual('');
    });

    it('returns an empty string if both the key and section are incorrect', () => {
      const key = 'nonExistentKey';
      const incorrectSection = 'incorrectSection';
      mockPersistentStore.read.mockReturnValue(null);

      const result = registrySection.Read.call(
        { section: incorrectSection, persistentStore: mockPersistentStore },
        key
      );

      expect(mockPersistentStore.read).toHaveBeenCalledWith(
        incorrectSection,
        key
      );
      expect(result).toEqual('');
    });
  });

  describe('ReadMulti', () => {
    it('reads multiple keys from persistentStore and returns their values', () => {
      const keys = ['key1', 'key2'];
      const values = { key1: 'value1', key2: 'value2' };
      mockPersistentStore.readMulti.mockReturnValue(values);

      const result = registrySection.ReadMulti(keys);

      expect(mockPersistentStore.readMulti).toHaveBeenCalledWith(
        sectionName,
        keys
      );
      expect(result).toEqual(values);
    });
  });

  describe('Write', () => {
    it('writes a key-value pair to persistentStore', () => {
      const key = 'writeKey';
      const value = 'newValue';

      const result = registrySection.Write(key, value);

      expect(mockPersistentStore.write).toHaveBeenCalledWith(
        sectionName,
        key,
        value
      );
      expect(result).toBe(true);
    });

    it('overwrites an existing key-value pair in persistentStore', () => {
      const key = 'existingKey';
      const oldValue = 'oldValue';
      const newValue = 'newValue';

      // Simulate the key already existing
      mockPersistentStore.read.mockReturnValue(oldValue);

      const result = registrySection.Write(key, newValue);

      expect(mockPersistentStore.write).toHaveBeenCalledWith(
        sectionName,
        key,
        newValue
      );
      expect(result).toBe(true);
    });
  });

  describe('WriteMulti', () => {
    it('writes multiple key-value pairs to persistentStore', () => {
      const values = { key1: 'value1', key2: 'value2' };

      const result = registrySection.WriteMulti(values);

      expect(mockPersistentStore.writeMulti).toHaveBeenCalledWith(
        sectionName,
        values
      );
      expect(result).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty key for Delete', () => {
      const result = registrySection.Delete('');
      expect(mockPersistentStore.delete).toHaveBeenCalledWith(sectionName, '');
      expect(result).toBe(false);
    });

    it('should handle empty key for Exists', () => {
      mockPersistentStore.read.mockReturnValue(null);
      const result = registrySection.Exists('');
      expect(mockPersistentStore.read).toHaveBeenCalledWith(sectionName, '');
      expect(result).toBe(false);
    });

    it('should handle empty key for Read', () => {
      mockPersistentStore.read.mockReturnValue(null);
      const result = registrySection.Read('');
      expect(mockPersistentStore.read).toHaveBeenCalledWith(sectionName, '');
      expect(result).toBe('');
    });

    it('should handle null value for Write', () => {
      const result = registrySection.Write('nullKey', null as any);
      expect(mockPersistentStore.write).toHaveBeenCalledWith(
        sectionName,
        'nullKey',
        null
      );
      expect(result).toBe(true);
    });

    it('should handle large data set for WriteMulti', () => {
      const largeDataSet: { [key: string]: string } = {};
      for (let i = 0; i < 1000; i++) {
        largeDataSet[`key${i}`] = `value${i}`;
      }
      const result = registrySection.WriteMulti(largeDataSet);
      expect(mockPersistentStore.writeMulti).toHaveBeenCalledWith(
        sectionName,
        largeDataSet
      );
      expect(result).toBe(true);
    });

    it('should handle large data set for ReadMulti', () => {
      const keys = [];
      const values: { [key: string]: string } = {};
      for (let i = 0; i < 1000; i++) {
        keys.push(`key${i}`);
        values[`key${i}`] = `value${i}`;
      }
      mockPersistentStore.readMulti.mockReturnValue(values);
      const result = registrySection.ReadMulti(keys);
      expect(mockPersistentStore.readMulti).toHaveBeenCalledWith(
        sectionName,
        keys
      );
      expect(result).toEqual(values);
    });
  });
});
