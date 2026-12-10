import type { ShortTreeNodeType } from '../types';

/**
 * Node id used for debugger hide (matches tree: _hid preferred, else id).
 */
export function getDebuggerTreeNodeId(node: { _hid?: string; id?: string }): string {
  return node._hid || node.id || '';
}

/**
 * Omit a direct child of `parentNode` when the path from root to `parentNode` already passes through
 * a hidden root (so the entire subtree under that hidden root is not shown).
 *
 * `pathAncestorIds` = ids from root to the parent of `parentNode` (exclusive of parentNode).
 */
export function shouldOmitDebuggerTreeChild(
  pathAncestorIds: readonly string[],
  parentNode: { _hid?: string; id?: string },
  hiddenRootIds: readonly string[]
): boolean {
  if (hiddenRootIds.length === 0) return false;
  const pathToParentOfChild = [...pathAncestorIds, getDebuggerTreeNodeId(parentNode)].filter(
    (id) => id.length > 0
  );
  return pathToParentOfChild.some((id) => hiddenRootIds.includes(id));
}

/**
 * Filter HS/SG tree children for display.
 */
export function filterShortTreeChildrenForDebugger(
  parentNode: ShortTreeNodeType,
  pathAncestorIds: readonly string[],
  hiddenRootIds: readonly string[]
): ShortTreeNodeType[] {
  if (!parentNode.children?.length) return [];
  return parentNode.children.filter(
    (_child) => !shouldOmitDebuggerTreeChild(pathAncestorIds, parentNode, hiddenRootIds)
  );
}
