/* eslint-disable @typescript-eslint/no-unused-vars */

// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { stateTypes } from '@hs-generated-reflection/state-types';
import { I2DRectangle, IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../../async/AsyncApi';
import { BaseView } from '../../views/lib/BaseView';
import { ImageView } from '../../views/primitives/Image';
import { ViewState } from '../../views/lib/view-api';
import {
  safe_set_path,
  getSGBounds,
  getStickyHighlighter,
  getMovableHighlighter,
  setCvSearchContext,
  getCvSearchContext,
  areSameNode,
  triggerViewUpdates,
} from './remote-debug-utils';
import { getBoundableForHighlight, isSGNode } from './remote-debug-sg';
import { findViewByHidInCollectionView, getCollectionViewTreeChildren } from './remote-debug-cv';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { BaseCollectionViewRow } from '@hs-src/hosanna-list/BaseCollectionViewRow';
import { IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CustomViewRow } from '@hs-src/hosanna-list/CustomViewRow';
import { CustomViewRowLayout } from '@hs-src/hosanna-list/CustomViewRowLayout';

/** Typed interface for Hosanna view with optional aggregate/child view flags (no any - Roku-safe) */
interface IAggregateViewLike {
  children?: BaseView<ViewState>[];
  constructor?: { name?: string };
  _hid?: string;
  isAggregateView?: boolean;
  currentView?: BaseView<ViewState>;
  isPresented?: boolean;
}

/** Typed interface for SG renderer (ISGNGroup shape - no any - Roku-safe) */
interface IRendererLike {
  id?: string;
  width?: number;
  height?: number;
  loadWidth?: number;
  loadHeight?: number;
  bitmapWidth?: number;
  bitmapHeight?: number;
  loadStatus?: string;
  uri?: string;
  translation?: [number, number] | number[];
}

// ===============================
// HS Views panel
// ===============================

/**
 * Options for controlling view hierarchy serialization.
 * All fields optional - omitting returns unlimited tree.
 */
export interface IHierarchyOptions {
  /** Max recursion depth (default: unlimited) */
  maxDepth?: number;
  /** Max children per node (default: unlimited) */
  maxChildren?: number;
  /** Don't expand CollectionView rows/cells (default: false) */
  skipCVExpansion?: boolean;
}

const INSPECTABLE_STATE_KEYS: Record<string, boolean> = {
  testId: true,
  text: true,
  loading: true,
  isLoading: true,
  loaded: true,
  isActive: true,
  selected: true,
  isSelected: true,
  checked: true,
  expanded: true,
  viewStatus: true,
  index: true,
  focusedIndex: true,
  selectedIndex: true,
  selectedItemIndex: true,
  isChecked: true,
  isDropdownOpen: true,
  itemCount: true,
  rowCount: true,
  progress: true,
  duration: true,
  position: true,
  color: true,
  loadDisplayMode: true,
  wrap: true,
  maxLines: true,
  ellipsisText: true,
  ellipsizeOnBoundary: true,
  horizontalAlignment: true,
  verticalAlignment: true,
  monospacedDigits: true,
  fontKey: true,
};

function getEffectiveVisibility(view: BaseView<ViewState>): boolean {
  let current: BaseView<ViewState> | undefined = view;
  while (current) {
    if (current.visible !== true || current.opacity <= 0) return false;
    current = current.parent as BaseView<ViewState> | undefined;
  }
  return true;
}

function getInspectableState(view: BaseView<ViewState>): JsonData {
  const source = (view as unknown as { state?: Record<string, unknown> }).state;
  const semanticView = view as unknown as Record<string, unknown>;
  const result: JsonData = {};
  for (const key of Object.keys(INSPECTABLE_STATE_KEYS)) {
    const value = source?.[key] ?? semanticView[key];
    if (value == null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      if (value !== undefined) result[key] = value;
    } else if (isInspectablePrimitiveArray(value)) {
      result[key] = value;
    }
  }
  return result;
}

function isInspectablePrimitiveArray(value: unknown): value is Array<string | number | boolean | null | undefined> {
  if (!Array.isArray(value) || value.length > 100) return false;
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (item != null && typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
      return false;
    }
  }
  return true;
}

