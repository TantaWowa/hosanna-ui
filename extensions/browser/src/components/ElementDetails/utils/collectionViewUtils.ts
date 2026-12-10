import type { CollectionViewItem, CollectionViewRowType, CollectionViewRowCellType, CollectionViewCellFragmentNode, FragmentElement, ViewElement } from '../../../types/store';

interface TreeNode {
  id?: string;
  _hid?: string;
  label: string;
  type?: string;
  dataMap?: Record<string, Record<string, unknown>>;
  children?: TreeNode[];
  isCompositeView?: boolean;
  styleKey?: string;
  view?: TreeNode;
  dataMapViewsById?: TreeNode[];
}

export type CollectionViewElement = CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement;
/** Element or fragment node acceptable as input to findFocusTargetForCVClick (e.g. from findCVElementByHid). */
export type CVFocusInputElement = CollectionViewElement | CollectionViewCellFragmentNode | null;
export type CellWithChildren = CollectionViewRowCellType & { children?: TreeNode[] };

// Cache for element lookups and hierarchies
interface ElementCache {
  elementMap: Map<string, { element: CollectionViewElement; path: string[]; originalElement?: TreeNode }>;
  hierarchyCache: Map<string, Array<{id: string; label: string; type?: string}>>;
  lastUpdate: number;
}

let elementCache: ElementCache | null = null;

// Build index of all elements for fast lookup
function buildElementIndex(collectionViews: CollectionViewItem[] | null): ElementCache {
  const elementMap = new Map<string, { element: CollectionViewElement; path: string[]; originalElement?: TreeNode }>();
  const hierarchyCache = new Map<string, Array<{id: string; label: string; type?: string}>>();

  if (!collectionViews) return { elementMap, hierarchyCache, lastUpdate: Date.now() };

  const indexElement = (
    element: CollectionViewElement,
    path: string[],
    hierarchy: Array<{id: string; label: string; type?: string}>,
    originalElement?: TreeNode
  ) => {
    const elementWithHid = element as FragmentElement | ViewElement;
    const key = elementWithHid._hid;
    if (key) {
      elementMap.set(key, { element, path: [...path], originalElement });
      hierarchyCache.set(key, [...hierarchy]);
    }
  };

  const keyOf = (el: { id?: string; _hid?: string }) => (el as { _hid?: string })._hid ?? '';

  for (const cv of collectionViews) {
    const cvKey = keyOf(cv);
    const cvHierarchy = [{ id: cvKey, label: cv.label || 'CollectionView', type: 'collectionView' }];
    indexElement(cv, [cvKey], cvHierarchy);

    if (cv.rows) {
      for (const r of cv.rows) {
        const rKey = keyOf(r);
        const rowHierarchy = [...cvHierarchy, { id: rKey, label: r.constructor || 'Row', type: 'row' }];
        indexElement(r, [cvKey, rKey], rowHierarchy);

        if (r.cells) {
          for (const c of r.cells as CellWithChildren[]) {
            const cKey = keyOf(c);
            const cellHierarchy = [...rowHierarchy, { id: cKey, label: c.label || c.constructor || 'Cell', type: 'cell' }];
            indexElement(c, [cvKey, rKey, cKey], cellHierarchy);

            // Index fragment children recursively
            if (c.children && Array.isArray(c.children)) {
              const indexChildrenRecursively = (
                children: TreeNode[],
                parentPath: string[],
                parentHierarchy: Array<{id: string; label: string; type?: string}>
              ) => {
                for (const child of children) {
                  const childKey = keyOf(child);
                  if (childKey) {
                    const childHierarchy = [...parentHierarchy, { id: childKey, label: child.label, type: child.type }];
                    const childPath = [...parentPath, childKey];

                    indexElement(
                      child.type === 'fragment'
                        ? { id: child.id, _hid: child._hid, label: child.label, type: 'fragment', dataMap: child.dataMap } as FragmentElement
                        : { id: child.id, _hid: child._hid, label: child.label, type: child.type || 'view' } as ViewElement,
                      childPath,
                      childHierarchy,
                      child
                    );

                    if (child.children && Array.isArray(child.children)) {
                      indexChildrenRecursively(child.children, childPath, childHierarchy);
                    }
                  }
                }
              };

              indexChildrenRecursively(c.children, [cvKey, rKey, cKey], cellHierarchy);
            }
          }
        }

        // CustomViewRow: index hosannaViews (customView and its children)
        const rowWithHosannaViews = r as { hosannaViews?: TreeNode[] };
        if (rowWithHosannaViews.hosannaViews && Array.isArray(rowWithHosannaViews.hosannaViews)) {
          const indexHosannaRecursively = (
            nodes: TreeNode[],
            parentPath: string[],
            parentHierarchy: Array<{id: string; label: string; type?: string}>
          ) => {
            for (const node of nodes) {
              const nodeKey = keyOf(node);
              if (nodeKey) {
                const nodeHierarchy = [...parentHierarchy, { id: nodeKey, label: node.label, type: node.type || 'view' }];
                const nodePath = [...parentPath, nodeKey];

                indexElement(
                  { id: node.id, _hid: node._hid, label: node.label, type: (node.type as string) || 'view' } as ViewElement,
                  nodePath,
                  nodeHierarchy,
                  node
                );

                if (node.children && Array.isArray(node.children)) {
                  indexHosannaRecursively(node.children as TreeNode[], nodePath, nodeHierarchy);
                }
              }
            }
          };
          indexHosannaRecursively(rowWithHosannaViews.hosannaViews, [cvKey, rKey], rowHierarchy);
        }
      }
    }

    // EPG time header row: not in rows[], index separately
    if (cv.timeHeaderRow) {
      const thr = cv.timeHeaderRow;
      const thrKey = keyOf(thr);
      const thrHierarchy = [...cvHierarchy, { id: thrKey, label: thr.label || 'Time Header', type: 'row' }];
      indexElement(thr, [cvKey, thrKey], thrHierarchy);

      if (thr.cells) {
        for (const c of thr.cells as CellWithChildren[]) {
          const cKey = keyOf(c);
          const cellHierarchy = [...thrHierarchy, { id: cKey, label: c.label || c.constructor || 'Cell', type: 'cell' }];
          indexElement(c, [cvKey, thrKey, cKey], cellHierarchy);

          if (c.children && Array.isArray(c.children)) {
            const indexChildrenRecursively2 = (
              children: TreeNode[],
              parentPath: string[],
              parentHierarchy: Array<{id: string; label: string; type?: string}>
            ) => {
              for (const child of children) {
                const childKey = keyOf(child);
                if (childKey) {
                  const childHierarchy = [...parentHierarchy, { id: childKey, label: child.label, type: child.type }];
                  const childPath = [...parentPath, childKey];
                  indexElement(
                    child.type === 'fragment'
                      ? { id: child.id, _hid: child._hid, label: child.label, type: 'fragment', dataMap: child.dataMap } as FragmentElement
                      : { id: child.id, _hid: child._hid, label: child.label, type: child.type || 'view' } as ViewElement,
                    childPath,
                    childHierarchy,
                    child
                  );
                  if (child.children && Array.isArray(child.children)) {
                    indexChildrenRecursively2(child.children, childPath, childHierarchy);
                  }
                }
              }
            };
            indexChildrenRecursively2(c.children, [cvKey, thrKey, cKey], cellHierarchy);
          }
        }
      }
    }
  }

  return { elementMap, hierarchyCache, lastUpdate: Date.now() };
}

