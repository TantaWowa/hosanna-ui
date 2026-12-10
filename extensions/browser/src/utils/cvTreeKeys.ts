import type {
  CollectionViewItem,
  CollectionViewRowCellType,
  CollectionViewRowType,
} from '../types/store';
import { getDebuggerTreeNodeId, shouldOmitDebuggerTreeChild } from './debuggerHiddenTree';

type FragmentWalkNode = {
  id?: string;
  _hid?: string;
  label?: string;
  children?: FragmentWalkNode[];
};

function walkFragmentNode(
  node: FragmentWalkNode,
  isFragmentChild: boolean,
  parentFragmentHid: string | undefined,
  pathAncestorIds: string[],
  hiddenRootIds: readonly string[],
  keys: string[],
): void {
  const validChildrenRaw = node.children?.filter((child) => child != null) || [];
  const validChildren = validChildrenRaw.filter(
    (_child) => !shouldOmitDebuggerTreeChild(pathAncestorIds, node, hiddenRootIds),
  );
  const hasChildren = validChildren.length > 0;
  const isFragmentRoot = node._hid?.startsWith('fragment_');
  const currentFragmentHid = isFragmentRoot ? node._hid : parentFragmentHid;
  const uniqueTreeNodeId =
    isFragmentChild && parentFragmentHid
      ? `${parentFragmentHid}-${node._hid ?? ''}`
      : (node._hid ?? '');
  const nodeKey = (uniqueTreeNodeId || node.id) ?? '';
  if (hasChildren && nodeKey) keys.push(nodeKey);
  const fragmentPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(node)];
  for (const child of validChildren) {
    walkFragmentNode(child, true, currentFragmentHid, fragmentPathDown, hiddenRootIds, keys);
  }
}

function walkCell(
  cell: CollectionViewRowCellType,
  pathAncestorIds: string[],
  hiddenRootIds: readonly string[],
  keys: string[],
): void {
  const hasChildren = !!(cell.children && cell.children.length > 0);
  const nodeKey = cell._hid ?? '';
  if (hasChildren && nodeKey) keys.push(nodeKey);
  const cellPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(cell)];
  const fragmentRootHid = cell.children?.[0]?._hid;
  for (const child of cell.children ?? []) {
    if (child == null) continue;
    walkFragmentNode(
      child as FragmentWalkNode,
      false,
      fragmentRootHid,
      cellPathDown,
      hiddenRootIds,
      keys,
    );
  }
}

function walkRow(
  row: CollectionViewRowType,
  pathAncestorIds: string[],
  hiddenRootIds: readonly string[],
  keys: string[],
): void {
  const displayCells = (row.cells ?? []).filter(
    (_cell) => !shouldOmitDebuggerTreeChild(pathAncestorIds, row, hiddenRootIds),
  );
  const displayHosannaViews = (row.hosannaViews ?? []).filter(
    (_hv) => !shouldOmitDebuggerTreeChild(pathAncestorIds, row, hiddenRootIds),
  );
  const hasChildren = displayCells.length > 0 || displayHosannaViews.length > 0;
  const nodeKey = row._hid ?? '';
  if (hasChildren && nodeKey) keys.push(nodeKey);
  const rowPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(row)];
  for (const cell of displayCells) {
    walkCell(cell, rowPathDown, hiddenRootIds, keys);
  }
  for (const hv of displayHosannaViews) {
    walkFragmentNode(hv as FragmentWalkNode, false, undefined, rowPathDown, hiddenRootIds, keys);
  }
}

function walkCv(cv: CollectionViewItem, pathAncestorIds: string[], hiddenRootIds: readonly string[], keys: string[]) {
  const displayRows = (cv.rows ?? []).filter(
    (_row) => !shouldOmitDebuggerTreeChild(pathAncestorIds, cv, hiddenRootIds),
  );
  const hasChildren = displayRows.length > 0;
  const nodeKey = cv._hid ?? '';
  if (hasChildren && nodeKey) keys.push(nodeKey);
  const cvPathDown = [...pathAncestorIds, getDebuggerTreeNodeId(cv)];
  for (const row of displayRows) {
    walkRow(row, cvPathDown, hiddenRootIds, keys);
  }
}

/** Collapse keys for the Collection View panel tree (matches CVElementTree nodeKey rules). */
export function collectCvCollapsibleKeys(
  collectionViews: CollectionViewItem[],
  hiddenRootIds: readonly string[],
): string[] {
  const keys: string[] = [];
  for (const cv of collectionViews) {
    walkCv(cv, [], hiddenRootIds, keys);
  }
  return [...new Set(keys)];
}