function getStableViewState(view: BaseView<ViewState>): JsonData {
  let bounds: I2DRectangle = {
    x: view.calculatedX,
    y: view.calculatedY,
    width: view.calculatedWidth,
    height: view.calculatedHeight,
  };
  try {
    bounds = view.getBoundsInApp();
  } catch {
    // Pre-layout views still expose their current calculated bounds.
  }
  const controlState = view as unknown as { enabled?: unknown; isActive?: unknown };
  const explicitEnabled = controlState.enabled;
  const explicitActive = controlState.isActive;
  const image = getStableImageState(view, bounds);
  return {
    visible: getEffectiveVisibility(view),
    enabled: typeof explicitEnabled === 'boolean'
      ? explicitEnabled
      : typeof explicitActive === 'boolean'
        ? explicitActive
        : view.canReceiveFocus === true,
    canReceiveFocus: view.canReceiveFocus === true,
    isFocused: view.isFocused === true,
    opacity: view.opacity,
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    state: getInspectableState(view),
    ...(image ? { image } : {}),
  };
}

function getStableImageState(view: BaseView<ViewState>, bounds: I2DRectangle): JsonData | undefined {
  if (!(view instanceof ImageView) && view.constructor.name !== 'ImageView') return undefined;
  const renderer = view.renderer as IRendererLike | undefined;
  let uri = renderer?.uri;
  let loadStatus = renderer?.loadStatus;
  if (view instanceof ImageView) {
    uri = uri ?? view.imageUri;
    loadStatus = loadStatus ?? view.loadStatus;
  }
  if (uri == null || uri.trim().length === 0) return undefined;

  const width = bounds.width || renderer?.width || view.width;
  const height = bounds.height || renderer?.height || view.height;
  return {
    uri,
    loadStatus: loadStatus ?? 'none',
    width,
    height,
    loadWidth: renderer?.loadWidth ?? width,
    loadHeight: renderer?.loadHeight ?? height,
    bitmapWidth: renderer?.bitmapWidth ?? 0,
    bitmapHeight: renderer?.bitmapHeight ?? 0,
  };
}

/**
 * Serializes a BaseView instance and its children for remote debugging.
 * @param view - The BaseView instance to serialize.
 * @returns A JSON object representing the view and its children.
 */
export function getHSTreeData(view: BaseView<ViewState>): JsonData {
  // console.debug('[remote-debug-hs] getHSTreeData');
  if (!view) {
    return {};
  }
  // Create a JSON object for the current view
  const children: JsonData[] = [];

  let childViews = (view?.children as BaseView<ViewState>[]) ?? [];

  // IMPORTANT:
  // Hosanna tree: show only active views (where isAggregateView = true)
  // Previous views may linger in `children` due to transition logic,
  // making the tree confusing without this filter.

  const aggView = view as unknown as IAggregateViewLike;

  if (aggView.isAggregateView === true) {
    const cv = aggView.currentView;
    if (cv != null) {
      // eslint-disable-next-line @hosanna-eslint/no-ihs-identifiable-binary-comparison
      childViews = childViews.filter((child) => child === cv);
    } else {
      childViews = childViews.filter((child) => {
        const c = child as unknown as IAggregateViewLike;
        return c.isPresented === true;
      });
    }
  }

  for (const child of childViews) {
    children.push(getHSTreeData(child));
  }

  // CollectionView: rows and cells are not in view.children. Add full row/cell/fragment tree.
  if (view instanceof CollectionViewView) {
    try {
      const cvChildren = getCollectionViewTreeChildren(view as CollectionViewView);
      for (const node of cvChildren) {
        if (node && typeof node === 'object' && node._hid) {
          children.push(node as JsonData);
        }
      }
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.warn('[remote-debug-hs] getCollectionViewTreeChildren failed (getHSTreeData):', e);
      }
    }
  }

  const resultTreeData = {
    label: view?.constructor.name, // e.g., "LabelView", "ButtonView"
    id: view.id, // The view's identifier
    _hid: view._hid, // Unique internal identifier
    children,
    isCompositeView: view?.compositeView ?? false,
    ...getStableViewState(view),
  };

  return resultTreeData;
}

/**
 * Serializes the full HS tree starting from mainScene (like SG tree does).
 * This shows the complete navigation path from the root scene.
 * @param scene - The root ISGNScene node.
 * @param rootView - The root BaseView of the application (or a subtree root if targeted).
 * @param options - Optional hierarchy options for limiting depth/children/CV expansion.
 * @returns A JSON object representing the scene and HS view hierarchy.
 */
