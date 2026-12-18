/* eslint-disable @hosanna-eslint/no-infinity-usage */

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { JsonData } from '../../async/AsyncApi';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import type { IBaseViewPrivate } from '../../views/lib/view-api';
import {
  serializeFragmentHosannaViewTree,
  serializeFragmentSGTree,
  serializeFragmentView,
  serializeFragmentForDebug,
  computeDataMapValues,
} from './remote-debug-fragment';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import type { IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import {
  safe_set_path,
  safe_get_path_not_nested,
  getSGBounds,
  setCvSearchContext,
  isSGNode,
  getDebuggerHid,
  isDebuggerHitTestExcludedViewOrNode,
} from './remote-debug-utils';
import type { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CustomViewRow } from '@hs-src/hosanna-list/CustomViewRow';
import { BaseCollectionViewRow } from '@hs-src/hosanna-list/BaseCollectionViewRow';
import { BaseCollectionViewLayout } from '@hs-src/hosanna-list/BaseCollectionViewLayout';
import { safeParseInt } from '@hs-src/hosanna-ui/views/lib/utils';

/** Max rows to serialize for GetCollectionView on Roku. */
const MAX_CV_ROWS_DEVICE = 20;
/** Max rows to serialize for GetCollectionView on web. */
const MAX_CV_ROWS_WEB = 200;
/** Max cells per row on device to avoid blocking. */
const MAX_CELLS_PER_ROW_DEVICE = 12;
/** Max cells per row on web. */
const MAX_CELLS_PER_ROW_WEB = 100;

// ===============================
// findElementInCollectionView & helpers
// ===============================

/** Source for dimension fallback when bounds have zero width/height. Used by both BaseView and ISGNGroup paths. */
interface DimensionFallbackSource {
  calculatedWidth?: number;
  calculatedHeight?: number;
  width?: number;
  height?: number;
  boundView?: { calculatedWidth?: number; calculatedHeight?: number };
}

function getDimensionFallback(v: DimensionFallbackSource): { width: number; height: number } {
  const w =
    (v.calculatedWidth != undefined ? v.calculatedWidth : undefined) ||
    (v.width != undefined ? v.width : undefined) ||
    (v.boundView != undefined && v.boundView?.calculatedWidth != undefined ? v.boundView?.calculatedWidth : undefined) ||
    1;
  const h =
    (v.calculatedHeight != undefined ? v.calculatedHeight : undefined) ||
    (v.height != undefined ? v.height : undefined) ||
    (v.boundView != undefined && v.boundView?.calculatedHeight != undefined ? v.boundView?.calculatedHeight : undefined) ||
    1;
  return { width: Number(w) || 1, height: Number(h) || 1 };
}

interface FindElementInCvContext {
  visited: Set<unknown>;
  x: number;
  y: number;
  canReceiveFocus: boolean;
  smallestAreaHit: { view: unknown; area: number; bounds?: I2DRectangle | undefined };
  nearestByCenter: { view: unknown; dist: number; bounds: I2DRectangle | undefined; area: number };
}

/**
 * Records a candidate hit in the context. Shared by both SG and view paths.
 */
function recordHit(
  view: BaseView<ViewState> | ISGNGroup,
  normalizedBounds: I2DRectangle,
  ctx: FindElementInCvContext
): void {
  if (ctx.canReceiveFocus && (!(view instanceof BaseView) || !view.canReceiveFocus)) {
    return;
  }

  const area = normalizedBounds.width * normalizedBounds.height;
  if (
    ctx.x >= normalizedBounds.x &&
    ctx.x <= normalizedBounds.x + normalizedBounds.width &&
    ctx.y >= normalizedBounds.y &&
    ctx.y <= normalizedBounds.y + normalizedBounds.height
  ) {
    if (area < ctx.smallestAreaHit.area) {
      ctx.smallestAreaHit.area = area;
      ctx.smallestAreaHit.view = view;
      ctx.smallestAreaHit.bounds = normalizedBounds;
    }
  } else {
    const cx = normalizedBounds.x + normalizedBounds.width / 2;
    const cy = normalizedBounds.y + normalizedBounds.height / 2;
    const centerDistance = Math.hypot(cx - ctx.x, cy - ctx.y);
    const currentBestNearestArea = ctx.nearestByCenter.bounds != undefined
      ? ctx.nearestByCenter.bounds.width * ctx.nearestByCenter.bounds.height
      : ctx.nearestByCenter.area;
    if (
      centerDistance < ctx.nearestByCenter.dist ||
      (Math.abs(centerDistance - ctx.nearestByCenter.dist) < 1e-3 && area < currentBestNearestArea)
    ) {
      ctx.nearestByCenter.view = view;
      ctx.nearestByCenter.dist = centerDistance;
      ctx.nearestByCenter.bounds = normalizedBounds;
      ctx.nearestByCenter.area = area;
    }
  }
}

/**
 * Processes a SceneGraph node (ISGNGroup). Uses isSGNode for type discrimination - never duck-type on SG nodes.
 */
function considerSGNodeForFindElement(node: ISGNGroup, ctx: FindElementInCvContext): void {
  let bounds: I2DRectangle;
  try {
    bounds = getSGBounds(node);
  } catch {
    return;
  }
  const fallback = getDimensionFallback(node as DimensionFallbackSource);
  const normalizedBounds: I2DRectangle = {
    x: bounds.x ?? 0,
    y: bounds.y ?? 0,
    width: bounds.width || fallback.width,
    height: bounds.height || fallback.height,
  };
  if (normalizedBounds.width === 0) normalizedBounds.width = 1;
  if (normalizedBounds.height === 0) normalizedBounds.height = 1;

  recordHit(node, normalizedBounds, ctx);

  try {
    const sgChildren = node.getChildren(-1, 0);
    if (Array.isArray(sgChildren) && sgChildren.length > 0) {
      for (let k = 0; k < sgChildren.length; k++) {
        const child = sgChildren[k];
        if (child != undefined && isSGNode(child)) {
          considerViewForFindElement(child as ISGNGroup, ctx);
        }
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Processes a Hosanna BaseView. Uses getBoundsInApp and view hierarchy (subViews, children).
 */
function considerBaseViewForFindElement(view: BaseView<ViewState>, ctx: FindElementInCvContext): void {
  let bounds: I2DRectangle | undefined;
  try {
    bounds = view.getBoundsInApp();
  } catch {
    bounds = undefined;
  }
  const normalizedBounds = bounds != undefined
    ? {
      x: bounds.x ?? 0,
      y: bounds.y ?? 0,
      width: (bounds.width != null && bounds.width > 0) ? bounds.width : 1,
      height: (bounds.height != null && bounds.height > 0) ? bounds.height : 1,
    }
    : undefined;

  if (normalizedBounds != undefined) {
    recordHit(view, normalizedBounds, ctx);
  }

  const sv = view.subViews;
  if (sv != undefined && sv.length > 0) {
    for (let i = 0; i < sv.length; i++) {
      considerViewForFindElement(sv[i], ctx);
    }
  }

  const ch = view.children;
  if (ch != undefined && ch.length > 0) {
    for (let j = 0; j < ch.length; j++) {
      considerViewForFindElement(ch[j], ctx);
    }
  }
}

/**
 * Top-level helper for findElementInCollectionView.
 * Input: BaseView or ISGNGroup only. Uses isSGNode for type discrimination - no duck typing.
 * Arrays must be iterated at call site; do not pass arrays.
 */
function considerViewForFindElement(
  view: BaseView<ViewState> | ISGNGroup,
  ctx: FindElementInCvContext
): void {
  if (view == undefined) return;
  if (isDebuggerHitTestExcludedViewOrNode(view)) return;
  if (ctx.visited.has(view)) return;
  ctx.visited.add(view);

  if (isSGNode(view)) {
    considerSGNodeForFindElement(view as ISGNGroup, ctx);
  } else {
    considerBaseViewForFindElement(view as BaseView<ViewState>, ctx);
  }
}

/** Iterates an array and calls considerViewForFindElement for each BaseView or ISGNGroup. */
function considerViewArrayForFindElement(
  arr: unknown[],
  ctx: FindElementInCvContext
): void {
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (item != undefined && (item instanceof BaseView || isSGNode(item))) {
      considerViewForFindElement(item as BaseView<ViewState> | ISGNGroup, ctx);
    }
  }
}

/** Universal function to find elements in CollectionView using screen bounds */
export function findElementInCollectionView(
  x: number,
  y: number,
  cvView: BaseView<ViewState>,
  canReceiveFocus: boolean = false
): BaseView<ViewState> | undefined {
  // console.debug('[remote-debug-cv] findElementInCollectionView', { x, y });
  interface CVRow {
    layout?: { renderedCells?: CVCell[] };
  }
  interface CVCell {
    viewFragment?: { dataMapViewsById?: Record<string, unknown>; view?: unknown };
    container?: unknown;
    children?: unknown;
  }
  const cv = cvView as unknown as { rows?: CVRow[] };

  const smallestAreaHit: { view: unknown; area: number; bounds?: I2DRectangle | undefined } = { view: undefined, area: Infinity };
  const nearestByCenter: { view: unknown; dist: number; bounds: I2DRectangle | undefined; area: number } = {
    view: undefined,
    dist: Infinity,
    bounds: undefined,
    area: Infinity,
  };
  const visited = new Set<unknown>();
  const ctx: FindElementInCvContext = { visited, x, y, canReceiveFocus, smallestAreaHit, nearestByCenter };

  considerViewForFindElement(cvView, ctx);
  const container = (cvView as { container?: ISGNGroup }).container;
  if (container != undefined && isSGNode(container)) {
    considerViewForFindElement(container, ctx);
  }
  const cvChildren = (cvView as { children?: unknown[] }).children;
  if (Array.isArray(cvChildren) && cvChildren.length > 0) {
    considerViewArrayForFindElement(cvChildren, ctx);
  }

  if (cv.rows != undefined && Array.isArray(cv.rows)) {
    for (let rowIndex = 0; rowIndex < cv.rows.length; rowIndex++) {
      const row = cv.rows[rowIndex];
      const rowLayout = row.layout;
      const renderedCells = rowLayout != undefined ? rowLayout.renderedCells : undefined;

      // Row headers: headerFragment, headerLabel, EPG channelLabelGroup
      if (rowLayout != undefined) {
        const layoutWithHeader = rowLayout as BaseCollectionViewLayout;
        if (layoutWithHeader.headerFragment?.view && isSGNode(layoutWithHeader.headerFragment.view)) {
          considerViewForFindElement(layoutWithHeader.headerFragment.view as ISGNGroup, ctx);
        }
        if (layoutWithHeader.headerLabel && isSGNode(layoutWithHeader.headerLabel)) {
          considerViewForFindElement(layoutWithHeader.headerLabel as unknown as ISGNGroup, ctx);
        }
        const epgLayout = rowLayout as unknown as { channelLabelGroup?: ISGNGroup };
        if (epgLayout.channelLabelGroup && isSGNode(epgLayout.channelLabelGroup)) {
          considerViewForFindElement(epgLayout.channelLabelGroup, ctx);
        }
      }

      if (renderedCells != undefined && renderedCells.length > 0) {
        for (let cellIndex = 0; cellIndex < renderedCells.length; cellIndex++) {
          const cell = renderedCells[cellIndex];
          const fragment = cell != undefined ? cell.viewFragment : undefined;

          if (cell != undefined && cell.container != undefined && isSGNode(cell.container)) {
            considerViewForFindElement(cell.container as ISGNGroup, ctx);
          }
          if (cell != undefined && Array.isArray(cell.children) && cell.children.length > 0) {
            considerViewArrayForFindElement(cell.children, ctx);
          }

          if (fragment != undefined && fragment.dataMapViewsById != undefined) {
            const dataMap = fragment.dataMapViewsById;
            const viewKeys = Object.keys(dataMap);
            for (const viewKey of viewKeys) {
              const view = dataMap[viewKey];
              if (view != undefined) {
                considerViewForFindElement(view as BaseView<ViewState> | ISGNGroup, ctx);
              }
            }
          }

          if (fragment != undefined && fragment.view != undefined && isSGNode(fragment.view)) {
            considerViewForFindElement(fragment.view as ISGNGroup, ctx);
          }
        }
      }
    }
  }

  // EPG time header row: not in rows[], consider separately
  const epgCvHit = cvView as unknown as { timeHeaderRow?: { layout?: { renderedCells?: unknown[] } } };
  if (epgCvHit.timeHeaderRow?.layout?.renderedCells) {
    const timeRowCells = epgCvHit.timeHeaderRow.layout.renderedCells;
    for (const cell of timeRowCells) {
      const c = cell as CVCell;
      if (c?.container && isSGNode(c.container)) {
        considerViewForFindElement(c.container as ISGNGroup, ctx);
      }
      if (c?.viewFragment?.view && isSGNode(c.viewFragment.view)) {
        considerViewForFindElement(c.viewFragment.view as ISGNGroup, ctx);
      }
      if (c?.viewFragment?.dataMapViewsById) {
        for (const viewKey of Object.keys(c.viewFragment.dataMapViewsById)) {
          const view = c.viewFragment.dataMapViewsById[viewKey];
          if (view != undefined) {
            considerViewForFindElement(view as BaseView<ViewState> | ISGNGroup, ctx);
          }
        }
      }
    }
  }

  const hit = smallestAreaHit.view;
  const nearest = nearestByCenter.view;
  if (hit != undefined) return hit as BaseView<ViewState>;
  if (nearest != undefined) return nearest as BaseView<ViewState>;
  return (!canReceiveFocus || cvView.canReceiveFocus) ? cvView : undefined;
}

// ===============================
// findViewByHidInCollectionView & helpers
// ===============================

/** Find an SG node by id or _hid within a root SG node (e.g. fragment root). Prefer _hid for fragment nodes. */
function findSGNodeByIdInTree(rootNode: unknown, id: string, depth: number = 0): unknown {
  if (depth > 10 || !rootNode) return undefined;
  try {
    const rn = rootNode as { id?: string; _hid?: string; getChildCount?: () => number; getChildren?: (a: number, b: number) => unknown[] };
    if (getDebuggerHid(rn) === id || rn.id === id) return rootNode;
    const getCount = rn.getChildCount;
    const count = getCount != undefined ? getCount() : 0;
    if (count > 0) {
      const getCh = rn.getChildren;
      const children = getCh != undefined ? (getCh as (a: number, b: number) => unknown[])(-1, 0) : undefined;
      if (children) {
        for (let i = 0; i < (children as unknown[]).length; i++) {
          const child = (children as unknown[])[i];
          const found = findSGNodeByIdInTree(child, id, depth + 1);
          if (found) return found;
        }
      }
    }
  } catch {
    // ignore
  }
  return undefined;
}

/**
 * Recursively searches for a Hosanna view by HID within a single fragment view and its children.
 */
function findViewByHidInFragment(_hid: string, rootView: BaseView<ViewState>): BaseView<ViewState> | undefined {
  const stack: BaseView<ViewState>[] = [rootView];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (getDebuggerHid(currentView) === _hid) {
      return currentView;
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }

    const subViews = (currentView.subViews as BaseView<ViewState>[]) ?? [];
    for (let i = subViews.length - 1; i >= 0; i--) {
      stack.push(subViews[i]);
    }
  }

  return undefined;
}

/** Result of findViewByHidInCollectionView - may be a view, row, cell, or SG node. */
export type FindViewByHidResult =
  | BaseView<ViewState>
  | IBaseCollectionViewRow
  | BaseCell
  | ISGNNode
  | undefined;

/**
 * Finds a view/row/cell/SG node by its unique HID within the CollectionView structure.
 */
const FRAG_PREFIX = 'frag_';

export function findViewByHidInCollectionView(
  _hid: string,
  rootView: BaseView<ViewState>,
  fragmentId?: string
): FindViewByHidResult {
  const collectionViews = findCollectionViewsIterative(rootView);

  // Extension CV tree uses fragment node id "frag_<cellHid>"; resolve to the cell's fragment view
  if (_hid.startsWith(FRAG_PREFIX)) {
    const cellHid = _hid.slice(FRAG_PREFIX.length);
    if (cellHid && cellHid !== 'unknown') {
      for (const cvData of collectionViews) {
        const cv = findCollectionViewInstanceById(cvData.id as string, rootView);
        const cvWithRows = cv as CollectionViewView & { rows?: IBaseCollectionViewRow[] };
        if (cv != undefined && cvWithRows.rows != undefined) {
          for (const row of cvWithRows.rows) {
            const getCells = (row as { getLayoutRenderedCells?: () => unknown[] }).getLayoutRenderedCells;
            let renderedCells: unknown[] | undefined;
            try {
              renderedCells =
                typeof getCells === 'function'
                  ? getCells.call(row)
                  : (row as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells;
            } catch {
              renderedCells = (row as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells;
            }
            if (renderedCells && Array.isArray(renderedCells)) {
              for (const cell of renderedCells) {
                const cellBase = cell as BaseCell;
                const cellDynamic = cell as DynamicCell;
                if (getDebuggerHid(cellBase) === cellHid && cellDynamic.viewFragment?.view != undefined) {
                  const fragmentView = cellDynamic.viewFragment.view as unknown as BaseView<ViewState>;
                  setCvSearchContext({ cv, row, cell, fragmentRoot: fragmentView });
                  return fragmentView;
                }
              }
            }
          }
        }
      }
    }
  }

  let targetFragmentIndex: number | undefined;
  let targetCellHid: string | undefined;
  if (fragmentId && /^fragment_(\d+)$/.test(fragmentId)) {
    const n = safeParseInt(fragmentId.replace(/^fragment_/, ''), 10);
    if (n >= 0) targetFragmentIndex = n;
  } else if (fragmentId && fragmentId.startsWith(FRAG_PREFIX)) {
    const cellHid = fragmentId.slice(FRAG_PREFIX.length);
    if (cellHid && cellHid !== 'unknown') targetCellHid = cellHid;
  }

  let currentFragmentIndex = 0;

  for (const cvData of collectionViews) {
    currentFragmentIndex = 0;

    const cv = findCollectionViewInstanceById(cvData.id as string, rootView);
    if (cv != undefined && getDebuggerHid(cv as unknown as IBaseViewPrivate) === _hid) {
      setCvSearchContext({ cv });
      return cv;
    }

    const cvWithRows = cv as CollectionViewView & { rows?: IBaseCollectionViewRow[] };
    if (cv != undefined && cvWithRows.rows != undefined) {
      const rows = cvWithRows.rows;
      for (const row of rows) {
        if (getDebuggerHid(row) === _hid) {
          setCvSearchContext({ cv, row });
          return row;
        }

        // Row header elements: headerFragment, headerLabel, or EPG channelLabelGroup
        const rowLayout = (row as BaseCollectionViewRow<BaseCollectionViewLayout>).layout;
        if (rowLayout) {
          const headerRoots: unknown[] = [];
          if (rowLayout.headerFragment?.view) headerRoots.push(rowLayout.headerFragment.view);
          if (rowLayout.headerLabel) headerRoots.push(rowLayout.headerLabel);
          const epgLayout = rowLayout as unknown as { channelLabelGroup?: ISGNGroup };
          if (epgLayout.channelLabelGroup) headerRoots.push(epgLayout.channelLabelGroup);
          for (const headerRoot of headerRoots) {
            const found = findSGNodeByIdInTree(headerRoot, _hid);
            if (found) {
              setCvSearchContext({ cv, row });
              return found as FindViewByHidResult;
            }
          }
        }

        // CustomViewRow: search in customView and its children (hosanna views)
        const rowWithCustomView = row as CustomViewRow;
        const rowConstructorName = rowWithCustomView.constructor != undefined ? rowWithCustomView.constructor.name : '';
        if (rowConstructorName === 'CustomViewRow' && rowWithCustomView.customView) {
          const customView = rowWithCustomView.customView as BaseView<ViewState>;
          if (getDebuggerHid(customView) === _hid) {
            setCvSearchContext({ cv, row, fragmentRoot: customView });
            return customView;
          }
          const foundInCustomView = findViewByHidInFragment(_hid, customView);
          if (foundInCustomView) {
            setCvSearchContext({ cv, row, fragmentRoot: customView });
            return foundInCustomView;
          }
        }

        const getCellsRow = (row as { getLayoutRenderedCells?: () => unknown[] }).getLayoutRenderedCells;
        let renderedCells: unknown[] | undefined;
        try {
          renderedCells =
            typeof getCellsRow === 'function'
              ? getCellsRow.call(row)
              : (row as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells;
        } catch {
          renderedCells = (row as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells;
        }

        if (renderedCells && Array.isArray(renderedCells)) {
          for (const cell of renderedCells) {
            const cellBase = cell as BaseCell;
            const cellDynamic = cell as DynamicCell;
            if (getDebuggerHid(cellBase) === _hid) {
              setCvSearchContext({ cv, row, cell, fragmentRoot: cellDynamic.viewFragment != undefined ? cellDynamic.viewFragment.view : undefined });
              return cell as FindViewByHidResult;
            }

            if (cellDynamic.viewFragment != undefined && cellDynamic.viewFragment.view != undefined) {
              const fragmentView = cellDynamic.viewFragment.view;

              if (targetCellHid != undefined) {
                const cellHidVal = getDebuggerHid(cellBase);
                if (cellHidVal !== targetCellHid) continue;
              } else if (fragmentId) {
                const fragViewHid = getDebuggerHid(fragmentView);
                const hidMatches = fragViewHid === fragmentId;
                const indexMatches =
                  targetFragmentIndex !== undefined && currentFragmentIndex === targetFragmentIndex;
                const shouldSearchThisFragment = hidMatches || (!fragViewHid && indexMatches);
                if (!shouldSearchThisFragment) {
                  currentFragmentIndex++;
                  continue;
                }
              }

              currentFragmentIndex++;

              const viewMatch = findViewByHidInFragment(
                _hid,
                fragmentView as unknown as BaseView<ViewState>
              );
              if (viewMatch) {
                setCvSearchContext({ cv, row, cell, fragmentRoot: fragmentView });
                return viewMatch;
              }
              const sgMatch = findSGNodeByIdInTree(fragmentView, _hid);
              if (sgMatch) {
                setCvSearchContext({ cv, row, cell, fragmentRoot: fragmentView });
                return sgMatch as ISGNNode;
              }
            }
          }
        }
      }

      // EPG time header row: not in rows[], check separately
      const epgCv = cv as unknown as { timeHeaderRow?: IBaseCollectionViewRow };
      if (epgCv.timeHeaderRow) {
        const timeRow = epgCv.timeHeaderRow;
        if (getDebuggerHid(timeRow) === _hid) {
          setCvSearchContext({ cv, row: timeRow });
          return timeRow;
        }
        const getTimeRowCells = (timeRow as { getLayoutRenderedCells?: () => unknown[] }).getLayoutRenderedCells;
        let timeRowCells: unknown[] | undefined;
        try {
          timeRowCells =
            typeof getTimeRowCells === 'function'
              ? getTimeRowCells.call(timeRow)
              : (timeRow as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells;
        } catch {
          timeRowCells = (timeRow as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells;
        }
        if (timeRowCells && Array.isArray(timeRowCells)) {
          // Per-row fragment index (time header is separate from content rows; do not reuse currentFragmentIndex)
          let timeRowFragmentIndex = 0;
          for (const cell of timeRowCells) {
            const cellBase = cell as BaseCell;
            const cellDynamic = cell as DynamicCell;
            if (getDebuggerHid(cellBase) === _hid) {
              setCvSearchContext({ cv, row: timeRow, cell, fragmentRoot: cellDynamic.viewFragment != undefined ? cellDynamic.viewFragment.view : undefined });
              return cell as FindViewByHidResult;
            }
            if (cellDynamic.viewFragment != undefined && cellDynamic.viewFragment.view != undefined) {
              const fragmentView = cellDynamic.viewFragment.view;

              if (targetCellHid != undefined) {
                const cellHidVal = getDebuggerHid(cellBase);
                if (cellHidVal !== targetCellHid) continue;
              } else if (fragmentId) {
                const fragViewHid = getDebuggerHid(fragmentView);
                const hidMatches = fragViewHid === fragmentId;
                const indexMatches =
                  targetFragmentIndex !== undefined && timeRowFragmentIndex === targetFragmentIndex;
                const shouldSearchThisFragment = hidMatches || (!fragViewHid && indexMatches);
                if (!shouldSearchThisFragment) {
                  timeRowFragmentIndex++;
                  continue;
                }
              }

              timeRowFragmentIndex++;

              const viewMatch = findViewByHidInFragment(_hid, fragmentView as unknown as BaseView<ViewState>);
              if (viewMatch) {
                setCvSearchContext({ cv, row: timeRow, cell, fragmentRoot: fragmentView });
                return viewMatch;
              }
              const sgMatch = findSGNodeByIdInTree(fragmentView, _hid);
              if (sgMatch) {
                setCvSearchContext({ cv, row: timeRow, cell, fragmentRoot: fragmentView });
                return sgMatch as ISGNNode;
              }
            }
          }
        }
      }
    }
  }

  return undefined;
}

/**
 * Finds a CollectionView view instance by its identifier (id).
 */
export function findCollectionViewInstanceById(id: string, rootView: BaseView<ViewState>): BaseView<ViewState> | undefined {
  // console.debug('[remote-debug-cv] findCollectionViewInstanceById', { id });
  const stack: BaseView<ViewState>[] = [rootView];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView.id === id && currentView instanceof CollectionViewView) {
      return currentView;
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return undefined;
}

// ===============================
// Collection View data & refresh
// ===============================

export function getCollectionViewData(view: BaseView<ViewState>): JsonData {
  // console.debug('[remote-debug-cv] getCollectionViewData', { hasView: !!view, viewHid: getDebuggerHid(view as { _hid?: string }) });
  const collectionViews = findCollectionViewsIterative(view);
  // console.debug('[remote-debug-cv] getCollectionViewData result', { collectionViewsCount: collectionViews.length });
  return collectionViews;
}

export function refreshCollectionView(view: BaseView<ViewState>): JsonData {
  // console.debug('[remote-debug-cv] refreshCollectionView');
  const stack: BaseView<ViewState>[] = [view];
  const refreshedViews: string[] = [];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView instanceof CollectionViewView) {
      const collectionView = currentView as CollectionViewView;
      collectionView.refreshVisibleRows();
      const cvHid = getDebuggerHid(collectionView as unknown as IBaseViewPrivate);
      if (cvHid != undefined) refreshedViews.push(cvHid);
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  if (refreshedViews.length > 0) {
    return {
      isOk: true,
      sourceCommand: { ids: refreshedViews },
    };
  }

  return {
    isOk: false,
    sourceCommand: { id: getDebuggerHid(view as unknown as IBaseViewPrivate) },
  };
}

/**
 * Collects all CollectionViewView instances in the view hierarchy.
 * Use when you need the actual CV instances (e.g. for printCVTree).
 */
export function findCollectionViewInstances(rootView: BaseView<ViewState>): CollectionViewView[] {
  const result: CollectionViewView[] = [];
  if (!rootView) return result;
  const stack: BaseView<ViewState>[] = [rootView];
  while (stack.length > 0) {
    const currentView = stack.pop()!;
    if (currentView instanceof CollectionViewView) {
      result.push(currentView as CollectionViewView);
    }
    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }
  return result;
}

/**
 * Iteratively finds all CollectionViewView instances in the view hierarchy.
 */
export function findCollectionViewsIterative(rootView: BaseView<ViewState>): JsonData[] {
  // console.debug('[remote-debug-cv] findCollectionViewsIterative', { hasRootView: !!rootView });
  const collectionViews: JsonData[] = [];

  if (!rootView) return collectionViews;

  const isDevice = AppUtils.getPlatform() !== PlatformType.Web;
  // console.debug('[remote-debug-cv] findCollectionViewsIterative platform', { isDevice });
  const stack: BaseView<ViewState>[] = [rootView];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView instanceof CollectionViewView) {
      const collectionView = currentView as CollectionViewView;
      const collectionFocusState = collectionView as unknown as {
        focusedSupplementary?: { kind: 'header' | 'footer'; rowIndex: number };
        targetIndices?: [number, number];
      };
      const cvHid = getDebuggerHid(collectionView as unknown as IBaseViewPrivate);
      const rowsBundle = getCollectionViewRows(collectionView, isDevice);
      let focusedSupplementary: JsonData | undefined;
      if (collectionFocusState.focusedSupplementary !== undefined) {
        focusedSupplementary = {
          kind: collectionFocusState.focusedSupplementary.kind,
          rowIndex: collectionFocusState.focusedSupplementary.rowIndex,
        };
      }

      // Detect EPGViewView via constructor name (avoids importing EPGViewView).
      // Fallback: duck-type check for channelOverlayWidth in case constructor.name is unavailable (Roku minification).
      const cvConstructorName = collectionView.constructor?.name ?? '';
      const epgDuck = collectionView as unknown as { channelOverlayWidth?: number; secondsToPixels?: number; headerHeight?: number; epgStartTimeInSeconds?: number };
      const isEPG = cvConstructorName === 'EPGViewView' || (cvConstructorName === '' && typeof epgDuck.channelOverlayWidth === 'number');

      const collectionViewData: JsonData = {
        id: (collectionView != undefined ? collectionView.id : undefined) || cvHid,
        _hid: cvHid,
        label: isEPG ? 'EPGView' : 'CollectionView',
        type: 'collectionView',
        focusedRowIndex: collectionView?.focusedIndices?.[0],
        focusedItemIndex: collectionView?.focusedIndices?.[1],
        targetRowIndex: collectionFocusState.targetIndices?.[0],
        targetItemIndex: collectionFocusState.targetIndices?.[1],
        focusedSupplementary,
        rows: rowsBundle.rows,
        totalRowCount: rowsBundle.totalRowCount,
        serializedRowCount: rowsBundle.serializedRowCount,
        rowsTruncatedInPayload: rowsBundle.rowsTruncatedInPayload,
        isCompositeView: collectionView?.compositeView ?? false,
      };

      const focusIndicator = collectionView.collectionViewFocusManager?.focusIndicatorPoster;
      if (focusIndicator) {
        collectionViewData.focusIndicator = {
          translation: focusIndicator.translation,
          size: [focusIndicator.width, focusIndicator.height],
          visible: focusIndicator.visible && focusIndicator.opacity > 0,
          opacity: focusIndicator.opacity,
        };
      }

      if (isEPG) {
        collectionViewData.epgInfo = {
          channelOverlayWidth: epgDuck.channelOverlayWidth,
          secondsToPixels: epgDuck.secondsToPixels,
          headerHeight: epgDuck.headerHeight,
          epgStartTimeInSeconds: epgDuck.epgStartTimeInSeconds,
        };

        // Serialize the EPG time header row (not in getRows() — lives on timeOverlay)
        const epgViewDuck = collectionView as unknown as { timeHeaderRow?: BaseCollectionViewRow<BaseCollectionViewLayout> };
        if (epgViewDuck.timeHeaderRow) {
          const timeRow = epgViewDuck.timeHeaderRow;
          const { cells: timeRowCells } = getRowCells(timeRow, 0, isDevice);
          const timeRowHid = getDebuggerHid(timeRow);
          collectionViewData.timeHeaderRow = {
            id: timeRowHid,
            _hid: timeRowHid,
            label: 'Time Header',
            type: 'row',
            constructor: timeRow.constructor?.name ?? 'HorizontalRow',
            cells: timeRowCells,
            isTimeHeader: true,
            index: -1,
          };
        }
      }

      collectionViews.push(collectionViewData);
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return collectionViews;
}

/**
 * Section title from data-source row content (e.g. "Documentaries", "Live TV").
 * Exposed on GetCollectionView rows as `rowLabel` so agents can target a row without full hierarchy.
 */
function getCollectionViewRowContentLabel(row: BaseCollectionViewRow<BaseCollectionViewLayout>): string | undefined {
  const content = row.content;
  if (!content || typeof content.data !== 'object' || content.data === null) {
    return undefined;
  }
  const data = content.data as Record<string, unknown>;
  const label = data.label;
  if (typeof label === 'string' && label.length > 0) {
    return label;
  }
  return undefined;
}

function getDataSourceRowDebugFields(row: BaseCollectionViewRow<BaseCollectionViewLayout>): {
  dataSourceRowId?: string;
  dataSourceRowType?: string;
  dataSourceSettingsKey?: string;
  dataSourceItemCount: number;
} {
  const content = row.content as unknown as Record<string, unknown> | undefined;
  const settings = content?.settings as Record<string, unknown> | undefined;
  const items = content?.items;
  const semanticRowType = typeof content?.rowType === 'string' && content.rowType.length > 0
    ? content.rowType
    : settings?.rowType;
  return {
    ...(typeof content?.id === 'string' && content.id.length > 0
      ? { dataSourceRowId: content.id }
      : {}),
    ...(typeof semanticRowType === 'string' && semanticRowType.length > 0
      ? { dataSourceRowType: semanticRowType }
      : {}),
    ...(typeof content?.settingsKey === 'string' && content.settingsKey.length > 0
      ? { dataSourceSettingsKey: content.settingsKey }
      : {}),
    dataSourceItemCount: Array.isArray(items) ? items.length : 0,
  };
}

/** Primary display title + id from data-source item when aligned with cell index. */
function getCellItemDebugFields(
  row: BaseCollectionViewRow<BaseCollectionViewLayout>,
  cellIndex: number
): { cellTitle?: string; cellContentId?: string } {
  const items = row.content?.items;
  if (!Array.isArray(items) || cellIndex < 0 || cellIndex >= items.length) {
    return {};
  }
  const item = items[cellIndex] as unknown as Record<string, unknown>;
  const out: { cellTitle?: string; cellContentId?: string } = {};
  if (typeof item.title === 'string' && item.title.length > 0) {
    out.cellTitle = item.title;
  }
  if (typeof item.contentId === 'string' && item.contentId.length > 0) {
    out.cellContentId = item.contentId;
  } else if (typeof item.id === 'string' && item.id.length > 0) {
    out.cellContentId = item.id;
  }
  return out;
}

export interface ICollectionViewRowsSerialized {
  rows: JsonData[];
  totalRowCount: number;
  serializedRowCount: number;
  rowsTruncatedInPayload: boolean;
}

function getCollectionViewRows(collectionView: CollectionViewView, isDevice: boolean): ICollectionViewRowsSerialized {
  const rows = collectionView.getRows();
  const totalRowCount = rows.length;
  const maxRows = isDevice ? MAX_CV_ROWS_DEVICE : MAX_CV_ROWS_WEB;
  const maxRowsToProcess = Math.min(rows.length, maxRows);
  const rowData: JsonData[] = [];
  let globalFragmentIndex = 0;

  for (let i = 0; i < maxRowsToProcess; i++) {
    const row = rows[i];
    const { cells, nextFragmentIndex } = getRowCells(row, globalFragmentIndex, isDevice);
    globalFragmentIndex = nextFragmentIndex;

    const rowHid = getDebuggerHid(row);
    const rowConstructorName = row.constructor != undefined ? row.constructor.name : 'UnknownRow';
    const rowLabel = getCollectionViewRowContentLabel(row);
    const dataSourceFields = getDataSourceRowDebugFields(row);
    const displayLabel = rowLabel ? `${rowLabel} (${i})` : `${rowConstructorName} (${i})`;
    const rowInfo: JsonData = {
      index: i,
      id: rowHid,
      _hid: rowHid,
      label: displayLabel,
      constructor: rowConstructorName,
      cells,
      type: 'row',
      ...(rowLabel != null ? { rowLabel } : {}),
      ...dataSourceFields,
    };

    // CustomViewRow: show hosanna views (customView and its children) since they are real Hosanna views
    const rowWithCustomView = row as CustomViewRow;
    const rowWithCustomViewConstructorName = rowWithCustomView.constructor != undefined ? rowWithCustomView.constructor.name : '';
    if (rowWithCustomViewConstructorName === 'CustomViewRow' && rowWithCustomView.customView) {
      const customViewTree = serializeFragmentHosannaViewTree(rowWithCustomView.customView, undefined);
      if (customViewTree) {
        rowInfo.hosannaViews = [customViewTree];
      }
    }

    // Row header: serialize fragment-based, label-based, or EPG channel label header
    const layout = (row as BaseCollectionViewRow<BaseCollectionViewLayout>).layout;
    if (layout) {
      if (layout.headerFragment?.view) {
        const dmMap = layout.headerFragment.dataMapViewsById ?? {};
        const headerTree = serializeFragmentSGTree(layout.headerFragment.view, dmMap);
        if (headerTree) {
          rowInfo.header = { type: 'fragment', ...headerTree };
        }
      } else if (layout.headerLabel) {
        rowInfo.header = {
          type: 'label',
          id: layout.headerLabel.id,
          _hid: getDebuggerHid(layout.headerLabel as { _hid?: string }),
          label: layout.headerLabel.text,
          visible: layout.headerLabel.visible,
        };
      } else {
        // EPG channel label group: private fields accessible at runtime via duck-typing
        const epgLayout = layout as unknown as { channelLabelGroup?: ISGNGroup; channelLabel?: { text?: string; visible?: boolean } };
        if (epgLayout.channelLabelGroup) {
          const channelTree = serializeFragmentSGTree(epgLayout.channelLabelGroup, {});
          const channelName = epgLayout.channelLabel?.text ?? (row.content?.data as { label?: string } | undefined)?.label ?? '';
          rowInfo.header = {
            ...(channelTree ?? {}),
            type: 'channelLabel',
            label: channelName || 'Channel',
            visible: epgLayout.channelLabel?.visible,
          };
        }
      }
    }

    rowData.push(rowInfo);
  }

  if (rows.length > maxRowsToProcess) {
    rowData.push({
      index: maxRowsToProcess,
      id: '__truncated__',
      type: 'row',
      label: `[${rows.length - maxRowsToProcess} more rows — device limit]`,
    } as JsonData);
  }

  const rowsTruncatedInPayload = totalRowCount > maxRowsToProcess;
  return {
    rows: rowData,
    totalRowCount,
    serializedRowCount: maxRowsToProcess,
    rowsTruncatedInPayload,
  };
}

/** Max string length for serialized item field values before truncation. */
const MAX_ITEM_STRING_LENGTH = 100;

/**
 * Safely serializes a cell's data item into a plain object.
 * Truncates long strings and skips functions/circular objects.
 */
function serializeCellItem(item: unknown): Record<string, unknown> | undefined {
  if (item == null || typeof item !== 'object') return undefined;
  try {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(item as Record<string, unknown>)) {
      try {
        const val = (item as Record<string, unknown>)[key];
        if (typeof val === 'function') continue;
        if (typeof val === 'string') {
          result[key] = val.length > MAX_ITEM_STRING_LENGTH ? val.slice(0, MAX_ITEM_STRING_LENGTH) + '…' : val;
        } else if (typeof val === 'number' || typeof val === 'boolean' || val === undefined) {
          result[key] = val;
        } else if (Array.isArray(val)) {
          result[key] = val;
        } else if (typeof val === 'object' && val !== null) {
          try { result[key] = JSON.parse(JSON.stringify(val)); } catch { result[key] = '<object>'; }
        }
      } catch { /* skip field */ }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  } catch {
    return undefined;
  }
}

function getRowCells(
  row: BaseCollectionViewRow<BaseCollectionViewLayout>,
  startFragmentIndex: number,
  isDevice: boolean
): { cells: JsonData[]; nextFragmentIndex: number } {
  const cells: JsonData[] = [];
  let currentFragmentIndex = startFragmentIndex;
  let renderedCells: unknown[] = [];
  try {
    const getCells = (row as { getLayoutRenderedCells?: () => unknown[] }).getLayoutRenderedCells;
    if (typeof getCells === 'function') {
      const result = getCells.call(row);
      renderedCells = Array.isArray(result) ? result : [];
    } else {
      renderedCells = (row as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells ?? [];
    }
  } catch {
    renderedCells = (row as { layout?: { renderedCells?: unknown[] } }).layout?.renderedCells ?? [];
  }

  if (renderedCells.length > 0) {
    const maxCells = isDevice ? MAX_CELLS_PER_ROW_DEVICE : MAX_CELLS_PER_ROW_WEB;
    const cellsToProcess = Math.min(renderedCells.length, maxCells);

    for (let i = 0; i < cellsToProcess; i++) {
      const cell = renderedCells[i] as BaseCell;
      const cellConstructor = (cell as { constructor?: { name?: string } }).constructor;
      const constructorName = cellConstructor != undefined ? cellConstructor.name : undefined;
      // On Roku, constructor.name may be unavailable; infer from viewFragment (DynamicCell has it)
      const cellType =
        constructorName ?? ((cell as DynamicCell).viewFragment != undefined ? 'DynamicCell' : 'BaseCell');
      const cacheKey = cell._cacheKey ?? 'unknown';
      const cellLabel = `${cellType} (${i}-${cacheKey})`;
      const cellHid = getDebuggerHid(cell);
      const itemDbg = getCellItemDebugFields(row, i);

      // Cell dimensions, position, status (cellSize is protected; access via runtime object)
      const cellSize = (cell as unknown as { cellSize?: number[] }).cellSize;
      const dynCell = cell as DynamicCell;
      // Solid cells expose their rendered group through the normal focus holder.
      const holder = dynCell.viewFragment?.view ?? cell.getFocusHolder?.();
      const translation = holder?.translation as number[] | undefined;

      const cellInfo: JsonData = {
        index: i,
        rowIndex: row.index,
        id: cellHid,
        _hid: cellHid,
        label: cellLabel,
        cacheKey: cacheKey,
        type: 'cell',
        cellSize: Array.isArray(cellSize) ? cellSize : undefined,
        viewStatus: cell.viewStatus,
        translation: Array.isArray(translation) ? translation : undefined,
        children: [],
        ...(itemDbg.cellTitle != null ? { cellTitle: itemDbg.cellTitle } : {}),
        ...(itemDbg.cellContentId != null ? { cellContentId: itemDbg.cellContentId } : {}),
      };

      // Serialize the full data item bound to this cell
      const itemData = serializeCellItem(cell.item);
      if (itemData != null) {
        cellInfo.item = itemData;
      }

      // Use viewFragment when present (DynamicCell or duck-typed) so the first cell is not skipped
      const fragment = dynCell.viewFragment ?? (cell as { viewFragment?: { view?: unknown; dataMapViewsById?: Record<string, unknown>; dataMap?: unknown } }).viewFragment;
      if (fragment?.view) {
        const dmMap = fragment?.dataMapViewsById ?? {};

        let serializedView = serializeFragmentSGTree(fragment.view, dmMap);

        if ((!serializedView || !serializedView.children) && fragment.view) {
          const viewTree = serializeFragmentView(fragment.view, dmMap);
          if (viewTree && (viewTree.children?.length ?? 0) > 0) {
            serializedView = viewTree;
          }
        }

        const fragmentChildren = serializedView?.children;

        const fragId = `frag_${cellHid ?? 'unknown'}`;
        const rowTitle = getCollectionViewRowContentLabel(row) ?? '';

        let fragDebug = serializeFragmentForDebug(
          fragment,
          cell as unknown as BaseView<ViewState>,
          row.index,
          i,
          rowTitle
        );

        // Extension / serializeFragmentForDebug only fills dataMapValues on Web; enrich here for device MCP only.
        if (AppUtils.getPlatform() !== PlatformType.Web) {
          const fragDm = fragment as { dataMap?: { data?: Record<string, Record<string, string>> } };
          const resolved = computeDataMapValues(fragDm?.dataMap?.data, cell.item);
          if (resolved != null) {
            fragDebug = { ...fragDebug, dataMapValues: resolved };
          }
        }

        const fragmentNode: JsonData = {
          ...fragDebug,
          label: 'Fragment',
          id: fragId,
          _hid: fragId,
          type: 'fragment',
          children: (fragmentChildren?.length ?? 0) > 0 ? fragmentChildren : undefined,
        };

        (cellInfo.children as JsonData[]).push(fragmentNode);
      }
      cells.push(cellInfo);
    }

    for (let i = cellsToProcess; i < renderedCells.length; i++) {
      if ((renderedCells[i] as DynamicCell).viewFragment) {
        currentFragmentIndex += 1;
      }
    }

    if (renderedCells.length > cellsToProcess) {
      cells.push({
        index: cellsToProcess,
        id: '__truncated_cells__',
        type: 'cell',
        label: `[${renderedCells.length - cellsToProcess} more cells]`,
      } as JsonData);
    }
  }

  return { cells, nextFragmentIndex: currentFragmentIndex };
}

/**
 * Builds HS-tree-style child nodes for a CollectionView (rows → cells → fragments).
 * Used by getFullHSTreeDataRecursive so the HS tab shows rows and cells under CollectionView.
 */
export function getCollectionViewTreeChildren(collectionView: CollectionViewView): JsonData[] {
  const isDevice = AppUtils.getPlatform() !== PlatformType.Web;
  const rows = getCollectionViewRows(collectionView, isDevice).rows;
  const result: JsonData[] = [];
  for (const row of rows) {
    const rowHid = (row._hid ?? row.id) as string;
    const rowLabel = (row.label ?? `Row ${row.index}`) as string;
    const cellNodes: JsonData[] = [];
    const cells = row.cells as JsonData[] | undefined;
    if (cells && Array.isArray(cells)) {
      for (const cell of cells) {
        const cellHid = (cell._hid ?? cell.id) as string;
        const cellLabel = (cell.label ?? cell.constructor ?? 'Cell') as string;
        cellNodes.push({
          label: cellLabel,
          id: cellHid,
          _hid: cellHid,
          children: (cell.children as JsonData[]) ?? [],
        } as JsonData);
      }
    }
    const hosannaViews = (row.hosannaViews as JsonData[] | undefined) ?? [];
    const rowNode: JsonData = {
      label: rowLabel,
      id: rowHid,
      _hid: rowHid,
      children: [...cellNodes, ...hosannaViews],
    };
    result.push(rowNode);
  }
  return result;
}

// serializeFragmentView, serializeFragmentSGTree imported from remote-debug-fragment for getRowCells

// ===============================
// Row/Cell details & updates
// ===============================

export function getCollectionViewRowDetails(body: { index: number; path: string }, view: BaseView<ViewState>): JsonData {
  // console.debug('[remote-debug-cv] getCollectionViewRowDetails', { index: body.index, path: body.path });
  if (!view) return {};

  const stack: BaseView<ViewState>[] = [view];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView instanceof CollectionViewView) {
      const collectionView = currentView as CollectionViewView;
      const row = collectionView.getRowForIndex(Number(body.index) || 0);
      if (row) {
        const rowData = safe_get_path_not_nested(body.path, row);
        return rowData ?? {};
      }
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return {};
}

export function getCollectionViewDynamicCellDetails(
  body: { index: number; rowIndex: number; path: string },
  view: BaseView<ViewState>
): JsonData {
  // console.debug('[remote-debug-cv] getCollectionViewDynamicCellDetails', { index: body.index, rowIndex: body.rowIndex, path: body.path });
  if (!view) return {};

  const stack: BaseView<ViewState>[] = [view];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView instanceof CollectionViewView) {
      const collectionView = currentView as CollectionViewView;
      const row = collectionView.getRowForIndex(Number(body.rowIndex) || 0);
      if (row) {
        const cell = row.getCellForIndex(Number(body.index) || 0);
        if (cell) {
          const cellData = safe_get_path_not_nested(body.path, cell);
          return cellData ?? {};
        }
      }
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return {};
}

export function updateCollectionViewRowFields(
  body: { index: number; path: string; field: string; value: unknown },
  view: BaseView<ViewState>
): JsonData {
  // console.debug('[remote-debug-cv] updateCollectionViewRowFields', { index: body.index, path: body.path, field: body.field });
  if (!view) return {};

  const stack: BaseView<ViewState>[] = [view];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView instanceof CollectionViewView) {
      const collectionView = currentView as CollectionViewView;
      const row = collectionView.getRowForIndex(Number(body.index) || 0);

      if (!row) {
        if (__REMOTE_LOGGING__) {
          console.warn('[remote-debug-cv] updateCollectionViewRowFields row not found:', body.index);
        }
        return {
          isOk: false,
          sourceCommand: body,
        };
      }

      safe_set_path(body.path, body.field, body.value, row);
      collectionView.dataSource?.applyUpdates();
      collectionView.refreshVisibleRows();

      return {
        isOk: true,
        sourceCommand: body,
      };
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return {
    isOk: false,
    sourceCommand: body,
  };
}

export function updateCollectionViewDynamicCellFields(
  body: { rowIndex: number; index: number; path: string; field: string; value: unknown },
  view: BaseView<ViewState>
): JsonData {
  // console.debug('[remote-debug-cv] updateCollectionViewDynamicCellFields', { rowIndex: body.rowIndex, index: body.index, path: body.path, field: body.field });
  if (!view) return {};

  const stack: BaseView<ViewState>[] = [view];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView instanceof CollectionViewView) {
      const collectionView = currentView as CollectionViewView;
      const row = collectionView.getRowForIndex(Number(body.rowIndex) || 0);
      if (!row) {
        if (__REMOTE_LOGGING__) {
          console.warn('[remote-debug-cv] updateCollectionViewDynamicCellFields row not found:', body.rowIndex);
        }
        return {
          isOk: false,
          sourceCommand: body,
        };
      }

      const cell = row.getCellForIndex(Number(body.index) || 0);
      if (!cell) {
        if (__REMOTE_LOGGING__) {
          console.warn('[remote-debug-cv] updateCollectionViewDynamicCellFields cell not found:', body.index);
        }
        return {
          isOk: false,
          sourceCommand: body,
        };
      }
      safe_set_path(body.path, body.field, body.value, cell);

      const cellWithItem = cell as unknown as { item?: { id?: string } };
      const rowWithContent = row as unknown as { content?: { id?: string } };
      const newCell = {
        ...cellWithItem.item,
        id: (cellWithItem.item?.id ?? '') + '1',
      };

      collectionView.dataSource?.updateItem(rowWithContent.content?.id ?? '', body.index, newCell, true);

      return {
        isOk: true,
        sourceCommand: body,
      };
    }

    const children = (currentView.children as BaseView<ViewState>[]) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return {
    isOk: false,
    sourceCommand: body,
  };
}

// serializeFragmentHosannaViewTree (CustomViewRow), serializeFragmentSGTree (DynamicCell) imported from remote-debug-fragment
