
import { ISGNNode, ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IIdentifiable, roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../../async/AsyncApi';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import type { IHosannaView } from '../../views/lib/view-api';
import {
  safe_set_path,
  getSGBounds,
  deepCopySafe,
  safe_get_path_not_nested,
  getStickyHighlighter,
  getMovableHighlighter,
  getErrorsList,
  getDebuggerHid,
} from './remote-debug-utils';
import { findNode, safeParseInt } from '@hs-src/hosanna-ui/views/lib/utils';

// Re-export for consumers
export { isSGNode } from './remote-debug-utils';

// ===============================
// Interfaces (SG-specific)
// ===============================

interface IBoundViewStub {
  id?: string;
  _hid?: string;
  compositeView?: boolean;
  _cacheKey?: string;
  constructor?: { name?: string };
}

interface IIdentifiableLike {
  id?: string;
  _hid?: string;
}

// ===============================
// Node accessors
// ===============================

export function getNodeId(node: ISGNNode | undefined): string {
  // console.debug('[remote-debug-sg] getNodeId', { hasNode: node != undefined });
  if (node == undefined) return '';
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hid = (node as any)._hid;
    if (hid != undefined && hid !== '') return hid;
    const id = node.id;
    return id != undefined ? String(id) : '';
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] getNodeId error:', e);
    }
    return '';
  }
}

export function getNodeBoundView(node: ISGNNode): IBoundViewStub | IHosannaView<ViewState> | undefined {
  // console.debug('[remote-debug-sg] getNodeBoundView', { nodeId: getNodeId(node) });
  try {
    const bv = node.boundView;
    return bv != undefined ? (bv as IBoundViewStub | IHosannaView<ViewState>) : undefined;
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] getNodeBoundView error:', e);
    }
    return undefined;
  }
}

// ===============================
// Color conversion
// ===============================

/** Parses a 2-char hex string to 0-255. Returns fallback for invalid input. Avoids parseInt (HS-1105). */
function parseHexByte(s: string, fallback: number): number {
  if (s.length < 2) return fallback;
  const hi = hexDigitVal(s.charCodeAt(0));
  const lo = hexDigitVal(s.charCodeAt(1));
  if (hi < 0 || lo < 0) return fallback;
  return (hi << 4) | lo;
}

function hexDigitVal(c: number): number {
  if (c >= 48 && c <= 57) return c - 48; // 0-9
  if (c >= 65 && c <= 70) return c - 55; // A-F
  if (c >= 97 && c <= 102) return c - 87; // a-f
  return -1;
}

function convertIntColorToHex(colorValue: unknown): unknown {
  if (typeof colorValue !== 'number' || !Number.isFinite(colorValue)) {
    return colorValue;
  }
  const aabbggrr = (colorValue < 0 ? colorValue + (4294967296 as roLongInteger) : colorValue) as roLongInteger;
  const isAABBGGRR = aabbggrr > 0xffffff && aabbggrr <= (0xffffffff as roLongInteger);
  const isRGB = colorValue >= 0 && colorValue <= 0xffffff;

  if (!isAABBGGRR && !isRGB) return colorValue;

  let r: number, g: number, b: number, a: number;

  if (isAABBGGRR) {
    r = aabbggrr & 0xFF;
    g = (aabbggrr >> 8) & 0xFF;
    b = (aabbggrr >> 16) & 0xFF;
    a = (aabbggrr >> 24) & 0xFF;
  } else {
    r = (colorValue >> 16) & 0xFF;
    g = (colorValue >> 8) & 0xFF;
    b = colorValue & 0xFF;
    a = 0xFF;
  }

  const hexChars = '0123456789abcdef';
  const toHex = (val: number) => hexChars[(val >> 4) & 0xF] + hexChars[val & 0xF];
  return `#${toHex(r)}${toHex(g)}${toHex(b)}${toHex(a)}`;
}

/**
 * Converts hex color string (e.g. "#ff0000" or "#ff0000ff") to AABBGGRR integer for SG nodes.
 * Used when setting color fields from the debugger extension.
 */
function convertHexToIntColor(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const hex = value.trim();
  if (!hex.startsWith('#') || hex.length < 7) return value;
  const digits = hex.slice(1);
  let r: number, g: number, b: number, a: number;
  if (digits.length >= 8) {
    r = parseHexByte(digits.slice(0, 2), 0);
    g = parseHexByte(digits.slice(2, 4), 0);
    b = parseHexByte(digits.slice(4, 6), 0);
    a = parseHexByte(digits.slice(6, 8), 255);
  } else {
    r = parseHexByte(digits.slice(0, 2), 0);
    g = parseHexByte(digits.slice(2, 4), 0);
    b = parseHexByte(digits.slice(4, 6), 0);
    a = 255;
  }
  return (a << 24) | (b << 16) | (g << 8) | r;
}

