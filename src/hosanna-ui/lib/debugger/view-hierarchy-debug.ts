/**
 * View Hierarchy Debug Utility
 *
 * Provides utilities to print the full Hosanna view hierarchy and SceneGraph node hierarchy
 * with important debugging details (type, opacity, visibility, dimensions, children).
 *
 * This is useful for AI agents debugging what's currently on screen by interrogating
 * the view tree and logging it via console.info or fetch logs.
 */

import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import { ISGNNode, ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { isSGNode, getDebuggerHid } from './remote-debug-utils';

/** Result of getField('boundView') - typed for property access so Roku compiler knows structure */
interface IBoundViewField {
  _hid?: string;
}

/** View or object that has a renderer (Hosanna view, fragment root). */
export interface IViewWithRenderer {
  renderer?: ISGNNode | undefined;
  _renderer?: ISGNNode | undefined;
}

/** Object with getChildren (SG-like node or test mock). */
export interface IHasGetChildren {
  getChildren(num_children: number, index: number): unknown;
}

/** SG node with child access. Extends ISGNNode with optional Roku PascalCase methods (GetChildCount, GetChild). */
export interface ISGNNodeWithChildren extends ISGNNode {
  GetChildCount?: () => number;
  GetChild?: (index: number) => ISGNNode;
}

/**
 * Gets the SG tree root from a view or node. Hosanna views have renderer/_renderer.
 * Returns the node itself if it is already an SG node.
 * When node has renderer, returns the renderer (SG tree root for that view).
 * When node has getChildren (e.g. fragment view mock in tests), returns node as search root.
 */
export function getSGTreeRootFromViewOrNode(node: unknown): ISGNNode | undefined {
  if (!node) return undefined;
  if (isSGNode(node)) return node as ISGNNode;
  if (node && typeof node === 'object' && 'renderer' in node) {
    const v = node as IViewWithRenderer;
    const r = v.renderer ?? v._renderer;
    if (r != null) return r as ISGNNode;
  }
  if (node && typeof node === 'object' && 'getChildren' in node) {
    return node as ISGNNode;
  }
  return undefined;
}

/**
 * Gets children of an SG node. Handles both Web (getChildren) and Roku (GetChildCount/GetChild).
 * Prefers getChildren when it returns an array; falls back to getChildCount+getChild for Roku.
 */
export function getSGNodeChildren(node: ISGNNode): ISGNNode[] {
  const n = node as ISGNNodeWithChildren;
  try {
    const raw = n.getChildren(-1, 0);
    if (Array.isArray(raw)) {
      return raw.filter((c): c is ISGNNode => !!c);
    }
  } catch {
    /* getChildren failed, try Roku path */
  }
  let count = 0;
  try {
    count = n.getChildCount?.() ?? n.GetChildCount?.() ?? 0;
  } catch {
    return [];
  }
  const result: ISGNNode[] = [];
  for (let i = 0; i < count; i++) {
    try {
      const c = n.getChild?.(i) ?? n.GetChild?.(i);
      if (c) result.push(c);
    } catch {
      /* skip */
    }
  }
  return result;
}

/** Global associative array shape for Hosanna framework state */
interface IGlobalAA {
  __hs_container?: {
    viewManager?: { rootView?: BaseView<ViewState> };
    app?: { rootView?: BaseView<ViewState> };
  };
  scene?: ISGNScene;
}
declare function GetGlobalAA(): IGlobalAA | undefined;

export interface ViewHierarchyNode {
  type: string;
  id: string;
  _hid: string;
  visible: boolean;
  opacity: number;
  dimensions: {
    width: number;
    height: number;
    x: number;
    y: number;
  };
  children: ViewHierarchyNode[];
  isCompositeView: boolean;
  renderer?: {
    visible?: boolean;
    opacity?: number;
    translation?: [number, number];
    width?: number;
    height?: number;
  };
  /** View state when full=true */
  state?: Record<string, unknown>;
}

export interface SGNodeHierarchyNode {
  type: string;
  id: string;
  _hid: string;
  visible: boolean;
  opacity: number;
  dimensions: {
    width: number;
    height: number;
    x: number;
    y: number;
  };
  children: SGNodeHierarchyNode[];
  boundViewHid?: string;
  focusable?: boolean;
  isInFocusChain?: boolean;
  /** SG node fields (from getFields) when full=true */
  fields?: Record<string, unknown>;
}

/**
 * Builds a header string showing the focused Hosanna view and native-focused SG node.
 * Uses focusManager when provided; otherwise tries AppUtils.resolve('focusManager').
 */
function buildFocusInfoHeader(): string {
  let fm: IFocusManager | undefined;
  try {
    fm = AppUtils.resolve<IFocusManager>('focusManager');
  } catch (_e) {
    return '';
  }
  if (!fm) return '';

  const lines: string[] = [];
  const fv = fm.focusedView;
  if (fv) {
    const hid = getDebuggerHid(fv) ?? fv._hid ?? '?';
    const id = fv.id ?? '?';
    const typeName = fv.constructor?.name ?? 'UnknownView';
    lines.push(`>>> FOCUSED HOSANNA VIEW: ${typeName} _hid=${hid} id=${id}`);
  } else {
    lines.push('>>> FOCUSED HOSANNA VIEW: (none)');
  }

  let nfr = fm.nativeFocusedRenderer;
  if (!nfr) {
    try {
      const globalAA = GetGlobalAA();
      if (globalAA?.scene?.focusedChild != null) {
        nfr = globalAA.scene.focusedChild;
      }
    } catch (_e) {
      // Ignore
    }
  }
  if (nfr) {
    const hid = getDebuggerHid(nfr) ?? '?';
    const nodeId = nfr.id ?? '?';
    let subtype = 'SGNode';
    try {
      subtype = nfr.subtype();
    } catch (_e) {
      // Ignore (web fake nodes may not have subtype)
    }
    lines.push(`>>> NATIVE-FOCUSED SG NODE: ${subtype} _hid=${hid} id=${nodeId}`);
  } else {
    lines.push('>>> NATIVE-FOCUSED SG NODE: (none)');
  }

  return lines.length > 0 ? lines.join('\n') + '\n' : '';
}

/** Coerces values to JSON-serializable primitives for Roku-safe logging. */
function coerceForDisplay(val: unknown): unknown {
  if (val === null || val === undefined) return val;

  if (typeof val === 'number') return Number(val) || 0;
  if (typeof val === 'boolean') return Boolean(val);
  if (typeof val === 'string') return String(val);
  if (Array.isArray(val)) return val.map(coerceForDisplay);
  if (typeof val === 'object') return '[object]';
  return String(val);
}

/**
 * Collects detailed information about a Hosanna view and its children recursively.
 */
function collectViewHierarchy(
  view: BaseView<ViewState>,
  depth: number = 0,
  full: boolean = false
): ViewHierarchyNode | null {
  if (!view) {
    return null;
  }

  const viewType = (view.constructor != null ? view.constructor.name : undefined) || 'UnknownView';
  const id = view.id || 'no-id';
  const hid = getDebuggerHid(view) || 'no-hid';
  const visible = view.visible !== false;
  const opacity = typeof view.opacity === 'number' ? view.opacity : 1.0;

  // layoutAt is a method - position comes from calculatedX/Y (set by layoutAt). Fallback to translation before layout.
  const trans = view.translation;
  const calcX = Number(view.calculatedX) || 0;
  const calcY = Number(view.calculatedY) || 0;
  const transX = Array.isArray(trans) ? Number(trans[0]) || 0 : 0;
  const transY = Array.isArray(trans) ? Number(trans[1]) || 0 : 0;
  const x = calcX !== 0 || calcY !== 0 ? calcX : transX;
  const y = calcX !== 0 || calcY !== 0 ? calcY : transY;

  const r = view.renderer;
  let rendererWidth: number | undefined;
  let rendererHeight: number | undefined;
  if (r != null) {
    try {
      const rect = r.boundingRect();
      if (rect != null) {
        rendererWidth = rect.width;
        rendererHeight = rect.height;
      }
    } catch {
      // boundingRect may fail on some node types
    }
  }
  const calculatedWidth =
    view.calculatedWidth || view.width || (rendererWidth != null ? rendererWidth : 0) || 0;
  const calculatedHeight =
    view.calculatedHeight || view.height || (rendererHeight != null ? rendererHeight : 0) || 0;

  const renderer =
    r != null
      ? {
        visible: r.visible,
        opacity: r.opacity,
        translation: r.translation,
        width: rendererWidth,
        height: rendererHeight,
      }
      : undefined;

  const children: ViewHierarchyNode[] = [];
  const childViews = view.children ?? [];

  for (const child of childViews) {
    if (child != null && child.constructor != null && getDebuggerHid(child as { _hid?: string }) != null) {
      const childNode = collectViewHierarchy(child as BaseView<ViewState>, depth + 1, full);
      if (childNode != null) {
        children.push(childNode);
      }
    }
  }

  let state: Record<string, unknown> | undefined;
  if (full) {
    try {
      const rawState = (view as unknown as { state?: Record<string, unknown> }).state;
      if (rawState != null && typeof rawState === 'object') {
        state = {};
        const keys = Object.keys(rawState);
        for (const k of keys) {
          try {
            state[k] = coerceForDisplay((rawState as Record<string, unknown>)[k]);
          } catch {
            state[k] = '[error]';
          }
        }
      }
    } catch (_e) {
      state = undefined;
    }
  }

  return {
    type: viewType,
    id,
    _hid: hid,
    visible,
    opacity,
    dimensions: {
      width: Number(calculatedWidth) || 0,
      height: Number(calculatedHeight) || 0,
      x: Number(x) || 0,
      y: Number(y) || 0,
    },
    children,
    isCompositeView: view.compositeView ?? false,
    renderer,
    state,
  };
}

/**
 * Gets all fields from an SG node as a dict. Uses getFields() when it returns an object
 * (dict of string/value pairs); otherwise uses Keys() + getField for each key.
 */
function getSGNodeFields(node: ISGNNode): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  try {
    const raw = node.getFields();
    if (raw != null && typeof raw === 'object') {
      if (Array.isArray(raw)) {
        for (const k of raw) {
          try {
            result[String(k)] = coerceForDisplay(node.getField(k));
          } catch {
            result[String(k)] = '[error]';
          }
        }
        return result;
      }
      const keys = Object.keys(raw);
      for (const k of keys) {
        try {
          result[k] = coerceForDisplay((raw as Record<string, unknown>)[k]);
        } catch {
          result[k] = '[error]';
        }
      }
      return result;
    }
    const keys = node.Keys();
    for (const k of keys) {
      try {
        result[k] = coerceForDisplay(node.getField(k));
      } catch {
        result[k] = '[error]';
      }
    }
  } catch (_e) {
    // Ignore
  }
  return result;
}

