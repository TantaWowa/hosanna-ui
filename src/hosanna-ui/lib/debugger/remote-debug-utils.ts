
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../../async/AsyncApi';
import { IDeviceRegistry } from '@hs-src/hosanna-bridge-core/api';
import { IViewManager } from '../IViewManager';
import type { IBaseViewPrivate, ViewState } from '../../views/lib/view-api';
import { NativeDebugHighlighter } from './NativeDebugHighlighter';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ensureSGNodeHid, generateDebuggerHid } from '../sg-node-hid';

// ===============================
// Highlighters
// ===============================

const stickyHighlighter = new NativeDebugHighlighter({
  backgroundColor: 'transparent',
  opacity: 1.0,
});

const movableHighlighter = new NativeDebugHighlighter({
  backgroundColor: '#007acc',
  opacity: 0.5,
});

const cursorHighlighter = new NativeDebugHighlighter({
  backgroundColor: '#007acc',
  opacity: 0.5,
});

// ===============================
// Highlighting state & CV search context
// ===============================

let isHighlightingEnabled = true;
let lastSelectedView: { parent?: unknown; _hid?: string } | undefined = undefined;

export type CvSearchContext = {
  cv?: unknown;
  fragmentRoot?: unknown;
  cell?: unknown;
  row?: unknown;
};

let _cvSearchContext: CvSearchContext | undefined = undefined;

export function getCvSearchContext(): CvSearchContext | undefined {
  return _cvSearchContext;
}

export function setCvSearchContext(ctx: CvSearchContext | undefined): void {
  _cvSearchContext = ctx;
}

export function getLastSelectedView(): typeof lastSelectedView {
  return lastSelectedView;
}

export function setLastSelectedView(v: typeof lastSelectedView): void {
  lastSelectedView = v;
}

/** Selection from screen emulator click; used so GetFocusedView returns the clicked element for the properties panel. */
export type EmulatorSelection = {
  _hid: string;
  type: string;
  fragmentId?: string;
  timestamp: number;
};

const EMULATOR_SELECTION_TTL_MS = 5000;

let _lastEmulatorSelection: EmulatorSelection | undefined = undefined;

export function setLastEmulatorSelection(sel: EmulatorSelection): void {
  _lastEmulatorSelection = sel;
}

export function getLastEmulatorSelection(): EmulatorSelection | undefined {
  if (!_lastEmulatorSelection) return undefined;
  const elapsed = HsDate.now() - _lastEmulatorSelection.timestamp;
  if (elapsed > EMULATOR_SELECTION_TTL_MS) {
    _lastEmulatorSelection = undefined;
    return undefined;
  }
  return _lastEmulatorSelection;
}

export function clearLastEmulatorSelection(): void {
  _lastEmulatorSelection = undefined;
}

// ===============================
// Node comparison
// ===============================


export function areSameNode(a: unknown, b: unknown): boolean {
  if (a === undefined || b === undefined) {
    // hs:disable-next-line HS-1118
    return a === b;
  }
  const node = a;
  if (isSGNode(node)) {
    try {
      return node.isSameNode(b);
    } catch {
      // eslint-disable-next-line @hosanna-eslint/no-basic-type-binary-comparison
      return a === b;
    }
  }
  // eslint-disable-next-line @hosanna-eslint/no-basic-type-binary-comparison
  return a === b;
}

// ===============================
// Highlighting API
// ===============================

export function setHighlightingEnabled(enabled: boolean): void {
  // console.debug('[remote-debug-utils] setHighlightingEnabled', { enabled });
  isHighlightingEnabled = enabled;
  if (!enabled) {
    movableHighlighter.hide();
    stickyHighlighter.hide();
    cursorHighlighter.hide();
  }
}

export function isHighlightingCurrentlyEnabled(): boolean {
  return isHighlightingEnabled;
}

/** True when URL has `?noDebugHover=1` or `?noDebugHover=true` — skip web hover debug rectangles. */
export function isNoDebugHoverQueryParamSet(search: string): boolean {
  const params = new URLSearchParams(search);
  const v = params.get('noDebugHover');
  return v === '1' || v === 'true';
}

export function resetLastSelectedView(): void {
  lastSelectedView = undefined;
}

export function getStickyHighlighter() {
  return stickyHighlighter;
}