// ===============================
// SG tree serialization
// ===============================

function serializeSGNodeTree(node: ISGNNode): JsonData {
  let parentId = '';
  let sgNodeHid = '';
  let sgNodeId = '';
  let nodeLabel = 'SGNode';
  let isComposite = false;

  try {
    const parent = node.getParent();
    parentId = parent != undefined ? getNodeId(parent) : '';
    // Get SG node's _hid (debugger ID like "dbg_123")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sgNodeHid = String((node as any)._hid || '');
    // Get SG node's id (Hosanna view's hid, set by BaseView: renderer.id = this._hid)
    sgNodeId = String(node.id || '');
    nodeLabel = node.subtype();
    const boundView = getNodeBoundView(node);
    if (boundView != undefined) {
      const bv = boundView as { compositeView?: boolean };
      isComposite = Boolean(bv.compositeView);
    }
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] serializeSGNodeTree error reading node:', e);
    }
  }

  const nodeData: JsonData = {
    id: sgNodeId || sgNodeHid,
    _hid: sgNodeHid || sgNodeId,
    parentId,
    children: [] as JsonData[],
    isCompositeView: isComposite,
    label: nodeLabel,
  };

  // Use getChildCount + getChild(i) for Roku compatibility (getChildren may return non-iterable roArray)
  // Do not compare node.getChildCount (HS-1104: can crash on Roku); call inside try and catch if missing.
  let childCount = 0;
  try {
    childCount = node.getChildCount();
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] serializeSGNodeTree getChildCount error:', e);
    }
  }

  // Same SG node can appear twice in `children` (e.g. re-insert without full reparent on some paths).
  // Some platforms may also surface the same logical id twice with distinct wrapper refs.
  // Serialize each child once per parent: by reference, then by sibling _hid/id.
  const seenChildRefs = new Set<ISGNNode>();
  const seenSiblingHids = new Set<string>();

  const tryAppendSerializedChild = (child: ISGNNode | undefined): void => {
    if (!child) return;
    if (seenChildRefs.has(child)) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hid = String((child as any)._hid || child.id || '');
    if (hid !== '' && seenSiblingHids.has(hid)) return;
    seenChildRefs.add(child);
    if (hid !== '') seenSiblingHids.add(hid);
    try {
      (nodeData.children as JsonData[]).push(serializeSGNodeTree(child));
    } catch (e) {
      seenChildRefs.delete(child);
      if (hid !== '') seenSiblingHids.delete(hid);
      if (__REMOTE_LOGGING__) {
        console.error('[remote-debug-sg] serializeSGNodeTree child error:', e);
      }
    }
  };

  if (childCount > 0) {
    for (let i = 0; i < childCount; i++) {
      try {
        tryAppendSerializedChild(node.getChild(i));
      } catch (e) {
        if (__REMOTE_LOGGING__) {
          console.error('[remote-debug-sg] serializeSGNodeTree child error:', e);
        }
      }
    }
  } else {
    // Fallback: try getChildren when getChildCount is 0 or unavailable (e.g. Web)
    try {
      const rawChildren = node.getChildren(-1, 0);
      const arr = Array.isArray(rawChildren) ? rawChildren : [];
      for (const child of arr) {
        tryAppendSerializedChild(child);
      }
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[remote-debug-sg] serializeSGNodeTree getChildren error:', e);
      }
    }
  }

  return nodeData;
}

