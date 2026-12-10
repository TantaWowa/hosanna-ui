/**
 * Walks the mounted Hosanna view tree to build a serializable focus graph.
 * Each node carries enough layout + navigation metadata for an external BFS planner
 * to compute directional key sequences without hardcoding screen-specific rules.
 */
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import { getSafeChildViews } from './remote-debug-grid-introspection';

export type FocusGraphLayoutType = 'hgroup' | 'vgroup' | 'gridgroup' | 'scrollview' | 'generic';

export interface IFocusGraphNode {
  _hid: string;
  id: string;
  type: string;
  canReceiveFocus: boolean;
  visible: boolean;
  text?: string;
  translation: [number, number];
  width: number;
  height: number;
  parentHid?: string;
  focusableChildHids: string[];
  layoutType: FocusGraphLayoutType;
  gridColumns?: number;
  nextFocusMap?: Record<string, string>;
  isInitialFocus?: boolean;
  isFocused?: boolean;
}

export interface IFocusGraphResponse {
  nodes: IFocusGraphNode[];
  focusedHid?: string;
  rootHid?: string;
  timestamp: number;
}

const CACHE_KEY_TO_LAYOUT: Record<string, FocusGraphLayoutType> = {
  HGroupView: 'hgroup',
  VGroupView: 'vgroup',
  GridGroupView: 'gridgroup',
  ScrollView: 'scrollview',
};

function resolveLayoutType(cacheKey: string): FocusGraphLayoutType {
  return CACHE_KEY_TO_LAYOUT[cacheKey] ?? 'generic';
}

function getHid(v: BaseView<ViewState>): string {
  return (v as unknown as { _hid?: string })._hid ?? v.id ?? '';
}

function getStateText(v: BaseView<ViewState>): string | undefined {
  const st = (v as unknown as { state?: { text?: string } }).state;
  return typeof st?.text === 'string' && st.text.length > 0 ? st.text.trim() : undefined;
}

function getGridColumns(v: BaseView<ViewState>): number | undefined {
  const st = (v as unknown as { state?: { columns?: number | number[] } }).state;
  if (!st?.columns) return undefined;
  if (typeof st.columns === 'number') return st.columns;
  if (Array.isArray(st.columns) && st.columns.length > 0 && typeof st.columns[0] === 'number') {
    return st.columns[0];
  }
  return undefined;
}

function resolveNextFocusMap(v: BaseView<ViewState>): Record<string, string> | undefined {
  try {
    const st = (v as unknown as { state?: { nextFocusMap?: Record<number | string, string> } }).state;
    if (!st?.nextFocusMap) return undefined;
    const map: Record<string, string> = {};
    const dirNames: Record<string, string> = { '0': 'Left', '1': 'Right', '2': 'Up', '3': 'Down' };
    for (const [k, target] of Object.entries(st.nextFocusMap)) {
      if (typeof target === 'string' && target.length > 0) {
        map[dirNames[k] ?? k] = target;
      }
    }
    return Object.keys(map).length > 0 ? map : undefined;
  } catch {
    return undefined;
  }
}

function walkFocusGraphNode(
  v: BaseView<ViewState>,
  parentHid: string | undefined,
  depth: number,
  maxDepth: number,
  focusedHid: string | undefined,
  nodes: IFocusGraphNode[]
): void {
  if (depth > maxDepth) return;
  if (!v.visible && depth > 2) return;

  const hid = getHid(v);
  const cacheKey = (v as unknown as { _cacheKey?: string })._cacheKey ?? '';
  const layoutType = resolveLayoutType(cacheKey);

  const focusableChildHids: string[] = [];
  const children = getSafeChildViews(v);
  for (const child of children) {
    if (child.canReceiveFocus && child.visible) {
      focusableChildHids.push(getHid(child));
    }
  }

  const translation = Array.isArray(v.translation) && v.translation.length >= 2
    ? [v.translation[0] ?? 0, v.translation[1] ?? 0] as [number, number]
    : [0, 0] as [number, number];

  const node: IFocusGraphNode = {
    _hid: hid,
    id: v.id ?? '',
    // Avoid `constructor.name` on Roku — not reliable in transpiled BS and can throw.
    type: cacheKey || 'unknown',
    canReceiveFocus: !!v.canReceiveFocus,
    visible: !!v.visible,
    text: getStateText(v),
    translation,
    width: v.calculatedWidth ?? 0,
    height: v.calculatedHeight ?? 0,
    parentHid,
    focusableChildHids,
    layoutType,
    gridColumns: layoutType === 'gridgroup' ? getGridColumns(v) : undefined,
    nextFocusMap: resolveNextFocusMap(v),
    isFocused: hid === focusedHid,
  };

  const initialFocusId = (v as unknown as { initialFocusId?: string }).initialFocusId;
  if (initialFocusId) {
    for (const child of children) {
      if (child.id === initialFocusId) {
        const childNode = nodes.find(n => n.id === initialFocusId);
        if (childNode) childNode.isInitialFocus = true;
        break;
      }
    }
  }

  nodes.push(node);

  for (const child of children) {
    walkFocusGraphNode(child, hid, depth + 1, maxDepth, focusedHid, nodes);
  }
}

/**
 * Walk the mounted view tree from `root` and collect all nodes relevant to focus navigation.
 * Skips deeply nested invisible branches for performance.
 */
export function buildFocusGraph(
  root: BaseView<ViewState>,
  focusedView?: BaseView<ViewState> | null,
  maxDepth = 40
): IFocusGraphResponse {
  const nodes: IFocusGraphNode[] = [];
  const focusedHid = focusedView ? getHid(focusedView) : undefined;

  walkFocusGraphNode(root, undefined, 0, maxDepth, focusedHid, nodes);

  return {
    nodes,
    focusedHid,
    rootHid: getHid(root),
    timestamp: HsDate.now(),
  };
}