export function getMovableHighlighter() {
  return movableHighlighter;
}

export function getCursorHighlighter() {
  return cursorHighlighter;
}

export function startHighlighting(): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] startHighlighting');
  }
  movableHighlighter.show();
}

export function stopHighlighting(): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] stopHighlighting');
  }
  stickyHighlighter.hide();
  stickyHighlighter.update(undefined);
  movableHighlighter.hide();
  movableHighlighter.update(undefined);
  cursorHighlighter.hide();
  cursorHighlighter.update(undefined);
}

export function cleanupHighlighters(): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] cleanupHighlighters');
  }
  stickyHighlighter.destroy();
  movableHighlighter.destroy();
  cursorHighlighter.destroy();
}

export function hideSelectedElementHighlight(): void {
  stickyHighlighter.hide();
}

// ===============================
// SG node helpers (Roku-safe: no typeof on node methods)
// ===============================

/**
 * Detects SG nodes without using typeof on node methods.
 * Uses try/catch: if calling subtype() succeeds and returns a value, it's an SG node.
 */
export function isSGNode(node: unknown): node is ISGNNode {
  if (!node) return false;

  // On Roku, typeof returns 'node' for SceneGraph nodes — not a valid JS typeof result,
  // but BrightScript supports it. Evaluate into a variable to avoid esbuild's
  // "typeof will never evaluate to 'node'" warning while preserving Roku behaviour.
  const nodeType: string = typeof node;
  if (nodeType === 'node') {
    return true;
  }
  try {
    //on other platforms, this is how we check for a node
    const n = node as { subtype?: () => unknown };
    // hs:disable-next-line HS-1104
    if (n.subtype == undefined) return false;
    const s = n.subtype();
    return s != undefined;
  } catch {
    return false;
  }
}

/**
 * Returns a stable debugger id for a view or SG node. Lazily assigns _hid if missing.
 * Use only in debugger code. For SG nodes uses update(..., true); for views assigns directly.
 */
export function getDebuggerHid(viewOrNode: unknown | undefined): string | undefined {
  if (viewOrNode == null) return undefined;
  const viewOrNodeObj = viewOrNode as { _hid?: string };
  if (viewOrNodeObj._hid !== undefined && viewOrNodeObj._hid !== '') return viewOrNodeObj._hid;
  if (isSGNode(viewOrNode)) {
    return ensureSGNodeHid(viewOrNode as ISGNNode);
  }
  const hid = generateDebuggerHid();
  (viewOrNode as { _hid?: string })._hid = hid;
  return hid;
}

// ===============================
// Debugger subtree hide (extension → simulator / coordinate hit-test)
// ===============================

let debuggerHiddenRootHids: Set<string> = new Set();

export function setDebuggerHiddenSubtrees(ids: string[]): void {
  debuggerHiddenRootHids = new Set(ids.filter((id) => id.length > 0));
}

export function getDebuggerHiddenRootHids(): ReadonlySet<string> {
  return debuggerHiddenRootHids;
}

/** True if this view or any ancestor is listed as a hidden subtree root (debugger UI). */
export function isViewExcludedFromDebuggerHitTest(view: BaseView<ViewState>): boolean {
  let cur: BaseView<ViewState> | undefined = view;
  let depth = 0;
  while (cur != null && depth < 500) {
    const hid = cur._hid;
    const id = cur.id;
    if (hid && debuggerHiddenRootHids.has(hid)) return true;
    if (id && debuggerHiddenRootHids.has(id)) return true;
    cur = cur.parent as BaseView<ViewState> | undefined;
    depth++;
  }
  return false;
}

function isSGNodeExcludedFromDebuggerHitTest(node: ISGNGroup): boolean {
  let cur: ISGNNode | undefined = node;
  let depth = 0;
  while (cur != null && depth < 500) {
    const hid = (cur as { _hid?: string })._hid;
    const id = (cur as { id?: string }).id;
    if (hid && debuggerHiddenRootHids.has(hid)) return true;
    if (id && debuggerHiddenRootHids.has(id)) return true;
    try {
      cur = cur.getParent?.() as ISGNNode | undefined;
    } catch {
      break;
    }
    depth++;
  }
  return false;
}