function serializeSGNode(node: ISGNNode, isShort: boolean = false): JsonData {
  const parent = node.getParent();
  const parentId = getNodeId(parent);
  const parentHid = parent != undefined ? (getNodeId(parent) || (parent as IIdentifiableLike)._hid || parent.id || '') : '';
  const nodeId = getNodeId(node) || node.id || 'no-id';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodeHid = String((node as any)._hid ?? nodeId);

  const nodeData: JsonData = {
    id: nodeId,
    _hid: nodeHid,
    parentId,
    parentHid: parentHid || parentId,
    children: [] as JsonData[],
  };

  if (isShort) {
    const rawChildren = node.getChildren(-1, 0);
    const children: ISGNNode[] = Array.isArray(rawChildren)
      ? (rawChildren.filter((child) => !!child) as ISGNNode[])
      : [];
    const seenHids = new Set<string>();
    const uniqueChildren = children.filter((child: ISGNNode) => {
      const hid = getNodeId(child) || (child as IIdentifiableLike)._hid || child.id || '';
      if (!hid) return true;
      if (seenHids.has(hid)) return false;
      seenHids.add(hid);
      return true;
    });
    let nodeSubtype = '';
    try {
      nodeSubtype = node.subtype ? String(node.subtype()) : '';
    } catch {
      // ignore
    }
    const bv = getNodeBoundView(node);
    (nodeData as JsonData).isCompositeView = (bv != undefined && (bv as { compositeView?: boolean })?.compositeView) ?? false;
    (nodeData as JsonData).item = { summaryInfo: {} };
    (nodeData as JsonData).label = nodeSubtype;
    (nodeData as JsonData).parentId = parentId;

    for (const child of uniqueChildren) {
      (nodeData.children as JsonData[]).push(serializeSGNode(child, isShort));
    }
    return nodeData;
  }

  let nodeSubtype = '';
  try {
    nodeSubtype = node.subtype ? String(node.subtype()) : '';
  } catch {
    // ignore
  }

  let fields: string[] = [];
  try {
    fields = node.Keys();
  } catch {
    // ignore
  }
  const fieldsData: JsonData = {};
  for (const field of fields) {
    try {
      let fieldValue = node.getField(field);
      if (field.toLowerCase().includes('color') && typeof fieldValue === 'number') {
        fieldValue = convertIntColorToHex(fieldValue);
      }
      fieldsData[field] = fieldValue;
    } catch {
      // Skip field
    }
  }

  let isInFocusChain = false;
  try {
    isInFocusChain = node.isInFocusChain ? node.isInFocusChain() : false;
  } catch {
    // ignore
  }

  const result: JsonData = {
    ...nodeData,
    ...fieldsData,
    label: nodeSubtype,
    isInFocusChain,
    focusable: node.focusable,
    focusedChild: node.focusedChild,
  };

  const bv = getNodeBoundView(node);
  if (bv != undefined) {
    const bvShape = bv as { id?: string; _hid?: string; _cacheKey?: string; constructor?: { name?: string } };
    result.boundView = {
      id: bvShape.id,
      _hid: bvShape._hid,
      _cacheKey: bvShape._cacheKey != undefined ? bvShape._cacheKey : (bvShape.constructor != undefined ? bvShape.constructor.name : '') || ''
    };
  }

  if (node.getChildCount()) {
    for (let i = 0; i < node.getChildCount(); i++) {
      const child = node.getChild(i);
      (result.children as JsonData[]).push({ id: child?.id });
    }
  }
  return result;
}

// ===============================
// Public SG API
// ===============================

export function getRemoteSGViewData(scene: ISGNScene, isShort: boolean = false): unknown {
  return serializeSGNode(scene as unknown as ISGNNode, isShort);
}

export function getSGTreeData(scene: ISGNScene): JsonData {
  const sceneNode = scene as unknown as ISGNNode;
  try {
    const result = serializeSGNodeTree(sceneNode);
    return result;
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] getSGTreeData error:', e);
    }
    return {
      id: 'error',
      _hid: 'error',
      parentId: '',
      parentHid: '',
      children: [],
      label: 'Error',
      isCompositeView: false,
    };
  }
}

export function updateSGFields(
  data: { id: string; _hid?: string; path: string; field: string; value: unknown },
  scene: ISGNScene
): JsonData {
  const lookupId = data._hid ?? data.id;
  if (lookupId == undefined || lookupId === '') {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-sg] updateSGFields missing id/_hid');
    }
    return { isOk: false, sourceCommand: data, error: 'Missing id or _hid' };
  }

  let node: ISGNNode | undefined;
  if (lookupId.startsWith('path:')) {
    node = findSGNodeByPath(scene, lookupId.slice(5));
  } else {
    node = findSGNodeByIdOrHid(scene, data.id, data._hid);
  }
  if (!node) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-sg] updateSGFields node not found:', data.id);
    }
    return { isOk: false, sourceCommand: data, error: 'Node not found' };
  }

  let sgPath = data.path;
  const isStatePath = data.path.startsWith('state|');
  if (isStatePath) {
    sgPath = data.path.substring('state|'.length);
  }

  // Convert hex color strings to AABBGGRR integer when setting color fields
  let value = data.value;
  if (data.field.toLowerCase().includes('color') && typeof value === 'string' && value.trim().startsWith('#')) {
    value = convertHexToIntColor(value);
  }

  try {
    const result = safe_set_path(sgPath, data.field, value, node);
    if ((result as JsonData & { isOk?: boolean }).isOk === false) {
      const err = (result as JsonData & { error?: string }).error;
      return { isOk: false, sourceCommand: data, error: err ?? 'setField failed' };
    }
    return { isOk: true, sourceCommand: data };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] updateSGFields error:', e);
    }
    return { isOk: false, sourceCommand: data, error: msg };
  }
}

