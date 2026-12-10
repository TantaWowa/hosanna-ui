/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
vi.mock('@hs-src/hosanna-bridge-targets/web/lib/video/dash/DashManager', () => ({ default: {} }));

import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from './CollectionViewAPI';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  isTabChildRow,
  getTabChildIndexInGroup,
  getTabItemIndexForContentRow,
  getTabParentRowIndex,
  getTabParentDataSourceRow,
  isSectionChildRow,
  getSectionParentRowIndex,
  getSectionParentDataSourceRow,
  findRowIndexById,
  getTabSelectorRowIndex,
  getTabSelectorDataSourceRow,
  getSectionHeaderRowIndex,
  getSectionHeaderDataSourceRow,
  getRowIndicesInTabGroup,
  getDataSourceRowsInTabGroup,
  getRowIndicesInSection,
  getDataSourceRowsInSection,
  isTabSelectorRow,
  isSectionHeaderRow,
} from './CollectionViewDataSourceUtils';

describe('CollectionViewDataSourceUtils', () => {
  let dataSource: CollectionViewDataSource;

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
      {
        id: 'section-header',
        items: [],
        data: {},
        settings: { sectionHeader: true, sectionName: 'main' },
      },
      {
        id: 'tab-selector',
        items: [{ id: 't1' }, { id: 't2' }],
        data: {},
        settings: { tabGroupSelector: true, tabGroupName: 'tabs', parentSectionName: 'main' },
      },
      {
        id: 'tab-content-1',
        items: [{ id: 'c1' }],
        data: {},
        settings: { parentTabGroupName: 'tabs', parentSectionName: 'main' },
      },
      {
        id: 'tab-content-2',
        items: [{ id: 'c2' }],
        data: {},
        settings: { parentTabGroupName: 'tabs', parentSectionName: 'main' },
      },
      {
        id: 'standalone-row',
        items: [],
        data: {},
      },
    ];
    dataSource = new CollectionViewDataSource(rows);
  });

  describe('isTabChildRow', () => {
    it('returns true for rows with parentTabGroupName', () => {
      expect(isTabChildRow(dataSource, 2)).toBe(true);
      expect(isTabChildRow(dataSource, 3)).toBe(true);
    });

    it('returns false for rows without parentTabGroupName', () => {
      expect(isTabChildRow(dataSource, 0)).toBe(false);
      expect(isTabChildRow(dataSource, 1)).toBe(false);
      expect(isTabChildRow(dataSource, 4)).toBe(false);
    });

    it('returns false for out-of-bounds index', () => {
      expect(isTabChildRow(dataSource, -1)).toBe(false);
      expect(isTabChildRow(dataSource, 99)).toBe(false);
    });
  });

  describe('getTabParentRowIndex', () => {
    it('returns tab selector index for tab child rows', () => {
      expect(getTabParentRowIndex(dataSource, 2)).toBe(1);
      expect(getTabParentRowIndex(dataSource, 3)).toBe(1);
    });

    it('returns undefined for non-tab-child rows', () => {
      expect(getTabParentRowIndex(dataSource, 0)).toBeUndefined();
      expect(getTabParentRowIndex(dataSource, 1)).toBeUndefined();
      expect(getTabParentRowIndex(dataSource, 4)).toBeUndefined();
    });

    it('returns undefined for out-of-bounds index', () => {
      expect(getTabParentRowIndex(dataSource, -1)).toBeUndefined();
      expect(getTabParentRowIndex(dataSource, 99)).toBeUndefined();
    });
  });

  describe('getTabChildIndexInGroup', () => {
    it('returns index of row within tab group', () => {
      expect(getTabChildIndexInGroup(dataSource, 2)).toBe(0);
      expect(getTabChildIndexInGroup(dataSource, 3)).toBe(1);
    });

    it('returns -1 for non-tab-child rows', () => {
      expect(getTabChildIndexInGroup(dataSource, 0)).toBe(-1);
      expect(getTabChildIndexInGroup(dataSource, 1)).toBe(-1);
      expect(getTabChildIndexInGroup(dataSource, 4)).toBe(-1);
    });

    it('returns -1 for out-of-bounds index', () => {
      expect(getTabChildIndexInGroup(dataSource, -1)).toBe(-1);
      expect(getTabChildIndexInGroup(dataSource, 99)).toBe(-1);
    });
  });

  describe('getTabItemIndexForContentRow', () => {
    it('returns tab item index by tabId match when tab selector items have tabId', () => {
      const dsWithTabId = new CollectionViewDataSource([
        { id: 'h', items: [], data: {}, settings: { sectionHeader: true, sectionName: 's1' } },
        {
          id: 'tabs',
          items: [
            { id: 'ti0', tabId: 'contentB' } as IIdentifiable & { tabId: string },
            { id: 'ti1', tabId: 'contentA' } as IIdentifiable & { tabId: string },
          ],
          data: {},
          settings: { tabGroupSelector: true, tabGroupName: 'tg1', parentSectionName: 's1' },
        },
        { id: 'contentA', items: [], data: {}, settings: { parentTabGroupName: 'tg1', parentSectionName: 's1' } },
        { id: 'contentB', items: [], data: {}, settings: { parentTabGroupName: 'tg1', parentSectionName: 's1' } },
      ]);
      expect(getTabItemIndexForContentRow(dsWithTabId, 2)).toBe(1);
      expect(getTabItemIndexForContentRow(dsWithTabId, 3)).toBe(0);
    });

    it('falls back to getTabChildIndexInGroup when tabId is not used', () => {
      expect(getTabItemIndexForContentRow(dataSource, 2)).toBe(0);
      expect(getTabItemIndexForContentRow(dataSource, 3)).toBe(1);
    });

    it('returns -1 for non-tab-child rows', () => {
      expect(getTabItemIndexForContentRow(dataSource, 0)).toBe(-1);
      expect(getTabItemIndexForContentRow(dataSource, 4)).toBe(-1);
    });
  });

  describe('getTabParentDataSourceRow', () => {
    it('returns tab selector data source row for tab child rows', () => {
      const row = getTabParentDataSourceRow(dataSource, 2);
      expect(row?.id).toBe('tab-selector');
      expect(getTabParentDataSourceRow(dataSource, 3)?.id).toBe('tab-selector');
    });

    it('returns undefined for non-tab-child rows', () => {
      expect(getTabParentDataSourceRow(dataSource, 0)).toBeUndefined();
      expect(getTabParentDataSourceRow(dataSource, 4)).toBeUndefined();
    });
  });

  describe('isSectionChildRow', () => {
    it('returns true for rows with parentSectionName', () => {
      expect(isSectionChildRow(dataSource, 1)).toBe(true);
      expect(isSectionChildRow(dataSource, 2)).toBe(true);
      expect(isSectionChildRow(dataSource, 3)).toBe(true);
    });

    it('returns false for rows without parentSectionName', () => {
      expect(isSectionChildRow(dataSource, 0)).toBe(false);
      expect(isSectionChildRow(dataSource, 4)).toBe(false);
    });

    it('returns false for out-of-bounds index', () => {
      expect(isSectionChildRow(dataSource, -1)).toBe(false);
      expect(isSectionChildRow(dataSource, 99)).toBe(false);
    });
  });

  describe('getSectionParentRowIndex', () => {
    it('returns section header index for section child rows', () => {
      expect(getSectionParentRowIndex(dataSource, 1)).toBe(0);
      expect(getSectionParentRowIndex(dataSource, 2)).toBe(0);
      expect(getSectionParentRowIndex(dataSource, 3)).toBe(0);
    });

    it('returns undefined for non-section-child rows', () => {
      expect(getSectionParentRowIndex(dataSource, 0)).toBeUndefined();
      expect(getSectionParentRowIndex(dataSource, 4)).toBeUndefined();
    });

    it('returns undefined for out-of-bounds index', () => {
      expect(getSectionParentRowIndex(dataSource, -1)).toBeUndefined();
      expect(getSectionParentRowIndex(dataSource, 99)).toBeUndefined();
    });
  });

  describe('getSectionParentDataSourceRow', () => {
    it('returns section header data source row for section child rows', () => {
      const row = getSectionParentDataSourceRow(dataSource, 2);
      expect(row?.id).toBe('section-header');
    });

    it('returns undefined for non-section-child rows', () => {
      expect(getSectionParentDataSourceRow(dataSource, 0)).toBeUndefined();
      expect(getSectionParentDataSourceRow(dataSource, 4)).toBeUndefined();
    });
  });

  describe('findRowIndexById', () => {
    it('returns correct index for existing id', () => {
      expect(findRowIndexById(dataSource, 'section-header')).toBe(0);
      expect(findRowIndexById(dataSource, 'tab-selector')).toBe(1);
      expect(findRowIndexById(dataSource, 'tab-content-1')).toBe(2);
      expect(findRowIndexById(dataSource, 'standalone-row')).toBe(4);
    });

    it('returns -1 for non-existent id', () => {
      expect(findRowIndexById(dataSource, 'missing')).toBe(-1);
    });
  });

  describe('getTabSelectorRowIndex', () => {
    it('returns index of tab selector for given tab group name', () => {
      expect(getTabSelectorRowIndex(dataSource, 'tabs')).toBe(1);
    });

    it('returns -1 when tab group not found', () => {
      expect(getTabSelectorRowIndex(dataSource, 'nonexistent')).toBe(-1);
    });
  });

  describe('getTabSelectorDataSourceRow', () => {
    it('returns data source row for tab selector', () => {
      const row = getTabSelectorDataSourceRow(dataSource, 'tabs');
      expect(row?.id).toBe('tab-selector');
    });

    it('returns undefined when tab group not found', () => {
      expect(getTabSelectorDataSourceRow(dataSource, 'nonexistent')).toBeUndefined();
    });
  });

  describe('getSectionHeaderRowIndex', () => {
    it('returns index of section header for given section name', () => {
      expect(getSectionHeaderRowIndex(dataSource, 'main')).toBe(0);
    });

    it('returns -1 when section not found', () => {
      expect(getSectionHeaderRowIndex(dataSource, 'nonexistent')).toBe(-1);
    });
  });

  describe('getSectionHeaderDataSourceRow', () => {
    it('returns data source row for section header', () => {
      const row = getSectionHeaderDataSourceRow(dataSource, 'main');
      expect(row?.id).toBe('section-header');
    });

    it('returns undefined when section not found', () => {
      expect(getSectionHeaderDataSourceRow(dataSource, 'nonexistent')).toBeUndefined();
    });
  });

  describe('getRowIndicesInTabGroup', () => {
    it('returns all child row indices for tab group', () => {
      expect(getRowIndicesInTabGroup(dataSource, 'tabs')).toEqual([2, 3]);
    });

    it('returns empty array when no rows in tab group', () => {
      expect(getRowIndicesInTabGroup(dataSource, 'nonexistent')).toEqual([]);
    });
  });

  describe('getDataSourceRowsInTabGroup', () => {
    it('returns all child data source rows for tab group', () => {
      const rows = getDataSourceRowsInTabGroup(dataSource, 'tabs');
      expect(rows.length).toBe(2);
      expect(rows[0].id).toBe('tab-content-1');
      expect(rows[1].id).toBe('tab-content-2');
    });

    it('returns empty array when no rows in tab group', () => {
      expect(getDataSourceRowsInTabGroup(dataSource, 'nonexistent')).toEqual([]);
    });
  });

  describe('getRowIndicesInSection', () => {
    it('returns all child row indices for section', () => {
      expect(getRowIndicesInSection(dataSource, 'main')).toEqual([1, 2, 3]);
    });

    it('returns empty array when no rows in section', () => {
      expect(getRowIndicesInSection(dataSource, 'nonexistent')).toEqual([]);
    });
  });

  describe('getDataSourceRowsInSection', () => {
    it('returns all child data source rows for section', () => {
      const rows = getDataSourceRowsInSection(dataSource, 'main');
      expect(rows.length).toBe(3);
      expect(rows[0].id).toBe('tab-selector');
      expect(rows[1].id).toBe('tab-content-1');
      expect(rows[2].id).toBe('tab-content-2');
    });

    it('returns empty array when no rows in section', () => {
      expect(getDataSourceRowsInSection(dataSource, 'nonexistent')).toEqual([]);
    });
  });

  describe('isTabSelectorRow', () => {
    it('returns true for tab selector row', () => {
      expect(isTabSelectorRow(dataSource, 1)).toBe(true);
    });

    it('returns false for non-tab-selector rows', () => {
      expect(isTabSelectorRow(dataSource, 0)).toBe(false);
      expect(isTabSelectorRow(dataSource, 2)).toBe(false);
      expect(isTabSelectorRow(dataSource, 4)).toBe(false);
    });

    it('returns false for out-of-bounds index', () => {
      expect(isTabSelectorRow(dataSource, -1)).toBe(false);
      expect(isTabSelectorRow(dataSource, 99)).toBe(false);
    });
  });

  describe('isSectionHeaderRow', () => {
    it('returns true for section header row', () => {
      expect(isSectionHeaderRow(dataSource, 0)).toBe(true);
    });

    it('returns false for non-section-header rows', () => {
      expect(isSectionHeaderRow(dataSource, 1)).toBe(false);
      expect(isSectionHeaderRow(dataSource, 2)).toBe(false);
      expect(isSectionHeaderRow(dataSource, 4)).toBe(false);
    });

    it('returns false for out-of-bounds index', () => {
      expect(isSectionHeaderRow(dataSource, -1)).toBe(false);
      expect(isSectionHeaderRow(dataSource, 99)).toBe(false);
    });
  });
});
