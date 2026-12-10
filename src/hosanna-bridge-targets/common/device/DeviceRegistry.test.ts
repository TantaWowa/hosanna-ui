/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform modules before any other imports
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

// Mock web platform modules that might interfere with common platform tests
vi.mock('../../../hosanna-bridge-targets/web/brs/WebRoRegistry', () => ({
  WebRoRegistry: class MockWebRoRegistry {
    GetSectionList() { return []; }
    Delete() { return true; }
    Flush() { return true; }
  }
}));

vi.mock('../../../hosanna-bridge-targets/web/brs/WebRoRegistrySection', () => ({
  WebRoRegistrySection: class MockWebRoRegistrySection {
    Exists() { return false; }
    Read() { return ''; }
    Write() { return true; }
    Delete() { return true; }
    Flush() { return true; }
    GetKeyList() { return []; }
  }
}));

import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { DeviceRegistry } from './DeviceRegistry';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

// Mock CreateObject globally
const mockCreateObject = vi.fn();
global.CreateObject = mockCreateObject;

// Mock global functions that the test environment expects
global.GetGlobalAA = vi.fn().mockReturnValue({});
global.SetGlobalAA = vi.fn();
global.hs_native_roku = vi.fn().mockReturnValue('roku');

// Mock the web platform's CreateObject function to avoid render() calls
vi.mock('../../../hosanna-bridge-targets/web/sg/sg-global-functions-web', () => ({
  addWebGlobals: vi.fn(),
  SetCreateObjectFunction: vi.fn(),
}));

