import type { ShortTreeNodeType } from '../types';

/**
 * Tracks NavController children to detect when new screens are pushed
 */
class NavControllerTracker {
  // Maps NavController _hid -> Set of all child _hids we've seen
  private navControllerChildren = new Map<string, Set<string>>();

  /**
   * Detects if any NavController has new children (screens pushed)
   * @param treeData - The current tree data
   * @returns Array of NavController nodes that have new children
   */
  detectNavControllerChanges(treeData: ShortTreeNodeType | null): ShortTreeNodeType[] {
    if (!treeData) return [];

    const changedNavControllers: ShortTreeNodeType[] = [];
    this.traverseTree(treeData, changedNavControllers);
    return changedNavControllers;
  }

  /**
   * Recursively traverses the tree to find NavController nodes
   */
  private traverseTree(node: ShortTreeNodeType, changedNavControllers: ShortTreeNodeType[]): void {
    // Check if this node is a NavController (by label/constructor name)
    if (node.label === 'NavControllerView') {
      const currentChildHids = new Set(node.children.map(child => child._hid));
      const previousChildHids = this.navControllerChildren.get(node._hid);

      console.info('[NavControllerDetector] Checking NavController:', {
        navControllerHid: node._hid,
        currentChildren: Array.from(currentChildHids),
        previousChildren: previousChildHids ? Array.from(previousChildHids) : undefined,
        childCount: node.children.length,
      });

      // Detect if children changed (new screen pushed or screen removed)
      // Only report as changed if we've seen this NavController before
      if (previousChildHids !== undefined) {
        // Check if there are new children that weren't in the previous set
        const hasNewChildren = Array.from(currentChildHids).some(hid => !previousChildHids.has(hid));
        // Check if any previous children were removed
        const hasRemovedChildren = Array.from(previousChildHids).some(hid => !currentChildHids.has(hid));

        if (hasNewChildren || hasRemovedChildren) {
          changedNavControllers.push(node);
          console.info('[NavControllerDetector] Screen change detected in NavController:', {
            navControllerHid: node._hid,
            previousScreens: Array.from(previousChildHids),
            currentScreens: Array.from(currentChildHids),
            hasNewChildren,
            hasRemovedChildren,
          });
        }
      }

      // Update tracking
      this.navControllerChildren.set(node._hid, currentChildHids);
    }

    // Recursively check children
    if (node.children && node.children.length > 0) {
      for (const child of node.children) {
        this.traverseTree(child, changedNavControllers);
      }
    }
  }

  /**
   * Clears all tracked NavController state (useful when app reconnects)
   */
  reset(): void {
    console.info('[NavControllerDetector] Resetting tracker state');
    this.navControllerChildren.clear();
  }
}

// Singleton instance
export const navControllerTracker = new NavControllerTracker();

/**
 * Gets all node keys that should be collapsed when a NavController has children
 * This includes all children except the last one (most recent)
 * @param navController - The NavController node
 * @returns Set of keys to collapse
 */
export function getKeysToCollapseForNavController(
  navController: ShortTreeNodeType
): Set<string> {
  const keysToCollapse = new Set<string>();

  // If there are multiple children, collapse all except the last one
  if (navController.children.length > 1) {
    // Collapse all children except the last one
    for (let i = 0; i < navController.children.length - 1; i++) {
      keysToCollapse.add(navController.children[i]._hid);
    }
  }

  return keysToCollapse;
}

/**
 * Builds the set of keys that should be expanded for a NavController
 * @param navController - The NavController node
 * @returns Set of keys to expand (NavController + last child only)
 */
export function getExpandedKeysForNavController(navController: ShortTreeNodeType): Set<string> {
  const expandedKeys = new Set<string>();

  // Always keep NavController itself expanded
  expandedKeys.add(navController._hid);

  // Expand only the last child (the most recent screen)
  if (navController.children.length > 0) {
    const lastChild = navController.children[navController.children.length - 1];
    expandedKeys.add(lastChild._hid);
  }

  return expandedKeys;
}
