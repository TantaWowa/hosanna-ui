import type { ShortTreeNodeType } from '../types';

/**
 * Deduplicates SG tree nodes by _hid. If a node's _hid has already been seen,
 * the node and its entire subtree are omitted (stop traversing there).
 * This is a client-side workaround for duplicate branches in the tree.
 */
export function deduplicateSGNodes(tree: ShortTreeNodeType | null): ShortTreeNodeType | null {
  if (!tree) return null;

  const seenHids = new Set<string>();

  function processNode(node: ShortTreeNodeType): ShortTreeNodeType | null {
    const hid = (node as { _hid?: string })._hid;
    if (hid) {
      if (seenHids.has(hid)) {
        return null; // Duplicate - omit entire branch
      }
      seenHids.add(hid);
    }

    const dedupedChildren: ShortTreeNodeType[] = [];
    for (const child of node.children ?? []) {
      const processed = processNode(child as ShortTreeNodeType);
      if (processed) dedupedChildren.push(processed);
    }

    return { ...node, children: dedupedChildren };
  }

  return processNode(tree);
}