/**
 * Collects detailed information about a SceneGraph node and its children recursively.
 * Uses isSGNode, - no typeof on node methods (Roku-safe).
 */
function collectSGNodeHierarchy(
  node: ISGNNode,
  depth: number = 0,
  full: boolean = false
): SGNodeHierarchyNode | null {
  if (!node || !isSGNode(node)) {
    return null;
  }

  try {
    const subtype = node.subtype();
    const hidFromDebugger = getDebuggerHid(node as { _hid?: string });
    const id = node.id || String(hidFromDebugger ?? 'no-id');
    const hid = String(hidFromDebugger ?? id);

    let visible = true;
    let opacity = 1.0;
    let width = 0;
    let height = 0;
    let translation: [number, number] = [0, 0];

    let fields: string[] = [];
    try {
      fields = node.Keys();
    } catch {
      fields = [];
    }
    if (fields.length > 0) {
      for (const field of fields) {
        try {
          const value = node.getField(field);
          if (field.toLowerCase() === 'visible') {
            visible = Boolean(value);
          } else if (field.toLowerCase() === 'opacity') {
            opacity = typeof value === 'number' ? value : 1.0;
          } else if (field.toLowerCase() === 'width') {
            width = typeof value === 'number' ? value : 0;
          } else if (field.toLowerCase() === 'height') {
            height = typeof value === 'number' ? value : 0;
          } else if (field.toLowerCase() === 'translation') {
            if (Array.isArray(value)) {
              translation = [Number(value[0]) || 0, Number(value[1]) || 0];
            }
          }
        } catch (_e) {
          // Skip fields that can't be read
        }
      }
    } else {
      // Fallback when getFields fails or returns empty: read known fiel
      const v = node.getField('visible');
      if (v !== undefined) visible = Boolean(v);
      const o = node.getField('opacity');
      if (o !== undefined) opacity = Number(o) || 1.0;
      const w = node.getField('width');
      if (w !== undefined) width = Number(w) || 0;
      const h = node.getField('height');
      if (h !== undefined) height = Number(h) || 0;
      const t = node.getField('translation');
      if (Array.isArray(t)) {
        translation = [Number(t[0]) || 0, Number(t[1]) || 0];
      }
    }

    let x = translation[0] || 0;
    let y = translation[1] || 0;
    let current: ISGNNode | undefined = node.getParent();
    while (current) {
      try {
        let currentTranslation: [number, number] | undefined;
        const parentFields = current.Keys();
        if (parentFields.includes('translation')) {
          const value = current.getField('translation');
          if (Array.isArray(value)) {
            currentTranslation = [Number(value[0]) || 0, Number(value[1]) || 0];
          }
        }
        if (currentTranslation) {
          x += currentTranslation[0];
          y += currentTranslation[1];
        }
        current = current.getParent();
      } catch (e) {
        console.error('error while processing view hierarchy', e);
        break;
      }
    }

    const bv = node.boundView as IBoundViewField | undefined;
    const boundViewHid = bv != null ? getDebuggerHid(bv) : undefined;

    let isInFocusChain = false;
    let focusable = false;
    try {
      isInFocusChain = node.isInFocusChain();
      const foc = node.getField('focusable');
      focusable = Boolean(foc);
    } catch (_e) {
      // Ignore
    }

    const children: SGNodeHierarchyNode[] = [];
    try {
      const rawChildren = node.getChildren(-1, 0) as ISGNNode[];
      for (const child of rawChildren) {
        if (child) {
          const childNode = collectSGNodeHierarchy(child, depth + 1, full);
          if (childNode) {
            children.push(childNode);
          }
        }
      }
    } catch (_e) {
      // Skip children
    }

    const nodeFields = full ? getSGNodeFields(node) : undefined;

    return {
      type: subtype,
      id,
      _hid: hid,
      visible,
      opacity,
      dimensions: {
        width: Number(width) || 0,
        height: Number(height) || 0,
        x: Number(x) || 0,
        y: Number(y) || 0,
      },
      children,
      boundViewHid,
      focusable,
      isInFocusChain,
      fields: nodeFields,
    };
  } catch (_e) {
    return {
      type: 'SGNode',
      id: node.id || 'error',
      _hid: String(getDebuggerHid(node as { _hid?: string }) ?? 'error'),
      visible: false,
      opacity: 0,
      dimensions: { width: 0, height: 0, x: 0, y: 0 },
      children: [],
    };
  }
}

