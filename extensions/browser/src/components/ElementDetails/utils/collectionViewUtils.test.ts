/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach } from 'vitest';
import type { CollectionViewItem, CollectionViewRowType, CollectionViewRowCellType, FragmentElement } from '../../../types/store';
import {
  buildCollectionViewHierarchy,
  clearCollectionViewCache,
  findElementInCollectionViewsByHid,
  findCollectionViewElementById,
  findParentRowForCell,
  findParentCellForFragment,
} from './collectionViewUtils';

// Mock data for testing
const mockCell: CollectionViewRowCellType = {
  index: 0,
  id: 'cell_1',
  _hid: 'cell_1',
  label: 'Test Cell',
  type: 'cell',
  constructor: 'Cell',
  cacheKey: 'cell_1',
  rowIndex: 0,
};

const mockFragmentElement: FragmentElement = {
  id: 'fragment_1',
  _hid: 'fragment_1',
  type: 'fragment',
  label: 'Test Fragment',
  dataMap: {},
  isCompositeView: false,
};

const mockCellWithFragment: CollectionViewRowCellType & { children?: any[] } = {
  ...mockCell,
  children: [mockFragmentElement], // Fragment as child
};

const mockRow: CollectionViewRowType = {
  index: 0,
  id: 'row_1',
  _hid: 'row_1',
  label: 'Test Row',
  type: 'row',
  constructor: 'Row',
  cells: [mockCell],
};

const mockRowWithFragment: CollectionViewRowType = {
  index: 1,
  id: 'row_2',
  _hid: 'row_2',
  label: 'Test Row with Fragment',
  type: 'row',
  constructor: 'Row',
  cells: [mockCellWithFragment],
};

const mockCollectionView: CollectionViewItem = {
  id: 'cv_1',
  _hid: 'cv_1',
  type: 'collectionView',
  label: 'Test CollectionView',
  focusedRowIndex: 0,
  focusedItemIndex: 0,
  rows: [mockRow],
  isCompositeView: false,
};

const mockCollectionViewWithFragment: CollectionViewItem = {
  id: 'cv_2',
  _hid: 'cv_2',
  type: 'collectionView',
  label: 'Test CollectionView with Fragment',
  focusedRowIndex: 0,
  focusedItemIndex: 0,
  rows: [mockRowWithFragment],
  isCompositeView: false,
};

const mockCollectionViews: CollectionViewItem[] = [mockCollectionView];
const mockCollectionViewsWithFragment: CollectionViewItem[] = [mockCollectionViewWithFragment];

