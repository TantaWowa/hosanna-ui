import { useEffect } from 'react';
import { useNavStore, type ScrollRequestPanel } from '../store/nav-store';

import { useSettingsStore } from '../store/settings-store';
import { NavTab } from '../types/store';

/** Tracks previous active tab so we only scroll when the user has just switched to this panel. Exported for tests. */
export const previousTabRef = { current: null as NavTab | null };

/** Panel identifier for tree scroll logic. Re-exported from nav-store for consistency. */
export type TreePanel = ScrollRequestPanel;

/**
 * Find scroll containers that are visible (have size in the layout).
 */
function getVisibleScrollContainers(): HTMLElement[] {
  const containers = document.querySelectorAll<HTMLElement>('[class*="overflow-auto"]');
  return Array.from(containers).filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

/**
 * Find the tree node to scroll to: the one that is both selected (by class) and matches
 * the current selection id. When duplicate ids exist (e.g. Group 80 in two branches),
 * we must scroll to the node that matches selectedId/selectedHid, not the first innermost
 * in document order.
 */
function findSelectedTreeNodeInContainer(
  container: HTMLElement,
  primaryId: string,
  fallbackId: string | null
): HTMLElement | null {
  const selectedLabels = container.querySelectorAll('.tree-node-label.bg-cyan-600');
  const candidateNodes = Array.from(selectedLabels)
    .map((label) => label.closest('.tree-node') as HTMLElement | null)
    .filter((node): node is HTMLElement => node != null);

  if (candidateNodes.length === 0) return null;
  if (candidateNodes.length === 1) return candidateNodes[0]!;

  const targetId = `tree-node-${primaryId}`;
  const targetIdFallback = fallbackId ? `tree-node-${fallbackId}` : null;

  const matchesSelection = (node: HTMLElement) =>
    node.id === targetId || (targetIdFallback != null && node.id === targetIdFallback);

  const matchingCandidates = candidateNodes.filter(matchesSelection);

  const pickInnermost = (nodes: HTMLElement[]) => {
    for (const node of nodes) {
      const isAncestorOfAnother = nodes.some(
        (other) => other !== node && node.contains(other)
      );
      if (!isAncestorOfAnother) return node;
    }
    return nodes[0] ?? null;
  };

  if (matchingCandidates.length > 0) {
    return pickInnermost(matchingCandidates);
  }

  return pickInnermost(candidateNodes);
}

/**
 * Hook that scrolls to the selected tree element only when the user has just switched
 * to this panel (HS ↔ SG ↔ CV). Does not scroll when clicking within the same tab.
 *
 * Scroll process when a tab is switched:
 * 1. We only run scroll when justSwitchedToThisPanel (previousTab !== activeTab).
 * 2. We use this panel's store selectedId/selectedHid (primaryId = selectedHid || selectedId).
 * 3. We find the node that has both .tree-node-label.bg-cyan-600 and id tree-node-${primaryId}
 *    (or fallback id), so we scroll to the same HID/matching element in this tree.
 * 4. For HS↔SG the same HID is synced across stores on select, so we scroll to the matching node.
 */
interface UseTreeAutoScrollProps {
  selectedId: string | null;
  selectedHid?: string | null;
  /** Which tree panel this is. When omitted (e.g. in tests), scroll runs whenever selection changes. */
  panel?: TreePanel;
  /** For CV: when tree expands (collapsedNodes change), retry scroll so we find newly-rendered nodes. */
  collapsedNodes?: Set<string>;
}

const TAB_BY_PANEL: Record<TreePanel, NavTab> = {
  sg: NavTab.SGNode,
  cv: NavTab.CollectionView,
  hs: NavTab.Hosanna,
};

export function useTreeAutoScroll({ selectedId, selectedHid, panel, collapsedNodes }: UseTreeAutoScrollProps) {
  const activeTab = useNavStore((state) => state.activeTab);
  const requestScrollToSelection = useNavStore((state) => state.requestScrollToSelection);
  const setRequestScrollToSelection = useNavStore((state) => state.setRequestScrollToSelection);
  const autoScrollOnTabSwitch = useSettingsStore((state) => state.autoScrollOnTabSwitch);

  useEffect(() => {
    // Update previousTabRef even when there's no selection, so we correctly track tab switches
    if (!selectedId && !selectedHid) {
      previousTabRef.current = activeTab;
      return;
    }

    let retryTimerId: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      const previousTab = previousTabRef.current;
      const tabForThisPanel = panel != null ? TAB_BY_PANEL[panel] : null;
      const justSwitchedToThisPanel =
        tabForThisPanel != null &&
        activeTab === tabForThisPanel &&
        previousTab != null &&
        previousTab !== tabForThisPanel;

      const scrollRequestedForThisPanel =
        panel != null && requestScrollToSelection === panel;

      // Check setting before scrolling on tab switch
      const shouldScrollOnTabSwitch = justSwitchedToThisPanel && autoScrollOnTabSwitch;
      
      // Always honor explicit scroll requests (e.g., "Go to Focused View")
      const shouldScrollOnRequest = scrollRequestedForThisPanel;

      if (panel != null && !shouldScrollOnTabSwitch && !shouldScrollOnRequest) {
        previousTabRef.current = activeTab;
        return;
      }

      const primaryId = selectedHid || selectedId;
      const fallbackId = selectedId && selectedHid ? selectedId : null;
      if (!primaryId) {
        previousTabRef.current = activeTab;
        return;
      }

      // Prefer direct ID lookup so we always find the node (e.g. CV tree-node-_sg_523)
      // even when multiple overflow-auto containers exist or selector order differs
      const targetId = `tree-node-${primaryId}`;
      const targetIdFallback = fallbackId ? `tree-node-${fallbackId}` : null;
      let element: HTMLElement | null =
        document.getElementById(targetId) ||
        (targetIdFallback ? document.getElementById(targetIdFallback) : null);

      if (!element) {
        const visibleContainers = getVisibleScrollContainers();
        for (const container of visibleContainers) {
          const selectedNode = findSelectedTreeNodeInContainer(
            container,
            primaryId,
            fallbackId
          );
          if (selectedNode) {
            element = selectedNode;
            break;
          }
        }
      }

      if (!element && scrollRequestedForThisPanel) {
        // Retry with increasing delays - tree may still be expanding to reveal the selected node.
        // HS->SG sync can have deeply nested nodes; expansion + render can take time.
        const tryScroll = (): boolean => {
          let el: HTMLElement | null =
            document.getElementById(targetId) ||
            (targetIdFallback ? document.getElementById(targetIdFallback) : null);
          if (!el) {
            for (const c of getVisibleScrollContainers()) {
              const found = findSelectedTreeNodeInContainer(c, primaryId, fallbackId);
              if (found) {
                el = found;
                break;
              }
            }
          }
          if (el) {
            el.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' });
            setRequestScrollToSelection(null);
            return true;
          }
          return false;
        };
        retryTimerId = setTimeout(() => {
          if (!tryScroll()) {
            // Second retry if still not found (e.g. very deep tree)
            retryTimerId = setTimeout(() => tryScroll(), 700);
          }
        }, 600);
        previousTabRef.current = activeTab;
        return;
      }

      if (!element) {
        previousTabRef.current = activeTab;
        return;
      }

      const stickyHeader = document.querySelector('[class*="sticky"][class*="top-0"]') as HTMLElement;
      const headerHeight = stickyHeader?.offsetHeight || 80;

      const scrollContainer = element.closest('[class*="overflow-auto"]') as HTMLElement;

      if (scrollContainer) {
        const elementRect = element.getBoundingClientRect();
        const containerRect = scrollContainer.getBoundingClientRect();
        const viewportHeight = containerRect.height;

        const elementTopRelativeToContainer = elementRect.top - containerRect.top;
        const elementBottomRelativeToContainer = elementRect.bottom - containerRect.top;

        const bottomMargin = 40; // spacing from bottom
        const exceedsViewportHeight =
          elementRect.height >= viewportHeight - headerHeight - bottomMargin;

        // Very tall elements: ensure top is visible under header, don't force bottom into view
        if (exceedsViewportHeight) {
          if (elementTopRelativeToContainer < headerHeight + 20) {
            const offsetTop =
              elementRect.top - containerRect.top + scrollContainer.scrollTop - headerHeight - 20;
            scrollContainer.scrollTo({
              top: Math.max(0, offsetTop),
              behavior: "instant",
            });
          }
          previousTabRef.current = activeTab;
          return;
        }

        // Regular elements: keep fully visible within header and bottom margin
        const isWellPositioned =
          elementTopRelativeToContainer >= headerHeight + 20 && // not under header
          elementBottomRelativeToContainer <= viewportHeight - bottomMargin; // not too low

        if (isWellPositioned) {
          previousTabRef.current = activeTab;
          return;
        }

        // If element is under header - scroll up
        if (elementTopRelativeToContainer < headerHeight + 20) {
          const offsetTop =
            elementRect.top - containerRect.top + scrollContainer.scrollTop - headerHeight - 20;
          scrollContainer.scrollTo({
            top: Math.max(0, offsetTop),
            behavior: "instant",
          });
        }
        // If element is too low - scroll down with margin from bottom
        else if (elementBottomRelativeToContainer > viewportHeight - bottomMargin) {
          const currentScrollTop = scrollContainer.scrollTop;
          // Calculate how much to scroll so element bottom is at margin from viewport bottom
          const scrollOffset = elementBottomRelativeToContainer - (viewportHeight - bottomMargin);
          const newScrollTop = currentScrollTop + scrollOffset;

          scrollContainer.scrollTo({
            top: Math.max(0, newScrollTop),
            behavior: "instant",
          });
        }
      } else {
        element.scrollIntoView({
          behavior: 'instant',
          block: 'nearest',
          inline: 'nearest'
        });
      }

      // Clear scroll request only after successful scroll
      if (scrollRequestedForThisPanel) {
        setRequestScrollToSelection(null);
      }

      previousTabRef.current = activeTab;
    }, 500);

    return () => {
      clearTimeout(timer);
      if (retryTimerId != null) clearTimeout(retryTimerId);
    };
  }, [selectedId, selectedHid, activeTab, panel, requestScrollToSelection, setRequestScrollToSelection, autoScrollOnTabSwitch, collapsedNodes]);
}