/**
 * Formats a view hierarchy node as a readable string with indentation.
 */
function formatViewNode(
  node: ViewHierarchyNode,
  indent: string = '',
  isLast: boolean = true,
  full: boolean = false
): string {
  const connector = isLast ? '└─' : '├─';
  const nextIndent = indent + (isLast ? '  ' : '│ ');
  const dims = node.dimensions;
  // Coerce to Number for Roku (dims may be roInt/roFloat which lack .toFixed on some runtimes)
  const w = Number(dims != null ? dims.width : 0) || 0;
  const h = Number(dims != null ? dims.height : 0) || 0;
  const x = Number(dims != null ? dims.x : 0) || 0;
  const y = Number(dims != null ? dims.y : 0) || 0;

  // hs:disable-next-line HS-1105
  const dimStr = `[${w.toFixed(0)}×${h.toFixed(0)} @ (${x.toFixed(0)},${y.toFixed(0)})]`;
  const visStr = node.visible ? 'VIS' : 'HID';
  const op = Number(node.opacity) || 1;
  // hs:disable-next-line HS-1105
  const opacityStr = op !== 1.0 ? `opacity:${op.toFixed(2)}` : '';
  const rendererStr = node.renderer
    ? ` renderer[vis:${node.renderer.visible !== false},op:${Number(node.renderer.opacity) || 1.0}]`
    : '';
  const idLabel =
    node._hid != null && node._hid !== '' && node._hid !== node.id
      ? `(${node._hid}, ${node.id})`
      : `(${node.id})`;

  let line = `${indent}${connector} ${node.type} ${idLabel} ${dimStr} ${visStr}`;
  if (opacityStr) line += ` ${opacityStr}`;
  if (rendererStr) line += rendererStr;
  if (node.isCompositeView) line += ' [COMPOSITE]';
  if (full && node.state != null && Object.keys(node.state).length > 0) {
    try {
      line += ` state:${JSON.stringify(node.state)}`;
    } catch (_e) {
      line += ' state:[serialize error]';
    }
  }
  line += `\n`;

  // Avoid optional chaining (?.) / optional call (?()) - transpiles to invalid BrightScript on some Roku firmware
  const children = node.children != null ? node.children : [];
  const n = Array.isArray(children) ? children.length : 0;
  for (let i = 0; i < n; i++) {
    const child = children[i];
    const isLastChild = i === n - 1;
    line += formatViewNode(child, nextIndent, isLastChild, full);
  }

  return line;
}

