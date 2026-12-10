import { ICollectionView, IBaseCollectionViewRow, ICollectionViewDataSourceRow } from './CollectionViewAPI';
import {
  isTabChildRow as dsIsTabChildRow,
  getTabParentRowIndex as dsGetTabParentRowIndex,
  getTabParentDataSourceRow as dsGetTabParentDataSourceRow,
  isSectionChildRow as dsIsSectionChildRow,
  getSectionParentRowIndex as dsGetSectionParentRowIndex,
  getSectionParentDataSourceRow as dsGetSectionParentDataSourceRow,
  findRowIndexById as dsFindRowIndexById,
  getTabSelectorRowIndex as dsGetTabSelectorRowIndex,
  getTabSelectorDataSourceRow as dsGetTabSelectorDataSourceRow,
  getSectionHeaderRowIndex as dsGetSectionHeaderRowIndex,
  getSectionHeaderDataSourceRow as dsGetSectionHeaderDataSourceRow,
  getTabItemIndexForContentRow as dsGetTabItemIndexForContentRow,
  getRowIndicesInTabGroup as dsGetRowIndicesInTabGroup,
  getDataSourceRowsInTabGroup as dsGetDataSourceRowsInTabGroup,
  getRowIndicesInSection as dsGetRowIndicesInSection,
  getDataSourceRowsInSection as dsGetDataSourceRowsInSection,
  isTabSelectorRow as dsIsTabSelectorRow,
  isSectionHeaderRow as dsIsSectionHeaderRow,
} from './CollectionViewDataSourceUtils';

function getRowIndex(cv: ICollectionView, indices?: [number, number]): number {
  const idx = indices ?? cv.focusedIndices;
  return idx[0];
}

function getDataSource(cv: ICollectionView) {
  return cv.getDataSource();
}

/**
 * Checks if the current (or specified) row is a child of a tab group.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function isTabChildRow(cv: ICollectionView, indices?: [number, number]): boolean {
  const ds = getDataSource(cv);
  if (!ds) return false;
  return dsIsTabChildRow(ds, getRowIndex(cv, indices));
}

/**
 * Returns the row index of the tab selector (parent) for the current (or specified) row.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function getTabParentRowIndex(cv: ICollectionView, indices?: [number, number]): number | undefined {
  const ds = getDataSource(cv);
  if (!ds) return undefined;
  return dsGetTabParentRowIndex(ds, getRowIndex(cv, indices));
}

/**
 * Returns the data source row for the tab selector (parent) of the current (or specified) row.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function getTabParentDataSourceRow(cv: ICollectionView, indices?: [number, number]): ICollectionViewDataSourceRow | undefined {
  const ds = getDataSource(cv);
  if (!ds) return undefined;
  return dsGetTabParentDataSourceRow(ds, getRowIndex(cv, indices));
}

/**
 * Returns the collection view row (rendered row) for the tab selector (parent) of the current (or specified) row.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function getTabParentRow(cv: ICollectionView, indices?: [number, number]): IBaseCollectionViewRow | undefined {
  const idx = getTabParentRowIndex(cv, indices);
  return idx !== undefined ? cv.getRowForIndex(idx) : undefined;
}

/**
 * Checks if the current (or specified) row is a child of a section.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function isSectionChildRow(cv: ICollectionView, indices?: [number, number]): boolean {
  const ds = getDataSource(cv);
  if (!ds) return false;
  return dsIsSectionChildRow(ds, getRowIndex(cv, indices));
}

/**
 * Returns the row index of the section header (parent) for the current (or specified) row.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function getSectionParentRowIndex(cv: ICollectionView, indices?: [number, number]): number | undefined {
  const ds = getDataSource(cv);
  if (!ds) return undefined;
  return dsGetSectionParentRowIndex(ds, getRowIndex(cv, indices));
}

/**
 * Returns the data source row for the section header (parent) of the current (or specified) row.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function getSectionParentDataSourceRow(cv: ICollectionView, indices?: [number, number]): ICollectionViewDataSourceRow | undefined {
  const ds = getDataSource(cv);
  if (!ds) return undefined;
  return dsGetSectionParentDataSourceRow(ds, getRowIndex(cv, indices));
}

/**
 * Returns the collection view row (rendered row) for the section header (parent) of the current (or specified) row.
 * Uses cv.focusedIndices when indices is not provided.
 */