/** BaseView or SG node excluded from debugger hit testing (hidden subtree root or descendant). */
export function isDebuggerHitTestExcludedViewOrNode(viewOrNode: unknown): boolean {
  if (viewOrNode == null) return false;
  if (viewOrNode instanceof BaseView) {
    return isViewExcludedFromDebuggerHitTest(viewOrNode as BaseView<ViewState>);
  }
  if (isSGNode(viewOrNode)) {
    return isSGNodeExcludedFromDebuggerHitTest(viewOrNode as ISGNGroup);
  }
  return false;
}

/** Skip recursing into this direct child when it is a hidden subtree root. */
export function isDebuggerHiddenSubtreeRootView(view: BaseView<ViewState>): boolean {
  const hid = view._hid;
  const id = view.id;
  if (hid && debuggerHiddenRootHids.has(hid)) return true;
  if (id && debuggerHiddenRootHids.has(id)) return true;
  return false;
}

// ===============================
// Deep copy
// ===============================

export function deepCopySafe(value: unknown, depth: number, maxDepth: number): unknown {
  if (depth > maxDepth) return undefined;

  if (Array.isArray(value)) {
    const arr = value as unknown[];
    const result: unknown[] = [];
    for (let i = 0; i < arr.length; i++) {
      const safeItem = deepCopySafe(arr[i], depth + 1, maxDepth);
      if (safeItem !== undefined) {
        result.push(safeItem);
      }
    }
    return result;
  }

  const valueTypeOf = typeof value;
  if (value && (valueTypeOf === 'object' || (valueTypeOf !== 'string' && valueTypeOf !== 'number' && valueTypeOf !== 'boolean' && valueTypeOf !== 'undefined' && valueTypeOf !== 'function'))) {
    if (valueTypeOf === 'object' && '__hsclosure' in (value as object)) return undefined;

    const platform = AppUtils.getPlatform();
    const valueObj = value as Record<string, unknown>;

    const sgNodeDetected = isSGNode(value);
    let nodeType = 'SGNode';
    let sgFields: string[] = [];
    if (sgNodeDetected) {
      nodeType = (value as ISGNNode).subtype();
      sgFields = (value as ISGNNode).Keys();
    }

    if (sgNodeDetected) {
      const result: Record<string, unknown> = {};
      result._sgNodeType = nodeType;
      // Include _id and _hid so the extension can navigate from HS to SG (Navigate to SG uses _renderer._id)
      const nodeHid = getDebuggerHid(value as { _hid?: string });
      if (nodeHid != undefined) {
        result._id = nodeHid;
        result._hid = nodeHid;
      }

      const fieldsToIterate = Array.isArray(sgFields)
        ? sgFields
        : (typeof sgFields === 'object' && sgFields !== null ? Object.keys(sgFields) : []);
      if (fieldsToIterate.length > 0) {
        for (const field of fieldsToIterate) {
          if (field.startsWith('_') || field === 'change' || field === 'focusedChild') continue;
          try {
            const fieldValue = (value as ISGNNode).getField(field);
            const nested = deepCopySafe(fieldValue, depth + 1, maxDepth);
            if (nested !== undefined) {
              result[field] = nested;
            }
          } catch {
            // Skip fields that can't be read
          }
        }
      }

      if (platform === 'web') {
        for (const key of Object.keys(valueObj)) {
          if (key.startsWith('_') || key === 'change' || key === 'focusedChild' || key === 'customFields') continue;
          if (result[key] !== undefined) continue;
          try {
            const nested = deepCopySafe(valueObj[key], depth + 1, maxDepth);
            if (nested !== undefined) {
              result[key] = nested;
            }
          } catch {
            // Skip fields that can't be read
          }
        }
      }

      return result;
    }

    const result: Record<string, unknown> = {};
    let keys: string[] = [];
    try {
      keys = Object.keys(valueObj);
    } catch {
      return result;
    }
    for (const key of keys) {
      try {
        if (key === 'errors' && platform === 'web') {
          result[key] = valueObj[key];
          continue;
        }
        if (key === 'errors' && platform === 'roku') {
          // Increase maxDepth to 4 so stack traces (arrays of strings at depth 3) are fully copied.
          // Otherwise, depth=4 for array items > maxDepth=3 causes them to be dropped.
          result[key] = deepCopySafe(valueObj[key], 0, 4);
          continue;
        }
        const nested = deepCopySafe(valueObj[key], depth + 1, maxDepth);
        if (nested !== undefined) {
          result[key] = nested;
        }
      } catch {
        // Skip keys that cause "Dot operator" or other Roku serialization errors
      }
    }
    return result;
  }

  if (typeof value === 'function') {
    return undefined;
  }
  return value;
}

