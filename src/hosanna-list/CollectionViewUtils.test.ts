/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
vi.mock('@hs-src/hosanna-bridge-targets/web/lib/video/dash/DashManager', () => ({ default: {} }));

import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ICollectionViewDataSourceRow } from './CollectionViewAPI';
import {
  isTabChildRow,
  moveToTabRow,
  moveToFirstItemInRow,
  moveToFirstRow,
  getTabParentRowIndex,
  getTabParentDataSourceRow,
  getTabParentRow,
  isSectionChildRow,
  getSectionParentRowIndex,
  getSectionParentDataSourceRow,
  getSectionParentRow,
  findRowIndexById,
  getTabSelectorRowIndex,
  getTabSelectorDataSourceRow,
  getTabSelectorRow,
  getSectionHeaderRowIndex,
  getSectionHeaderDataSourceRow,
  getSectionHeaderRow,
  getRowIndicesInTabGroup,
  getDataSourceRowsInTabGroup,
  getRowsInTabGroup,
  getRowIndicesInSection,
  getDataSourceRowsInSection,
  getRowsInSection,
  isTabSelectorRow,
  isSectionHeaderRow,
} from './CollectionViewUtils';

function createMockRow(id: string) {
  return { id, content: { id }, index: 0 } as any;
}

function createMockCollectionView(ds: CollectionViewDataSource, focusedIndices: [number, number] = [0, 0]) {
  const mockRows = ds ? [
    createMockRow('header'),
    createMockRow('tabs'),
    createMockRow('content'),
  ] : [];
  return {
    getDataSource: () => ds,
    focusedIndices,
    getRowForIndex: (index: number) => mockRows[index],
    getDataSourceRowForIndex: (index: number) => ds?.getRow(index),
    isRowFocusable: vi.fn().mockReturnValue(true),
    getFirstFocusableRowIndex: vi.fn().mockReturnValue(0),
  } as any;
}