export function getFullHSTreeData(
  scene: ISGNScene,
  rootView: BaseView<ViewState>,
  options?: IHierarchyOptions
): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-hs] getFullHSTreeData', options);
  }
  // Create mainScene node as root (similar to SG tree)
  // Always use 'mainScene' as hid/id for consistency with SG panel and extension expectations
  const sceneNode: JsonData = {
    label: 'Scene',
    id: 'mainScene',
    _hid: 'mainScene',
    children: [] as JsonData[],
    isCompositeView: false,
  };

  // Add HS view tree as child of mainScene
  // rootView can be BaseApp (which has rootView and dialogManager as children) or a child view
  if (rootView) {
    // Build full navigation path including all views
    const hsTreeData = getFullHSTreeDataRecursive(rootView, options, 0);
    (sceneNode.children as JsonData[]).push(hsTreeData);
  }

  return sceneNode;
}

/**
 * Helper function that recursively builds HS tree without aggregate view filtering.
 * This shows all views in the navigation path, not just active ones.
 * @param view - The current view to serialize.
 * @param options - Optional hierarchy options for limiting depth/children/CV expansion.
 * @param currentDepth - Current recursion depth (0-indexed).
 */
function getFullHSTreeDataRecursive(
  view: BaseView<ViewState>,
  options?: IHierarchyOptions,
  currentDepth: number = 0
): JsonData {
  if (!view) {
    return {};
  }

  const viewType = view.constructor.name;
  const isDialogManager = viewType === 'DialogManagerView';
  const isDialog = viewType && viewType.includes('Dialog');

  // Check depth limit - return truncated node if at max depth
  if (options?.maxDepth != null && currentDepth >= options.maxDepth) {
    return {
      label: viewType,
      id: view.id,
      _hid: view._hid,
      children: [],
      __truncated: true,
      __truncatedReason: 'maxDepth',
      isCompositeView: (isDialogManager || isDialog) ? false : (view?.compositeView ?? false),
      ...getStableViewState(view),
    };
  }

  const children: JsonData[] = [];
  let childViews = (view?.children as BaseView<ViewState>[]) ?? [];

  // Apply maxChildren limit if specified
  const maxChildren = options?.maxChildren;
  const childrenTruncated = maxChildren != null && childViews.length > maxChildren;
  if (childrenTruncated) {
    childViews = childViews.slice(0, maxChildren);
  }

  // Don't filter aggregate views - show full navigation path
  // But filter out null/invalid children
  for (const child of childViews) {
    if (child && child.constructor && child._hid) {
      const childResult = getFullHSTreeDataRecursive(child, options, currentDepth + 1);
      if (childResult && typeof childResult === 'object' && childResult._hid) {
        children.push(childResult);
      }
    }
  }

  // Add truncation marker if children were limited
  if (childrenTruncated) {
    const originalCount = (view?.children as BaseView<ViewState>[])?.length ?? 0;
    children.push({
      label: `[${originalCount - (maxChildren ?? 0)} children truncated]`,
      id: '__truncated_children',
      _hid: '__truncated',
      __truncated: true,
      __truncatedReason: 'maxChildren',
      __truncatedCount: originalCount - (maxChildren ?? 0),
    } as JsonData);
  }

  // CollectionView: rows and cells are not in view.children. Inject full row/cell/fragment
  // tree so the HS tab shows rows, cells, and Hosanna views under CollectionView.
  // Skip CV expansion if requested (for faster responses on large apps).
  if (view instanceof CollectionViewView && !options?.skipCVExpansion) {
    try {
      const cvChildren = getCollectionViewTreeChildren(view as CollectionViewView);
      for (const node of cvChildren) {
        if (node && typeof node === 'object' && node._hid) {
          children.push(node as JsonData);
        }
      }
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.warn('[remote-debug-hs] getCollectionViewTreeChildren failed:', e);
      }
    }
  } else if (view instanceof CollectionViewView && options?.skipCVExpansion) {
    // Add a marker indicating CV children were skipped
    children.push({
      label: '[CollectionView children skipped]',
      id: `__cv_skipped_${view._hid}`,
      _hid: '__cv_skipped',
      __truncated: true,
      __truncatedReason: 'skipCVExpansion',
      __cvHid: view._hid,
    } as JsonData);
  }

  // For dialog views, include bounds/renderer data directly in tree so Screen Simulator can render them
  let bounds: I2DRectangle | undefined;
  let renderer: IRendererLike | undefined;
  if (isDialogManager || isDialog) {
    try {
      bounds = view.getBoundsInApp();
      renderer = view.renderer as IRendererLike | undefined;
    } catch (e) {
      // Ignore errors getting bounds/renderer
    }
  }

  const resultTreeData: JsonData = {
    label: view?.constructor.name, // e.g., "LabelView", "ButtonView"
    id: view.id, // The view's identifier
    _hid: view._hid, // Unique internal identifier
    children,
    // For dialog views, set isCompositeView=false so Screen Simulator renders them
    isCompositeView: (isDialogManager || isDialog) ? false : (view?.compositeView ?? false),
    ...getStableViewState(view),
  };

  if (isDialogManager || isDialog) resultTreeData.visible = true;

  // Include bounds and renderer data for dialog views directly in tree structure.
  if (isDialogManager || isDialog) {
    if (bounds != null && typeof bounds === 'object') {
      resultTreeData.bounds = {
        x: Number(bounds.x) || 0,
        y: Number(bounds.y) || 0,
        width: Number(bounds.width) || 0,
        height: Number(bounds.height) || 0,
      };
    }
    if (renderer != null) {
      const t = renderer.translation;
      const tArr = Array.isArray(t) ? t : undefined;
      resultTreeData.renderer = {
        id: renderer.id != null ? String(renderer.id) : undefined,
        width: Number(renderer.width) || 0,
        height: Number(renderer.height) || 0,
        x: tArr != null && tArr[0] != null ? (Number(tArr[0]) || 0) : undefined,
        y: tArr != null && tArr[1] != null ? (Number(tArr[1]) || 0) : undefined,
      };
    }
  }

  return resultTreeData;
}

