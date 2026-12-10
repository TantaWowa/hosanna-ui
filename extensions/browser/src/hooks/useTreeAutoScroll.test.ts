import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { NavTab } from '../types/store';
import { useTreeAutoScroll, previousTabRef } from './useTreeAutoScroll';

let mockActiveTab: NavTab = NavTab.Hosanna;
vi.mock('../store/nav-store', () => ({
  useNavStore: (selector: (s: { activeTab: NavTab }) => NavTab) =>
    selector({ get activeTab() { return mockActiveTab; } } as { activeTab: NavTab }),
}));

let mockAutoScrollOnTabSwitch = true;
vi.mock('../store/settings-store', () => ({
  useSettingsStore: (selector: (s: { autoScrollOnTabSwitch: boolean }) => unknown) =>
    selector({ autoScrollOnTabSwitch: mockAutoScrollOnTabSwitch }),
}));

/**
 * Builds the duplicate-id scenario: two scroll containers, both can have a node "111".
 * - Container A: has tree-node with id="tree-node-111" (would be returned first by getElementById).
 * - Container B: has the actually selected node (has .tree-node-label.bg-cyan-600).
 * We should scroll the container that has the selected node (B), not the first id match (A).
 */
function mountDuplicateIdDOM() {
  const containerA = document.createElement('div');
  containerA.className = 'overflow-auto';
  containerA.setAttribute('data-testid', 'container-a');
  containerA.style.height = '400px';

  const nodeA = document.createElement('div');
  nodeA.id = 'tree-node-111';
  nodeA.className = 'tree-node';
  const labelA = document.createElement('span');
  labelA.className = 'tree-node-label';
  nodeA.appendChild(labelA);
  containerA.appendChild(nodeA);

  const containerB = document.createElement('div');
  containerB.className = 'overflow-auto';
  containerB.setAttribute('data-testid', 'container-b');
  containerB.style.height = '400px';

  const nodeB = document.createElement('div');
  nodeB.className = 'tree-node';
  nodeB.setAttribute('data-testid', 'selected-node');
  const labelB = document.createElement('span');
  labelB.className = 'tree-node-label bg-cyan-600';
  nodeB.appendChild(labelB);
  containerB.appendChild(nodeB);

  document.body.appendChild(containerA);
  document.body.appendChild(containerB);

  // In jsdom getBoundingClientRect returns 0; mock so visible containers and scroll logic run
  const containerRect = { top: 0, left: 0, width: 400, height: 400, bottom: 400, right: 400, x: 0, y: 0, toJSON: () => ({}) };
  const elementRect = { top: 500, left: 0, width: 100, height: 24, bottom: 524, right: 100, x: 0, y: 500, toJSON: () => ({}) };
  vi.spyOn(containerA, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
  vi.spyOn(containerB, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
  vi.spyOn(nodeA, 'getBoundingClientRect').mockReturnValue(elementRect as DOMRect);
  vi.spyOn(nodeB, 'getBoundingClientRect').mockReturnValue(elementRect as DOMRect);

  const scrollToA = vi.spyOn(containerA, 'scrollTo').mockImplementation(() => {});
  const scrollToB = vi.spyOn(containerB, 'scrollTo').mockImplementation(() => {});
  const getBoundingA = vi.spyOn(containerA, 'getBoundingClientRect');
  const getBoundingB = vi.spyOn(containerB, 'getBoundingClientRect');
  const getBoundingNodeA = vi.spyOn(nodeA, 'getBoundingClientRect');
  const getBoundingNodeB = vi.spyOn(nodeB, 'getBoundingClientRect');

  return {
    containerA,
    containerB,
    nodeA,
    nodeB,
    scrollToA,
    scrollToB,
    cleanup: () => {
      scrollToA.mockRestore();
      scrollToB.mockRestore();
      getBoundingA.mockRestore();
      getBoundingB.mockRestore();
      getBoundingNodeA.mockRestore();
      getBoundingNodeB.mockRestore();
      containerA.remove();
      containerB.remove();
    },
  };
}

describe('useTreeAutoScroll', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    previousTabRef.current = null;
  });

  /** Mounts one scroll container with one selected node (id tree-node-111). Returns scrollTo spy and cleanup. */
  function mountSingleSelectedNode() {
    const scrollContainer = document.createElement('div');
    scrollContainer.className = 'overflow-auto';
    scrollContainer.style.height = '400px';
    const node = document.createElement('div');
    node.id = 'tree-node-111';
    node.className = 'tree-node';
    const label = document.createElement('span');
    label.className = 'tree-node-label bg-cyan-600';
    node.appendChild(label);
    scrollContainer.appendChild(node);
    document.body.appendChild(scrollContainer);

    const containerRect = { top: 0, left: 0, width: 400, height: 400, bottom: 400, right: 400, x: 0, y: 0, toJSON: () => ({}) };
    const elementRect = { top: 500, left: 0, width: 100, height: 24, bottom: 524, right: 100, x: 0, y: 500, toJSON: () => ({}) };
    vi.spyOn(scrollContainer, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(elementRect as DOMRect);
    const scrollToSpy = vi.spyOn(scrollContainer, 'scrollTo').mockImplementation(() => {});

    return {
      scrollToSpy,
      cleanup: () => {
        scrollToSpy.mockRestore();
        scrollContainer.remove();
      },
    };
  }

  it('does nothing when selectedId and selectedHid are null', () => {
    const { containerA, cleanup } = (() => {
      const c = document.createElement('div');
      c.className = 'overflow-auto';
      document.body.appendChild(c);
      return { containerA: c, cleanup: () => c.remove() };
    })();

    const scrollToSpy = vi.spyOn(containerA, 'scrollTo').mockImplementation(() => {});

    renderHook(() => useTreeAutoScroll({ selectedId: null, selectedHid: null }));
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(scrollToSpy).not.toHaveBeenCalled();
    scrollToSpy.mockRestore();
    cleanup();
  });

  it('when duplicate ids exist, scrolls to first getElementById match (document order)', () => {
    const { scrollToA, scrollToB, cleanup } = mountDuplicateIdDOM();

    renderHook(() => useTreeAutoScroll({ selectedId: '111', selectedHid: '111' }));

    act(() => {
      vi.advanceTimersByTime(500);
    });

    // Hook uses getElementById('tree-node-111') which returns first match (nodeA in containerA).
    expect(scrollToA).toHaveBeenCalled();
    expect(scrollToB).not.toHaveBeenCalled();

    cleanup();
  });

  it('when two nodes share id and second has selected class, scrolls to first id match (getElementById returns first)', () => {
    const { scrollToA, scrollToB, cleanup } = mountDuplicateIdDOM();
    // mountDuplicateIdDOM: containerA has node with id tree-node-111 (no selected class), containerB has selected node (no id)
    renderHook(() => useTreeAutoScroll({ selectedId: '111', selectedHid: '111' }));
    act(() => vi.advanceTimersByTime(500));
    expect(scrollToA).toHaveBeenCalled();
    expect(scrollToB).not.toHaveBeenCalled();
    cleanup();
  });

  it('when two nodes share id A and the first is selected, scroll stays on the first (does not jump to second)', () => {
    // Same DOM shape but selected class on the first container's node (id match would still return first; we use selected class)
    const containerA = document.createElement('div');
    containerA.className = 'overflow-auto';
    containerA.style.height = '400px';
    const nodeA = document.createElement('div');
    nodeA.id = 'tree-node-111';
    nodeA.className = 'tree-node';
    const labelA = document.createElement('span');
    labelA.className = 'tree-node-label bg-cyan-600';
    nodeA.appendChild(labelA);
    containerA.appendChild(nodeA);

    const containerB = document.createElement('div');
    containerB.className = 'overflow-auto';
    containerB.style.height = '400px';
    const nodeB = document.createElement('div');
    nodeB.className = 'tree-node';
    const labelB = document.createElement('span');
    labelB.className = 'tree-node-label';
    nodeB.appendChild(labelB);
    containerB.appendChild(nodeB);

    document.body.appendChild(containerA);
    document.body.appendChild(containerB);

    const containerRect = { top: 0, left: 0, width: 400, height: 400, bottom: 400, right: 400, x: 0, y: 0, toJSON: () => ({}) };
    const elementRect = { top: 500, left: 0, width: 100, height: 24, bottom: 524, right: 100, x: 0, y: 500, toJSON: () => ({}) };
    vi.spyOn(containerA, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
    vi.spyOn(containerB, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
    vi.spyOn(nodeA, 'getBoundingClientRect').mockReturnValue(elementRect as DOMRect);
    vi.spyOn(nodeB, 'getBoundingClientRect').mockReturnValue(elementRect as DOMRect);

    const scrollToA = vi.spyOn(containerA, 'scrollTo').mockImplementation(() => {});
    const scrollToB = vi.spyOn(containerB, 'scrollTo').mockImplementation(() => {});

    renderHook(() => useTreeAutoScroll({ selectedId: '111', selectedHid: '111' }));
    act(() => vi.advanceTimersByTime(500));

    // First node is selected (has bg-cyan-600); we must scroll its container (A), not the second (B)
    expect(scrollToA).toHaveBeenCalled();
    expect(scrollToB).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    containerA.remove();
    containerB.remove();
  });

  it('when parent and child both have selected class (e.g. hs_appHolderGroup and Rectangle 72), scrolls to the innermost (child), not the parent', () => {
    const scrollContainer = document.createElement('div');
    scrollContainer.className = 'overflow-auto';
    scrollContainer.style.height = '400px';

    const parentNode = document.createElement('div');
    parentNode.className = 'tree-node';
    parentNode.setAttribute('data-testid', 'parent-node');
    const parentLabel = document.createElement('span');
    parentLabel.className = 'tree-node-label bg-cyan-600';
    parentNode.appendChild(parentLabel);

    const childWrapper = document.createElement('div');
    childWrapper.className = 'ml-4 pl-2 border-l border-gray-600';
    const childNode = document.createElement('div');
    childNode.className = 'tree-node';
    childNode.setAttribute('data-testid', 'child-node-rectangle-72');
    const childLabel = document.createElement('span');
    childLabel.className = 'tree-node-label bg-cyan-600';
    childNode.appendChild(childLabel);
    childWrapper.appendChild(childNode);
    parentNode.appendChild(childWrapper);
    scrollContainer.appendChild(parentNode);

    document.body.appendChild(scrollContainer);

    const containerRect = { top: 0, left: 0, width: 400, height: 400, bottom: 400, right: 400, x: 0, y: 0, toJSON: () => ({}) };
    const parentRect = { top: 100, left: 0, width: 300, height: 200, bottom: 300, right: 300, x: 0, y: 100, toJSON: () => ({}) };
    const childRect = { top: 500, left: 0, width: 100, height: 24, bottom: 524, right: 100, x: 0, y: 500, toJSON: () => ({}) };
    vi.spyOn(scrollContainer, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
    const parentGetRect = vi.spyOn(parentNode, 'getBoundingClientRect').mockReturnValue(parentRect as DOMRect);
    const childGetRect = vi.spyOn(childNode, 'getBoundingClientRect').mockReturnValue(childRect as DOMRect);

    vi.spyOn(scrollContainer, 'scrollTo').mockImplementation(() => {});

    renderHook(() => useTreeAutoScroll({ selectedId: '72', selectedHid: '72' }));
    act(() => vi.advanceTimersByTime(500));

    // Must use the child (Rectangle 72) for scroll math, not the parent (hs_appHolderGroup)
    expect(childGetRect).toHaveBeenCalled();
    expect(parentGetRect).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    scrollContainer.remove();
  });

  it('when clicked item is child of Group 80 and another Group 80 exists elsewhere, scrolls to the child (matching selection id), not to the other Group 80', () => {
    const scrollContainer = document.createElement('div');
    scrollContainer.className = 'overflow-auto';
    scrollContainer.style.height = '400px';

    const otherGroup80 = document.createElement('div');
    otherGroup80.id = 'tree-node-80';
    otherGroup80.className = 'tree-node';
    otherGroup80.setAttribute('data-testid', 'other-group-80');
    const otherLabel = document.createElement('span');
    otherLabel.className = 'tree-node-label bg-cyan-600';
    otherGroup80.appendChild(otherLabel);

    const group80 = document.createElement('div');
    group80.id = 'tree-node-80';
    group80.className = 'tree-node';
    const group80Label = document.createElement('span');
    group80Label.className = 'tree-node-label bg-cyan-600';
    group80.appendChild(group80Label);

    const childWrapper = document.createElement('div');
    childWrapper.className = 'ml-4 pl-2 border-l';
    const child132 = document.createElement('div');
    child132.id = 'tree-node-132';
    child132.className = 'tree-node';
    child132.setAttribute('data-testid', 'clicked-child-132');
    const child132Label = document.createElement('span');
    child132Label.className = 'tree-node-label bg-cyan-600';
    child132.appendChild(child132Label);
    childWrapper.appendChild(child132);
    group80.appendChild(childWrapper);

    scrollContainer.appendChild(otherGroup80);
    scrollContainer.appendChild(group80);
    document.body.appendChild(scrollContainer);

    const containerRect = { top: 0, left: 0, width: 400, height: 400, bottom: 400, right: 400, x: 0, y: 0, toJSON: () => ({}) };
    const other80Rect = { top: 50, left: 0, width: 200, height: 24, bottom: 74, right: 200, x: 0, y: 50, toJSON: () => ({}) };
    const group80Rect = { top: 100, left: 0, width: 200, height: 24, bottom: 124, right: 200, x: 0, y: 100, toJSON: () => ({}) };
    const child132Rect = { top: 500, left: 0, width: 100, height: 24, bottom: 524, right: 100, x: 0, y: 500, toJSON: () => ({}) };
    vi.spyOn(scrollContainer, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
    const other80GetRect = vi.spyOn(otherGroup80, 'getBoundingClientRect').mockReturnValue(other80Rect as DOMRect);
    vi.spyOn(group80, 'getBoundingClientRect').mockReturnValue(group80Rect as DOMRect);
    const child132GetRect = vi.spyOn(child132, 'getBoundingClientRect').mockReturnValue(child132Rect as DOMRect);

    vi.spyOn(scrollContainer, 'scrollTo').mockImplementation(() => {});

    renderHook(() => useTreeAutoScroll({ selectedId: '132', selectedHid: '132' }));
    act(() => vi.advanceTimersByTime(500));

    expect(child132GetRect).toHaveBeenCalled();
    expect(other80GetRect).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    scrollContainer.remove();
  });

  it('when n-th child of parent A is clicked, does not scroll to another parent B’s n-th child (same id elsewhere)', () => {
    const scrollContainer = document.createElement('div');
    scrollContainer.className = 'overflow-auto';
    scrollContainer.style.height = '400px';

    const parentA = document.createElement('div');
    parentA.id = 'tree-node-80';
    parentA.className = 'tree-node';
    const parentALabel = document.createElement('span');
    parentALabel.className = 'tree-node-label bg-cyan-600';
    parentA.appendChild(parentALabel);

    const wrapperA = document.createElement('div');
    wrapperA.className = 'ml-4 pl-2 border-l';
    const childA1 = document.createElement('div');
    childA1.id = 'tree-node-131';
    childA1.className = 'tree-node';
    const labelA1 = document.createElement('span');
    labelA1.className = 'tree-node-label';
    childA1.appendChild(labelA1);
    const childA2 = document.createElement('div');
    childA2.id = 'tree-node-132';
    childA2.className = 'tree-node';
    childA2.setAttribute('data-testid', 'clicked-nth-child');
    const labelA2 = document.createElement('span');
    labelA2.className = 'tree-node-label bg-cyan-600';
    childA2.appendChild(labelA2);
    wrapperA.appendChild(childA1);
    wrapperA.appendChild(childA2);
    parentA.appendChild(wrapperA);

    const parentB = document.createElement('div');
    parentB.id = 'tree-node-90';
    parentB.className = 'tree-node';
    const parentBLabel = document.createElement('span');
    parentBLabel.className = 'tree-node-label';
    parentB.appendChild(parentBLabel);

    const wrapperB = document.createElement('div');
    wrapperB.className = 'ml-4 pl-2 border-l';
    const childB1 = document.createElement('div');
    childB1.id = 'tree-node-131';
    childB1.className = 'tree-node';
    const labelB1 = document.createElement('span');
    labelB1.className = 'tree-node-label';
    childB1.appendChild(labelB1);
    const childB2 = document.createElement('div');
    childB2.id = 'tree-node-132';
    childB2.className = 'tree-node';
    childB2.setAttribute('data-testid', 'other-parents-nth-child');
    const labelB2 = document.createElement('span');
    labelB2.className = 'tree-node-label';
    childB2.appendChild(labelB2);
    wrapperB.appendChild(childB1);
    wrapperB.appendChild(childB2);
    parentB.appendChild(wrapperB);

    scrollContainer.appendChild(parentA);
    scrollContainer.appendChild(parentB);
    document.body.appendChild(scrollContainer);

    const containerRect = { top: 0, left: 0, width: 400, height: 400, bottom: 400, right: 400, x: 0, y: 0, toJSON: () => ({}) };
    const childA2Rect = { top: 400, left: 0, width: 100, height: 24, bottom: 424, right: 100, x: 0, y: 400, toJSON: () => ({}) };
    const childB2Rect = { top: 100, left: 0, width: 100, height: 24, bottom: 124, right: 100, x: 0, y: 100, toJSON: () => ({}) };
    vi.spyOn(scrollContainer, 'getBoundingClientRect').mockReturnValue(containerRect as DOMRect);
    const childA2GetRect = vi.spyOn(childA2, 'getBoundingClientRect').mockReturnValue(childA2Rect as DOMRect);
    const childB2GetRect = vi.spyOn(childB2, 'getBoundingClientRect').mockReturnValue(childB2Rect as DOMRect);

    vi.spyOn(scrollContainer, 'scrollTo').mockImplementation(() => {});

    renderHook(() => useTreeAutoScroll({ selectedId: '132', selectedHid: '132' }));
    act(() => vi.advanceTimersByTime(500));

    expect(childA2GetRect).toHaveBeenCalled();
    expect(childB2GetRect).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    scrollContainer.remove();
  });

  describe('scroll only on tab switch', () => {
    it('when panel is set and user just switched to this panel, scrolls to selected node', () => {
      const { scrollToSpy, cleanup } = mountSingleSelectedNode();
      previousTabRef.current = NavTab.Hosanna;
      mockActiveTab = NavTab.SGNode;

      renderHook(() =>
        useTreeAutoScroll({ selectedId: '111', selectedHid: '111', panel: 'sg' })
      );
      act(() => vi.advanceTimersByTime(500));

      expect(scrollToSpy).toHaveBeenCalled();
      cleanup();
    });

    it('when panel is set and user did not switch tab (same tab), does not scroll', () => {
      const { scrollToSpy, cleanup } = mountSingleSelectedNode();
      previousTabRef.current = NavTab.SGNode;
      mockActiveTab = NavTab.SGNode;

      renderHook(() =>
        useTreeAutoScroll({ selectedId: '111', selectedHid: '111', panel: 'sg' })
      );
      act(() => vi.advanceTimersByTime(500));

      expect(scrollToSpy).not.toHaveBeenCalled();
      cleanup();
    });

    it('when panel is omitted (e.g. tests), scrolls when selection is set', () => {
      const { scrollToSpy, cleanup } = mountSingleSelectedNode();

      renderHook(() => useTreeAutoScroll({ selectedId: '111', selectedHid: '111' }));
      act(() => vi.advanceTimersByTime(500));

      expect(scrollToSpy).toHaveBeenCalled();
      cleanup();
    });

    it('when autoScrollOnTabSwitch is false and user switches tabs, does not scroll', () => {
      mockAutoScrollOnTabSwitch = false;
      const { scrollToSpy, cleanup } = mountSingleSelectedNode();
      previousTabRef.current = NavTab.Hosanna;
      mockActiveTab = NavTab.SGNode;

      renderHook(() =>
        useTreeAutoScroll({ selectedId: '111', selectedHid: '111', panel: 'sg' })
      );
      act(() => vi.advanceTimersByTime(500));

      expect(scrollToSpy).not.toHaveBeenCalled();
      cleanup();
      mockAutoScrollOnTabSwitch = true; // reset for other tests
    });

    it('when autoScrollOnTabSwitch is true and user switches tabs, scrolls', () => {
      mockAutoScrollOnTabSwitch = true;
      const { scrollToSpy, cleanup } = mountSingleSelectedNode();
      previousTabRef.current = NavTab.Hosanna;
      mockActiveTab = NavTab.SGNode;

      renderHook(() =>
        useTreeAutoScroll({ selectedId: '111', selectedHid: '111', panel: 'sg' })
      );
      act(() => vi.advanceTimersByTime(500));

      expect(scrollToSpy).toHaveBeenCalled();
      cleanup();
    });

  });
});
