import { useEffect, useState, useRef } from 'react';
import type { ShortTreeNodeType } from '../types';
import { expandPathToNode } from '../utils/treeExpander';
import { navControllerTracker, getExpandedKeysForNavController, getKeysToCollapseForNavController } from '../utils/navControllerDetector';

/**
 * Hook for managing tree expansion state (collapsed set)
 * Automatically expands path to selected node by removing it from collapsed set
 * Also detects NavController screen changes and collapses previous screens
 * @param tree - Root tree node
 * @param selectedId - ID of selected node
 * @returns { collapsedNodes, setCollapsedNodes, version }
 */
export const useTreeExpansion = (tree: ShortTreeNodeType | null, selectedId: string | null) => {
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0); // Version counter to force re-renders
  const previousTreeRef = useRef<string>('');

  // Detect NavController changes and auto-collapse previous screens
  // We serialize the tree to detect any changes, not just reference changes
  useEffect(() => {
    if (!tree) return;

    // Serialize tree to detect actual content changes
    const currentTreeSerialized = JSON.stringify(tree);
    
    // Only run detection if tree actually changed
    if (currentTreeSerialized === previousTreeRef.current) {
      return;
    }
    
    previousTreeRef.current = currentTreeSerialized;

    console.info('[useTreeExpansion] Tree updated, checking for NavController changes');
    const changedNavControllers = navControllerTracker.detectNavControllerChanges(tree);

    if (changedNavControllers.length > 0) {
      console.info('[useTreeExpansion] NavController changes detected, updating collapsed state');
      setCollapsedNodes(prev => {
        const next = new Set(prev);

        console.info('[useTreeExpansion] Previous collapsed nodes:', Array.from(prev));

        // For each NavController that pushed a new screen
        for (const navController of changedNavControllers) {
          // Get the keys that should be collapsed (all children except the last one)
          const keysToCollapse = getKeysToCollapseForNavController(navController);
          
          // Get the keys that should be expanded (NavController + last child)
          const expandedKeys = getExpandedKeysForNavController(navController);

          // Collapse old screens
          keysToCollapse.forEach(key => {
            console.info('[useTreeExpansion] Collapsing old screen:', key);
            next.add(key);
          });

          // Ensure NavController and current screen are expanded
          expandedKeys.forEach(key => {
            console.info('[useTreeExpansion] Ensuring expanded:', key);
            next.delete(key);
          });
        }

        console.info('[useTreeExpansion] New collapsed nodes:', Array.from(next));
        return next;
      });
      // Increment version to force re-render of TreeNode components
      setVersion(v => v + 1);
    }
  }, [tree]);

  // Expand path to selected node
  useEffect(() => {
    if (selectedId && tree) {
      setCollapsedNodes(prev => {
        const path = expandPathToNode({ node: tree, targetId: selectedId, currentExpanded: new Set() });
        const next = new Set(prev);
        path.forEach(id => next.delete(id)); // ensure path is expanded (not collapsed)
        return next;
      });
      // Increment version to force re-render
      setVersion(v => v + 1);
    }
  }, [selectedId, tree]);

  return { collapsedNodes, setCollapsedNodes, version };
};