// ===============================
// Find SG nodes
// ===============================

function searchSGNodeByHid(node: ISGNGroup, targetHid: string): ISGNGroup | undefined {
  if (!node) return undefined;

  if ((node as IIdentifiable)._hid === targetHid || (node as IIdentifiable)._hid === `_sg_${targetHid}`) {
    return node;
  }
  const children = node.getChildren?.(-1, 0);
  if (!Array.isArray(children)) return undefined;
  for (const child of children) {
    const result = searchSGNodeByHid(child, targetHid);
    if (result) return result;
  }
  return undefined;
}

export function findSGNodeByHid(scene: ISGNScene, targetHid: string): ISGNGroup | undefined {
  // console.debug('[remote-debug-sg] findSGNodeByHid', { targetHid });
  if (!scene || !targetHid) return undefined;
  return searchSGNodeByHid(scene, targetHid);
}

/**
 * Find SG node by path (e.g. "1-1-1-0-1-0-8-0") - child indices from scene root.
 * Used when extension sends path:... because tree node lacked _hid.
 */
function findSGNodeByPath(scene: ISGNScene, pathStr: string): ISGNNode | undefined {
  if (!scene || !pathStr) return undefined;
  const indices = pathStr.split('-').map((s) => safeParseInt(s, 10));
  if (indices.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  let node: ISGNNode = scene as unknown as ISGNNode;
  for (const i of indices) {
    const children = node.getChildren?.(-1, 0);
    if (!Array.isArray(children) || i >= children.length) return undefined;
    const child = children[i];
    if (!child) return undefined;
    node = child;
  }
  return node;
}

/**
 * Find SG node by id or _hid. Prefers _hid lookup (unique) over findNode(id) which matches node.id
 * and can return wrong node when id is duplicated (e.g. fragment_19.poster and fragment_20.poster).
 */
export function findSGNodeByIdOrHid(
  scene: ISGNScene,
  id: string,
  _hid?: string
): ISGNNode | undefined {
  if (!id) return undefined;
  if (scene.id && id === scene.id) return scene as unknown as ISGNNode;
  if (!scene.id && id === 'mainScene' && scene.subtype() === 'Scene') return scene as unknown as ISGNNode;
  const lookupHid = _hid || id;
  const byHid = findSGNodeByHid(scene, lookupHid) as ISGNNode | undefined;
  if (byHid) return byHid;
  return findNode(scene, id);
}

export function findSGNodeForHosannaView(view: BaseView<ViewState> | { _hid?: string }): ISGNGroup | undefined {
  if (!view || !view._hid) return undefined;
  let scene: ISGNScene | undefined;
  try {
    const aa = GetGlobalAA();
    scene = aa?.scene;
  } catch {
    scene = undefined;
  }
  if (!scene) {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-sg] findSGNodeForHosannaView scene not found');
    }
    return undefined;
  }
  return searchSGNodeByHid(scene, view._hid);
}

// ===============================
// Highlight helpers
// ===============================

export function getBoundableForHighlight(found: unknown): unknown {
  // console.debug('[remote-debug-sg] getBoundableForHighlight', { hasFound: !!found });
  if (!found) return undefined;
  const f = found as { getBoundsInApp?: () => unknown; container?: unknown; layout?: unknown; viewFragment?: { view?: unknown } };
  // hs:disable-next-line HS-1103
  if (typeof f.getBoundsInApp === 'function') return found;
  if (f.container != undefined && f.layout != undefined) return f.container;
  if (f.viewFragment != undefined && f.viewFragment.view != undefined) return f.viewFragment.view;
  return found;
}

// ===============================
// Highlight / select SG element
// ===============================

export function selectSGElementById(node: ISGNGroup): void {
  const bounds = getSGBounds(node);
  getStickyHighlighter().update(bounds);
  getStickyHighlighter().show();
}