/**
 * Formats a SceneGraph node hierarchy as a readable string with indentation.
 */
function formatSGNode(
  node: SGNodeHierarchyNode,
  indent: string = '',
  isLast: boolean = true,
  full: boolean = false
): string {
  const connector = isLast ? '└─' : '├─';
  const nextIndent = indent + (isLast ? '  ' : '│ ');
  const dims = node.dimensions;
  // Coerce to Number for Roku (dims may be roInt/roFloat which lack .toFixed on some runtimes)
  const w = Number(dims != null ? dims.width : 0) || 0;
  const h = Number(dims != null ? dims.height : 0) || 0;
  const x = Number(dims != null ? dims.x : 0) || 0;
  const y = Number(dims != null ? dims.y : 0) || 0;

  // hs:disable-next-line HS-1105
  const dimStr = `[${w.toFixed(0)}×${h.toFixed(0)} @ (${x.toFixed(0)},${y.toFixed(0)})]`;
  const visStr = node.visible ? 'VIS' : 'HID';
  const op = Number(node.opacity) || 1;
  // hs:disable-next-line HS-1105
  const opacityStr = op !== 1.0 ? `opacity:${op.toFixed(2)}` : '';
  const focusStr = node.focusable ? ' [FOCUSABLE]' : '';
  const focusChainStr = node.isInFocusChain ? ' [IN_FOCUS_CHAIN]' : '';
  const boundViewStr = node.boundViewHid ? ` boundTo:${node.boundViewHid}` : '';
  const idLabel =
    node._hid != null && node._hid !== '' && node._hid !== node.id
      ? `(${node._hid}, ${node.id})`
      : `(${node.id})`;

  let line = `${indent}${connector} ${node.type} ${idLabel} ${dimStr} ${visStr}`;
  if (opacityStr) line += ` ${opacityStr}`;
  if (focusStr) line += focusStr;
  if (focusChainStr) line += focusChainStr;
  if (boundViewStr) line += boundViewStr;
  if (full && node.fields != null && Object.keys(node.fields).length > 0) {
    try {
      line += ` fields:${JSON.stringify(node.fields)}`;
    } catch (_e) {
      line += ' fields:[serialize error]';
    }
  }
  line += `\n`;

  // Avoid optional chaining (?.) / optional call (?()) - transpiles to invalid BrightScript on some Roku firmware
  const children = node.children != null ? node.children : [];
  const n = Array.isArray(children) ? children.length : 0;
  for (let i = 0; i < n; i++) {
    const child = children[i];
    const isLastChild = i === n - 1;
    line += formatSGNode(child, nextIndent, isLastChild, full);
  }

  return line;
}