describe('CollectionViewUtils', () => {
  let dataSource: CollectionViewDataSource;
  let cv: ReturnType<typeof createMockCollectionView>;

  beforeAll(() => {
    prepareUITestEnv({});
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => ({
      tagName,
      style: {},
      appendChild: vi.fn(),
      remove: vi.fn(),
      setAttribute: vi.fn(),
    }));
  });

  beforeEach(() => {
    const rows: ICollectionViewDataSourceRow[] = [
      { id: 'header', items: [], data: {}, settings: { sectionHeader: true, sectionName: 's1' } },
      { id: 'tabs', items: [], data: {}, settings: { tabGroupSelector: true, tabGroupName: 'tg1', parentSectionName: 's1' } },
      { id: 'content', items: [], data: {}, settings: { parentTabGroupName: 'tg1', parentSectionName: 's1' } },
    ];
    dataSource = new CollectionViewDataSource(rows);
    cv = createMockCollectionView(dataSource, [2, 0]);
  });

  describe('isTabChildRow', () => {
    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 0];
      expect(isTabChildRow(cv)).toBe(true);
    });

    it('uses provided indices when given', () => {
      expect(isTabChildRow(cv, [2, 0])).toBe(true);
      expect(isTabChildRow(cv, [0, 0])).toBe(false);
    });

    it('returns false when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(isTabChildRow(noDs)).toBe(false);
    });
  });

  describe('moveToTabRow', () => {
    it('returns true and calls jumpToRow when row is tab child, defaulting to tab child index', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToTabRow(cv, { indices: [2, 0] })).toBe(true);
      expect(jumpToRowSpy).toHaveBeenCalledTimes(2);
      expect(jumpToRowSpy).toHaveBeenNthCalledWith(1, 2, 0);
      expect(jumpToRowSpy).toHaveBeenNthCalledWith(2, 1, 0);
    });

    it('uses explicit tabItemIndex when provided', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToTabRow(cv, { indices: [2, 0], tabItemIndex: 2 })).toBe(true);
      expect(jumpToRowSpy).toHaveBeenNthCalledWith(2, 1, 2);
    });

    it('returns false when row is not tab child', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToTabRow(cv, { indices: [0, 0] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('returns false when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      noDs.jumpToRow = vi.fn();
      expect(moveToTabRow(noDs)).toBe(false);
    });

    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 0];
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToTabRow(cv)).toBe(true);
      expect(jumpToRowSpy).toHaveBeenNthCalledWith(1, 2, 0);
      expect(jumpToRowSpy).toHaveBeenNthCalledWith(2, 1, 0);
    });

    it('returns false when current row is not focusable', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.isRowFocusable = vi.fn().mockReturnValue(false);
      expect(moveToTabRow(cv, { indices: [2, 0] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });
  });

  describe('getTabParentRowIndex', () => {
    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 0];
      expect(getTabParentRowIndex(cv)).toBe(1);
    });

    it('uses provided indices when given', () => {
      expect(getTabParentRowIndex(cv, [2, 0])).toBe(1);
      expect(getTabParentRowIndex(cv, [0, 0])).toBeUndefined();
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getTabParentRowIndex(noDs)).toBeUndefined();
    });
  });

  describe('getTabParentDataSourceRow', () => {
    it('returns data source row for tab parent', () => {
      expect(getTabParentDataSourceRow(cv, [2, 0])?.id).toBe('tabs');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getTabParentDataSourceRow(noDs)).toBeUndefined();
    });
  });

  describe('getTabParentRow', () => {
    it('returns collection view row for tab parent', () => {
      expect(getTabParentRow(cv, [2, 0])?.id).toBe('tabs');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getTabParentRow(noDs)).toBeUndefined();
    });
  });

  describe('isSectionChildRow', () => {
    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 0];
      expect(isSectionChildRow(cv)).toBe(true);
    });

    it('uses provided indices when given', () => {
      expect(isSectionChildRow(cv, [2, 0])).toBe(true);
      expect(isSectionChildRow(cv, [0, 0])).toBe(false);
    });

    it('returns false when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(isSectionChildRow(noDs)).toBe(false);
    });
  });

  describe('getSectionParentRowIndex', () => {
    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 0];
      expect(getSectionParentRowIndex(cv)).toBe(0);
    });

    it('uses provided indices when given', () => {
      expect(getSectionParentRowIndex(cv, [2, 0])).toBe(0);
      expect(getSectionParentRowIndex(cv, [0, 0])).toBeUndefined();
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getSectionParentRowIndex(noDs)).toBeUndefined();
    });
  });

  describe('getSectionParentDataSourceRow', () => {
    it('returns data source row for section parent', () => {
      expect(getSectionParentDataSourceRow(cv, [2, 0])?.id).toBe('header');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getSectionParentDataSourceRow(noDs)).toBeUndefined();
    });
  });

  describe('getSectionParentRow', () => {
    it('returns collection view row for section parent', () => {
      expect(getSectionParentRow(cv, [2, 0])?.id).toBe('header');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getSectionParentRow(noDs)).toBeUndefined();
    });
  });

  describe('findRowIndexById', () => {
    it('returns correct index for existing id', () => {
      expect(findRowIndexById(cv, 'content')).toBe(2);
      expect(findRowIndexById(cv, 'header')).toBe(0);
    });

    it('returns -1 for non-existent id', () => {
      expect(findRowIndexById(cv, 'missing')).toBe(-1);
    });

    it('returns -1 when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(findRowIndexById(noDs, 'content')).toBe(-1);
    });
  });

  describe('getTabSelectorRowIndex', () => {
    it('returns index of tab selector', () => {
      expect(getTabSelectorRowIndex(cv, 'tg1')).toBe(1);
    });

    it('returns -1 when tab group not found', () => {
      expect(getTabSelectorRowIndex(cv, 'nonexistent')).toBe(-1);
    });

    it('returns -1 when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getTabSelectorRowIndex(noDs, 'tg1')).toBe(-1);
    });
  });

  describe('getTabSelectorDataSourceRow', () => {
    it('returns data source row for tab selector', () => {
      expect(getTabSelectorDataSourceRow(cv, 'tg1')?.id).toBe('tabs');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getTabSelectorDataSourceRow(noDs, 'tg1')).toBeUndefined();
    });
  });

  describe('getTabSelectorRow', () => {
    it('returns collection view row for tab selector', () => {
      expect(getTabSelectorRow(cv, 'tg1')?.id).toBe('tabs');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getTabSelectorRow(noDs, 'tg1')).toBeUndefined();
    });
  });

  describe('getSectionHeaderRowIndex', () => {
    it('returns index of section header', () => {
      expect(getSectionHeaderRowIndex(cv, 's1')).toBe(0);
    });

    it('returns -1 when section not found', () => {
      expect(getSectionHeaderRowIndex(cv, 'nonexistent')).toBe(-1);
    });

    it('returns -1 when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getSectionHeaderRowIndex(noDs, 's1')).toBe(-1);
    });
  });

  describe('getSectionHeaderDataSourceRow', () => {
    it('returns data source row for section header', () => {
      expect(getSectionHeaderDataSourceRow(cv, 's1')?.id).toBe('header');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getSectionHeaderDataSourceRow(noDs, 's1')).toBeUndefined();
    });
  });

  describe('getSectionHeaderRow', () => {
    it('returns collection view row for section header', () => {
      expect(getSectionHeaderRow(cv, 's1')?.id).toBe('header');
    });

    it('returns undefined when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getSectionHeaderRow(noDs, 's1')).toBeUndefined();
    });
  });

  describe('getRowIndicesInTabGroup', () => {
    it('returns child row indices', () => {
      expect(getRowIndicesInTabGroup(cv, 'tg1')).toEqual([2]);
    });

    it('returns empty array when no rows', () => {
      expect(getRowIndicesInTabGroup(cv, 'nonexistent')).toEqual([]);
    });

    it('returns empty array when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getRowIndicesInTabGroup(noDs, 'tg1')).toEqual([]);
    });
  });

  describe('getDataSourceRowsInTabGroup', () => {
    it('returns all child data source rows', () => {
      const rows = getDataSourceRowsInTabGroup(cv, 'tg1');
      expect(rows.length).toBe(1);
      expect(rows[0].id).toBe('content');
    });

    it('returns empty array when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getDataSourceRowsInTabGroup(noDs, 'tg1')).toEqual([]);
    });
  });

  describe('getRowsInTabGroup', () => {
    it('returns all child collection view rows', () => {
      const rows = getRowsInTabGroup(cv, 'tg1');
      expect(rows.length).toBe(1);
      expect(rows[0].id).toBe('content');
    });

    it('returns empty array when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getRowsInTabGroup(noDs, 'tg1')).toEqual([]);
    });
  });

  describe('getRowIndicesInSection', () => {
    it('returns child row indices', () => {
      expect(getRowIndicesInSection(cv, 's1')).toEqual([1, 2]);
    });

    it('returns empty array when no rows', () => {
      expect(getRowIndicesInSection(cv, 'nonexistent')).toEqual([]);
    });

    it('returns empty array when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getRowIndicesInSection(noDs, 's1')).toEqual([]);
    });
  });

  describe('getDataSourceRowsInSection', () => {
    it('returns all child data source rows', () => {
      const rows = getDataSourceRowsInSection(cv, 's1');
      expect(rows.length).toBe(2);
      expect(rows[0].id).toBe('tabs');
      expect(rows[1].id).toBe('content');
    });

    it('returns empty array when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getDataSourceRowsInSection(noDs, 's1')).toEqual([]);
    });
  });

  describe('getRowsInSection', () => {
    it('returns all child collection view rows', () => {
      const rows = getRowsInSection(cv, 's1');
      expect(rows.length).toBe(2);
      expect(rows[0].id).toBe('tabs');
      expect(rows[1].id).toBe('content');
    });

    it('returns empty array when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(getRowsInSection(noDs, 's1')).toEqual([]);
    });
  });

  describe('isTabSelectorRow', () => {
    it('returns true for tab selector row', () => {
      expect(isTabSelectorRow(cv, 1)).toBe(true);
    });

    it('returns false for non-tab-selector row', () => {
      expect(isTabSelectorRow(cv, 0)).toBe(false);
      expect(isTabSelectorRow(cv, 2)).toBe(false);
    });

    it('returns false when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(isTabSelectorRow(noDs, 1)).toBe(false);
    });
  });

  describe('isSectionHeaderRow', () => {
    it('returns true for section header row', () => {
      expect(isSectionHeaderRow(cv, 0)).toBe(true);
    });

    it('returns false for non-section-header row', () => {
      expect(isSectionHeaderRow(cv, 1)).toBe(false);
      expect(isSectionHeaderRow(cv, 2)).toBe(false);
    });

    it('returns false when data source is missing', () => {
      const noDs = createMockCollectionView(undefined as any);
      noDs.getDataSource = () => undefined;
      expect(isSectionHeaderRow(noDs, 0)).toBe(false);
    });
  });

  describe('moveToFirstItemInRow', () => {
    it('returns true and calls jumpToRow when row is not tab selector and item index > 0', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToFirstItemInRow(cv, { indices: [2, 3] })).toBe(true);
      expect(jumpToRowSpy).toHaveBeenCalledTimes(1);
      expect(jumpToRowSpy).toHaveBeenCalledWith(2, 0);
    });

    it('returns true and calls scrollToRow when animated is true', () => {
      const scrollToRowSpy = vi.fn();
      cv.scrollToRow = scrollToRowSpy;
      expect(moveToFirstItemInRow(cv, { indices: [2, 2], animated: true })).toBe(true);
      expect(scrollToRowSpy).toHaveBeenCalledTimes(1);
      expect(scrollToRowSpy).toHaveBeenCalledWith(2, 0);
    });

    it('returns false when row is tab selector', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToFirstItemInRow(cv, { indices: [1, 2] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('returns false when already at first item index 0', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToFirstItemInRow(cv, { indices: [2, 0] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 5];
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      expect(moveToFirstItemInRow(cv)).toBe(true);
      expect(jumpToRowSpy).toHaveBeenCalledWith(2, 0);
    });

    it('returns false when row is not focusable', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.isRowFocusable = vi.fn().mockReturnValue(false);
      expect(moveToFirstItemInRow(cv, { indices: [2, 3] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });
  });

  describe('moveToFirstRow', () => {
    it('calls jumpToRow with first focusable row when below it', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(0);
      expect(moveToFirstRow(cv, { indices: [2, 0] })).toBe(true);
      expect(jumpToRowSpy).toHaveBeenCalledWith(0, 0);
    });

    it('calls scrollToRow when animated is true', () => {
      const scrollToRowSpy = vi.fn();
      const jumpToRowSpy = vi.fn();
      cv.scrollToRow = scrollToRowSpy;
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(0);
      expect(moveToFirstRow(cv, { indices: [1, 2], animated: true })).toBe(true);
      expect(scrollToRowSpy).toHaveBeenCalledWith(0, 0);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('jumps to first focusable row when it is not row 0', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(1);
      expect(moveToFirstRow(cv, { indices: [2, 0] })).toBe(true);
      expect(jumpToRowSpy).toHaveBeenCalledWith(1, 0);
    });

    it('returns false when already at first focusable row', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(0);
      expect(moveToFirstRow(cv, { indices: [0, 0] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('returns false when at first focusable row with non-zero index', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(1);
      expect(moveToFirstRow(cv, { indices: [1, 2] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('returns false when there is no focusable row', () => {
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(-1);
      expect(moveToFirstRow(cv, { indices: [2, 0] })).toBe(false);
      expect(jumpToRowSpy).not.toHaveBeenCalled();
    });

    it('uses focusedIndices when indices not provided', () => {
      cv.focusedIndices = [2, 5];
      const jumpToRowSpy = vi.fn();
      cv.jumpToRow = jumpToRowSpy;
      cv.getFirstFocusableRowIndex = vi.fn().mockReturnValue(0);
      expect(moveToFirstRow(cv)).toBe(true);
      expect(jumpToRowSpy).toHaveBeenCalledWith(0, 0);
    });
  });
});