// ===============================
// Safe path access
// ===============================

// ===============================
// getSGBounds
// ===============================

function getDimensionsFromDescendants(node: ISGNNode): { width?: number; height?: number } | undefined {
  try {
    let current: ISGNNode | undefined = node;
    while (current) {
      const children = current.getChildren(-1, 0);
      if (!Array.isArray(children) || children.length === 0) break;
      for (const child of children) {
        const ch = child as { width?: number; height?: number };
        if (!child || !isSGNode(child)) continue;
        if (ch.width || ch.height) {
          return { width: ch.width, height: ch.height };
        }
      }
      current = children[0];
    }
  } catch {
    /* getChildren failed */
  }
  return undefined;
}

export function getSGBounds(node: ISGNGroup & { width?: number; height?: number }): I2DRectangle {
  if (!node) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const t = node.translation;
  const [tx, ty] = Array.isArray(t) ? [Number(t[0]) || 0, Number(t[1]) || 0] : [0, 0];
  let x = tx;
  let y = ty;
  let current: ISGNGroup | undefined = node.getParent() as ISGNGroup;

  while (current) {
    const ct = current.translation;
    const [ctx, cty] = Array.isArray(ct) ? [Number(ct[0]) || 0, Number(ct[1]) || 0] : [0, 0];
    x += ctx;
    y += cty;
    current = current.getParent() as ISGNGroup;
  }

  let width = 50;
  let height = 50;

  try {
    if (node.width || node.height) {
      width = Number(node.width) || 50;
      height = Number(node.height) || 50;
    } else if (node.boundView && typeof node.boundView === 'object') {
      const view = node.boundView;
      const w = 'calculatedWidth' in view ? view.calculatedWidth : undefined;
      const h = 'calculatedHeight' in view ? view.calculatedHeight : undefined;
      if (w != undefined) width = Number(w) || 50;
      if (h != undefined) height = Number(h) || 50;
    } else {
      try {
        const rect = node.localBoundingRect();
        if (rect != undefined && rect.width != undefined && rect.height != undefined) {
          width = Number(rect.width) || 50;
          height = Number(rect.height) || 50;
        }
      } catch {
        /* localBoundingRect call failed */
      }
    }
  } catch {
    /* use defaults */
  }

  if (width === 50 && height === 50) {
    try {
      const dimensionsFromDescendants = getDimensionsFromDescendants(node);
      if (dimensionsFromDescendants) {
        width = Number(dimensionsFromDescendants?.width) || 50;
        height = Number(dimensionsFromDescendants?.height) || 50;
      }
    } catch {
      /* use 50x50 */
    }
  }

  return { x, y, width, height };
}

// ===============================
// Errors list (used by safe_get_path_not_nested)
// ===============================

export function getErrorsList(): JsonData[] {
  // console.debug('[remote-debug-utils] getErrorsList');
  const viewManager = AppUtils.resolve<IViewManager>('viewManager');
  const viewsWithErrors = viewManager.getViewsWithErrors();
  if (!viewsWithErrors) {
    return [];
  }
  const response: JsonData[] = [];

  for (const view of viewsWithErrors) {
    const data: JsonData = {};
    if (view?.id) data.id = view?.id;
    const viewHid = getDebuggerHid(view);
    if (viewHid != undefined) data._hid = viewHid;
    const viewDebug = view as unknown as IBaseViewPrivate;
    const rendererHid = getDebuggerHid(viewDebug._renderer);
    if (rendererHid != undefined) data.renderer_hid = rendererHid;
    if (viewDebug.errors != undefined) {
      data.errors = getErrorsResponse({ errors: viewDebug.errors });
    }
    response.push(data);
  }

  return response;
}

