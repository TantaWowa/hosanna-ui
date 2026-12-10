import { CollectionViewDataSource } from './CollectionViewDataSource';
import { ICollectionViewDataSourceRow } from './CollectionViewAPI';

function getParentTabGroupName(row: ICollectionViewDataSourceRow): string | undefined {
  return row.settingsOverrides?.parentTabGroupName ?? row.settings?.parentTabGroupName;
}

function getParentSectionName(row: ICollectionViewDataSourceRow): string | undefined {
  return row.settingsOverrides?.parentSectionName ?? row.settings?.parentSectionName;
}

function getTabGroupName(row: ICollectionViewDataSourceRow): string | undefined {
  return row.settingsOverrides?.tabGroupName ?? row.settings?.tabGroupName;
}

function getSectionName(row: ICollectionViewDataSourceRow): string | undefined {
  return row.settingsOverrides?.sectionName ?? row.settings?.sectionName;
}

function getTabGroupSelector(row: ICollectionViewDataSourceRow): boolean {
  return !!(row.settingsOverrides?.tabGroupSelector ?? row.settings?.tabGroupSelector);
}

function getSectionHeader(row: ICollectionViewDataSourceRow): boolean {
  return !!(row.settingsOverrides?.sectionHeader ?? row.settings?.sectionHeader);
}

/**
 * Checks if the row at the given index is a child of a tab group (has parentTabGroupName).
 */
export function isTabChildRow(ds: CollectionViewDataSource, rowIndex: number): boolean {
  const row = ds.getRow(rowIndex);
  if (!row) return false;
  return !!getParentTabGroupName(row);
}

/**
 * Returns the row index of the tab selector (parent) for the row at the given index.
 * Returns undefined if the row is not a tab child or no parent is found.
 */
export function getTabParentRowIndex(ds: CollectionViewDataSource, rowIndex: number): number | undefined {
  const row = ds.getRow(rowIndex);
  if (!row) return undefined;
  const parentTabGroupName = getParentTabGroupName(row);
  if (!parentTabGroupName) return undefined;

  const rows = ds.getRows();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (getTabGroupSelector(r) && getTabGroupName(r) === parentTabGroupName) {
      return i;
    }
  }
  return undefined;
}

/**
 * Returns the data source row for the tab selector (parent) of the row at the given index.
 * Returns undefined if the row is not a tab child or no parent is found.
 */
export function getTabParentDataSourceRow(ds: CollectionViewDataSource, rowIndex: number): ICollectionViewDataSourceRow | undefined {
  const idx = getTabParentRowIndex(ds, rowIndex);
  return idx !== undefined ? ds.getRow(idx) : undefined;
}

/**
 * Checks if the row at the given index is a child of a section (has parentSectionName).
 */
export function isSectionChildRow(ds: CollectionViewDataSource, rowIndex: number): boolean {
  const row = ds.getRow(rowIndex);
  if (!row) return false;
  return !!getParentSectionName(row);
}

/**
 * Returns the row index of the section header (parent) for the row at the given index.
 * Returns undefined if the row is not a section child or no parent is found.
 */
export function getSectionParentRowIndex(ds: CollectionViewDataSource, rowIndex: number): number | undefined {
  const row = ds.getRow(rowIndex);
  if (!row) return undefined;
  const parentSectionName = getParentSectionName(row);
  if (!parentSectionName) return undefined;

  const rows = ds.getRows();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (getSectionHeader(r) && getSectionName(r) === parentSectionName) {
      return i;
    }
  }
  return undefined;
}

/**
 * Returns the data source row for the section header (parent) of the row at the given index.
 * Returns undefined if the row is not a section child or no parent is found.
 */
export function getSectionParentDataSourceRow(ds: CollectionViewDataSource, rowIndex: number): ICollectionViewDataSourceRow | undefined {
  const idx = getSectionParentRowIndex(ds, rowIndex);
  return idx !== undefined ? ds.getRow(idx) : undefined;
}

/**
 * Finds the row index for a row with the given id.
 */
export function findRowIndexById(ds: CollectionViewDataSource, id: string): number {
  const rows = ds.getRows();
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].id === id) return i;
  }
  return -1;
}

/**
 * Returns the row index of the tab selector for the given tab group name.
 * Returns -1 if not found.
 */
export function getTabSelectorRowIndex(ds: CollectionViewDataSource, tabGroupName: string): number {
  const rows = ds.getRows();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (getTabGroupSelector(r) && getTabGroupName(r) === tabGroupName) {
      return i;
    }
  }
  return -1;
}

/**
 * Returns the data source row for the tab selector of the given tab group name.
 */
export function getTabSelectorDataSourceRow(ds: CollectionViewDataSource, tabGroupName: string): ICollectionViewDataSourceRow | undefined {
  const idx = getTabSelectorRowIndex(ds, tabGroupName);
  return idx >= 0 ? ds.getRow(idx) : undefined;
}

