/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import {
  resolveParam,
  substituteParams,
  resolveParamsRecursive,
} from './CollectionViewParamResolver';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { DataSourceParamType, ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

vi.mock('@hs-src/hosanna-ui/lib/HosannaAppUtils', () => ({
  HosannaAppUtils: {
    getApp: vi.fn(),
  },
}));

vi.mock('@hs-src/hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    resolve: vi.fn(),
  },
}));

describe('CollectionViewParamResolver', () => {
  let dataSource: CollectionViewDataSource;
  let dataSourceRow: ICollectionViewDataSourceRow;

  beforeEach(() => {
    // Reset mocks
    vi.clearAllMocks();

    // Setup AppUtils mocks
    (HosannaAppUtils.getApp as any).mockReturnValue({
      apiBaseUrl: 'https://api.example.com',
      version: '1.0.0',
    });

    (AppUtils.resolve as any).mockImplementation((key: string) => {
      if (key === 'AuthService') {
        return {
          accessToken: 'bearer-token-123',
          userId: 'user-456',
        };
      }
      return undefined;
    });

    // Create a data source row with params
    dataSourceRow = {
      id: 'test-row',
      data: {
        categoryId: 'films',
        userId: 12345,
      },
      items: [],
      params: {
        sortOrder: { value: 'newest', type: DataSourceParamType.Picker },
        pageSize: { value: 20, type: DataSourceParamType.Number },
        isEnabled: { value: true, type: DataSourceParamType.Boolean },
      },
    };

    // Create data source with the row
    dataSource = new CollectionViewDataSource([dataSourceRow]);
  });

  describe('resolveParam', () => {
    it('should resolve row params with highest priority', () => {
      expect(resolveParam('sortOrder', dataSource, dataSourceRow)).toBe('newest');
      expect(resolveParam('pageSize', dataSource, dataSourceRow)).toBe(20);
      expect(resolveParam('isEnabled', dataSource, dataSourceRow)).toBe(true);
    });

    it('should return undefined for non-existent params', () => {
      expect(resolveParam('nonExistent', dataSource, dataSourceRow)).toBeUndefined();
    });

    it('should handle empty or whitespace expressions', () => {
      expect(resolveParam('', dataSource, dataSourceRow)).toBeUndefined();
      expect(resolveParam('   ', dataSource, dataSourceRow)).toBeUndefined();
    });

    it('should resolve app:// protocol', () => {
      const result = resolveParam('app://apiBaseUrl', dataSource, dataSourceRow);
      expect(result).toBe('https://api.example.com');
      expect(HosannaAppUtils.getApp).toHaveBeenCalled();
    });

    it('should resolve ioc:// protocol', () => {
      const result = resolveParam('ioc://AuthService.accessToken', dataSource, dataSourceRow);
      expect(result).toBe('bearer-token-123');
      expect(AppUtils.resolve).toHaveBeenCalledWith('AuthService');
    });

    it('should resolve ioc:// protocol with nested path', () => {
      const result = resolveParam('ioc://AuthService.userId', dataSource, dataSourceRow);
      expect(result).toBe('user-456');
    });

    it('should resolve dataSource:// protocol', () => {
      // Add a property to dataSource for testing
      (dataSource as any).testProperty = 'test-value';
      const result = resolveParam('dataSource://testProperty', dataSource, dataSourceRow);
      expect(result).toBe('test-value');
    });

    it('should resolve row:// protocol', () => {
      const result = resolveParam(`row://${dataSourceRow.id}.data.categoryId`, dataSource, dataSourceRow);
      expect(result).toBe('films');
    });

    it('should return undefined for unknown protocol', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const result = resolveParam('unknown://something', dataSource, dataSourceRow);
      expect(result).toBeUndefined();
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('should return undefined for func:// protocol (not implemented)', () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const result = resolveParam('func://someFunction', dataSource, dataSourceRow);
      expect(result).toBeUndefined();
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('should return undefined when context not found', () => {
      (AppUtils.resolve as any).mockReturnValue(undefined);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
      const result = resolveParam('ioc://NonExistentService.property', dataSource, dataSourceRow);
      expect(result).toBeUndefined();
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('substituteParams', () => {
    it('should substitute single expression', () => {
      const result = substituteParams('Sort by: {{sortOrder}}', dataSource, dataSourceRow);
      expect(result).toBe('Sort by: newest');
    });

    it('should substitute multiple expressions', () => {
      const result = substituteParams(
        'https://api.example.com/content?category={{row://test-row.data.categoryId}}&sort={{sortOrder}}',
        dataSource,
        dataSourceRow
      );
      expect(result).toBe('https://api.example.com/content?category=films&sort=newest');
    });

    it('should substitute expressions with different protocols', () => {
      const result = substituteParams(
        '{{app://apiBaseUrl}}/content?token={{ioc://AuthService.accessToken}}',
        dataSource,
        dataSourceRow
      );
      expect(result).toBe('https://api.example.com/content?token=bearer-token-123');
    });

    it('should handle expressions that resolve to numbers', () => {
      const result = substituteParams('Page size: {{pageSize}}', dataSource, dataSourceRow);
      expect(result).toBe('Page size: 20');
    });

    it('should handle expressions that resolve to booleans', () => {
      const result = substituteParams('Enabled: {{isEnabled}}', dataSource, dataSourceRow);
      expect(result).toBe('Enabled: true');
    });

    it('should replace unresolved expressions with empty string', () => {
      const result = substituteParams('Missing: {{nonExistent}}', dataSource, dataSourceRow);
      expect(result).toBe('Missing: ');
    });

    it('should handle strings without expressions', () => {
      const result = substituteParams('No expressions here', dataSource, dataSourceRow);
      expect(result).toBe('No expressions here');
    });

    it('should handle empty string', () => {
      expect(substituteParams('', dataSource, dataSourceRow)).toBe('');
    });

    it('should handle non-string input', () => {
      expect(substituteParams(null as any, dataSource, dataSourceRow)).toBeNull();
      expect(substituteParams(undefined as any, dataSource, dataSourceRow)).toBeUndefined();
    });

    it('should handle multiple occurrences of same expression', () => {
      const result = substituteParams('{{sortOrder}} and {{sortOrder}}', dataSource, dataSourceRow);
      expect(result).toBe('newest and newest');
    });

    it('should handle nested braces correctly', () => {
      const result = substituteParams('{{sortOrder}} and {not an expression}', dataSource, dataSourceRow);
      expect(result).toBe('newest and {not an expression}');
    });

    it('should handle malformed expressions', () => {
      const result = substituteParams('{{unclosed', dataSource, dataSourceRow);
      expect(result).toBe('{{unclosed');
    });

    it('should handle empty braces', () => {
      const result = substituteParams('{{}}', dataSource, dataSourceRow);
      expect(result).toBe('');
    });
  });

  describe('resolveParamsRecursive', () => {
    it('should resolve parameters in a string', () => {
      const result = resolveParamsRecursive('Sort by: {{sortOrder}}', dataSource, dataSourceRow);
      expect(result).toBe('Sort by: newest');
    });

    it('should resolve parameters in an array of strings', () => {
      const input = ['{{sortOrder}}', '{{pageSize}}', 'static-value'];
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual(['newest', '20', 'static-value']);
    });

    it('should resolve parameters in nested arrays', () => {
      const input = [['{{sortOrder}}', '{{pageSize}}'], ['static']];
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual([['newest', '20'], ['static']]);
    });

    it('should resolve parameters in object properties', () => {
      const input = {
        url: 'https://api.example.com/{{sortOrder}}',
        headers: {
          'Authorization': 'Bearer {{ioc://AuthService.accessToken}}',
        },
      };
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual({
        url: 'https://api.example.com/newest',
        headers: {
          'Authorization': 'Bearer bearer-token-123',
        },
      });
    });

    it('should resolve parameters in deeply nested objects', () => {
      const input = {
        request: {
          url: '{{app://apiBaseUrl}}/content',
          options: {
            headers: {
              'X-Token': '{{ioc://AuthService.accessToken}}',
            },
            params: {
              sort: '{{sortOrder}}',
            },
          },
        },
      };
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual({
        request: {
          url: 'https://api.example.com/content',
          options: {
            headers: {
              'X-Token': 'bearer-token-123',
            },
            params: {
              sort: 'newest',
            },
          },
        },
      });
    });

    it('should resolve parameters in mixed structures (object with arrays)', () => {
      const input = {
        urls: ['{{app://apiBaseUrl}}/content', '{{app://apiBaseUrl}}/items'],
        config: {
          params: ['{{sortOrder}}', '{{pageSize}}'],
        },
      };
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual({
        urls: ['https://api.example.com/content', 'https://api.example.com/items'],
        config: {
          params: ['newest', '20'],
        },
      });
    });

    it('should handle null and undefined values', () => {
      expect(resolveParamsRecursive(null, dataSource, dataSourceRow)).toBeNull();
      expect(resolveParamsRecursive(undefined, dataSource, dataSourceRow)).toBeUndefined();
    });

    it('should return primitives as-is', () => {
      expect(resolveParamsRecursive(123, dataSource, dataSourceRow)).toBe(123);
      expect(resolveParamsRecursive(true, dataSource, dataSourceRow)).toBe(true);
      expect(resolveParamsRecursive(false, dataSource, dataSourceRow)).toBe(false);
    });

    it('should handle empty objects', () => {
      const result = resolveParamsRecursive({}, dataSource, dataSourceRow);
      expect(result).toEqual({});
    });

    it('should handle empty arrays', () => {
      const result = resolveParamsRecursive([], dataSource, dataSourceRow);
      expect(result).toEqual([]);
    });

    it('should resolve parameters in array of objects', () => {
      const input = [
        { name: '{{sortOrder}}', value: '{{pageSize}}' },
        { name: 'static', value: 100 },
      ];
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual([
        { name: 'newest', value: '20' },
        { name: 'static', value: 100 },
      ]);
    });

    it('should handle unresolved expressions by replacing with empty string', () => {
      const input = {
        url: 'https://api.example.com/{{nonExistent}}',
      };
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual({
        url: 'https://api.example.com/',
      });
    });

    it('should preserve non-string values in objects', () => {
      const input = {
        number: 42,
        boolean: true,
        nullValue: null,
        string: '{{sortOrder}}',
      };
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual({
        number: 42,
        boolean: true,
        nullValue: null,
        string: 'newest',
      });
    });

    it('should handle complex nested structure with mixed types', () => {
      const input = {
        api: {
          baseUrl: '{{app://apiBaseUrl}}',
          endpoints: [
            { path: '/content', method: 'GET' },
            { path: '/items/{{sortOrder}}', method: 'POST' },
          ],
          auth: {
            token: '{{ioc://AuthService.accessToken}}',
            enabled: true,
          },
        },
      };
      const result = resolveParamsRecursive(input, dataSource, dataSourceRow);
      expect(result).toEqual({
        api: {
          baseUrl: 'https://api.example.com',
          endpoints: [
            { path: '/content', method: 'GET' },
            { path: '/items/newest', method: 'POST' },
          ],
          auth: {
            token: 'bearer-token-123',
            enabled: true,
          },
        },
      });
    });
  });
});