function getErrorsResponse(obj: unknown): JsonData[] {
  const errorsArray = ((obj as { errors?: unknown[] })?.errors) ?? [];
  return errorsArray.map((error: unknown, idx: number) => {
    const e = error as {
      errorField?: unknown;
      errorType?: unknown;
      error?: {
        message?: string;
        stack?: string | string[];
        backtrace?: unknown;
        rethrow_backtrace?: unknown;
      };
    };

    let rawStack: unknown = e?.error?.stack;
    // Fallback to backtrace or rethrow_backtrace if stack is missing (common for Roku native errors)
    if (!rawStack && e?.error) {
      if (e.error.backtrace) {
        rawStack = e.error.backtrace;
      } else if (e.error.rethrow_backtrace) {
        rawStack = e.error.rethrow_backtrace;
      }
    }

    const stack = toStackArray(rawStack) ?? [];

    const result: JsonData = {};
    if (e?.errorField != undefined) result.errorField = e.errorField;
    if (e?.errorType != undefined) result.errorType = e.errorType;
    if (e?.error) {
      result.error = { message: e.error?.message ?? '', stack };
    }
    return result;
  });
}

function formatRokuStackFrame(frame: unknown): string {
  if (typeof frame === 'object' && frame !== null) {
    const f = frame as { function?: string; filename?: string; line_number?: number };
    if (f.function || f.filename) {
      return `    at ${f.function ?? '<unknown>'} (${f.filename ?? '<unknown>'}:${f.line_number ?? 0})`;
    }
  }
  return String(frame);
}

function toStackArray(s: unknown): string[] | undefined {
  if (s == undefined) return undefined;
  if (Array.isArray(s)) {
    const arr = s as unknown[];
    if (arr.length === 0) return undefined;
    // Check if it's an array of Roku frames (AAs with filename/function)
    if (typeof arr[0] === 'object' && arr[0] !== null && ('filename' in arr[0] || 'function' in arr[0])) {
      return arr.map(formatRokuStackFrame);
    }
    return arr.map(String);
  }
  if (typeof s === 'string') return s.split('\n').filter((l) => l.trim().length > 0);
  return [String(s)];
}

// ===============================
// safe_get_path & safe_set_path
// ===============================

const RENDERER_FIELDS_SET: Record<string, boolean> = {
  translation: true,
  opacity: true,
  rotation: true,
  scale: true,
  clippingRect: true,
  scaleRotateCenter: true,
  visible: true,
  color: true,
  text: true,
};

export function isDebugRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

interface DebugViewUpdates {
  viewManager: Record<string, unknown>;
  makeDirty(field: string): void;
  state: ViewState;
}

function hasViewUpdates(value: unknown): value is DebugViewUpdates {
  if (!isDebugRecord(value)) return false;
  if (!isDebugRecord(value.viewManager)) return false;
  if (typeof value.makeDirty !== 'function') return false;
  return isDebugRecord(value.state);
}

export function triggerViewUpdates(rootObj: BaseView<ViewState>, field: string, value: unknown, path?: string): void {
  if (!rootObj) return;

  let renderField = field;
  let renderValue = value;
  if (path) {
    const keys = path.split('|');
    if (keys[0] === 'state' && keys.length > 1) {
      renderField = keys[1];
      try {
        renderValue = rootObj?.getField(renderField as keyof ViewState);
      } catch {
        renderValue = value;
      }
    }
  }

  const view: object = rootObj;
  if (hasViewUpdates(view)) {
    const vm = view.viewManager;
    try {
      if (typeof vm.invalidateViewState === 'function') {
        vm.invalidateViewState(rootObj);
        if (typeof vm.invalidateViewLayout === 'function') vm.invalidateViewLayout(rootObj);
      }
    } catch {
      /* ignore */
    }
    view.makeDirty(renderField);
    rootObj.setState(view.state);
  }

  const isLayoutField = renderField === 'translation' || renderField === 'width' || renderField === 'height';

  if (isLayoutField) {
    try {
      rootObj.setLayoutField(renderField as keyof ViewState, renderValue as ViewState[keyof ViewState]);
      if (renderField === 'translation' && Array.isArray(renderValue) && renderValue.length === 2) {
        const [newX, newY] = renderValue;
        const parentWidth = rootObj.parent?.calculatedWidth ?? 1920;
        const parentHeight = rootObj.parent?.calculatedHeight ?? 1080;
        rootObj.layoutAt(newX, newY, parentWidth, parentHeight);
      }
    } catch {
      if (rootObj instanceof BaseView) {
        const changes: Record<string, unknown> = {};
        changes[renderField] = renderValue;
        rootObj.render(changes);
      }
    }
  } else if (rootObj instanceof BaseView) {
    const changes: Record<string, unknown> = {};
    changes[renderField] = renderValue;
    rootObj.render(changes);
  } else {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-utils] triggerViewUpdates: neither setLayoutField nor render applicable');
    }
  }

  const skipRendererUpdate = renderField === 'translation' && isLayoutField;
  const renderer = rootObj.renderer;
  if (!skipRendererUpdate && RENDERER_FIELDS_SET[field] === true && renderer && isSGNode(renderer)) {
    try {
      renderer.setField(field, value);
    } catch {
      (renderer as unknown as Record<string, unknown>)[field] = value;
    }
  }
}

