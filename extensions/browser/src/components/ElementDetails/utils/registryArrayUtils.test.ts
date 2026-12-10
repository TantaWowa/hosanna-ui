/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { findParentArrayItem, isArrayElementKey } from './registryArrayUtils';
import type { RegistryNode } from '../../../types/store';

describe('registryArrayUtils', () => {
  describe('isArrayElementKey', () => {
    it('should return true for keys with array index notation', () => {
      expect(isArrayElementKey('lastvisitedscreens[0]')).toBe(true);
      expect(isArrayElementKey('springboardscreen.lastvisitedscreens[5]')).toBe(true);
      expect(isArrayElementKey('items[10]')).toBe(true);
    });

    it('should return false for regular keys', () => {
      expect(isArrayElementKey('lastvisitedscreens')).toBe(false);
      expect(isArrayElementKey('springboardscreen.lastvisitedscreens')).toBe(false);
      expect(isArrayElementKey('simpleKey')).toBe(false);
    });

    it('should return false for malformed array keys', () => {
      expect(isArrayElementKey('array[')).toBe(false);
      expect(isArrayElementKey('array]')).toBe(false);
      expect(isArrayElementKey('array[]')).toBe(false);
      expect(isArrayElementKey('array[abc]')).toBe(false);
    });
  });

  describe('findParentArrayItem', () => {
    const mockRegistry: RegistryNode[] = [
      {
        id: '1',
        key: 'springboardscreen.lastvisitedscreens',
        value: ['Item 1', 'Item 2', 'Item 3']
      },
      {
        id: '2',
        key: 'simpleKey',
        value: 'simple value'
      }
    ];

    it('should return parent info for valid array element keys', () => {
      const result = findParentArrayItem('springboardscreen.lastvisitedscreens[0]', mockRegistry);

      expect(result).toEqual({
        parentKey: 'springboardscreen.lastvisitedscreens',
        index: 0,
        parentItem: mockRegistry[0]
      });
    });

    it('should return parent info for different array indices', () => {
      const result1 = findParentArrayItem('springboardscreen.lastvisitedscreens[1]', mockRegistry);
      const result2 = findParentArrayItem('springboardscreen.lastvisitedscreens[2]', mockRegistry);

      expect(result1?.index).toBe(1);
      expect(result2?.index).toBe(2);
    });

    it('should return null for non-array element keys', () => {
      const result = findParentArrayItem('simpleKey', mockRegistry);
      expect(result).toBeNull();
    });

    it('should return null for non-existent parent keys', () => {
      const result = findParentArrayItem('nonexistent[0]', mockRegistry);
      expect(result).toBeNull();
    });

    it('should return null for keys that exist but are not arrays', () => {
      const result = findParentArrayItem('simpleKey[0]', mockRegistry);
      expect(result).toBeNull();
    });

    it('should return null when registry is empty', () => {
      const result = findParentArrayItem('springboardscreen.lastvisitedscreens[0]', []);
      expect(result).toBeNull();
    });

    it('should return null when registry is null', () => {
      const result = findParentArrayItem('springboardscreen.lastvisitedscreens[0]', null as any);
      expect(result).toBeNull();
    });

    it('should handle keys with dots in parent path', () => {
      const complexRegistry: RegistryNode[] = [
        {
          id: '3',
          key: 'deep.nested.array',
          value: ['A', 'B', 'C']
        }
      ];

      const result = findParentArrayItem('deep.nested.array[1]', complexRegistry);

      expect(result).toEqual({
        parentKey: 'deep.nested.array',
        index: 1,
        parentItem: complexRegistry[0]
      });
    });
  });
});
