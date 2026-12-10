import type { ShortTreeNodeType } from '../types';
import {
  filterShortTreeChildrenForDebugger,
  getDebuggerTreeNodeId,
} from './debuggerHiddenTree';

/**
 * Expands the path to a target node in the tree
 * @param node - Root node of the tree
 * @param targetId - ID of the target node
 * @param currentExpanded - Current set of expanded nodes
 * @returns New set of expanded nodes with path to target
 */

interface ExpandPathToNodeProps {
  node: ShortTreeNodeType | null;
  targetId: string;
  currentExpanded: Set<string>;
}

export const expandPathToNode = ({ node, targetId, currentExpanded }: ExpandPathToNodeProps): Set<string> => {
  const newExpanded = new Set(currentExpanded);

  const addKeys = (currentNode: ShortTreeNodeType) => {
    if (currentNode?.id) newExpanded.add(currentNode.id);
    if (currentNode?._hid) newExpanded.add(currentNode._hid);
  };

  const traverse = (currentNode: ShortTreeNodeType): boolean => {
    const isMatch = currentNode.id === targetId || currentNode?._hid === targetId;

    if (isMatch) {
      addKeys(currentNode);
      return true;
    }

    if (currentNode.children && Array.isArray(currentNode.children)) {
      for (const child of currentNode.children) {
        const foundNode = traverse(child);
        if (foundNode) {
          addKeys(currentNode);
          return true;
        }
      }
    }
    return false;
  };

  if (node) traverse(node);
  return newExpanded;
};

/** Keys for nodes that can be toggled (have visible children), for “collapse all” on the Hosanna tree. */
export function collectHsCollapsibleKeys(
  tree: ShortTreeNodeType | null,
  hiddenRootIds: readonly string[],
): string[] {
  const keys: string[] = [];
  const walk = (n: ShortTreeNodeType, pathAncestorIds: string[]) => {
    const children = filterShortTreeChildrenForDebugger(n, pathAncestorIds, hiddenRootIds);
    if (children.length === 0) return;
    if (n._hid) keys.push(n._hid);
    const nextAncestor = [...pathAncestorIds, getDebuggerTreeNodeId(n)].filter((id) => id.length > 0);
    for (const c of children) walk(c, nextAncestor);
  };
  if (tree) walk(tree, []);
  return [...new Set(keys)];
}

/** Keys for SG tree nodes with children (matches TreeNode collapse key rules). */
export function collectSgCollapsibleKeys(
  tree: ShortTreeNodeType | null,
  hiddenRootIds: readonly string[],
): string[] {
  const keys: string[] = [];
  const walk = (n: ShortTreeNodeType, nodePath: string | undefined, pathAncestorIds: string[]) => {
    const children = filterShortTreeChildrenForDebugger(n, pathAncestorIds, hiddenRootIds);
    if (children.length === 0) return;
    const sgKey = n._hid ?? n.id ?? (nodePath ? `path:${nodePath}` : null);
    if (sgKey) keys.push(sgKey);
    const nextAncestor = [...pathAncestorIds, getDebuggerTreeNodeId(n)].filter((id) => id.length > 0);
    children.forEach((child, i) => {
      const childPath = nodePath ? `${nodePath}-${i}` : `${i}`;
      walk(child, childPath, nextAncestor);
    });
  };
  if (tree) walk(tree, undefined, []);
  return [...new Set(keys)];
}