/**
 * Prints the full Hosanna view hierarchy starting from the given root view.
 * If no root view is provided, attempts to find it from the global container.
 *
 * @param rootView - Optional root view to start from. If not provided, attempts to find from global state.
 * @param full - When true, includes view state for each node.
 */
export function printViewHierarchy(rootView?: BaseView<ViewState>, full?: boolean, debugLabel?: string): string {
  let view = rootView;

  // Try to get root view from global state if not provided.
  // Prefer container.app (BaseApp) as root to include dialog container; fall back to rootView.
  if (!view) {
    try {
      const globalAA = GetGlobalAA();
      const container = globalAA != null ? globalAA.__hs_container : undefined;
      const viewManager = container != null ? container.viewManager : undefined;
      if (container != null && container.app != null) {
        view = container.app as unknown as BaseView<ViewState>;
      } else if (viewManager != null && viewManager.rootView) {
        view = viewManager.rootView;
      }
    } catch (_e) {
      // If we can't access global state, continue with null
    }
  }

  if (!view) {
    const message = '[View Hierarchy Debug] No root view found. Provide a rootView parameter or ensure the app is initialized.';
    console.info(message);
    return message;
  }

  const hierarchy = collectViewHierarchy(view, 0, full === true);
  if (!hierarchy) {
    const message = '[View Hierarchy Debug] Failed to collect view hierarchy.';
    console.info(message);
    return message;
  }

  const focusHeader = buildFocusInfoHeader();
  const output = `\n[View Hierarchy Debug] Hosanna View Tree:\n${focusHeader}${formatViewNode(hierarchy, '', true, full === true)}`;

  console.info(output);

  return output;
}