export function highlightSGElementById(node?: ISGNGroup): void {
  // console.debug('[remote-debug-sg] highlightSGElementById', { hasNode: !!node, nodeId: node ? getNodeId(node) : undefined });
  if (!node) {
    getMovableHighlighter().hide();
    return;
  }
  const bounds = getSGBounds(node);
  if (bounds) {
    getMovableHighlighter().update(bounds);
    getMovableHighlighter().show();
  } else {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-sg] highlightSGElementById no bounds for node');
    }

    getMovableHighlighter().hide();
  }
}

// ===============================
// getSGNodeData / getCorrectSGNodeData
// ===============================

export function getSGNodeData(node: ISGNNode): JsonData {
  const parent = node.getParent();
  const parentId = getNodeId(parent);
  const parentHid = parent != undefined ? (getNodeId(parent) || (parent as IIdentifiableLike)._hid || parent.id || '') : '';

  const nodeSubtype = node.subtype();

  const bv = getNodeBoundView(node);
  const nodeData: JsonData = {
    id: getNodeId(node) || node.id,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    _hid: (node as any)._hid ?? getNodeId(node),
    parentId,
    parentHid: parentHid || parentId,
    children: [] as JsonData[],
    isCompositeView: (bv != undefined && (bv as { compositeView?: boolean }).compositeView) ?? false,
    label: nodeSubtype,
  };

  let fields: string[] = [];
  try {
    fields = node.Keys();
  } catch {
    // ignore - Keys() can throw on some nodes
  }
  const fieldsData: JsonData = {};
  for (const field of fields) {
    try {
      const rawValue = node.getField(field);
      const serialized = deepCopySafe(rawValue, 0, 3);
      if (serialized !== undefined) {
        fieldsData[field] = serialized;
      }
    } catch {
      // Skip field - getField can throw for some fields
    }
  }

  const children: JsonData[] = [];
  if (node.getChildCount && node.getChildCount()) {
    for (let i = 0; i < node.getChildCount(); i++) {
      const child = node.getChild(i);
      if (child) {
        children.push({
          id: getNodeId(child) || child.id,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          _hid: (child as any)._hid ?? getNodeId(child),
        } as JsonData);
      }
    }
  }

  const result: JsonData = {
    ...nodeData,
    ...fieldsData,
    children,
    isInFocusChain: node.isInFocusChain ? node.isInFocusChain() : false,
    focusable: node.focusable,
    focusedChild: node.focusedChild,
  };

  // Ensure id is never empty when _hid has a value (fragment nodes often have empty id but valid _hid)
  if ((result.id === undefined || result.id === '') && (result._hid != undefined && result._hid !== '')) {
    result.id = result._hid;
  }

  const bvForResult = getNodeBoundView(node);
  if (bvForResult != undefined) {
    const bv = bvForResult as { id?: string; _hid?: string; _cacheKey?: string; constructor?: { name?: string } };
    result.boundView = {
      id: bv.id,
      _hid: bv._hid,
      _cacheKey: bv._cacheKey != undefined ? bv._cacheKey : (bv.constructor != undefined ? bv.constructor.name : '') || ''
    };
  }

  return result;
}

export function getCorrectSGNodeData(scene: ISGNScene, parsedData: { id?: string; _hid?: string; path?: string }): unknown {
  const id = parsedData._hid || parsedData.id;
  if (!id) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] getCorrectSGNodeData no id provided:', parsedData);
    }
    return undefined;
  }

  let node: ISGNNode | undefined;
  if (id.startsWith('path:')) {
    const pathStr = id.slice(5);
    node = findSGNodeByPath(scene, pathStr);
  } else {
    node = findSGNodeByIdOrHid(scene, id, parsedData._hid);
  }

  if (!node) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] getCorrectSGNodeData node not found:', id);
    }
    return undefined;
  }

  const data = safe_get_path_not_nested(parsedData.path ?? '', node);

  if (!data) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-sg] getCorrectSGNodeData data not found for path:', parsedData.path);
    }
    return undefined;
  }

  if (parsedData.path === '') {
    const sgNodeData = getSGNodeData(node);
    // Attach errors by matching the SG node's own _hid against renderer_hid in errorsData.
    // safe_get_path_not_nested's error matching is designed for HS views (rootObj._renderer._hid),
    // but SG nodes have no _renderer property so the match always fails there.
    // We look up errors directly here instead.
    const nodeHid = getDebuggerHid(node);
    if (nodeHid) {
      const errorsData = getErrorsList();
      const match = errorsData.find((e) =>
        (e.renderer_hid === nodeHid) || (e._hid === nodeHid)
      );
      if (match?.errors) {
        sgNodeData.errors = match.errors;
      }
    }
    return sgNodeData;
  }
  return data;
}