describe('collectionViewUtils', () => {
  beforeEach(() => {
    // Clear cache before each test
    clearCollectionViewCache();
  });

  describe('buildCollectionViewHierarchy', () => {
    it('should return empty array for null collectionViews', () => {
      const result = buildCollectionViewHierarchy(mockCollectionView, null);
      expect(result).toEqual([]);
    });

    it('should return empty array for element without _hid', () => {
      const elementWithoutId = { ...mockCollectionView, id: undefined, _hid: undefined };
      const result = buildCollectionViewHierarchy(elementWithoutId as any, mockCollectionViews);
      expect(result).toEqual([]);
    });

    it('should build hierarchy for CollectionView element', () => {
      const result = buildCollectionViewHierarchy(mockCollectionView, mockCollectionViews);
      expect(result).toEqual([
        { id: 'cv_1', label: 'Test CollectionView', type: 'collectionView' }
      ]);
    });

    it('should build hierarchy for Row element', () => {
      const result = buildCollectionViewHierarchy(mockRow, mockCollectionViews);
      expect(result).toEqual([
        { id: 'cv_1', label: 'Test CollectionView', type: 'collectionView' },
        { id: 'row_1', label: 'Row', type: 'row' }
      ]);
    });

    it('should build hierarchy for Cell element', () => {
      const result = buildCollectionViewHierarchy(mockCell, mockCollectionViews);
      expect(result).toEqual([
        { id: 'cv_1', label: 'Test CollectionView', type: 'collectionView' },
        { id: 'row_1', label: 'Row', type: 'row' },
        { id: 'cell_1', label: 'Test Cell', type: 'cell' }
      ]);
    });

    it('should build hierarchy for Fragment element', () => {
      const result = buildCollectionViewHierarchy(mockFragmentElement, mockCollectionViewsWithFragment);
      expect(result).toEqual([
        { id: 'cv_2', label: 'Test CollectionView with Fragment', type: 'collectionView' },
        { id: 'row_2', label: 'Row', type: 'row' },
        { id: 'cell_1', label: 'Test Cell', type: 'cell' },
        { id: 'fragment_1', label: 'Test Fragment', type: 'fragment' }
      ]);
    });

    it('should use hid as primary key when available', () => {
      const elementWithHid = { ...mockCollectionView, hid: 'cv_1', id: 'different_id' };
      const result = buildCollectionViewHierarchy(elementWithHid, mockCollectionViews);
      expect(result).toEqual([
        { id: 'cv_1', label: 'Test CollectionView', type: 'collectionView' }
      ]);
    });
  });

  describe('clearCollectionViewCache', () => {
    it('should clear the cache', () => {
      // First build some hierarchy to populate cache
      buildCollectionViewHierarchy(mockCollectionView, mockCollectionViews);

      // Clear cache
      clearCollectionViewCache();

      // Next call should rebuild cache
      const result = buildCollectionViewHierarchy(mockCollectionView, mockCollectionViews);
      expect(result).toEqual([
        { id: 'cv_1', label: 'Test CollectionView', type: 'collectionView' }
      ]);
    });
  });

  describe('findElementInCollectionViewsByHid', () => {
    it('should return null for null collectionViews', () => {
      const result = findElementInCollectionViewsByHid('cv_1', null);
      expect(result).toBeNull();
    });

    it('should find CollectionView by id', () => {
      const result = findElementInCollectionViewsByHid('cv_1', mockCollectionViews);
      expect(result).toEqual(mockCollectionView);
    });

    it('should find Row by id', () => {
      const result = findElementInCollectionViewsByHid('row_1', mockCollectionViews);
      expect(result).toEqual(mockRow);
    });

    it('should find Cell by id', () => {
      const result = findElementInCollectionViewsByHid('cell_1', mockCollectionViews);
      expect(result).toEqual(mockCell);
    });

    it('should return null for non-existent element', () => {
      const result = findElementInCollectionViewsByHid('non_existent', mockCollectionViews);
      expect(result).toBeNull();
    });
  });

  describe('findCollectionViewElementById', () => {
    it('should return null for null collectionViews', () => {
      const result = findCollectionViewElementById('cv_1', null);
      expect(result).toBeNull();
    });

    it('should find CollectionView by id', () => {
      const result = findCollectionViewElementById('cv_1', mockCollectionViews);
      expect(result).toEqual(mockCollectionView);
    });

    it('should find Row by id', () => {
      const result = findCollectionViewElementById('row_1', mockCollectionViews);
      expect(result).toEqual(mockRow);
    });

    it('should find Cell by id', () => {
      const result = findCollectionViewElementById('cell_1', mockCollectionViews);
      expect(result).toEqual(mockCell);
    });

    it('should return null for non-existent element', () => {
      const result = findCollectionViewElementById('non_existent', mockCollectionViews);
      expect(result).toBeNull();
    });

    it('should use cache for repeated calls', () => {
      // First call should build cache
      findCollectionViewElementById('cv_1', mockCollectionViews);

      // Second call should use cache
      const result = findCollectionViewElementById('cv_1', mockCollectionViews);
      expect(result).toEqual(mockCollectionView);
    });
  });

  describe('findParentRowForCell', () => {
    it('should return null for null collectionViews', () => {
      const result = findParentRowForCell(mockCell, null);
      expect(result).toBeNull();
    });

    it('should return null for non-cell element', () => {
      const nonCellElement = { ...mockCell, type: 'fragment' } as any;
      const result = findParentRowForCell(nonCellElement, mockCollectionViews);
      expect(result).toBeNull();
    });

    it('should find parent row for cell', () => {
      const result = findParentRowForCell(mockCell, mockCollectionViews);
      expect(result).toEqual(mockRow);
    });

    it('should return null for cell not in any row', () => {
      const orphanCell = { ...mockCell, id: 'orphan_cell', _hid: 'orphan_cell' };
      const result = findParentRowForCell(orphanCell, mockCollectionViews);
      expect(result).toBeNull();
    });
  });

  describe('findParentCellForFragment', () => {
    it('should return null for null collectionViews', () => {
      const result = findParentCellForFragment(mockFragmentElement, null);
      expect(result).toBeNull();
    });

    it('should return null for non-fragment element', () => {
      const nonFragmentElement = { ...mockFragmentElement, type: 'view' } as any;
      const result = findParentCellForFragment(nonFragmentElement, mockCollectionViews);
      expect(result).toBeNull();
    });

    it('should return null for fragment not in any cell', () => {
      const orphanFragment = { ...mockFragmentElement, id: 'orphan_fragment', _hid: 'orphan_fragment' };
      const result = findParentCellForFragment(orphanFragment, mockCollectionViews);
      expect(result).toBeNull();
    });

    it('should return null when fragment is not found in cell children', () => {
      const cellWithChildren = {
        ...mockCell,
        children: [{ id: 'other_fragment', _hid: 'other_fragment', type: 'fragment' }]
      };

      const collectionViewWithChildren = {
        ...mockCollectionView,
        rows: [{
          ...mockRow,
          cells: [cellWithChildren]
        }]
      };

      const result = findParentCellForFragment(mockFragmentElement, [collectionViewWithChildren]);
      expect(result).toBeNull();
    });

    it('should find parent cell for fragment in children', () => {
      const result = findParentCellForFragment(mockFragmentElement, mockCollectionViewsWithFragment);
      expect(result).toEqual(mockCellWithFragment);
    });
  });
});
