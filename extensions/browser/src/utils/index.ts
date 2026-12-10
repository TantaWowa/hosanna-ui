import type { ShortTreeNodeType, TreeNodeData } from '../types';
import { twMerge } from 'tailwind-merge';
import { clsx, type ClassValue } from 'clsx';
import type { CollectionViewItem, CollectionViewRowCellType, CollectionViewRowType, CollectionViewCellFragmentNode, FragmentElement, ViewElement } from '../types/store';

export function findNodeById(
  node: TreeNodeData | ShortTreeNodeType | null,
  id: string
): TreeNodeData | ShortTreeNodeType | null {
  if (!node) return null;
  if (node.id === id) return node;
  if (node.children && Array.isArray(node.children)) {
    for (const child of node.children) {
      const found = findNodeById(child, id);
      if (found) return found;
    }
  }
  return null;
}

export function findNodeByPath(
  tree: ShortTreeNodeType | null,
  path: string
): ShortTreeNodeType | null {
  if (!tree || !path) return null;
  const indices = path.split('-').map((s) => parseInt(s, 10));
  let node: ShortTreeNodeType | null = tree;
  for (const i of indices) {
    if (!node?.children || !Array.isArray(node.children) || i < 0 || i >= node.children.length) return null;
    node = node.children[i];
  }
  return node;
}

export function findNodeByField(
  nodeTree: ShortTreeNodeType | null,
  field: 'id' | '_hid',
  value: string
): ShortTreeNodeType | null {
  if (!nodeTree) return null;
  if (nodeTree[field] === value) return nodeTree;
  if (nodeTree.children && Array.isArray(nodeTree.children)) {
    for (const child of nodeTree.children) {
      const found = findNodeByField(child, field, value);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Find an SG tree node by debugger `id` or `_hid`. Scene hit-testing and the property sheet
 * may report either field; the serialized tree uses both (they can differ per node).
 */
export function findSgNodeByHidOrId(
  sgTree: ShortTreeNodeType | null,
  hidOrId: string
): ShortTreeNodeType | null {
  if (!sgTree) return null;
  const byHid = findNodeByField(sgTree, '_hid', hidOrId);
  if (byHid) return byHid;
  return findNodeByField(sgTree, 'id', hidOrId);
}

/**
 * Returns the SG node _hid that corresponds to the given HS selection.
 * Used when syncing HS->SG on tab switch: GetSGViews refreshes the tree,
 * then we find the SG node matching the HS-selected _hid.
 */
export function findSgNodeHidForHsSelection(
  sgTreeData: ShortTreeNodeType | null,
  hsHid: string | null
): string | null {
  if (!sgTreeData || !hsHid) return null;
  const node = findSgNodeByHidOrId(sgTreeData, hsHid);
  return node?._hid ?? node?.id ?? null;
}

export function propsToArray(
  props?: Record<string, unknown> | Record<string, unknown>[]
): Array<{ key: string; value: unknown }> {
  if (!props) return [];
  return Object.entries(props).map(([key, value]) => ({ key, value }));
}

export function camelCaseToTitleCase(str: string): string {
  return str
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export const cn = (...args: ClassValue[]) => {
  return twMerge(clsx(args));
};

export function findCVElementByHid(
  collectionViews: CollectionViewItem[] | null,
  targetHid: string
): CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | CollectionViewCellFragmentNode | FragmentElement | ViewElement | { id: string; _hid: string; constructor: string; } | null {
  if (!collectionViews) return null;

  // Search in collection views
  for (const cv of collectionViews) {
    if (cv._hid === targetHid || cv.id === targetHid) {
      return cv;
    }

    // Search in rows
    if (cv.rows) {
      for (const row of cv.rows) {
        if (row._hid === targetHid || row.id === targetHid) {
          return row;
        }

        // Search in cells
        if (row.cells) {
          for (const cell of row.cells) {
            if (cell._hid === targetHid || cell.id === targetHid) {
              return cell;
            }

            // Search in children (fragments) - live view structure
            if (cell.viewFragment?.view?.children) {
              for (const child of cell.viewFragment.view.children) {
                if (child._hid === targetHid || child.id === targetHid) {
                  return child;
                }
              }
            }

            // Search in cell.children (fragment nodes from GetCollectionView API)
            if (cell.children && Array.isArray(cell.children)) {
              for (const fragNode of cell.children) {
                if (fragNode._hid === targetHid || fragNode.id === targetHid) {
                  return fragNode;
                }
                if (fragNode.children && Array.isArray(fragNode.children)) {
                  for (const sub of fragNode.children) {
                    if (sub._hid === targetHid || sub.id === targetHid) {
                      return sub;
                    }
                  }
                }
              }
            }
          }
        }

        // CustomViewRow: search in hosannaViews (customView and its children)
        const rowWithHosannaViews = row as { hosannaViews?: { _hid?: string; id?: string; label?: string; children?: unknown[] }[] };
        if (rowWithHosannaViews.hosannaViews) {
          for (const node of rowWithHosannaViews.hosannaViews) {
            if (node._hid === targetHid || node.id === targetHid) {
              return node as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement;
            }
            const searchInTree = (n: { _hid?: string; id?: string; label?: string; children?: unknown[] }): typeof node | null => {
              if (n._hid === targetHid || n.id === targetHid) return n as typeof node;
              if (n.children && Array.isArray(n.children)) {
                for (const c of n.children) {
                  const found = searchInTree(c as { _hid?: string; id?: string; label?: string; children?: unknown[] });
                  if (found) return found;
                }
              }
              return null;
            };
            const found = searchInTree(node);
            if (found) return found as CollectionViewItem | CollectionViewRowType | CollectionViewRowCellType | FragmentElement | ViewElement;
          }
        }

        // Row header: search in header and its children
        const rowHeader = (row as { header?: { _hid?: string; id?: string; label?: string; children?: unknown[] } }).header;
        if (rowHeader) {
          if (rowHeader._hid === targetHid || rowHeader.id === targetHid) {
            return rowHeader as unknown as FragmentElement;
          }
          if (rowHeader.children && Array.isArray(rowHeader.children)) {
            const searchInHeaderTree = (n: { _hid?: string; id?: string; children?: unknown[] }): FragmentElement | null => {
              if (n._hid === targetHid || n.id === targetHid) return n as unknown as FragmentElement;
              if (n.children && Array.isArray(n.children)) {
                for (const c of n.children) {
                  const found = searchInHeaderTree(c as { _hid?: string; id?: string; children?: unknown[] });
                  if (found) return found;
                }
              }
              return null;
            };
            for (const child of rowHeader.children) {
              const found = searchInHeaderTree(child as { _hid?: string; id?: string; children?: unknown[] });
              if (found) return found;
            }
          }
        }
      }
    }

    // EPG time header row
    if (cv.timeHeaderRow) {
      const thr = cv.timeHeaderRow;
      if (thr._hid === targetHid || thr.id === targetHid) {
        return thr;
      }
      if (thr.cells) {
        for (const cell of thr.cells) {
          if (cell._hid === targetHid || cell.id === targetHid) {
            return cell;
          }
          if (cell.children && Array.isArray(cell.children)) {
            for (const fragNode of cell.children) {
              if (fragNode._hid === targetHid || fragNode.id === targetHid) {
                return fragNode;
              }
              if (fragNode.children && Array.isArray(fragNode.children)) {
                for (const sub of fragNode.children) {
                  if (sub._hid === targetHid || sub.id === targetHid) {
                    return sub;
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  return null;
}
export * from './navControllerDetector';
