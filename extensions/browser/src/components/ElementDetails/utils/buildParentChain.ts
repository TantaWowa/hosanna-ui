import type { ShortTreeNodeType } from "../../../types";

/**
 * Builds a parent chain from the current node up to the root
 * @param tree - The tree structure
 * @param targetNode - The target node
 * @returns Array of nodes from root to target (including target)
 */
export function buildParentChain(
    tree: ShortTreeNodeType | null,
    targetNode: ShortTreeNodeType
  ): ShortTreeNodeType[] {
    const chain: ShortTreeNodeType[] = [];

    const traverse = (node: ShortTreeNodeType): boolean => {
      chain.push(node);

      if (node === targetNode) {
        return true;
      }

      if (node.children && Array.isArray(node.children)) {
        for (const child of node.children) {
          if (traverse(child)) {
            return true;
          }
        }
      }

      chain.pop();
      return false;
    };

    if (tree) {
      traverse(tree);
    }

    return chain;
  }