// Helper functions for CollectionView hierarchy and navigation
export function buildCollectionViewHierarchy(
  selectedElement: CollectionViewElement,
  collectionViews: CollectionViewItem[] | null
): Array<{id: string; label: string; type?: string}> {
  if (!collectionViews) return [];

  const elementWithHid = selectedElement as FragmentElement | ViewElement;
  const key = elementWithHid._hid;
  if (!key) return [];

  if (!elementCache || elementCache.lastUpdate < Date.now() - 5000) {
    elementCache = buildElementIndex(collectionViews);
  }

  return elementCache.hierarchyCache.get(key) ?? [];
}

// Clear cache when data changes
export function clearCollectionViewCache(): void {
  elementCache = null;
}

export function getCollectionViewPath(key: string, collectionViews: CollectionViewItem[] | null): string[] {
  if (!collectionViews) return [];

  if (!elementCache || elementCache.lastUpdate < Date.now() - 5000) {
    elementCache = buildElementIndex(collectionViews);
  }

  const cached = elementCache.elementMap.get(key);
  const path = cached?.path ?? [];

  return path;
}

// Helper function to find CollectionView element by _hid
export function findElementInCollectionViewsByHid(_hid: string, collectionViews: CollectionViewItem[] | null): CollectionViewElement | null {
  if (!collectionViews) return null;

  for (const cv of collectionViews) {
    if (cv._hid === _hid) return cv;

    if (cv.rows) {
      for (const row of cv.rows) {
        if (row._hid === _hid) return row;

        if (row.cells) {
          for (const cell of row.cells) {
            if (cell._hid === _hid) return cell;
          }
        }

        const rowWithHosannaViews = row as { hosannaViews?: { _hid?: string; id?: string; children?: unknown[] }[] };
        if (rowWithHosannaViews.hosannaViews) {
          const searchInTree = (n: { _hid?: string; id?: string; children?: unknown[] }): CollectionViewElement | null => {
            if (n._hid === _hid || n.id === _hid) return n as ViewElement;
            if (n.children && Array.isArray(n.children)) {
              for (const c of n.children) {
                const found = searchInTree(c as { _hid?: string; id?: string; children?: unknown[] });
                if (found) return found;
              }
            }
            return null;
          };
          for (const node of rowWithHosannaViews.hosannaViews) {
            const found = searchInTree(node);
            if (found) return found;
          }
        }
      }
    }

    // EPG time header row
    if (cv.timeHeaderRow) {
      if (cv.timeHeaderRow._hid === _hid) return cv.timeHeaderRow;
      if (cv.timeHeaderRow.cells) {
        for (const cell of cv.timeHeaderRow.cells) {
          if (cell._hid === _hid) return cell;
        }
      }
    }
  }

  return null;
}