/**
 * Returns the row index of the section header for the given section name.
 * Returns -1 if not found.
 */
export function getSectionHeaderRowIndex(ds: CollectionViewDataSource, sectionName: string): number {
  const rows = ds.getRows();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (getSectionHeader(r) && getSectionName(r) === sectionName) {
      return i;
    }
  }
  return -1;
}

/**
 * Returns the data source row for the section header of the given section name.
 */
export function getSectionHeaderDataSourceRow(ds: CollectionViewDataSource, sectionName: string): ICollectionViewDataSourceRow | undefined {
  const idx = getSectionHeaderRowIndex(ds, sectionName);
  return idx >= 0 ? ds.getRow(idx) : undefined;
}

/**
 * Returns the index of the row within its tab group (0-based position among tab children).
 * Returns -1 if the row is not a tab child.
 */
export function getTabChildIndexInGroup(ds: CollectionViewDataSource, rowIndex: number): number {
  const row = ds.getRow(rowIndex);
  if (!row) return -1;
  const parentTabGroupName = getParentTabGroupName(row);
  if (!parentTabGroupName) return -1;
  const indices = getRowIndicesInTabGroup(ds, parentTabGroupName);
  for (let i = 0; i < indices.length; i++) {
    if (indices[i] === rowIndex) return i;
  }
  return -1;
}

/**
 * Returns the tab selector item index for the content row at the given index.
 * Matches content row id to tab selector items via tabId.
 * Falls back to getTabChildIndexInGroup when tabId is not used.
 * Returns -1 if not found.
 */
export function getTabItemIndexForContentRow(ds: CollectionViewDataSource, rowIndex: number): number {
  const row = ds.getRow(rowIndex);
  if (!row) return -1;
  const parentTabGroupName = getParentTabGroupName(row);
  if (!parentTabGroupName) return -1;
  const parentIndex = getTabParentRowIndex(ds, rowIndex);
  if (parentIndex === undefined) return -1;
  const parentRow = ds.getRow(parentIndex);
  if (!parentRow || !parentRow.items) return -1;
  const contentRowId = row.id;
  if (!contentRowId) return getTabChildIndexInGroup(ds, rowIndex);
  const items = parentRow.items;
  for (let i = 0; i < items.length; i++) {
    const item = items[i] as { tabId?: string };
    if (item.tabId === contentRowId) return i;
  }
  return getTabChildIndexInGroup(ds, rowIndex);
}

/**
 * Returns all row indices that are children of the given tab group.
 */
export function getRowIndicesInTabGroup(ds: CollectionViewDataSource, tabGroupName: string): number[] {
  const rows = ds.getRows();
  const indices: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (getParentTabGroupName(rows[i]) === tabGroupName) {
      indices.push(i);
    }
  }
  return indices;
}

/**
 * Returns all data source rows that are children of the given tab group.
 */
export function getDataSourceRowsInTabGroup(ds: CollectionViewDataSource, tabGroupName: string): ICollectionViewDataSourceRow[] {
  const indices = getRowIndicesInTabGroup(ds, tabGroupName);
  const rows: ICollectionViewDataSourceRow[] = [];
  for (let i = 0; i < indices.length; i++) {
    const row = ds.getRow(indices[i]);
    if (row) rows.push(row);
  }
  return rows;
}

/**
 * Returns all row indices that are children of the given section.
 */
export function getRowIndicesInSection(ds: CollectionViewDataSource, sectionName: string): number[] {
  const rows = ds.getRows();
  const indices: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (getParentSectionName(rows[i]) === sectionName) {
      indices.push(i);
    }
  }
  return indices;
}

/**
 * Returns all data source rows that are children of the given section.
 */
export function getDataSourceRowsInSection(ds: CollectionViewDataSource, sectionName: string): ICollectionViewDataSourceRow[] {
  const indices = getRowIndicesInSection(ds, sectionName);
  const rows: ICollectionViewDataSourceRow[] = [];
  for (let i = 0; i < indices.length; i++) {
    const row = ds.getRow(indices[i]);
    if (row) rows.push(row);
  }
  return rows;
}

/**
 * Checks if the row at the given index is a tab group selector.
 */
export function isTabSelectorRow(ds: CollectionViewDataSource, rowIndex: number): boolean {
  const row = ds.getRow(rowIndex);
  if (!row) return false;
  return getTabGroupSelector(row);
}

/**
 * Checks if the row at the given index is a section header.
 */
export function isSectionHeaderRow(ds: CollectionViewDataSource, rowIndex: number): boolean {
  const row = ds.getRow(rowIndex);
  if (!row) return false;
  return getSectionHeader(row);
}
