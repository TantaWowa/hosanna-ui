import type { CollectionViewItem, CollectionViewRowCellType, CollectionViewRowType } from '../../../types/store';

type CVElement = CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType;

export function getSelectedElement(selectedElementPath: string | null, collectionViews: CollectionViewItem[] | null) {
  if (!selectedElementPath || !collectionViews) return null;

  const pathParts = selectedElementPath.split('.');

  // Helper functions for type checking
  function isCollectionViewItem(obj: unknown): obj is CollectionViewItem {
    return !!obj && typeof obj === 'object' && 'rows' in obj && Array.isArray((obj as CollectionViewItem).rows);
  }

  function isCollectionViewRowType(obj: unknown): obj is CollectionViewRowType {
    return !!obj && typeof obj === 'object' && 'cells' in obj && Array.isArray((obj as CollectionViewRowType).cells);
  }

  // Separate logic for getting row, cell, etc.
  function getRowFromCollectionView(cv: CollectionViewItem, rowIndex: number): CollectionViewRowType | null {
    if (!isCollectionViewItem(cv)) return null;
    if (rowIndex < 0 || rowIndex >= cv.rows.length) return null;
    return cv.rows[rowIndex];
  }

  function getCellFromRow(row: CollectionViewRowType, cellIndex: number): CollectionViewRowCellType | null {
    if (!isCollectionViewRowType(row)) return null;
    if (cellIndex < 0 || cellIndex >= row.cells.length) return null;
    return row.cells[cellIndex];
  }

  // The path is like: "0.rows.1.cells.2"
  // So we alternate between property (string) and index (number)
  const idx = parseInt(pathParts[0], 10);
  if (isNaN(idx) || idx < 0 || idx >= collectionViews.length) return null;
  let pointer: CVElement | null = collectionViews[idx];

  let i = 1;
  while (i < pathParts.length && pointer) {
    const prop = pathParts[i];
    i++;
    if (i >= pathParts.length) break;
    const index = parseInt(pathParts[i], 10);
    i++;

    if (prop === 'rows' && isCollectionViewItem(pointer)) {
      pointer = getRowFromCollectionView(pointer, index);
    } else if (prop === 'cells' && isCollectionViewRowType(pointer)) {
      pointer = getCellFromRow(pointer, index);
    } else {
      // Invalid path or type mismatch
      return null;
    }
  }

  return pointer;
}