export function safe_get_path(path: string, rootObj: unknown): JsonData | Array<JsonData> | undefined {
  // console.debug('[remote-debug-utils] safe_get_path', { path });
  if (!path) return rootObj as JsonData | Array<JsonData> | undefined;

  const keys = path.split('|');
  let current: unknown = rootObj;

  for (const key of keys) {
    if (key === '(value)' && current) {
      continue;
    }
    if (isSGNode(current)) {
      const node = current as ISGNNode;
      if (key === 'children') {
        current = node.getChildren(-1, 0);
      } else {
        try {
          current = node.getField(key);
        } catch {
          return undefined;
        }
      }
      if (current === undefined) return undefined;
      continue;
    }
    const rec = current as Record<string, unknown>;
    if (current && rec[key] !== undefined) {
      current = rec[key];
    } else {
      return undefined;
    }
  }
  return current as JsonData | Array<JsonData> | undefined;
}

export function safe_get_path_not_nested(path: string, rootObj: unknown): JsonData | undefined {
  // console.debug('[remote-debug-utils] safe_get_path_not_nested', { path });
  const obj = safe_get_path(path, rootObj);

  if (Array.isArray(obj)) {
    const maxDepth = 2;
    return deepCopySafe(obj, 0, maxDepth) as Array<JsonData>;
  }

  const elementsWithErrors = getErrorsList();
  const rootObjTyped = rootObj as { _hid?: string; _renderer?: { _hid?: string } };
  const rootHid = getDebuggerHid(rootObjTyped);
  const rootRendererHid = getDebuggerHid(rootObjTyped?._renderer);

  const objWithErrors = elementsWithErrors.find((error: JsonData) =>
    error._hid === rootHid ||
    error.renderer_hid === rootHid ||
    error._hid === rootRendererHid ||
    error.renderer_hid === rootRendererHid
  );

  if (obj && objWithErrors) {
    const errors = getErrorsResponse(objWithErrors);
    (obj as JsonData).errors = errors;
  }

  // Preserve errors before deep copy: deepCopySafe with maxDepth=2 strips
  // error.stack arrays (at depth 4). Since errors are already serialized safe
  // data from getErrorsList(), we re-attach them after the copy.
  const preservedErrors = (obj as JsonData)?.errors;
  const maxDepth = 2;
  const result = deepCopySafe(obj, 0, maxDepth) as JsonData;
  if (preservedErrors && result) {
    result.errors = preservedErrors;
  }
  return result;
}

