
/**
 * Remote Debug - Fragment panel
 *
 * ViewFragment serialization, dataMap inspection, and fragment child mapped properties.
 * Used by both the Fragment debug panel and CollectionView tree serialization.
 */

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { JsonData } from '../../async/AsyncApi';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import type { IBaseViewPrivate, IHosannaView } from '../../views/lib/view-api';
import { IViewFragmentDataMap } from '../../views/lib/AppConfig';
import { getPath } from '../FragmentUtils';
import { IViewFragmentProvider } from '../../views/lib/ViewFragmentProvider';
import { isSGNode, getDebuggerHid, getLastEmulatorSelection } from './remote-debug-utils';
import { getHSTreeData } from './remote-debug-hs';
import type { ISGNNode, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { BaseCollectionViewRow } from '@hs-src/hosanna-list/BaseCollectionViewRow';
import { BaseCollectionViewLayout } from '@hs-src/hosanna-list/BaseCollectionViewLayout';
import { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';

function isCollectionViewView(view: unknown): view is CollectionViewView {
  if (!view || typeof view !== 'object') return false;
  const v = view as Record<string, unknown>;
  return (
    typeof v.getRows === 'function' &&
    typeof v.getRowForIndex === 'function' &&
    v.focusedIndices != null
  );
}

// ===============================
// Helpers
// ===============================

function deriveFragmentCountsFromHierarchy(fragments: JsonData[]): {
  total: number;
  availableFragmentsById: Record<string, number>;
  createdFragmentsById: Record<string, number>;
} {
  const total = fragments.length;
  const createdFragmentsById: Record<string, number> = {};
  for (const f of fragments) {
    const styleKey = (f as { styleKey?: string }).styleKey ?? 'unknown';
    createdFragmentsById[styleKey] = (createdFragmentsById[styleKey] ?? 0) + 1;
  }
  return { total, availableFragmentsById: {}, createdFragmentsById };
}

function safeDataMapToPlainObject(dataMap: unknown): Record<string, unknown> | undefined {
  if (dataMap == null) return undefined;
  try {
    const result: Record<string, unknown> = {};
    const obj = dataMap as Record<string, unknown>;
    for (const k in obj) {
      try {
        const v = obj[k];
        if (v != null && typeof v === 'object' && typeof (v as object).constructor === 'function' && (v as { constructor?: { name?: string } }).constructor?.name !== 'Object') {
          const nested = safeDataMapToPlainObject(v);
          result[k] = nested ?? v;
        } else {
          result[k] = v;
        }
      } catch {
        result[k] = undefined;
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  } catch {
    return undefined;
  }
}

function findFirstCollectionView(rootView: BaseView<ViewState>): CollectionViewView | undefined {
  if (!rootView) return undefined;
  const stack: BaseView<ViewState>[] = [rootView];
  while (stack.length > 0) {
    const currentView = stack.pop()!;
    if (isCollectionViewView(currentView) && Array.isArray(currentView.getRows())) {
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

// ===============================
// Serialization (exported for remote-debug-cv CustomViewRow)
// ===============================

/**
 * Serializes a Hosanna view hierarchy (children only). Use for CustomViewRow.customView.
 * For SG node trees (fragment.view), use serializeFragmentSGTree.
 */
export function serializeFragmentHosannaViewTree(
  view: IHosannaView<ViewState>,
  dataMapViewsById: Record<string, unknown> | undefined,
  depth: number = 0
): JsonData | undefined {
  // if (depth === 0) console.debug('[remote-debug-fragment] serializeFragmentHosannaViewTree');
  if (depth > 5 || !view) return undefined;

  let mappedKey = '';
  if (dataMapViewsById) {
    const vHid = getDebuggerHid(view);
    for (const key in dataMapViewsById) {
      const mappedView = dataMapViewsById[key] as { _hid?: string };
      const mappedHid = mappedView ? getDebuggerHid(mappedView) : undefined;
      if (mappedView && mappedHid === vHid) {
        mappedKey = key;
        break;
      }
    }
  }

  const viewName = view.constructor.name ?? 'View';

  const viewChildren = view.children;
  const childViews: IHosannaView<ViewState>[] = [];
  if (viewChildren && Array.isArray(viewChildren)) {
    for (const child of viewChildren) {
      const c = child as IHosannaView<ViewState>;
      const cHid = getDebuggerHid(c);
      if (child && cHid != null && !childViews.some((x) => getDebuggerHid(x) === cHid)) {
        childViews.push(c);
      }
    }
  }

  const children: JsonData[] = [];
  for (const child of childViews) {
    const childData = getHSTreeData(child as BaseView<ViewState>);
    if (childData && typeof childData === 'object' && Object.keys(childData).length > 0) {
      children.push(childData);
    }
  }

  return {
    id: view.id ?? getDebuggerHid(view) ?? mappedKey,
    _hid: getDebuggerHid(view),
    label: viewName,
    children: children.length > 0 ? children : undefined,
  };
}

type FragmentTree = JsonData & { children?: JsonData[] };

export function serializeFragmentSGTree(
  node: unknown,
  dataMapViewsById: Record<string, unknown> | undefined,
  depth: number = 0
): FragmentTree | undefined {
  // if (depth === 0) console.debug('[remote-debug-fragment] serializeFragmentSGTree');
  if (depth > 5 || !node) return undefined;
  if (!isSGNode(node)) return undefined;

  try {
    const sgNode = node as ISGNNode;
    const mappedKey = dataMapViewsById && sgNode.id
      ? Object.keys(dataMapViewsById).find((k) => (dataMapViewsById[k] as { id?: string })?.id === sgNode.id) ?? ''
      : '';
    const label = sgNode.subtype();
    const image = serializePosterImageState(sgNode, label);

    const childNodes: JsonData[] = [];
    const childCount = sgNode.getChildCount();
    if (childCount > 0) {
      const sgChildren = sgNode.getChildren(-1, 0);
      if (Array.isArray(sgChildren)) {
        for (const child of sgChildren) {
          if (child) {
            const serialized = serializeFragmentSGTree(child, dataMapViewsById, depth + 1);
            if (serialized) childNodes.push(serialized);
          }
        }
      }
    }

    return {
      id: sgNode.id ?? mappedKey,
      _hid: getDebuggerHid(sgNode as { _hid?: string }),
      label,
      ...(image ? { image } : {}),
      children: childNodes.length > 0 ? childNodes : undefined,
    };
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-fragment] serializeFragmentSGTree error:', e);
    }
    return undefined;
  }
}

function serializePosterImageState(node: ISGNNode, subtype: string): JsonData | undefined {
  if (subtype !== 'Poster') return undefined;
  try {
    const poster = node as ISGNPoster;
    if (typeof poster.uri !== 'string' || poster.uri.trim().length === 0) return undefined;
    return {
      uri: poster.uri,
      loadStatus: poster.loadStatus ?? 'none',
      width: poster.width ?? 0,
      height: poster.height ?? 0,
      loadWidth: poster.loadWidth ?? 0,
      loadHeight: poster.loadHeight ?? 0,
      bitmapWidth: poster.bitmapWidth ?? 0,
      bitmapHeight: poster.bitmapHeight ?? 0,
    };
  } catch {
    return undefined;
  }
}

/**
 * Serializes a view hierarchy (children + subViews). Generic fallback when serializeFragmentSGTree
 * returns empty. Use for fragment.view when SG tree has no children but view has Hosanna children.
 */
export function serializeFragmentView(
  view: unknown,
  dataMapViewsById: Record<string, unknown> | undefined,
  depth: number = 0
): FragmentTree | undefined {
  // if (depth === 0) console.debug('[remote-debug-fragment] serializeFragmentView');
  if (depth > 5 || !view) return undefined;

  const v = view as { _hid?: string; constructor?: { name?: string }; children?: unknown[]; subViews?: unknown[]; id?: string };
  let mappedKey = '';
  if (dataMapViewsById) {
    const vHid = getDebuggerHid(v);
    for (const key in dataMapViewsById) {
      const mappedView = dataMapViewsById[key] as { _hid?: string };
      const mappedHid = mappedView ? getDebuggerHid(mappedView) : undefined;
      if (mappedView && mappedHid === vHid) {
        mappedKey = key;
        break;
      }
    }
  }

  const viewName = v?.constructor?.name ?? 'View';

  const allChildViews: unknown[] = [];
  const viewChildren = v.children;
  if (viewChildren && Array.isArray(viewChildren)) {
    for (const child of viewChildren) {
      const c = child as { _hid?: string };
      const cHid = getDebuggerHid(c);
      if (child && cHid != null && !allChildViews.some((x) => getDebuggerHid(x as { _hid?: string }) === cHid)) {
        allChildViews.push(child);
      }
    }
  }

  const viewSubViews = v.subViews;
  if (viewSubViews && Array.isArray(viewSubViews)) {
    for (const subView of viewSubViews) {
      const s = subView as { _hid?: string };
      const sHid = getDebuggerHid(s);
      if (subView && sHid != null && !allChildViews.some((x) => getDebuggerHid(x as { _hid?: string }) === sHid)) {
        allChildViews.push(subView);
      }
    }
  }

  const children = allChildViews
    .map((child: unknown) => serializeFragmentView(child, dataMapViewsById, depth + 1))
    .filter(Boolean);

  return {
    id: v?.id ?? getDebuggerHid(v) ?? mappedKey,
    _hid: getDebuggerHid(v),
    label: viewName,
    children: children.length > 0 ? (children as JsonData[]) : undefined,
  };
}

// ===============================
// Fragment debug serialization
// ===============================

/**
 * Resolves `${data.X}` bindings from a dataMap against a content item.
 * Returns a map of childId → field → { path, value } for every binding.
 * Shared between Fragment panel serialization and CollectionView cell enrichment.
 */
export function computeDataMapValues(
  dataMapData: Record<string, Record<string, string>> | undefined,
  content: unknown
): Record<string, Record<string, { path: string; value: unknown }>> | undefined {
  if (content == null || !dataMapData || typeof dataMapData !== 'object') return undefined;
  try {
    const result: Record<string, Record<string, { path: string; value: unknown }>> = {};
    for (const childId of Object.keys(dataMapData)) {
      const fieldMap = dataMapData[childId];
      if (fieldMap && typeof fieldMap === 'object') {
        const values: Record<string, { path: string; value: unknown }> = {};
        for (const field of Object.keys(fieldMap)) {
          const dataPath = fieldMap[field];
          const pathStr = typeof dataPath === 'string' ? dataPath : String(dataPath);
          const value = getPath(content, pathStr);
          // Bound nodes are references, not JSON data. Keep parent/observer graphs off the wire.
          if (isSGNode(value)) {
            const node = value as ISGNNode;
            values[field] = { path: pathStr, value: { id: node.id, _hid: getDebuggerHid(node), subtype: node.subtype() } };
          } else {
            values[field] = { path: pathStr, value };
          }
        }
        result[childId] = values;
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Same payload shape as the Fragment debug panel / browser extension: `dataMap`, `dataMapValues`,
 * `dataMapViewsById`, `view`, `owner`, row/cell indices, etc.
 *
 * **`dataMapValues` is resolved only on Web** when `ownerView` is provided (historical extension behavior).
 * Device-only enrichment (e.g. GetCollectionView on Roku) is done in `remote-debug-cv`, not here, so this
 * path stays stable for the extension.
 */
export function serializeFragmentForDebug(
  fragment: unknown,
  ownerView?: BaseView<ViewState>,
  rowIndex?: number,
  cellIndex?: number,
  rowTitle?: string
) {
  const frag = fragment as {
    dataMap?: { data?: Record<string, Record<string, string>> };
    dataMapViewsById?: Record<string, unknown>;
    viewsById?: Record<string, unknown>;
    callbacks?: Record<string, unknown>;
    specificViewCallbacks?: Record<string, unknown>;
    id?: string;
    styleKey?: string;
    viewStatus?: unknown;
    $supportsDataMap?: unknown;
    view?: { id?: string; _hid?: string; visible?: boolean; translation?: unknown; scale?: unknown; opacity?: unknown };
  };

  let dataMapValues: Record<string, Record<string, { path: string; value: unknown }>> | undefined;
  if (ownerView && AppUtils.getPlatform() === PlatformType.Web) {
    const ownerWithItem = ownerView as unknown as BaseView<ViewState> & { item?: unknown };
    const content = ownerWithItem.item != null ? ownerWithItem.item : undefined;
    dataMapValues = computeDataMapValues(frag?.dataMap?.data, content);
  }

  const safeGetConstructorName = (obj: unknown): string | undefined => {
    try {
      const c = (obj as { constructor?: { name?: string } })?.constructor;
      return c?.name;
    } catch {
      return undefined;
    }
  };
  const serializeViewMap = (dmv: Record<string, unknown> | undefined): { key: string; view: { id?: string; _hid?: string; constructor?: string } }[] | undefined => {
    if (!dmv) return undefined;
    try {
      const keys = Object.keys(dmv);
      return keys.map((key: string) => ({
        key,
        view: {
          id: (dmv[key] as { id?: string })?.id,
          _hid: getDebuggerHid(dmv[key] as { _hid?: string }),
          constructor: safeGetConstructorName(dmv[key]),
        },
      }));
    } catch {
      return undefined;
    }
  };
  const getCallbackKeys = (cb: unknown): string[] | undefined => {
    if (!cb || typeof cb !== 'object') return undefined;
    try {
      const keys = Object.keys(cb as object);
      return keys.length > 0 ? keys : undefined;
    } catch {
      return undefined;
    }
  };

  const callbacksSerialized = getCallbackKeys(frag?.callbacks);
  let specificViewCallbacksKeys: string[] = [];
  if (frag?.specificViewCallbacks) {
    try {
      specificViewCallbacksKeys = Object.keys(frag.specificViewCallbacks);
    } catch {
      // keep empty
    }
  }
  const safeDataMap = safeDataMapToPlainObject(frag?.dataMap) ?? undefined;
  const dataMapViewsByIdSerialized = serializeViewMap(frag?.dataMapViewsById);
  const viewsByIdSerialized = serializeViewMap(frag?.viewsById);

  let viewData: JsonData | undefined;
  if (frag?.view) {
    viewData = {
      id: frag.view?.id,
      _hid: getDebuggerHid(frag.view),
      constructor: safeGetConstructorName(frag.view),
      visible: frag.view?.visible,
      translation: frag.view?.translation,
      scale: frag.view?.scale,
      opacity: frag.view?.opacity,
    };
  }

  let ownerData: JsonData | undefined;
  if (ownerView) {
    try {
      ownerData = {
        id: ownerView?.id,
        _hid: getDebuggerHid(ownerView),
        constructor: safeGetConstructorName(ownerView),
        type: 'fragmentOwner',
      };
    } catch {
      ownerData = { error: 'Owner serialization failed', type: 'fragmentOwner' };
    }
  }

  const fragmentData = {
    id: frag?.id,
    styleKey: frag?.styleKey,
    viewStatus: frag?.viewStatus,
    $supportsDataMap: frag?.$supportsDataMap,
    rowIndex: rowIndex ?? -1,
    cellIndex: cellIndex ?? -1,
    rowTitle: rowTitle ?? '',
    dataMap: safeDataMap,
    dataMapValues,
    dataMapViewsById: dataMapViewsByIdSerialized,
    viewsById: viewsByIdSerialized,
    callbacks: callbacksSerialized ? { keys: callbacksSerialized } : undefined,
    specificViewCallbacks: specificViewCallbacksKeys.length > 0 ? { keys: specificViewCallbacksKeys } : undefined,
    view: viewData,
    owner: ownerData,
  };
  return fragmentData;
}

type DebugFragment = ReturnType<typeof serializeFragmentForDebug>;

function getFragmentsForFocusedRow(cv: CollectionViewView): { fragments: DebugFragment[]; debug: JsonData } {
  const fragments: DebugFragment[] = [];
  const debug: JsonData = {};
  try {
    const focusedRowIndex = cv.focusedIndices?.[0] ?? 0;
    debug.focusedRowIndex = focusedRowIndex;
    const rows = cv.getRows();
    debug.rowsCount = rows?.length ?? 0;

    const row = cv.getRowForIndex(focusedRowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row) {
      debug.error = 'Row not found at focusedRowIndex';
      return { fragments, debug };
    }
    debug.rowHid = getDebuggerHid(row);
    debug.rowConstructor = row.constructor?.name ?? '';

    const data: { title?: string; label?: string; name?: string } | undefined = row.content?.data;
    const rowTitle = data?.title ?? data?.label ?? data?.name ?? '';

    debug.rowTitle = rowTitle;

    const renderedCells = row.getLayoutRenderedCells();

    debug.hasGetLayoutRenderedCells = true;
    debug.hasLayoutRenderedCells = !!(row.layout?.renderedCells);
    debug.renderedCellsCount = renderedCells?.length ?? 0;

    if (renderedCells && Array.isArray(renderedCells)) {
      let cellsWithFragment = 0;
      let cellsSkipped = 0;
      for (let i = 0; i < renderedCells.length; i++) {
        const cell = renderedCells[i];
        const viewFragment = (cell as DynamicCell)?.viewFragment;
        if (viewFragment) {
          cellsWithFragment++;
          try {
            fragments.push(serializeFragmentForDebug(viewFragment, cell as unknown as BaseView<ViewState>, focusedRowIndex, i, rowTitle));
          } catch (e) {
            cellsSkipped++;
            debug.lastSerializeError = String(e);
          }
        }
      }
      debug.cellsWithFragment = cellsWithFragment;
      debug.cellsSkipped = cellsSkipped;
    } else {
      debug.error = 'renderedCells not an array or empty';
    }
  } catch (e) {
    debug.exception = String(e);
  }
  return { fragments, debug };
}

// ===============================
// Public API
// ===============================

export function getFragmentData(view: BaseView<ViewState>) {
  // console.debug('[remote-debug-fragment] getFragmentData');
  let fragments: DebugFragment[] = [];
  let focusedRowIndex: number | undefined;
  let debug: JsonData = {};

  const cv = findFirstCollectionView(view);
  debug.cvFound = !!cv;
  if (cv) {
    debug.cvHid = getDebuggerHid(cv);
    debug.cvConstructor = cv.constructor?.name ?? '';
    focusedRowIndex = cv.focusedIndices?.[0];
    const result = getFragmentsForFocusedRow(cv);
    fragments = result.fragments;
    debug = { ...debug, ...result.debug };
  }

  let fragmentCounts: { total: number; availableFragmentsById: Record<string, number>; createdFragmentsById: Record<string, number> };
  try {
    const viewFragmentProvider = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
    fragmentCounts = viewFragmentProvider.getFragmentCounts();
    if (fragmentCounts.total === 0 && fragments.length > 0) {
      fragmentCounts = deriveFragmentCountsFromHierarchy(fragments);
    }
  } catch (error) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-fragment] getFragmentData ViewFragmentProvider unavailable, deriving stats from view hierarchy:', error);
    }
    fragmentCounts = deriveFragmentCountsFromHierarchy(fragments);
  }

  return {
    fragmentCounts,
    focusedRowIndex,
    fragments,
    debug,
  };
}

export function getFragmentDataForView(
  rootView: BaseView<ViewState>,
  view: unknown
): { dataMap: unknown; dataMapValues?: Record<string, Record<string, { path: string; value: unknown }>> } | null {
  // console.debug('[remote-debug-fragment] getFragmentDataForView');
  const viewHid = getDebuggerHid(view as { _hid?: string });
  if (!viewHid) return null;
  if (AppUtils.getPlatform() !== PlatformType.Web) return null;
  const { fragments } = getFragmentData(rootView);
  for (const f of fragments) {
    if (getDebuggerHid(f.owner) === viewHid || getDebuggerHid(f.view) === viewHid) {
      return {
        dataMap: f.dataMap,
        ...(f.dataMapValues != null && Object.keys(f.dataMapValues).length > 0 ? { dataMapValues: f.dataMapValues } : {}),
      };
    }
  }
  return null;
}

function getCurrentValue(section: 'data' | 'view' | 'fn', mappingPath: string, viewInstance: BaseView<ViewState>, propertyName: string): string {
  try {
    const viewIsObject = typeof viewInstance === 'object';
    const viewIsSGNode = isSGNode(viewInstance);
    if (viewInstance && (viewIsObject || viewIsSGNode) && propertyName) {
      const possibleKeys = [
        propertyName,
        `_${propertyName}`,
        propertyName.charAt(0).toUpperCase() + propertyName.slice(1),
        `_${propertyName.charAt(0).toUpperCase() + propertyName.slice(1)}`
      ];

      const viewRecord = viewInstance as unknown as Record<string, unknown>;
      for (const key of possibleKeys) {
        if (key in viewInstance) {
          return String(viewRecord[key]);
        }
      }

      const r = viewInstance.renderer;
      if (r != null) {
        const rRecord = r as unknown as Record<string, unknown>;
        for (const key of possibleKeys) {
          if (key in r) {
            return String(rRecord[key]);
          }
        }
      }

      const viewDebug = viewInstance as unknown as IBaseViewPrivate;
      if (viewDebug._state != null) {
        const state = viewDebug._state;
        for (const key of possibleKeys) {
          if (key in state) {
            return String(state[key]);
          }
        }
      }
    }

    if (section === 'fn') {
      return `[Function: ${mappingPath}]`;
    }

  } catch (error) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-fragment] getCurrentValue failed for', section + ':' + mappingPath, error);
    }
    return `[Error: ${String(error) || 'Unknown error'}]`;
  }

  return 'undefined';
}

function extractMappedPropertiesForView(
  mappedKey: string,
  dataMap: IViewFragmentDataMap,
  viewInstance: BaseView<ViewState>
): JsonData[] {

  const result: JsonData[] = [];
  const sections = ['data', 'view', 'fn'] as const;

  for (const section of sections) {
    const sectionData = dataMap[section];
    if (!sectionData) continue;

    const viewMapping = sectionData[mappedKey];
    if (viewMapping && typeof viewMapping === 'object') {
      for (const [propertyName, mappingPath] of Object.entries(viewMapping)) {
        const currentValue = getCurrentValue(section, mappingPath as string, viewInstance, propertyName);

        result.push({
          propertyName,
          source: section,
          path: mappingPath as string,
          currentValue
        });
      }
    }
  }
  return result;
}

/** Returns all mapped properties from a fragment (for all views in dataMapViewsById). Used when cell is clicked. */
export function getMappedPropertiesFromFragment(
  fragment: { dataMap?: IViewFragmentDataMap; dataMapViewsById?: Record<string, unknown> }
): JsonData[] {
  const result: JsonData[] = [];
  if (!fragment.dataMapViewsById || !fragment.dataMap) return result;
  for (const [mappedKey, viewData] of Object.entries(fragment.dataMapViewsById)) {
    const mappedProperties = extractMappedPropertiesForView(
      mappedKey,
      fragment.dataMap,
      viewData as unknown as BaseView<ViewState>
    );
    result.push(...mappedProperties);
  }
  return result;
}

export function getFragmentChildMappedProperties(body: { _hid: string }, view: BaseView<ViewState>): JsonData {
  // console.debug('[remote-debug-fragment] getFragmentChildMappedProperties', { _hid: body?._hid });
  if (!view || !body._hid) {
    return [];
  }

  try {
    const viewFragmentProvider = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
    let fragment = viewFragmentProvider.getViewFragmentByChildHid(body._hid);
    let effectiveHid = body._hid;

    // When extension passes wrong HID (e.g. SG node id "6"/"3" or focused view), retry with emulator selection
    if (!fragment) {
      const emulatorSel = getLastEmulatorSelection();
      if (emulatorSel?._hid && emulatorSel._hid !== body._hid) {
        fragment = viewFragmentProvider.getViewFragmentByChildHid(emulatorSel._hid);
        if (fragment) effectiveHid = emulatorSel._hid;
      }
    }

    if (!fragment) {
      if (__REMOTE_LOGGING__) {
        console.warn('[remote-debug-fragment] getFragmentChildMappedProperties no fragment found for HID:', body._hid);
      }
      return [];
    }

    const result: JsonData[] = [];

    if (fragment.dataMapViewsById) {
      for (const [mappedKey, viewData] of Object.entries(fragment.dataMapViewsById)) {
        const vdHid = getDebuggerHid(viewData as { _hid?: string });
        if (vdHid === effectiveHid) {
          const mappedProperties = extractMappedPropertiesForView(
            mappedKey,
            fragment.dataMap,
            viewData as unknown as BaseView<ViewState>
          );
          result.push(...mappedProperties);
          break;
        }
      }
    }

    return result;
  } catch (error) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-fragment] getFragmentChildMappedProperties error:', error);
    }
    return [];
  }
}
