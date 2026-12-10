import { describe, it, expect, vi } from 'vitest';
import { getDisplayId, getDisplayParentId } from './idDisplayUtils';
import { NavTab } from '../../../types/store';

// Mock the store to return a test tree
vi.mock('../../../store/hosanna-store', () => ({
  useHosannaStore: {
    getState: () => ({
      tree: {
        id: 'root',
        hid: 'root_hid',
        label: 'Root',
        isCompositeView: true,
        children: [
          {
            id: 'child1',
            hid: 'child1_hid',
            label: 'Child 1',
            isCompositeView: false,
            children: [],
          },
        ],
      },
    }),
  },
}));

// Mock findNodeByField to return test data
vi.mock('../../../utils', () => ({
  findNodeByField: (tree: import('../../../types').ShortTreeNodeType | null, field: string, value: string) => {
    if (field === '_hid' && value === 'child1_hid') {
      return { id: 'child1', hid: 'child1_hid' };
    }
    return null;
  },
}));

describe('idDisplayUtils', () => {
  describe('getDisplayId', () => {
    it('should return original ID for Hosanna tab when element found in tree', () => {
      const result = getDisplayId('child1_hid', NavTab.Hosanna);
      expect(result).toBe('child1');
    });

    it('should return input ID for Hosanna tab when element not found in tree', () => {
      const result = getDisplayId('nonexistent_hid', NavTab.Hosanna);
      expect(result).toBe('nonexistent_hid');
    });

    it('should return input ID for non-Hosanna tabs', () => {
      const result = getDisplayId('test-id', NavTab.SGNode);
      expect(result).toBe('test-id');
    });

    it('should return element.id for CollectionView tab when element provided', () => {
      const element = { id: '_sg_484', hid: 'some_hid' };
      const result = getDisplayId('some_hid', NavTab.CollectionView, element);
      expect(result).toBe('_sg_484');
    });

    it('should return input ID for CollectionView tab when no element provided', () => {
      const result = getDisplayId('test-id', NavTab.CollectionView);
      expect(result).toBe('test-id');
    });
  });

  describe('getDisplayParentId', () => {
    it('should return original parent ID for Hosanna tab when parent found in tree', () => {
      const result = getDisplayParentId('child1_hid', NavTab.Hosanna);
      expect(result).toBe('child1');
    });

    it('should return input ID for Hosanna tab when parent not found in tree', () => {
      const result = getDisplayParentId('nonexistent_hid', NavTab.Hosanna);
      expect(result).toBe('nonexistent_hid');
    });

    it('should return input ID for non-Hosanna tabs', () => {
      const result = getDisplayParentId('test-parent-id', NavTab.SGNode);
      expect(result).toBe('test-parent-id');
    });
  });
});