export function getSectionParentRow(cv: ICollectionView, indices?: [number, number]): IBaseCollectionViewRow | undefined {
  const idx = getSectionParentRowIndex(cv, indices);
  return idx !== undefined ? cv.getRowForIndex(idx) : undefined;
}

/**
 * Finds the row index for a row with the given id.
 */
export function findRowIndexById(cv: ICollectionView, id: string): number {
  const ds = getDataSource(cv);
  if (!ds) return -1;
  return dsFindRowIndexById(ds, id);
}

/**
 * Returns the row index of the tab selector for the given tab group name.
 */
export function getTabSelectorRowIndex(cv: ICollectionView, tabGroupName: string): number {
  const ds = getDataSource(cv);
  if (!ds) return -1;
  return dsGetTabSelectorRowIndex(ds, tabGroupName);
}

/**
 * Returns the data source row for the tab selector of the given tab group name.
 */
export function getTabSelectorDataSourceRow(cv: ICollectionView, tabGroupName: string): ICollectionViewDataSourceRow | undefined {
  const ds = getDataSource(cv);
  if (!ds) return undefined;
  return dsGetTabSelectorDataSourceRow(ds, tabGroupName);
}

/**
 * Returns the collection view row (rendered row) for the tab selector of the given tab group name.
 */
export function getTabSelectorRow(cv: ICollectionView, tabGroupName: string): IBaseCollectionViewRow | undefined {
  const idx = getTabSelectorRowIndex(cv, tabGroupName);
  return idx >= 0 ? cv.getRowForIndex(idx) : undefined;
}

/**
 * Returns the row index of the section header for the given section name.
 */
export function getSectionHeaderRowIndex(cv: ICollectionView, sectionName: string): number {
  const ds = getDataSource(cv);
  if (!ds) return -1;
  return dsGetSectionHeaderRowIndex(ds, sectionName);
}

/**
 * Returns the data source row for the section header of the given section name.
 */
export function getSectionHeaderDataSourceRow(cv: ICollectionView, sectionName: string): ICollectionViewDataSourceRow | undefined {
  const ds = getDataSource(cv);
  if (!ds) return undefined;
  return dsGetSectionHeaderDataSourceRow(ds, sectionName);
}

/**
 * Returns the collection view row (rendered row) for the section header of the given section name.
 */
export function getSectionHeaderRow(cv: ICollectionView, sectionName: string): IBaseCollectionViewRow | undefined {
  const idx = getSectionHeaderRowIndex(cv, sectionName);
  return idx >= 0 ? cv.getRowForIndex(idx) : undefined;
}

/**
 * Returns all row indices that are children of the given tab group.
 */
export function getRowIndicesInTabGroup(cv: ICollectionView, tabGroupName: string): number[] {
  const ds = getDataSource(cv);
  if (!ds) return [];
  return dsGetRowIndicesInTabGroup(ds, tabGroupName);
}

/**
 * Returns all data source rows that are children of the given tab group.
 */
export function getDataSourceRowsInTabGroup(cv: ICollectionView, tabGroupName: string): ICollectionViewDataSourceRow[] {
  const ds = getDataSource(cv);
  if (!ds) return [];
  return dsGetDataSourceRowsInTabGroup(ds, tabGroupName);
}

/**
 * Returns all collection view rows (rendered rows) that are children of the given tab group.
 */
export function getRowsInTabGroup(cv: ICollectionView, tabGroupName: string): IBaseCollectionViewRow[] {
  const indices = getRowIndicesInTabGroup(cv, tabGroupName);
  const rows: IBaseCollectionViewRow[] = [];
  for (let i = 0; i < indices.length; i++) {
    const row = cv.getRowForIndex(indices[i]);
    if (row) rows.push(row);
  }
  return rows;
}

/**
 * Returns all row indices that are children of the given section.
 */
export function getRowIndicesInSection(cv: ICollectionView, sectionName: string): number[] {
  const ds = getDataSource(cv);
  if (!ds) return [];
  return dsGetRowIndicesInSection(ds, sectionName);
}

/**
 * Returns all data source rows that are children of the given section.
 */
export function getDataSourceRowsInSection(cv: ICollectionView, sectionName: string): ICollectionViewDataSourceRow[] {
  const ds = getDataSource(cv);
  if (!ds) return [];
  return dsGetDataSourceRowsInSection(ds, sectionName);
}

/**
 * Returns all collection view rows (rendered rows) that are children of the given section.
 */
