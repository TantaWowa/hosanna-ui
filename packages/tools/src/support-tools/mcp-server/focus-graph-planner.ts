/**
 * BFS key-path planner on a focus graph returned by GetFocusGraph.
 *
 * Given a focus graph and a target node (by _hid, id, or text match),
 * computes a shortest directional key sequence (Up/Down/Left/Right/Select/Back)
 * by simulating how the Hosanna focus engine resolves each direction from every node.
 *
 * The planner mirrors BaseView.findNextFocusableView / findNextFocusableUsingFocusMap:
 *   - HGroup: Left/Right among direct children, Up/Down exits
 *   - VGroup: Up/Down among direct children, Left/Right exits
 *   - GridGroup: row-major navigation (columns-aware)
 *   - nextFocusMap overrides take priority (except GridGroup which handles internally)
 *   - When a direction has no resolution, the planner tries the parent (bubble-up)
 */
import type { FocusGraphNode, FocusGraphResponse } from './types.js';

export interface PlanResult {
  found: boolean;
  targetHid?: string;
  targetId?: string;
  targetText?: string;
  keys: string[];
  visitedCount: number;
  error?: string;
}

interface BFSState {
  nodeHid: string;
  keys: string[];
}

type Direction = 'Left' | 'Right' | 'Up' | 'Down';
const ALL_DIRECTIONS: Direction[] = ['Left', 'Right', 'Up', 'Down'];

/**
 * Build an adjacency map: for each focusable node, what node does each direction reach?
 * This mirrors the Hosanna focus resolution algorithm.
 */
function buildDirectionalEdges(
  graph: FocusGraphResponse
): Map<string, Map<Direction, string>> {
  const nodeMap = new Map<string, FocusGraphNode>();
  for (const n of graph.nodes) {
    nodeMap.set(n._hid, n);
  }

  const edges = new Map<string, Map<Direction, string>>();

  for (const node of graph.nodes) {
    if (!node.canReceiveFocus || !node.visible) continue;
    if (node.focusableChildHids.length > 0) continue;

    const dirMap = new Map<Direction, string>();

    for (const dir of ALL_DIRECTIONS) {
      const target = resolveDirection(node, dir, nodeMap);
      if (target && target !== node._hid) {
        dirMap.set(dir, target);
      }
    }

    edges.set(node._hid, dirMap);
  }

  return edges;
}

/**
 * Resolve which node focus moves to from `node` in `direction`.
 * Walks up the parent chain (bubble-up) until a resolution is found,
 * matching Hosanna's findNextFocusableViewByDirection.
 */
function resolveDirection(
  startNode: FocusGraphNode,
  direction: Direction,
  nodeMap: Map<string, FocusGraphNode>
): string | undefined {
  let current: FocusGraphNode | undefined = startNode;

  while (current) {
    const parent: FocusGraphNode | undefined = current.parentHid ? nodeMap.get(current.parentHid) : undefined;
    if (!parent) break;

    const resolved = resolveDirectionInParent(current, parent, direction, nodeMap);
    if (resolved) {
      return drillDownToLeaf(resolved, nodeMap);
    }

    current = parent;
  }

  return undefined;
}

/**
 * Resolve a direction within a parent container (HGroup, VGroup, GridGroup, etc.).
 * Returns a node _hid or undefined if the direction exits this parent.
 */
function resolveDirectionInParent(
  child: FocusGraphNode,
  parent: FocusGraphNode,
  direction: Direction,
  nodeMap: Map<string, FocusGraphNode>
): string | undefined {
  if (parent.nextFocusMap && parent.layoutType !== 'gridgroup') {
    const mapTarget = parent.nextFocusMap[direction] ?? parent.nextFocusMap['default'];
    if (mapTarget) {
      if (mapTarget === 'None' || mapTarget === 'Maintain') return undefined;
      if (mapTarget === 'Exit') return undefined;
      const resolved = findNodeByIdUnderParent(mapTarget, parent, nodeMap);
      if (resolved) return resolved;
    }
  }

  const siblings = parent.focusableChildHids
    .map(hid => nodeMap.get(hid))
    .filter((n): n is FocusGraphNode => n !== undefined && n.visible && n.canReceiveFocus);

  const childIndex = siblings.findIndex(s => s._hid === child._hid);
  if (childIndex === -1) return undefined;

  switch (parent.layoutType) {
    case 'hgroup':
      return resolveLinear(siblings, childIndex, direction, 'horizontal');
    case 'vgroup':
      return resolveLinear(siblings, childIndex, direction, 'vertical');
    case 'gridgroup':
      return resolveGrid(siblings, childIndex, direction, parent.gridColumns ?? 3);
    default:
      return resolveLinear(siblings, childIndex, direction, 'vertical');
  }
}

function resolveLinear(
  siblings: FocusGraphNode[],
  currentIndex: number,
  direction: Direction,
  axis: 'horizontal' | 'vertical'
): string | undefined {
  const forward = axis === 'horizontal' ? 'Right' : 'Down';
  const backward = axis === 'horizontal' ? 'Left' : 'Up';

  if (direction === forward) {
    const next = currentIndex + 1;
    if (next < siblings.length) return siblings[next]._hid;
    return undefined;
  }
  if (direction === backward) {
    const prev = currentIndex - 1;
    if (prev >= 0) return siblings[prev]._hid;
    return undefined;
  }

  return undefined;
}