// ===============================
// Field Update Constants and Utilities
// ===============================

/**
 * Layout fields that should use setLayoutField for proper invalidation.
 */
const LAYOUT_FIELDS = [
  'x',
  'y',
  'width',
  'height',
  'visible',
  'includeInLayout',
  'translation',
  'opacity',
  'clippingRect',
  'scale',
  'rotation',
  'scaleRotateCenter',
] as const;

/**
 * Linked fields that should be updated together when one changes.
 */
const linkedFieldsMap: Record<string, Array<{ field: string; transform: (value: unknown) => unknown }>> = {
  hidden: [
    { field: 'visible', transform: (v) => !v },
    { field: 'includeInLayout', transform: (v) => !v },
  ],
  visible: [{ field: 'hidden', transform: (v) => !v }],
  includeInLayout: [{ field: 'hidden', transform: (v) => !v }],
};

/**
 * Enhanced field setter for Hosanna Views.
 */
export function setHSField(
  data: { id: string; path: string; field: string; value: unknown },
  view: BaseView<ViewState>
) {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-hs] setHSField', { path: data.path, field: data.field });
  }
  const { path, field, value } = data;

  //  Empty path must use safe_set_path so view[field] is updated and
  // triggerViewUpdates runs. setHSFieldDirect does not work for all field types on Roku (HS tab).
  if (!path || path === '') {
    return safe_set_path('', field, value, view);
  }
  // For nested paths (e.g. state|font), use safe_set_path with enhanced trigger
  return safe_set_path(path, field, value, view);
}

// ===============================
// Find by HID and Highlight
// ===============================

/** Options for selectHsElementByHid */
interface SelectOptions {
  fragmentId?: string;
  highlightCell?: boolean;
}