export function getRowsInSection(cv: ICollectionView, sectionName: string): IBaseCollectionViewRow[] {
  const indices = getRowIndicesInSection(cv, sectionName);
  const rows: IBaseCollectionViewRow[] = [];
  for (let i = 0; i < indices.length; i++) {
    const row = cv.getRowForIndex(indices[i]);
    if (row) rows.push(row);
  }
  return rows;
}

export interface MoveToTabRowOptions {
  indices?: [number, number];
  tabItemIndex?: number;
  animated?: boolean;
}

/**
 * If the current (or specified) row is a tab child, resets the row to item 0 and moves to the tab selector row.
 * Uses cv.focusedIndices when indices is not provided.
 * @param options.indices - Row indices to use; defaults to cv.focusedIndices.
 * @param options.tabItemIndex - The item index within the tab row to focus. Defaults to the current tab child's index in the group.
 * @param options.animated - Whether to animate the move. Defaults to false.
 * @returns true if the row was a tab child and the move was performed, false otherwise.
 */
export function moveToTabRow(cv: ICollectionView, options?: MoveToTabRowOptions): boolean {
  const indices = options?.indices;
  const tabItemIndex = options?.tabItemIndex;
  const animated = options?.animated ?? false;
  if (!isTabChildRow(cv, indices)) return false;
  const parentIndex = getTabParentRowIndex(cv, indices);
  if (parentIndex === undefined) return false;
  const ds = getDataSource(cv);
  if (!ds) return false;
  const rowIndex = getRowIndex(cv, indices);
  if (!cv.isRowFocusable(rowIndex)) return false;
  let itemIndex = tabItemIndex;
  if (itemIndex === undefined) {
    itemIndex = dsGetTabItemIndexForContentRow(ds, rowIndex);
    if (itemIndex < 0) itemIndex = 0;
  }
  if (animated) {
    cv.scrollToRow(rowIndex, 0);
    cv.scrollToRow(parentIndex, itemIndex);
  } else {
    cv.jumpToRow(rowIndex, 0);
    cv.jumpToRow(parentIndex, itemIndex);
  }
  return true;
}

/**
 * Checks if the row at the given index is a tab group selector.
 */
export function isTabSelectorRow(cv: ICollectionView, rowIndex: number): boolean {
  const ds = getDataSource(cv);
  if (!ds) return false;
  return dsIsTabSelectorRow(ds, rowIndex);
}

/**
 * Checks if the row at the given index is a section header.
 */
export function isSectionHeaderRow(cv: ICollectionView, rowIndex: number): boolean {
  const ds = getDataSource(cv);
  if (!ds) return false;
  return dsIsSectionHeaderRow(ds, rowIndex);
}


export interface MoveToOptions {
  indices?: [number, number];
  animated?: boolean;
}

/**
 * Moves to the first item in the row, if not already at the first item.
 * Does nothing and returns false for tab selector rows.
 * @param cv - The collection view.
 * @param options.indices - Row indices to use; defaults to cv.focusedIndices.
 * @param options.animated - Whether to animate the move. Defaults to false.
 * @returns true if the move was performed, false otherwise.
 */
export function moveToFirstItemInRow(cv: ICollectionView, options?: MoveToOptions): boolean {
  const indices = options?.indices ?? cv.focusedIndices;
  if (!cv.isRowFocusable(indices[0])) return false;
  if (isTabSelectorRow(cv, indices[0])) {
    return false;
  }
  const animated = options?.animated ?? false;
  if (indices[1] > 0) {
    if (animated) {
      cv.scrollToRow(indices[0], 0);
    } else {
      cv.jumpToRow(indices[0], 0);
    }
    return true;
  }
  return false;
}

/**
 * Moves to the first row, if not already at the first row.
 * @param cv - The collection view.
 * @param options.indices - Row indices to use; defaults to cv.focusedIndices.
 * @param options.animated - Whether to animate the move. Defaults to false.
 * @returns true if the move was performed, false otherwise.
 */
export function moveToFirstRow(cv: ICollectionView, options?: MoveToOptions): boolean {
  const indices = options?.indices ?? cv.focusedIndices;
  const firstFocusableRowIndex = cv.getFirstFocusableRowIndex();
  if (firstFocusableRowIndex === -1 || firstFocusableRowIndex >= indices[0]) return false;

  const animated = options?.animated ?? false;
  if (animated) {
    cv.scrollToRow(firstFocusableRowIndex, 0);
  } else {
    cv.jumpToRow(firstFocusableRowIndex, 0);
  }
  return true;
}