export function safe_set_path(path: string, field: string, value: unknown, rootObj: unknown): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] safe_set_path', { path, field });
  }
  const target = safe_get_path(path, rootObj);
  const targetTypeOf = typeof target;
  const isObjectLike = target && !Array.isArray(target) && targetTypeOf !== 'string' && targetTypeOf !== 'number' && targetTypeOf !== 'boolean' && targetTypeOf !== 'undefined' && targetTypeOf !== 'function';

  const isNodeLike = isSGNode(target);

  if (field === '(value)' && target) {
    return { isOk: true, sourceCommand: { path, field, value }, rootObj: rootObj as JsonData };
  }

  if (isNodeLike) {
    try {
      (target as ISGNNode).setField(field, value);
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[remote-debug-utils] safe_set_path setField error:', e);
      }
      return { isOk: false, sourceCommand: { path, field, value }, rootObj: rootObj as JsonData, error: e instanceof Error ? e.message : String(e) };
    }
    if (rootObj instanceof BaseView) {
      triggerViewUpdates(rootObj, field, value, path);
    }
    return { isOk: true, sourceCommand: { path, field, value }, rootObj: rootObj as JsonData };
  }

  if (isObjectLike) {
    (target as Record<string, unknown>)[field] = value;
    try {
      triggerViewUpdates(rootObj as BaseView<ViewState>, field, value, path);
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[remote-debug-utils] safe_set_path triggerViewUpdates error:', e);
      }
    }
    return { isOk: true, sourceCommand: { path, field, value }, rootObj: rootObj as JsonData };
  } else if (Array.isArray(target)) {
    const getLastPathItem = path.split('|').pop() || '';
    // Use parseInt directly for array index: safeParseInt returns 0 for NaN, which would incorrectly
    // accept invalid strings like 'abc', '', 'x123'. Reject non-numeric and empty index strings.
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    const parsed = parseInt(field, 10);
    const index = Number.isFinite(parsed) ? parsed : -1;
    if (field !== '' && index >= 0 && index < target.length) {
      const expectedType = typeof target[0];
      if (
        typeof value === expectedType ||
        // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
        (expectedType === 'number' && typeof value === 'string' && Number.isFinite(Number(value)))
      ) {
        // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
        const finalValue = expectedType === 'number' && typeof value === 'string' ? Number(value) : value;
        target[index] = finalValue;
        triggerViewUpdates(rootObj as BaseView<ViewState>, getLastPathItem, target, path);
        return { isOk: true, sourceCommand: { path, getLastPathItem, value: target }, rootObj: rootObj as JsonData };
      }
    }
  }

  return { isOk: false, sourceCommand: { path, field, value }, rootObj: rootObj as JsonData };
}

// ===============================
// Registry panel
// ===============================

function processRegistryData(data: JsonData, prefix: string = ''): Array<{ id: string; key: string; value: JsonData }> {
  const registryData: Array<{ id: string; key: string; value: JsonData }> = [];
  const stack: Array<{ data: JsonData; prefix: string }> = [{ data, prefix }];

  while (stack.length > 0) {
    const current = stack.pop()!;
    const keys = Object.keys(current.data);

    for (const key of keys) {
      const value = current.data[key];
      let parsedValue: JsonData;

      try {
        parsedValue = JSON.parse((value as string) || 'null');
      } catch {
        parsedValue = value as JsonData;
      }

      const fullKey = current.prefix ? `${current.prefix}.${key}` : key;

      if (typeof parsedValue === 'object' && parsedValue !== undefined && parsedValue !== null && !Array.isArray(parsedValue)) {
        stack.push({
          data: parsedValue as JsonData,
          prefix: fullKey,
        });
      } else {
        registryData.push({ id: fullKey, key: fullKey, value: parsedValue });
      }
    }
  }

  return registryData;
}

export function getRegistryView(registry: IDeviceRegistry): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] getRegistryView');
  }
  const fullRegistry = registry.readAll();
  const data = processRegistryData(fullRegistry, '');
  return data;
}

export function removeRegistry(key: string, registry: IDeviceRegistry): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] removeRegistry', { key });
  }
  const separatorIndex = key.indexOf('.');
  if (separatorIndex < 0) {
    registry.delete('', key);
  } else {
    registry.delete(key.slice(0, separatorIndex), key.slice(separatorIndex + 1));
  }
}

export function updateRegistry(key: string, value: unknown, registry: IDeviceRegistry): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] updateRegistry', { key });
  }
  const separatorIndex = key.indexOf('.');
  if (separatorIndex < 0) {
    registry.write('', key, value);
  } else {
    registry.write(key.slice(0, separatorIndex), key.slice(separatorIndex + 1), value);
  }
}

export function clearRegistry(registry: IDeviceRegistry): { isOk: boolean } {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] clearRegistry');
  }
  try {
    registry.deleteAll();
    return { isOk: true };
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-utils] clearRegistry error:', e);
    }
    return { isOk: false };
  }
}

export function addRegistry(key: string, value: unknown, registry: IDeviceRegistry): { isOk: boolean } {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-utils] addRegistry', { key });
  }
  try {
    const splitKey = key.split('.');
    if (splitKey.length === 1) {
      registry.write('', splitKey[0], value);
    } else {
      registry.write(splitKey[0], splitKey[1], value);
    }
    return { isOk: true };
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-utils] addRegistry error:', e);
    }
    return { isOk: false };
  }
}
