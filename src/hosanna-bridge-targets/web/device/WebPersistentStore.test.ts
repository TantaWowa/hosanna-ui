import { describe, beforeEach, it, expect } from 'vitest';
import { WebPersistentStore } from './WebPersistentStore';
import jest from 'jest-mock';

describe('WebPersistentStore', () => {
  let mockStorage: Storage;
  let store: WebPersistentStore;

  beforeEach(() => {
    mockStorage = {
      getItem: jest.fn(),
      setItem: jest.fn(),
      removeItem: jest.fn(),
      clear: jest.fn(),
      key: jest.fn(),
      length: 0,
    } as unknown as Storage;

    store = new WebPersistentStore(mockStorage);
  });

  describe('clear', () => {
    it('calls clear on localStorage', () => {
      store.clear();
      expect(mockStorage.clear).toHaveBeenCalled();
    });
  });

  describe('read', () => {
    it('returns the stored value when it exists', () => {
      const key = 'section.key';
      (mockStorage.getItem as jest.Mock).mockReturnValue('storedValue');

      const result = store.read('section', 'key');
      expect(result).toBe('storedValue');
      expect(mockStorage.getItem).toHaveBeenCalledWith(key);
    });

    it('returns null when there is no stored value', () => {
      (mockStorage.getItem as jest.Mock).mockReturnValue(null);
      const result = store.read('section', 'nonexistentKey');
      expect(result).toBeNull();
    });
  });

  describe('write', () => {
    it('stores the value in localStorage', () => {
      const section = 'section';
      const key = 'key';
      const value = 'testValue';
      const storageKey = `${section}.${key}`;

      store.write(section, key, value);
      expect(mockStorage.setItem).toHaveBeenCalledWith(storageKey, value);
    });
  });
  describe('delete', () => {
    it('removes the specified key from localStorage', () => {
      const section = 'section';
      const key = 'key';
      const storageKey = `${section}.${key}`;

      store.delete(section, key);
      expect(mockStorage.removeItem).toHaveBeenCalledWith(storageKey);
    });

    // Complex behavior: section-wide delete requires iterating stored keys; keeping skipped until implemented
    it.skip('removes all keys within a section if no key is specified', () => {
      const section = 'testSection';
      const mockKeys = ['testSection.key1', 'testSection.key2'];

      const keysSpy = jest.spyOn(Object, 'keys').mockReturnValue(mockKeys); // Mock Object.keys

      store.delete(section);
      mockKeys.forEach((k) => expect(mockStorage.removeItem).toHaveBeenCalledWith(k));

      keysSpy.mockRestore(); // Restore Object.keys to its original implementation
    });
  });
  describe('getSectionList', () => {
    it('returns a list of unique section names', () => {
      const keysSpy = jest.spyOn(Object, 'keys').mockReturnValue([
        'section1.key1',
        'section1.key2',
        'section2.key1',
      ]);

      const sections = store.getSectionList();
      expect(sections).toEqual(['section1', 'section2']);

      keysSpy.mockRestore(); // Restore Object.keys to its original implementation
    });
  });

  describe('getKeyList', () => {
    it('returns a list of keys in a section', () => {
      const section = 'section1';
      const keysSpy = jest.spyOn(Object, 'keys').mockReturnValue([
        'section1.key1',
        'section1.key2',
        'section2.key1',
      ]);

      const keys = store.getKeyList(section);
      expect(keys).toEqual(['key1', 'key2']);

      keysSpy.mockRestore(); // Restore Object.keys to its original implementation
    });
  });

  describe('readMulti', () => {
    it('returns values for multiple keys', () => {
      const section = 'testSection';
      const keys = ['key1', 'key2'];
      (mockStorage.getItem as jest.Mock).mockImplementation((key) => {
        return key === 'testSection.key1' ? 'value1' : 'value2';
      });

      const result = store.readMulti(section, keys);
      expect(result).toEqual({ key1: 'value1', key2: 'value2' });
    });
  });

  describe('writeMulti', () => {
    it('writes multiple values to the specified section', () => {
      const section = 'testSection';
      const values = { key1: 'value1', key2: 'value2' };

      store.writeMulti(section, values);
      expect(mockStorage.setItem).toHaveBeenCalledWith('testSection.key1', 'value1');
      expect(mockStorage.setItem).toHaveBeenCalledWith('testSection.key2', 'value2');
    });
  });
});