export function findCollectionViewElementByHid(_hid: string, collectionViews: CollectionViewItem[] | null): CollectionViewElement | null {
  if (!collectionViews || !_hid) return null;

  if (!elementCache || elementCache.lastUpdate < Date.now() - 5000) {
    elementCache = buildElementIndex(collectionViews);
  }

  const cached = elementCache.elementMap.get(_hid);
  return cached ? cached.element : null;
}

export const findElementInCollectionViews = findElementInCollectionViewsByHid;
export const findCollectionViewElementById = findCollectionViewElementByHid;

// Helper function to find parent row for a cell
export function findParentRowForCell(
  cellElement: CollectionViewRowCellType,
  collectionViews: CollectionViewItem[] | null
): CollectionViewRowType | null {
  if (!collectionViews || cellElement.type !== 'cell') return null;

  for (const cv of collectionViews) {
    if (cv.rows) {
      for (const row of cv.rows) {
        if (row.cells) {
          const cellExists = row.cells.some(cell => cell._hid === cellElement._hid);
          if (cellExists) {
            return row;
          }
        }
      }
    }
    // EPG time header row
    if (cv.timeHeaderRow?.cells) {
      const cellExists = cv.timeHeaderRow.cells.some(cell => cell._hid === cellElement._hid);
      if (cellExists) {
        return cv.timeHeaderRow;
      }
    }
  }
  return null;
}

/** Returns the cell that contains the given _hid in its fragment tree (cell.children or fragment children). */
export function findParentCellContainingHid(
  collectionViews: CollectionViewItem[] | null,
  _hid: string
): CollectionViewRowCellType | null {
  if (!collectionViews || !_hid) return null;

  const searchInTree = (nodes: TreeNode[] | undefined): boolean =>
    Array.isArray(nodes) && nodes.some((n) => {
      const node = n as { _hid?: string; id?: string; children?: TreeNode[] };
      if (node._hid === _hid || node.id === _hid) return true;
      return searchInTree(node.children);
    });

  for (const cv of collectionViews) {
    if (cv.rows) {
      for (const row of cv.rows) {
        if (!row.cells) continue;
        for (const cell of row.cells as CellWithChildren[]) {
          if (cell._hid === _hid || cell.id === _hid) return cell;
          if (searchInTree(cell.children)) return cell;
        }
      }
    }
    // EPG time header row
    if (cv.timeHeaderRow?.cells) {
      for (const cell of cv.timeHeaderRow.cells as CellWithChildren[]) {
        if (cell._hid === _hid || cell.id === _hid) return cell;
        if (searchInTree(cell.children)) return cell;
      }
    }
  }
  return null;
}

/**
 * When the user clicks in the app (e.g. on a cell or row), resolve to the node that should be
 * focused in the Collection View tree: row → row node, cell or anything inside a cell → cell node.
 */
export function findFocusTargetForCVClick(
  collectionViews: CollectionViewItem[] | null,
  element: CVFocusInputElement
): CollectionViewElement | CollectionViewCellFragmentNode | null {
  if (!collectionViews || !element) return element;
  const el = element as { type?: string; _hid?: string };
  if (el.type === 'collectionView' || el.type === 'row' || el.type === 'cell') return element;
  if (el.type === 'fragment') {
    const cell = findParentCellForFragment(element as FragmentElement, collectionViews);
    return cell ?? element;
  }
  const cell = findParentCellContainingHid(collectionViews, el._hid ?? '');
  return cell ?? element;
}

// Helper function to find parent cell for a fragment
export function findParentCellForFragment(
  fragmentElement: FragmentElement,
  collectionViews: CollectionViewItem[] | null
): CollectionViewRowCellType | null {
  if (!collectionViews || fragmentElement.type !== 'fragment') return null;

  const searchRowCells = (cells: CollectionViewRowCellType[]): CollectionViewRowCellType | null => {
    for (const cell of cells as CellWithChildren[]) {
      if (cell.children && Array.isArray(cell.children)) {
        const fragmentInChildren = cell.children.find((child: TreeNode) => (child as { _hid?: string })._hid === fragmentElement._hid);
        if (fragmentInChildren) {
          return cell;
        }
      }
      if (cell.viewFragment && (cell.viewFragment as { _hid?: string })._hid === fragmentElement._hid) {
        return cell;
      }
    }
    return null;
  };

  for (const cv of collectionViews) {
    if (cv.rows) {
      for (const row of cv.rows) {
        if (row.cells) {
          const found = searchRowCells(row.cells);
          if (found) return found;
        }
      }
    }
    // EPG time header row
    if (cv.timeHeaderRow?.cells) {
      const found = searchRowCells(cv.timeHeaderRow.cells);
      if (found) return found;
    }
  }

  return null;
}
