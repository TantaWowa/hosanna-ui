
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * App Debug Utilities
 *
 * Provides debug utilities for Hosanna UI apps, invoked via hosannaCommand (e.g. from handleInputEvent).
 * Used for on-device debugging: show focused nodes, restore lost focus, print view/SG trees.
 */

import { BaseView } from '../views/lib/BaseView';
import { ViewState } from '../views/lib/view-api';
import { ISGNGroup, ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { IViewManager } from './IViewManager';
import { INodePool } from './NodePool';
import { IInstancePool } from '../hosanna-api';
import { printViewHierarchy, printSGNodeHierarchy } from './debugger/view-hierarchy-debug';
import { getSubViewByHid } from './debugger/remote-debug-hs';
import { findViewByHidInCollectionView, findCollectionViewInstances } from './debugger/remote-debug-cv';
import { findSGNodeByIdOrHid } from './debugger/remote-debug-sg';
import { DialogManagerView } from '../views/dialogs/DialogManager';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { BaseCollectionViewRow } from '@hs-src/hosanna-list/BaseCollectionViewRow';
import { BaseCollectionViewLayout } from '@hs-src/hosanna-list/BaseCollectionViewLayout';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import { DynamicCell } from '@hs-src/hosanna-list/DynamicCell';
import { CustomViewRow } from '@hs-src/hosanna-list/CustomViewRow';
import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { getDebuggerHid } from './debugger/remote-debug-utils';

/** Options for print tree commands. Passed from roInputEvent data. */
export interface IPrintTreeOptions {
  full?: boolean;
  root_id?: string;
}

/** App-like interface with rootView, scene, and focusManager for debug utilities. */
export interface IAppDebugContext {
  rootView?: BaseView<ViewState, ISGNGroup>;
  scene: ISGNScene;
  focusManager: IFocusManager;
  dialogManager: DialogManagerView;
  restoreLostFocus(): BaseView<ViewState>;
  viewManager?: IViewManager;
  nodePool?: INodePool;
  instancePool?: IInstancePool;
  isLoopRunning?: boolean;
}

/**
 * Shows info about the currently focused Hosanna view.
 * Logs id, _hid, constructor name, and basic properties.
 */
export function showFocusedHSNode(app: IAppDebugContext): string {
  const view = app.focusManager.focusedView as BaseView<ViewState> | undefined;
  if (!view) {
    const msg = '[App Debug] No focused Hosanna view.';
    console.info(msg);
    return msg;
  }
  const viewAny = view as any;
  // Coerce to primitives for Roku - JSON.stringify throws "Syntax Error" on native types (roInt, etc.)
  const info = {
    id: String(view.id ?? ''),
    _hid: String(view._hid ?? ''),
    type: String(view.constructor?.name || 'UnknownView'),
    visible: Boolean(view.visible),
    opacity: Number(viewAny.opacity) || 1,
    calculatedWidth: Number(viewAny.calculatedWidth) || 0,
    calculatedHeight: Number(viewAny.calculatedHeight) || 0,
    canReceiveFocus: Boolean(view.canReceiveFocus),
    isFocused: Boolean(view.isFocused),
  };

  const output = `[App Debug] Focused Hosanna View:\n${JSON.stringify(info)}`;
  console.info(output);
  return output;
}

/**
 * Shows info about the currently focused SceneGraph node.
 * Uses the focused Hosanna view's renderer when available.
 * On Roku, scene.focusedChild may also indicate the native-focused SG node.
 */
export function showFocusedSGNode(app: IAppDebugContext): string {
  const view = app.focusManager.focusedView as BaseView<ViewState> | undefined;
  let node: ISGNGroup | undefined = view ? (view as any).renderer : undefined;

  if (!node) {
    const sceneAny = app.scene as any;
    if (sceneAny?.focusedChild != null) {
      node = sceneAny.focusedChild as ISGNGroup;
    }
  }

  if (!node) {
    const msg = '[App Debug] No focused SG node (focused view has no renderer and scene has no focusedChild).';
    console.info(msg);
    return msg;
  }

  const subtypeVal = node.subtype();
  const trans = node.translation;
  const bv = node.boundView as { _hid?: string } | undefined;
  const info = {
    id: String(node.id ?? (node as any)._hid ?? 'no-id'),
    subtype: String(subtypeVal),
    visible: Boolean(node.visible),
    opacity: Number(node.opacity) || 1,
    width: Number((node as any).width) || 0,
    height: Number((node as any).height) || 0,
    translation: Array.isArray(trans) ? [Number(trans[0]) || 0, Number(trans[1]) || 0] : [0, 0],
    boundViewHid: bv != null && bv._hid != null ? String(bv._hid) : bv != null && bv._hid != null ? String(bv._hid) : undefined,
  };
  const output = `[App Debug] Focused SG Node:\n${JSON.stringify(info)}`;
  console.info(output);
  return output;
}

/**
 * Restores focus when it has been lost (e.g. after dialog dismissal or native overlay).
 * Calls app.restoreLostFocus() which does scene.setFocus(true) and focusManager.setFocus(target, true).
 */
export function restoreLostFocus(app: IAppDebugContext): BaseView<ViewState> {
  const targetView = app.restoreLostFocus();
  const viewAny = targetView as any;
  const id = viewAny != null ? (viewAny.id ?? viewAny._hid ?? 'unknown') : 'unknown';
  console.info('[App Debug] Restored focus to:', id);
  return targetView;
}

/**
 * Prints the Hosanna view hierarchy (HSTree) to console.
 * Uses app (BaseApp) as root when provided to include dialog container; otherwise falls back to global state.
 * When root_id is provided, finds the view by _hid and uses it as root; otherwise uses app context.
 * @param options.full - When true, includes view state for each node.
 * @param options.root_id - Optional _hid of the view to use as root.
 */
export function printHSTree(app?: IAppDebugContext, options?: IPrintTreeOptions): string {
  const full = options?.full === true;
  const rootId = options?.root_id;
  let rootView: BaseView<ViewState> | undefined = app != null ? (app as unknown as BaseView<ViewState>) : undefined;

  if (rootId && rootView != null) {
    // Try getSubViewByHid first (regular HS tree: VGroup, Label, etc.), then findViewByHidInCollectionView (CV rows, cells, fragment children)
    let found = getSubViewByHid(rootId, rootView as BaseView<ViewState>);
    if (!found) {
      found = findViewByHidInCollectionView(rootId, rootView as BaseView<ViewState>) as BaseView<ViewState> | undefined;
    }
    if (found) {
      rootView = found;
    } else {
      console.warn('[App Debug] printHSTree: root_id not found, using app root:', rootId);
    }
  }

  const debugTag =
    rootId != null && rootId !== ''
      ? `printHSTree:root_id=${String(rootId)}`
      : 'printHSTree';
  return printViewHierarchy(rootView, full, debugTag);
}

/**
 * Prints the SceneGraph node hierarchy (SGTree) to console.
 * Uses app.scene if provided, otherwise falls back to global state.
 * When root_id is provided, finds the SG node by _hid and uses it as root; otherwise uses scene.
 * @param options.full - When true, includes node fields (from getFields()) for each SG node.
 * @param options.root_id - Optional _hid of the SG node to use as root.
 */
export function printSGTree(app?: IAppDebugContext, options?: IPrintTreeOptions): string {
  const full = options?.full === true;
  const rootId = options?.root_id;
  const scene = app != null ? app.scene : undefined;

  let rootNode: import('@hs-src/hosanna-bridge-targets/common/sg-api').ISGNNode | undefined;
  if (rootId && scene) {
    const found = findSGNodeByIdOrHid(scene, rootId, rootId);
    rootNode = found;
    if (!found) {
      console.warn('[App Debug] printSGTree: root_id not found, using scene:', rootId);
    }
  }

  const debugTag =
    rootId != null && rootId !== ''
      ? `printSGTree:root_id=${String(rootId)}`
      : 'printSGTree';
  return printSGNodeHierarchy(scene, full, rootNode, debugTag);
}

/** Global associative array shape for root view resolution */
interface IGlobalAA {
  __hs_container?: {
    viewManager?: { rootView?: BaseView<ViewState> };
    app?: BaseView<ViewState>;
  };
}
declare function GetGlobalAA(): IGlobalAA | undefined;

function getRootViewForCV(app?: IAppDebugContext): BaseView<ViewState> | undefined {
  if (app != null && app.rootView != null) {
    return app.rootView;
  }
  if (app != null) {
    return app as unknown as BaseView<ViewState>;
  }
  try {
    const globalAA = GetGlobalAA();
    const container = globalAA != null ? globalAA.__hs_container : undefined;
    if (container != null && container.app != null) {
      return container.app;
    }
    const viewManager = container != null ? container.viewManager : undefined;
    if (viewManager != null && viewManager.rootView != null) {
      return viewManager.rootView;
    }
  } catch (_e) {
    // Ignore
  }
  return undefined;
}

interface CVTreeNode {
  type: string;
  id: string;
  _hid: string;
  label: string;
  children: CVTreeNode[];
}

function collectCVTree(cv: CollectionViewView, full: boolean): CVTreeNode {
  const cvHid = getDebuggerHid(cv) ?? cv._hid ?? cv.id ?? 'no-hid';
  const cvId = cv.id ?? cvHid;
  const focusedIndices = cv.focusedIndices ?? [-1, -1];
  const focusStr = full ? ` focus=[${focusedIndices[0]},${focusedIndices[1]}]` : '';
  const children: CVTreeNode[] = [];

  const rows = cv.getRows();
  if (rows != null && Array.isArray(rows)) {
    for (let ri = 0; ri < rows.length; ri++) {
      const row = rows[ri] as BaseCollectionViewRow<BaseCollectionViewLayout>;
      const rowHid = getDebuggerHid(row) ?? row._hid ?? `row-${ri}`;
      const rowType = row.constructor?.name ?? 'Row';
      const rowContent = row.content as ICollectionViewDataSourceRow | undefined;
      const rowContentId = rowContent != null ? rowContent.id : undefined;
      const rowLabelSuffix = rowContentId != null ? ` rowId=${rowContentId}` : '';
      const rowChildren: CVTreeNode[] = [];

      let renderedCells: BaseCell[] | undefined;
      try {
        renderedCells = (row as BaseCollectionViewRow<BaseCollectionViewLayout>).getLayoutRenderedCells();
      } catch {
        renderedCells = undefined;
      }
      if (renderedCells != null && Array.isArray(renderedCells)) {
        for (let ci = 0; ci < renderedCells.length; ci++) {
          const cell = renderedCells[ci] as BaseCell;
          const cellHid = getDebuggerHid(cell) ?? cell._hid ?? `cell-${ci}`;
          const cellType = cell.constructor?.name ?? 'Cell';
          const cellItem = cell.item as IIdentifiable | undefined;
          // hs:disable-next-line HS-1073
          const itemId = cellItem != null ? cellItem.id : undefined;
          const cellLabelSuffix = itemId != null ? ` itemId=${itemId}` : '';
          const cellChildren: CVTreeNode[] = [];

          const dynCell = cell as DynamicCell;
          const frag = dynCell.viewFragment;
          if (frag != null && frag.view != null) {
            const fragId = `frag_${cellHid}`;
            cellChildren.push({
              type: 'Fragment',
              id: fragId,
              _hid: fragId,
              label: `Fragment (${fragId})`,
              children: [],
            });
          }

          rowChildren.push({
            type: cellType,
            id: cellHid,
            _hid: cellHid,
            label: `${cellType} (${ci}) cacheKey=${(cell._cacheKey ?? '')}${cellLabelSuffix}`,
            children: cellChildren,
          });
        }
      }

      if (row instanceof CustomViewRow && row.customView != null) {
        const cvView = row.customView as BaseView<ViewState>;
        const customHid = getDebuggerHid(cvView) ?? cvView._hid ?? 'customView';
        rowChildren.push({
          type: 'CustomView',
          id: customHid,
          _hid: customHid,
          label: `CustomView (${cvView.constructor?.name ?? 'View'})`,
          children: [],
        });
      }

      children.push({
        type: rowType,
        id: rowHid,
        _hid: rowHid,
        label: `${rowType} (${ri})${rowLabelSuffix}`,
        children: rowChildren,
      });
    }
  }

  return {
    type: 'CollectionView',
    id: cvId,
    _hid: cvHid,
    label: `CollectionView (${cvHid})${focusStr}`,
    children,
  };
}

function formatCVNode(node: CVTreeNode, indent: string, isLast: boolean): string {
  const connector = isLast ? '└─' : '├─';
  const nextIndent = indent + (isLast ? '  ' : '│ ');
  let line = `${indent}${connector} ${node.label}\n`;
  const ch = node.children ?? [];
  const n = ch.length;
  for (let i = 0; i < n; i++) {
    line += formatCVNode(ch[i], nextIndent, i === n - 1);
  }
  return line;
}

/**
 * Prints the CollectionView hierarchy (CVTree) to console.
 * When root is provided, prints that single CollectionView. Otherwise finds all CollectionViews
 * under app root (or global state) and prints each.
 * @param root - Optional CollectionView to use as root. If not provided, finds all CVs.
 * @param app - App context for root view resolution when root is not provided.
 * @param options.full - When true, includes focus indices for each CV.
 * @param options.root_id - Optional _hid of a specific CollectionView to print (filters to that CV when multiple exist).
 */
export function printCVTree(
  root?: CollectionViewView,
  app?: IAppDebugContext,
  options?: IPrintTreeOptions
): string {
  const full = options?.full === true;
  const rootId = options?.root_id;

  if (root != null) {
    const tree = collectCVTree(root, full);
    const output = `\n[App Debug] CollectionView Tree:\n${formatCVNode(tree, '', true)}`;
    console.info(output);
    return output;
  }

  const rootView = getRootViewForCV(app);
  if (rootView == null) {
    const msg = '[App Debug] printCVTree: No root view. Provide app or ensure the app is initialized.';
    console.info(msg);
    return msg;
  }

  const cvs = findCollectionViewInstances(rootView);
  let toPrint = cvs;
  if (rootId != null && cvs.length > 0) {
    const matched = cvs.find((cv) => (getDebuggerHid(cv) ?? cv._hid) === rootId);
    if (matched != null) {
      toPrint = [matched];
    } else {
      console.warn('[App Debug] printCVTree: root_id not found, printing all CollectionViews:', rootId);
    }
  }

  if (toPrint.length === 0) {
    const msg = '[App Debug] printCVTree: No CollectionViews found.';
    console.info(msg);
    return msg;
  }

  const lines: string[] = ['\n[App Debug] CollectionView Tree:'];
  for (let i = 0; i < toPrint.length; i++) {
    const tree = collectCVTree(toPrint[i], full);
    lines.push(formatCVNode(tree, '', true));
  }
  const output = lines.join('\n');
  console.info(output);
  return output;
}

/**
 * Toggles the focus debug overlay (highlight around focused view).
 */
export function toggleFocusDebug(app: IAppDebugContext): void {
  app.focusManager._toggleDebugView();
  console.info('[App Debug] Toggled focus debug overlay');
}

/**
 * Prints both Hosanna view and SceneGraph hierarchies to console.
 * Delegates to printHSTree and printSGTree with the same options.
 * @param options.full - When true, HS includes view state and SG includes node fields.
 * @param options.root_id - Optional _hid to use as root for both trees.
 */
export function printFullTree(
  app?: IAppDebugContext,
  options?: IPrintTreeOptions
): { viewHierarchy: string; sgHierarchy: string } {
  const viewHierarchy = printHSTree(app, options);
  const sgHierarchy = printSGTree(app, options);
  return { viewHierarchy, sgHierarchy };
}

/**
 * Prints pool stats (nodePool and instancePool) to console.
 */
export function printPoolStats(app: IAppDebugContext): string {
  const lines: string[] = ['[App Debug] Pool Stats:'];
  if (app.nodePool) {
    const nodeCounts = app.nodePool.getPoolCounts();
    lines.push(`  NodePool: total=${nodeCounts.total}`);
    lines.push(`    created: ${JSON.stringify(nodeCounts.createdNodesById)}`);
    lines.push(`    available: ${JSON.stringify(nodeCounts.availableNodesById)}`);
  }
  if (app.instancePool) {
    const instCounts = app.instancePool.getPoolCounts();
    lines.push(`  InstancePool: ${JSON.stringify(instCounts)}`);
  }
  if (!app.nodePool && !app.instancePool) {
    lines.push('  (no pool access)');
  }
  const output = lines.join('\n');
  console.info(output);
  return output;
}

/**
 * Prints views that have registered errors to console.
 */
export function printViewsWithErrors(app: IAppDebugContext): string {
  const vm = app.viewManager;
  if (!vm) {
    const msg = '[App Debug] No viewManager in context.';
    console.info(msg);
    return msg;
  }
  const views = vm.getViewsWithErrors();
  const lines: string[] = [`[App Debug] Views with errors (${views.length}):`];
  for (const v of views) {
    lines.push(`  - ${v.constructor?.name ?? 'Unknown'} id=${v.id} _hid=${v._hid}`);
  }
  const output = lines.join('\n');
  console.info(output);
  return output;
}

/**
 * Sets focus to the root view.
 */
export function focusRoot(app: IAppDebugContext): void {
  if (!app.rootView) {
    console.warn('[App Debug] No rootView to focus.');
    return;
  }
  app.focusManager.setFocus(app.rootView, true);
  console.info('[App Debug] Focus set to root view:', app.rootView.id ?? app.rootView._hid);
}

/**
 * Prints a high-level app state summary to console.
 */
export function dumpAppState(app: IAppDebugContext): string {
  const focusedId = app.focusManager.focusedView?.id ?? app.focusManager.focusedView?._hid ?? 'none';
  const lines: string[] = [
    '[App Debug] App State:',
    `  rootView: ${app.rootView?.id ?? app.rootView?._hid ?? 'none'}`,
    `  focusedView: ${focusedId}`,
    `  isLoopRunning: ${app.isLoopRunning ?? 'unknown'}`,
  ];
  if (app.viewManager) {
    const errViews = app.viewManager.getViewsWithErrors();
    lines.push(`  viewsWithErrors: ${errViews.length}`);
  }
  if (app.nodePool) {
    const nc = app.nodePool.getPoolCounts();
    lines.push(`  nodePool.total: ${nc.total}`);
  }
  const output = lines.join('\n');
  console.info(output);
  return output;
}

/**
 * Clears the list of views with errors.
 */
export function clearViewsWithErrors(app: IAppDebugContext): void {
  const vm = app.viewManager;
  if (!vm) {
    console.warn('[App Debug] No viewManager in context.');
    return;
  }
  vm.clearViewsWithErrors();
  console.info('[App Debug] Cleared views with errors.');
}