/**
 * Prints the full SceneGraph node hierarchy starting from the given scene or root node.
 * If rootNode is provided, uses it as the starting point; otherwise uses scene.
 * If no scene is provided, attempts to find it from the global state.
 *
 * @param scene - Optional scene to start from. If not provided, attempts to find from global state.
 * @param full - When true, includes node fields (from getFields()) for each SG node.
 * @param rootNode - Optional SG node to use as root. When provided, prints from this node instead of scene.
 */
export function printSGNodeHierarchy(scene?: ISGNScene, full?: boolean, rootNode?: ISGNNode, debugLabel?: string): string {
  let startNode: ISGNNode | undefined = rootNode;

  if (!startNode) {
    let sgScene = scene;
    if (!sgScene) {
      try {
        const globalAA = GetGlobalAA();
        sgScene = globalAA != null ? globalAA.scene : undefined;
      } catch (_e) {
        // If we can't access global state, continue with null
      }
    }
    if (!sgScene) {
      const message = '[SG Hierarchy Debug] No scene found. Provide a scene parameter or ensure the app is initialized.';
      console.info(message);
      return message;
    }
    startNode = sgScene as unknown as ISGNNode;
  }

  const hierarchy = collectSGNodeHierarchy(startNode, 0, full === true);
  if (!hierarchy) {
    const message = '[SG Hierarchy Debug] Failed to collect SG node hierarchy.';
    console.info(message);
    return message;
  }

  const focusHeader = buildFocusInfoHeader();
  const output = `\n[SG Hierarchy Debug] SceneGraph Node Tree:\n${focusHeader}${formatSGNode(hierarchy, '', true, full === true)}`;

  console.info(output);

  return output;
}

/**
 * Prints both the Hosanna view hierarchy and SceneGraph node hierarchy.
 * Useful for comparing the logical view tree with the rendered SG tree.
 *
 * @param rootView - Optional root view. If not provided, attempts to find from global state.
 * @param scene - Optional scene. If not provided, attempts to find from global state.
 * @param full - When true, HS includes view state and SG includes node fields.
 */
export function printFullHierarchy(
  rootView?: BaseView<ViewState>,
  scene?: ISGNScene,
  full?: boolean
): { viewHierarchy: string; sgHierarchy: string } {
  const viewHierarchy = printViewHierarchy(rootView, full, 'printFullHierarchy:HS');
  const sgHierarchy = printSGNodeHierarchy(scene, full, undefined, 'printFullHierarchy:SG');

  return { viewHierarchy, sgHierarchy };
}