describe('DeviceRegistry', () => {
  let deviceRegistry: DeviceRegistry;
  let mockDeveloperUtils: any;
  let mockRegistry: any;
  let mockSection: any;

  beforeAll(() => {
    // Mock the platform detection to avoid web platform initialization
    vi.stubGlobal('hs_native_roku', vi.fn().mockReturnValue('roku'));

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

    // Mock window.confirm to prevent JSDOM errors
    global.confirm = vi.fn().mockReturnValue(true);
  });

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();

    // Create mock registry section
    mockSection = {
      Exists: vi.fn(),
      Read: vi.fn(),
      Write: vi.fn(),
      Delete: vi.fn(),
      Flush: vi.fn(),
      GetKeyList: vi.fn(),
    };

    // Create mock registry
    mockRegistry = {
      GetSectionList: vi.fn(),
      Delete: vi.fn(),
      Flush: vi.fn(),
    };

    // Create mock developer utils
    mockDeveloperUtils = {
      loadFlags: vi.fn(),
      notifyConfigurationChange: vi.fn(),
      getFlag: vi.fn(),
      getMockResponse: vi.fn(),
      getMockResponseForHttpRequest: vi.fn(),
    };

    // Create device registry instance
    (global.GetGlobalAA as ReturnType<typeof vi.fn>).mockReturnValue({
      __hs_container: {
        developerUtils: mockDeveloperUtils,
      },
    });
    deviceRegistry = new DeviceRegistry();

    // Inject mock developer utils
    (deviceRegistry as any).developerUtils = mockDeveloperUtils;

    // Mock the private registry property to use our mock
    (deviceRegistry as any).registry = mockRegistry;

    // Don't mock getSection - let it use the actual implementation

    // Mock CreateObject to return our mocks for getSection calls
    mockCreateObject.mockImplementation((type: string, sectionName?: string) => {
      if (type === 'roRegistry') {
        return mockRegistry;
      }
      if (type === 'roRegistrySection') {
        return mockSection;
      }
      return {};
    });
  });

  describe('read', () => {
    it('should return mocked result when developer flag exists', () => {
      const mockValue = { test: 'data' };
      mockDeveloperUtils.getFlag.mockReturnValue(mockValue);

      const result = deviceRegistry.read('testSection', 'testKey');

      expect(result).toEqual(mockValue);
      expect(mockDeveloperUtils.getFlag).toHaveBeenCalledWith('registry.testSection.testKey');
    });

    it('should return undefined when section name is invalid', () => {
      const result = deviceRegistry.read('', 'testKey');

      expect(result).toBeUndefined();
    });

    it('should return undefined when key is invalid', () => {
      const result = deviceRegistry.read('testSection', '');

      expect(result).toBeUndefined();
    });

    it('should return undefined when section name is null', () => {
      const result = deviceRegistry.read(null as any, 'testKey');

      expect(result).toBeUndefined();
    });

    it('should return undefined when key is null', () => {
      const result = deviceRegistry.read('testSection', null as any);

      expect(result).toBeUndefined();
    });

    it('should convert section name and key to lowercase', () => {
      mockSection.Exists.mockReturnValue(true);
      mockSection.Read.mockReturnValue('{"test": "data"}');

      deviceRegistry.read('TestSection', 'TestKey');

      expect(mockSection.Exists).toHaveBeenCalledWith('testkey');
      expect(mockSection.Read).toHaveBeenCalledWith('testkey');
    });

    it('should return parsed JSON when key exists', () => {
      const testData = { test: 'data', number: 42 };
      mockSection.Exists.mockReturnValue(true);
      mockSection.Read.mockReturnValue(JSON.stringify(testData));

      const result = deviceRegistry.read('testSection', 'testKey');

      expect(result).toEqual(testData);
      expect(mockSection.Exists).toHaveBeenCalledWith('testkey');
      expect(mockSection.Read).toHaveBeenCalledWith('testkey');
    });

    it('should return undefined when key does not exist', () => {
      mockSection.Exists.mockReturnValue(false);

      const result = deviceRegistry.read('testSection', 'testKey');

      expect(result).toBeUndefined();
      expect(mockSection.Exists).toHaveBeenCalledWith('testkey');
    });

    it('should return undefined when JSON parsing fails', () => {
      mockSection.Exists.mockReturnValue(true);
      mockSection.Read.mockReturnValue('invalid json');

      const result = deviceRegistry.read('testSection', 'testKey');

      expect(result).toBeUndefined();
    });

    it('should handle JSON parsing errors gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      mockSection.Exists.mockReturnValue(true);
      mockSection.Read.mockReturnValue('invalid json');

      deviceRegistry.read('testSection', 'testKey');

      expect(consoleSpy).toHaveBeenCalledWith(
        'Failed to parse JSON from registry: testsection.testkey',
        expect.any(Error)
      );
      consoleSpy.mockRestore();
    });
  });

  describe('write', () => {
    it('should write JSON stringified value to registry', () => {
      const testData = { test: 'data', number: 42 };
      mockSection.Write.mockReturnValue(true);

      deviceRegistry.write('testSection', 'testKey', testData);

      expect(mockSection.Write).toHaveBeenCalledWith('testkey', JSON.stringify(testData));
      expect(mockSection.Flush).toHaveBeenCalled();
    });

    it('should convert section name and key to lowercase', () => {
      const testData = { test: 'data' };
      mockSection.Write.mockReturnValue(true);

      deviceRegistry.write('TestSection', 'TestKey', testData);

      expect(mockSection.Write).toHaveBeenCalledWith('testkey', JSON.stringify(testData));
    });

    it('should not write when section name is invalid', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      deviceRegistry.write('', 'testKey', { test: 'data' });

      expect(mockSection.Write).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('Invalid section or key: , testkey');
      consoleSpy.mockRestore();
    });

    it('should not write when key is invalid', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      deviceRegistry.write('testSection', '', { test: 'data' });

      expect(mockSection.Write).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('Invalid section or key: testsection, ');
      consoleSpy.mockRestore();
    });

    it('should handle null section name gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      deviceRegistry.write(null as any, 'testKey', { test: 'data' });

      expect(mockSection.Write).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('should handle null key gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      deviceRegistry.write('testSection', null as any, { test: 'data' });

      expect(mockSection.Write).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('delete', () => {
    it('should delete key when it exists', () => {
      mockSection.Exists.mockReturnValue(true);
      mockSection.Delete.mockReturnValue(true);

      deviceRegistry.delete('testSection', 'testKey');

      expect(mockSection.Exists).toHaveBeenCalledWith('testkey');
      expect(mockSection.Delete).toHaveBeenCalledWith('testkey');
    });

    it('should not delete key when it does not exist', () => {
      mockSection.Exists.mockReturnValue(false);

      deviceRegistry.delete('testSection', 'testKey');

      expect(mockSection.Exists).toHaveBeenCalledWith('testkey');
      expect(mockSection.Delete).not.toHaveBeenCalled();
    });

    it('should convert section name and key to lowercase', () => {
      mockSection.Exists.mockReturnValue(true);
      mockSection.Delete.mockReturnValue(true);

      deviceRegistry.delete('TestSection', 'TestKey');

      expect(mockSection.Exists).toHaveBeenCalledWith('testkey');
      expect(mockSection.Delete).toHaveBeenCalledWith('testkey');
    });

    it('should not delete when section name is invalid', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      deviceRegistry.delete('', 'testKey');

      expect(mockSection.Exists).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('Invalid section or key: , testkey');
      consoleSpy.mockRestore();
    });

    it('should not delete when key is invalid', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      deviceRegistry.delete('testSection', '');

      expect(mockSection.Exists).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('Invalid section or key: testsection, ');
      consoleSpy.mockRestore();
    });
  });

  describe('readAll', () => {
    it('should read all sections and keys from registry', () => {
      const sections = ['section1', 'section2'];
      const keys1 = ['key1', 'key2'];
      const keys2 = ['key3'];

      mockRegistry.GetSectionList.mockReturnValue(sections);
      mockSection.GetKeyList
        .mockReturnValueOnce(keys1)
        .mockReturnValueOnce(keys2);
      mockSection.Read
        .mockReturnValueOnce('{"value1": "data1"}')
        .mockReturnValueOnce('{"value2": "data2"}')
        .mockReturnValueOnce('{"value3": "data3"}');

      const result = deviceRegistry.readAll();

      expect(result).toEqual({
        section1: {
          key1: { value1: 'data1' },
          key2: { value2: 'data2' }
        },
        section2: {
          key3: { value3: 'data3' }
        }
      });

      expect(mockRegistry.GetSectionList).toHaveBeenCalled();
      expect(mockSection.GetKeyList).toHaveBeenCalledTimes(2);
      expect(mockSection.Read).toHaveBeenCalledTimes(3);
    });

    it('should handle empty registry', () => {
      mockRegistry.GetSectionList.mockReturnValue([]);

      const result = deviceRegistry.readAll();

      expect(result).toEqual({});
      expect(mockRegistry.GetSectionList).toHaveBeenCalled();
    });

    it('should handle sections with no keys', () => {
      const sections = ['section1'];
      mockRegistry.GetSectionList.mockReturnValue(sections);
      mockSection.GetKeyList.mockReturnValue([]);

      const result = deviceRegistry.readAll();

      expect(result).toEqual({
        section1: {}
      });
    });

    it('should handle JSON parsing errors in readAll', () => {
      const sections = ['section1'];
      const keys = ['key1'];

      mockRegistry.GetSectionList.mockReturnValue(sections);
      mockSection.GetKeyList.mockReturnValue(keys);
      mockSection.Read.mockReturnValue('invalid json');

      const result = deviceRegistry.readAll();
      expect(result.section1.key1).toBe('invalid json');
    });
  });

  describe('writeAll', () => {
    it('should write all sections and keys to registry', () => {
      const data = {
        section1: {
          key1: { value1: 'data1' },
          key2: { value2: 'data2' }
        },
        section2: {
          key3: { value3: 'data3' }
        }
      };

      mockSection.Write.mockReturnValue(true);

      deviceRegistry.writeAll(data);

      expect(mockSection.Write).toHaveBeenCalledWith('key1', '{"value1":"data1"}');
      expect(mockSection.Write).toHaveBeenCalledWith('key2', '{"value2":"data2"}');
      expect(mockSection.Write).toHaveBeenCalledWith('key3', '{"value3":"data3"}');
      expect(mockSection.Flush).toHaveBeenCalledTimes(2);
      expect(mockRegistry.Flush).toHaveBeenCalled();
    });

    it('should convert section names and keys to lowercase', () => {
      const data = {
        'TestSection': {
          'TestKey': { value: 'data' }
        }
      };

      mockSection.Write.mockReturnValue(true);

      deviceRegistry.writeAll(data);

      expect(mockSection.Write).toHaveBeenCalledWith('testkey', '{"value":"data"}');
    });

    it('should handle empty data', () => {
      deviceRegistry.writeAll({});

      expect(mockSection.Write).not.toHaveBeenCalled();
      expect(mockSection.Flush).not.toHaveBeenCalled();
      // Registry.Flush is still called even with empty data to ensure consistency
      expect(mockRegistry.Flush).toHaveBeenCalled();
    });

    it('should handle null data', () => {
      deviceRegistry.writeAll(null as any);

      expect(mockSection.Write).not.toHaveBeenCalled();
      expect(mockSection.Flush).not.toHaveBeenCalled();
      expect(mockRegistry.Flush).not.toHaveBeenCalled();
    });

    it('should handle undefined data', () => {
      deviceRegistry.writeAll(undefined as any);

      expect(mockSection.Write).not.toHaveBeenCalled();
      expect(mockSection.Flush).not.toHaveBeenCalled();
      expect(mockRegistry.Flush).not.toHaveBeenCalled();
    });
  });

  describe('deleteAll', () => {
    it('should delete all sections from registry', () => {
      const sections = ['section1', 'section2'];
      mockRegistry.GetSectionList.mockReturnValue(sections);
      mockRegistry.Delete.mockReturnValue(true);

      deviceRegistry.deleteAll();

      expect(mockRegistry.GetSectionList).toHaveBeenCalled();
      expect(mockRegistry.Delete).toHaveBeenCalledWith('section1');
      expect(mockRegistry.Delete).toHaveBeenCalledWith('section2');
      expect(mockRegistry.Flush).toHaveBeenCalled();
    });

    it('should handle empty registry', () => {
      mockRegistry.GetSectionList.mockReturnValue([]);

      deviceRegistry.deleteAll();

      expect(mockRegistry.GetSectionList).toHaveBeenCalled();
      expect(mockRegistry.Delete).not.toHaveBeenCalled();
      expect(mockRegistry.Flush).toHaveBeenCalled();
    });
  });

  describe('getSection', () => {
    it('should create registry section with correct name', () => {
      // Access private method through any cast
      const getSection = (deviceRegistry as any).getSection.bind(deviceRegistry);

      getSection('testSection');

      expect(mockCreateObject).toHaveBeenCalledWith('roRegistrySection', 'testSection');
    });
  });

  describe('getMockedResultIfExists', () => {
    it('should return mocked result from developer utils', () => {
      const mockValue = { mocked: 'data' };
      mockDeveloperUtils.getFlag.mockReturnValue(mockValue);

      // Access private method through any cast
      const getMockedResultIfExists = (deviceRegistry as any).getMockedResultIfExists.bind(deviceRegistry);

      const result = getMockedResultIfExists('testSection', 'testKey');

      expect(result).toEqual(mockValue);
      expect(mockDeveloperUtils.getFlag).toHaveBeenCalledWith('registry.testSection.testKey');
    });

    it('should return undefined when no mocked result exists', () => {
      mockDeveloperUtils.getFlag.mockReturnValue(undefined);

      // Access private method through any cast
      const getMockedResultIfExists = (deviceRegistry as any).getMockedResultIfExists.bind(deviceRegistry);

      const result = getMockedResultIfExists('testSection', 'testKey');

      expect(result).toBeUndefined();
    });
  });
});