function resolveGrid(
  siblings: FocusGraphNode[],
  currentIndex: number,
  direction: Direction,
  columns: number
): string | undefined {
  const row = Math.floor(currentIndex / columns);
  const col = currentIndex % columns;

  let targetIndex = -1;
  switch (direction) {
    case 'Right':
      targetIndex = currentIndex + 1;
      if (Math.floor(targetIndex / columns) !== row) return undefined;
      break;
    case 'Left':
      targetIndex = currentIndex - 1;
      if (targetIndex < 0 || Math.floor(targetIndex / columns) !== row) return undefined;
      break;
    case 'Down':
      targetIndex = currentIndex + columns;
      break;
    case 'Up':
      targetIndex = currentIndex - columns;
      break;
  }

  if (targetIndex >= 0 && targetIndex < siblings.length) {
    return siblings[targetIndex]._hid;
  }

  if (direction === 'Down' && col > 0) {
    const lastRow = Math.floor((siblings.length - 1) / columns);
    if (row < lastRow) {
      const candidate = (row + 1) * columns;
      if (candidate < siblings.length) return siblings[candidate]._hid;
    }
  }

  return undefined;
}

function findNodeByIdUnderParent(
  targetId: string,
  parent: FocusGraphNode,
  nodeMap: Map<string, FocusGraphNode>
): string | undefined {
  for (const childHid of parent.focusableChildHids) {
    const child = nodeMap.get(childHid);
    if (child && child.id === targetId && child.visible && child.canReceiveFocus) {
      return child._hid;
    }
  }

  for (const node of nodeMap.values()) {
    if (node.id === targetId && node.visible && node.canReceiveFocus) {
      return node._hid;
    }
  }

  return undefined;
}

/**
 * Drill down from a composite node to its leaf (initial focus) descendant.
 */
function drillDownToLeaf(
  hid: string,
  nodeMap: Map<string, FocusGraphNode>
): string {
  let current = nodeMap.get(hid);
  if (!current) return hid;

  while (current.focusableChildHids.length > 0) {
    const initialChild = current.focusableChildHids.find(h => {
      const c = nodeMap.get(h);
      return c?.isInitialFocus && c.visible && c.canReceiveFocus;
    });

    const nextHid = initialChild ?? current.focusableChildHids.find(h => {
      const c = nodeMap.get(h);
      return c?.visible && c?.canReceiveFocus;
    });

    if (!nextHid) break;
    const next = nodeMap.get(nextHid);
    if (!next) break;
    current = next;
  }

  return current._hid;
}

export interface FindTargetOptions {
  targetHid?: string;
  targetId?: string;
  targetText?: string;
}

function matchesTarget(node: FocusGraphNode, opts: FindTargetOptions): boolean {
  if (opts.targetHid && node._hid === opts.targetHid) return true;
  if (opts.targetId && node.id === opts.targetId) return true;
  if (opts.targetText && node.text) {
    return node.text.toLowerCase().includes(opts.targetText.toLowerCase());
  }
  return false;
}

/**
 * BFS from currently focused node to a target, using the directional edge map.
 * Returns the shortest key sequence.
 */
export function planKeyPath(
  graph: FocusGraphResponse,
  target: FindTargetOptions,
  maxSteps = 30
): PlanResult {
  if (!graph.focusedHid) {
    return { found: false, keys: [], visitedCount: 0, error: 'No focused node in graph' };
  }

  const edges = buildDirectionalEdges(graph);
  const nodeMap = new Map<string, FocusGraphNode>();
  for (const n of graph.nodes) {
    nodeMap.set(n._hid, n);
  }

  const startNode = nodeMap.get(graph.focusedHid);
  if (!startNode) {
    return { found: false, keys: [], visitedCount: 0, error: `Focused node ${graph.focusedHid} not in graph` };
  }

  if (matchesTarget(startNode, target)) {
    return {
      found: true,
      targetHid: startNode._hid,
      targetId: startNode.id,
      targetText: startNode.text,
      keys: [],
      visitedCount: 1,
    };
  }

  const targetNodes = graph.nodes.filter(n => matchesTarget(n, target));
  if (targetNodes.length === 0) {
    return { found: false, keys: [], visitedCount: 0, error: 'Target not found in focus graph' };
  }

  const targetHids = new Set(targetNodes.map(n => n._hid));

  const queue: BFSState[] = [{ nodeHid: graph.focusedHid, keys: [] }];
  const visited = new Set<string>([graph.focusedHid]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.keys.length >= maxSteps) continue;

    const dirMap = edges.get(current.nodeHid);
    if (!dirMap) continue;

    for (const dir of ALL_DIRECTIONS) {
      const nextHid = dirMap.get(dir);
      if (!nextHid || visited.has(nextHid)) continue;

      const nextKeys = [...current.keys, dir];

      if (targetHids.has(nextHid)) {
        const targetNode = nodeMap.get(nextHid)!;
        return {
          found: true,
          targetHid: nextHid,
          targetId: targetNode.id,
          targetText: targetNode.text,
          keys: nextKeys,
          visitedCount: visited.size + 1,
        };
      }

      visited.add(nextHid);
      queue.push({ nodeHid: nextHid, keys: nextKeys });
    }
  }

  return {
    found: false,
    keys: [],
    visitedCount: visited.size,
    error: `No path found from focused node to target (explored ${visited.size} nodes, max ${maxSteps} steps)`,
  };
}

/**
 * Convenience: find all nodes matching a query, return their details.
 */
export function findNodesInGraph(
  graph: FocusGraphResponse,
  query: string,
  maxResults = 20
): FocusGraphNode[] {
  const lower = query.toLowerCase();
  const results: FocusGraphNode[] = [];

  for (const node of graph.nodes) {
    if (results.length >= maxResults) break;
    if (
      (node.text && node.text.toLowerCase().includes(lower)) ||
      (node.id && node.id.toLowerCase().includes(lower)) ||
      (node.type && node.type.toLowerCase().includes(lower))
    ) {
      results.push(node);
    }
  }

  return results;
}