/**
 * Gets the view hierarchy as a structured object (without printing).
 * Useful for programmatic inspection or serialization.
 *
 * @param rootView - Optional root view. If not provided, attempts to find from global state.
 * @param full - When true, includes view state for each node.
 * @returns The view hierarchy object, or null if no root view found.
 */
export function getViewHierarchy(rootView?: BaseView<ViewState>, full?: boolean): ViewHierarchyNode | null {
  let view = rootView;

  if (!view) {
    try {
      const globalAA = GetGlobalAA();
      const container = globalAA != null ? globalAA.__hs_container : undefined;
      const viewManager = container != null ? container.viewManager : undefined;
      if (container != null && container.app != null) {
        view = container.app as unknown as BaseView<ViewState>;
      } else if (viewManager != null && viewManager.rootView != null) {
        view = viewManager.rootView;
      }
    } catch (_e) {
      return null;
    }
  }

  if (!view) {
    return null;
  }

  return collectViewHierarchy(view, 0, full === true);
}

/**
 * Gets the SceneGraph node hierarchy as a structured object (without printing).
 * Useful for programmatic inspection or serialization.
 *
 * @param scene - Optional scene. If not provided, attempts to find from global state.
 * @param full - When true, includes node fields (from getFields()) for each SG node.
 * @returns The SG node hierarchy object, or null if no scene found.
 */
export function getSGNodeHierarchy(scene?: ISGNScene, full?: boolean): SGNodeHierarchyNode | null {
  let sgScene = scene;

  if (!sgScene) {
    try {
      const globalAA = GetGlobalAA();
      sgScene = globalAA != null ? globalAA.scene : undefined;
    } catch (_e) {
      return null;
    }
  }

  if (!sgScene) {
    return null;
  }

  return collectSGNodeHierarchy(sgScene as unknown as ISGNNode, 0, full === true);
}

/**
 * Searches the SG node hierarchy for a node matching the target id (id or _hid).
 * Used when scene.findNode fails to verify if the node exists in the tree.
 *
 * @param node - SG hierarchy node to search from (typically root)
 * @param targetId - The id or _hid to search for
 * @param path - Current path for debugging (internal)
 * @returns Object with found flag and path if found
 */
export function findInSGHierarchy(
  node: SGNodeHierarchyNode,
  targetId: string,
  path: string = 'root'
): { found: boolean; path: string; node?: SGNodeHierarchyNode } {
  if (!node) return { found: false, path };
  const nodeId = node.id || node._hid || '';
  if (nodeId === targetId) {
    return { found: true, path, node };
  }
  for (let i = 0; i < (node.children?.length ?? 0); i++) {
    const child = node.children![i];
    const childPath = `${path}/${child.type}(${child.id || child._hid || '?'})`;
    const result = findInSGHierarchy(child, targetId, childPath);
    if (result.found) return result;
  }
  return { found: false, path };
}

function collectSGNodeIdsVisit(
  n: SGNodeHierarchyNode,
  ids: string[],
  maxIds: number,
  predicate: ((id: string) => boolean) | undefined
): void {
  if (ids.length >= maxIds) return;
  const id = n.id || n._hid || '';
  if (id && (!predicate || predicate(id))) ids.push(id);
  const children = n.children ?? [];
  for (let i = 0; i < children.length; i++) {
    collectSGNodeIdsVisit(children[i], ids, maxIds, predicate);
  }
}

/**
 * Collects up to maxIds node ids from the SG hierarchy (depth-first).
 * Useful for debugging - log which ids exist when findNode fails.
 *
 * @param node - SG hierarchy node
 * @param maxIds - Maximum number of ids to collect (default 50)
 * @param predicate - Optional filter (e.g. id includes "fragment")
 */
export function collectSGNodeIds(
  node: SGNodeHierarchyNode,
  maxIds: number = 50,
  predicate?: (id: string) => boolean
): string[] {
  const ids: string[] = [];
  collectSGNodeIdsVisit(node, ids, maxIds, predicate);
  return ids;
}
