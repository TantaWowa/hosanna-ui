/**
 * Plain JSON-safe shapes for instance pool remote debug / extension UI.
 * Kept separate from IReusable to avoid coupling pool bookkeeping to view types.
 */
export interface IPoolInstanceDebugInfo {
  key: string;
  id?: string;
  _hid?: string;
  className: string;
  viewPhase?: string;
  hasParent?: boolean;
  hasViewOwner?: boolean;
  hasRenderer?: boolean;
  rendererParentId?: string;
  parentHid?: string;
  /** Parent view class (`constructor.name` / `__viewClassName`), when available. */
  parentClassName?: string;
  /** Parent view `id` (may differ from `parentHid`). */
  parentViewId?: string;
  isDangling?: boolean;
  danglingReason?: string;
  /** True when the pooled object is a `ViewStruct` (not a mounted `BaseView`) — not resolvable via `GetHsViewByHid`. */
  isViewStruct?: boolean;
}

/** ViewPhase enum numeric values (renderer-api) — avoid importing renderer-api from InstancePool on all targets. */
export const VIEW_PHASE_MOUNTED = 2;
export const VIEW_PHASE_UNMOUNTED = 3;

/** Node pool holder id (see NodePool constructor). */
export const NODE_POOL_HOLDER_ID = '__hosannaNodePool';

export interface INodePoolDebugInfo {
  key: string;
  /** SceneGraph `id` when set; may duplicate across nodes — not always the debugger tree key. */
  id: string;
  /**
   * Stable debugger id (`VirtualSGNode._hid`) — matches SG tree `ShortTreeNodeType._hid` for selection/scroll.
   */
  _hid?: string;
  subtype: string;
  parentId?: string;
  /** SG `subtype()` of the parent node (e.g. Group), when available. */
  parentSubtype?: string;
  /** True while node is still under the pool holder (common until the view reparents). */
  parentIsHolder?: boolean;
  visible?: boolean;
  translation?: number[];
  isDangling?: boolean;
  danglingReason?: string;
}