export function selectHsElementByHid(_hid: string, view: BaseView<ViewState>, options?: SelectOptions): void {
  // console.debug('[remote-debug-hs] selectHsElementByHid', { _hid, fragmentId: options?.fragmentId, highlightCell: options?.highlightCell });
  setCvSearchContext(undefined);
  let foundView: BaseView<ViewState> | undefined;
  if (options?.fragmentId) {
    foundView = findViewByHidInCollectionView(_hid, view, options.fragmentId) as BaseView<ViewState> | undefined;
  } else {
    foundView = getSubViewByHid(_hid, view);
    if (!foundView) {
      foundView = findViewByHidInCollectionView(_hid, view, options?.fragmentId) as BaseView<ViewState> | undefined;
    }
  }

  const selectCtx = getCvSearchContext() as { fragmentRoot?: unknown } | null;
  if (
    options?.fragmentId &&
    foundView &&

    selectCtx?.fragmentRoot &&
    // eslint-disable-next-line @hosanna-eslint/no-ihs-identifiable-binary-comparison
    (foundView as IIdentifiable) !== (selectCtx.fragmentRoot as IIdentifiable)
  ) {
    foundView = undefined;
  }

  const boundable = getBoundableForHighlight(foundView);
  if (boundable) {
    let bounds: I2DRectangle | undefined;
    const cvCtx = getCvSearchContext();

    if (options?.highlightCell && cvCtx) {
      const ctx = cvCtx as { cv?: unknown; fragmentRoot?: unknown; cell?: unknown; row?: unknown };
      if (ctx.cell && ctx.fragmentRoot) {
        let fragTrans = [0, 0];
        try {
          const t = (ctx.fragmentRoot as { translation?: number[] })?.translation;
          fragTrans = Array.isArray(t) ? [Number(t[0]) || 0, Number(t[1]) || 0] : [0, 0];
        } catch { /* ignore */ }
        const cellSize = (ctx.cell as { cellSize?: number[] })?.cellSize || (ctx.row as { cellSize?: number[] })?.cellSize;
        if (cellSize && Array.isArray(cellSize) && cellSize.length >= 2) {
          bounds = {
            x: fragTrans[0],
            y: fragTrans[1],
            width: cellSize[0],
            height: cellSize[1],
          };
        }
      }
    }

    if (bounds == null) {
      if (isSGNode(boundable)) {
        bounds = getSGBounds(boundable as Parameters<typeof getSGBounds>[0]);
      } else {
        try {
          bounds = (boundable as { getBoundsInApp(): I2DRectangle }).getBoundsInApp();
        } catch {
          if (__REMOTE_LOGGING__) {
            console.warn('[remote-debug-hs] selectHsElementByHid found object has no getBoundsInApp:', foundView);
          }
          return;
        }
      }
    }

    if (bounds) {
      getStickyHighlighter().update(bounds);
      getStickyHighlighter().show();
    }
  } else {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-hs] selectHsElementByHid view not found for _hid:', _hid);
    }
  }
}

/**
 * Finds a view by its _hid (internal unique identifier) in the view hierarchy.
 */
export function getSubViewByHid(_hid: string, rootView: BaseView<ViewState>): BaseView<ViewState> | undefined {
  // console.debug('[remote-debug-hs] getSubViewByHid', { _hid });
  if (!rootView) return undefined;

  const stack: BaseView<ViewState>[] = [rootView];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView._hid === _hid) {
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

/**
 * Finds a view by its id (user-defined identifier) in the view hierarchy.
 * Returns the first matching view found.
 */
export function getSubViewById(id: string, rootView: BaseView<ViewState>): BaseView<ViewState> | undefined {
  if (!rootView || !id) return undefined;

  const stack: BaseView<ViewState>[] = [rootView];

  while (stack.length > 0) {
    const currentView = stack.pop()!;

    if (currentView.id === id) {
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

/** Options for highlightHsElementByHid */
interface HighlightOptions {
  fragmentId?: string;
  highlightCell?: boolean;
}

export function highlightHsElementByHid(
  _hid?: string,
  view?: BaseView<ViewState>,
  options?: HighlightOptions
): void {
  // console.debug('[remote-debug-hs] highlightHsElementByHid', { _hid, fragmentId: options?.fragmentId });
  if (!_hid || !view) {
    getMovableHighlighter().hide();
    return;
  }

  setCvSearchContext(undefined);

  let foundView: BaseView<ViewState> | undefined;
  if (options?.fragmentId) {
    foundView = findViewByHidInCollectionView(_hid, view, options.fragmentId) as BaseView<ViewState> | undefined;
  } else {
    foundView = getSubViewByHid(_hid, view);
    if (!foundView) {
      foundView = findViewByHidInCollectionView(_hid, view, options?.fragmentId) as BaseView<ViewState> | undefined;
    }
  }

  const highlightCtx = getCvSearchContext() as { fragmentRoot?: unknown } | null;
  if (
    options?.fragmentId &&
    foundView &&
    highlightCtx?.fragmentRoot &&
    // hs:disable-next-line HS-1054
    (foundView as IIdentifiable) !== (highlightCtx.fragmentRoot as IIdentifiable)
  ) {
    foundView = undefined;
  }

  const foundViewHasGetBoundsInApp = !!(foundView && typeof (foundView as { getBoundsInApp?: unknown }).getBoundsInApp === 'function');
  const boundable = foundViewHasGetBoundsInApp ? foundView : getBoundableForHighlight(foundView);

  if (boundable) {
    try {
      let bounds: I2DRectangle | null = null;
      let boundsSource = '';

      // hs:disable-next-line HS-1103
      if (typeof (boundable as { getBoundsInApp?(): I2DRectangle }).getBoundsInApp === 'function') {
        try {
          bounds = (boundable as { getBoundsInApp(): I2DRectangle }).getBoundsInApp();
          boundsSource = 'getBoundsInApp';
        } catch {
          if (isSGNode(boundable)) {
            bounds = getSGBounds(boundable as Parameters<typeof getSGBounds>[0]);
            boundsSource = 'getSGBounds';
          }
        }
      }
      if (bounds == null && isSGNode(boundable)) {
        bounds = getSGBounds(boundable as Parameters<typeof getSGBounds>[0]);
        boundsSource = 'getSGBounds';
      }

      const cvCtx = getCvSearchContext();

      if (options?.highlightCell && cvCtx) {
        const ctx = cvCtx as { cv?: unknown; fragmentRoot?: unknown; cell?: unknown; row?: unknown };
        if (ctx.cell && ctx.fragmentRoot) {
          let fragTrans = [0, 0];
          try {
            const t = (ctx.fragmentRoot as { translation?: number[] })?.translation;
            fragTrans = Array.isArray(t) ? [Number(t[0]) || 0, Number(t[1]) || 0] : [0, 0];
          } catch { /* ignore */ }

          let rowHeaderHeight = 0;
          try {
            const row = ctx.row as { headerHeight?: number; rowHeaderHeight?: number } | undefined;
            if (row?.headerHeight != null) {
              rowHeaderHeight = Number(row.headerHeight) || 0;
            } else if (row?.rowHeaderHeight != null) {
              rowHeaderHeight = Number(row.rowHeaderHeight) || 0;
            }
          } catch { /* ignore */ }

          const cellSize = (ctx.cell as { cellSize?: number[] })?.cellSize || (ctx.row as { cellSize?: number[] })?.cellSize;
          if (cellSize && Array.isArray(cellSize) && cellSize.length >= 2) {
            bounds = {
              x: fragTrans[0],
              y: fragTrans[1],
              width: cellSize[0],
              height: cellSize[1],
            };
            boundsSource = 'cellContext';
          }
        }
      }

      if (bounds == null) {
        getMovableHighlighter().hide();
        return;
      }

      if (bounds && cvCtx && boundsSource === 'getSGBounds') {
        const ctx = cvCtx as { cv?: unknown; fragmentRoot?: unknown; cell?: unknown; row?: unknown };
        let rowHeaderHeight = 0;
        let hasVisibleHeader = false;
        try {
          const row = ctx.row as {
            headerHeight?: number;
            rowHeaderHeight?: number;
            headerAppearance?: string;
            settings?: { headerSettings?: { headerAppearance?: string; headerComponent?: string } };
            headerComponent?: string;
          } | undefined;
          if (row?.headerHeight != null) {
            rowHeaderHeight = Number(row.headerHeight) || 0;
          } else if (row?.rowHeaderHeight != null) {
            rowHeaderHeight = Number(row.rowHeaderHeight) || 0;
          }
          const headerAppearanceVal = row?.settings?.headerSettings?.headerAppearance ?? row?.headerAppearance ?? '';
          const headerComponent = row?.settings?.headerSettings?.headerComponent ?? row?.headerComponent ?? '';
          hasVisibleHeader = rowHeaderHeight > 0 &&
            headerComponent !== '' &&
            !headerAppearanceVal.endsWith('_');
        } catch { /* ignore */ }

        let cvTrans = [0, 0];
        try {
          if (ctx.cv) {
            const cvObj = ctx.cv as { renderer?: { translation?: number[] }; translation?: number[] };
            const t = (cvObj.renderer ?? cvObj) as { translation?: number[] };
            const trans = t?.translation;
            cvTrans = Array.isArray(trans) ? [Number(trans[0]) || 0, Number(trans[1]) || 0] : [0, 0];
          }
        } catch { /* ignore */ }

        let fragTrans = [0, 0];
        try {
          if (ctx.fragmentRoot) {
            const t = (ctx.fragmentRoot as { translation?: number[] })?.translation;
            fragTrans = Array.isArray(t) ? [Number(t[0]) || 0, Number(t[1]) || 0] : [0, 0];
          }
        } catch { /* ignore */ }

        let parentTraversalWorks = false;
        try {
          const n = boundable as { getParent?: () => unknown; GetParent?: () => unknown };
          const fn = n != undefined ? (n.getParent ?? n.GetParent) : undefined;
          if (fn != undefined) parentTraversalWorks = !!(fn as (this: unknown) => unknown).call(boundable);
        } catch { /* ignore */ }
        const isBoundableFragRoot = ctx.fragmentRoot && areSameNode(boundable, ctx.fragmentRoot);

        if (!parentTraversalWorks && !isBoundableFragRoot && (fragTrans[0] !== 0 || fragTrans[1] !== 0)) {
          bounds.x += fragTrans[0];
          bounds.y += fragTrans[1];
        }

        if (!parentTraversalWorks && !isBoundableFragRoot && rowHeaderHeight > 0) {
          bounds.y += rowHeaderHeight;
        }

        if (bounds.width === 50 && bounds.height === 50) {
          const cellSize = (ctx.cell as { cellSize?: number[] })?.cellSize;
          const cellW = cellSize?.[0] || (ctx.row as { cellSize?: number[] })?.cellSize?.[0];
          const cellH = cellSize?.[1] || (ctx.row as { cellSize?: number[] })?.cellSize?.[1];
          if (cellW && cellH) {
            bounds.width = cellW;
            bounds.height = cellH;
          }
        }

        if (!parentTraversalWorks && isBoundableFragRoot && hasVisibleHeader) {
          bounds.y += 30;
        }
      }

      getMovableHighlighter().update(bounds ?? undefined);
      getMovableHighlighter().show();
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[remote-debug-hs] highlightHsElementByHid error:', e);
      }
      getMovableHighlighter().hide();
    }
  } else {
    getMovableHighlighter().hide();
  }
}

// ===============================
// State data with defaults
// ===============================

function applyInheritanceDefaults(viewName: string, resultData: JsonData): void {
  const viewNamesToProcess: string[] = [];
  let currentViewName = viewName;

  while (currentViewName) {
    viewNamesToProcess.unshift(currentViewName);
    const currentDefaults = stateTypes[currentViewName];
    if (currentDefaults?.$extends && typeof currentDefaults.$extends === 'string') {
      currentViewName = currentDefaults.$extends;
    } else {
      break;
    }
  }

  const allDefaults: Record<string, { dataType: string; defaultValue: unknown }> = {};
  for (const viewNameToProcess of viewNamesToProcess) {
    const currentDefaults = stateTypes[viewNameToProcess];
    if (!currentDefaults) continue;

    for (const key in currentDefaults) {
      if (key === '$extends') {
        continue;
      }
      allDefaults[key] = currentDefaults[key] as { dataType: string; defaultValue: unknown };
    }
  }

  for (const key in allDefaults) {
    if (!(key in resultData)) {
      if (allDefaults[key].defaultValue === undefined) {
        const dataType = allDefaults[key].dataType;
        switch (dataType) {
          case 'string':
            resultData[key] = '';
            break;
          case 'number':
            resultData[key] = 0;
            break;
          case 'boolean':
            resultData[key] = false;
            break;
          case 'array':
            resultData[key] = [];
            break;
          case 'object':
            resultData[key] = {};
            break;
          default:
            resultData[key] = undefined;
            break;
        }
      } else {
        resultData[key] = allDefaults[key].defaultValue;
      }
    }
  }
}

export function getStateDataWithDefaultValues(data: JsonData, view: BaseView<ViewState>): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-hs] getStateDataWithDefaultValues');
  }
  if (!stateTypes) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-hs] getStateDataWithDefaultValues state types not found');
    }
    return data;
  }
  if (!data) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-hs] getStateDataWithDefaultValues data not found');
    }
    return {};
  }
  if (!view) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-hs] getStateDataWithDefaultValues view not found');
    }
    return data;
  }
  const constructorName = view.constructor.name;
  if (constructorName) {
    const viewName = constructorName.replace(/View$/, '');

    const resultData = { ...data };
    applyInheritanceDefaults(viewName, resultData);

    return resultData;
  } else {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-hs] getStateDataWithDefaultValues constructor name not found');
    }
    return data;
  }
}
