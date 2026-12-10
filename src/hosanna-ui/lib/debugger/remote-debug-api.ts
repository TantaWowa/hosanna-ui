
/**
 * Remote Debug API - Main entry point
 *
 * Re-exports from:
 * - remote-debug-utils: utilities, highlighting, safe path, registry
 * - remote-debug-sg: SceneGraph tree, node operations
 * - remote-debug-hs: Hosanna view tree, field updates
 * - remote-debug-cv: CollectionView operations
 * - remote-debug-fragment: Fragment panel (getFragmentData, etc.)
 * - remote-debug-ioc: IoC panel (getRemoteIoCDataTree, etc.)
 *
 * Contains: findElementAtCoordinates, getHighlightItem, getHighlightItemSelect,
 * Text-to-Speech, Errors, Simulate press
 */

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { Key, Direction } from '@hs-src/hosanna-bridge-core/api';
import { KeyState } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { HsInputEventType } from '@hs-src/hosanna-ui/lib/input/input-api';
import { JsonData } from '../../async/AsyncApi';
import { ITextToSpeechManager } from '../../hosanna-api';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { findElementInCollectionView } from './remote-debug-cv';
import { getSubViewByHid } from './remote-debug-hs';
import {
  areSameNode,
  setHighlightingEnabled,
  isHighlightingCurrentlyEnabled,
  resetLastSelectedView,
  startHighlighting,
  stopHighlighting,
  cleanupHighlighters,
  hideSelectedElementHighlight,
  getRegistryView,
  removeRegistry,
  updateRegistry,
  clearRegistry,
  addRegistry,
  getErrorsList,
  safe_set_path,
  safe_get_path_not_nested,
  getSGBounds,
  getStickyHighlighter,
  getMovableHighlighter,
  getCursorHighlighter,
  setLastSelectedView,
  getLastSelectedView,
  isSGNode,
  getDebuggerHid,
  setDebuggerHiddenSubtrees,
  getDebuggerHiddenRootHids,
  isDebuggerHiddenSubtreeRootView,
  isViewExcludedFromDebuggerHitTest,
  isDebuggerHitTestExcludedViewOrNode,
  getCvSearchContext,
  setLastEmulatorSelection,
  getLastEmulatorSelection,
  clearLastEmulatorSelection,
} from './remote-debug-utils';
import {
  getRemoteSGViewData,
  getSGTreeData,
  updateSGFields,
  findSGNodeByHid,
  findSGNodeByIdOrHid,
  findSGNodeForHosannaView,
  selectSGElementById,
  highlightSGElementById,
  getCorrectSGNodeData,
  getSGNodeData,
} from './remote-debug-sg';

// Re-export from submodules
export { areSameNode, setHighlightingEnabled, isHighlightingCurrentlyEnabled, resetLastSelectedView };
export { startHighlighting, stopHighlighting, cleanupHighlighters, hideSelectedElementHighlight };
export { getRegistryView, removeRegistry, updateRegistry, clearRegistry, addRegistry };
export { getErrorsList };
export {
  safe_get_path_not_nested,
  safe_set_path,
  isSGNode,
  getDebuggerHid,
  setDebuggerHiddenSubtrees,
  getDebuggerHiddenRootHids,
  isViewExcludedFromDebuggerHitTest,
  isDebuggerHitTestExcludedViewOrNode,
  isDebuggerHiddenSubtreeRootView,
  getCvSearchContext,
  setLastEmulatorSelection,
  getLastEmulatorSelection,
  clearLastEmulatorSelection,
};
export {
  getRemoteSGViewData,
  getSGTreeData,
  updateSGFields,
  findSGNodeByHid,
  findSGNodeByIdOrHid,
  findSGNodeForHosannaView,
  selectSGElementById,
  highlightSGElementById,
  getCorrectSGNodeData,
  getSGNodeData,
};
export {
  getHSTreeData,
  getFullHSTreeData,
  setHSField,
  getSubViewByHid,
  getSubViewById,
  selectHsElementByHid,
  highlightHsElementByHid,
  getStateDataWithDefaultValues,
} from './remote-debug-hs';
export type { IHierarchyOptions } from './remote-debug-hs';
export {
  findViewByHidInCollectionView,
  findCollectionViewInstanceById,
  getCollectionViewData,
  findCollectionViewsIterative,
  refreshCollectionView,
  getCollectionViewRowDetails,
  getCollectionViewDynamicCellDetails,
  updateCollectionViewRowFields,
  updateCollectionViewDynamicCellFields,
  findElementInCollectionView,
} from './remote-debug-cv';
export {
  getFragmentData,
  getFragmentDataForView,
  getFragmentChildMappedProperties,
  getMappedPropertiesFromFragment,
} from './remote-debug-fragment';
export {
  getRemoteIoCDataTree,
  getRemoteIoCDataById,
  updateIoCField,
} from './remote-debug-ioc';
export { getDebugContext, getNavigationDebugContext, getScreenRouteDebugContext, getAppStructure, getReferenceWarnings } from './remote-debug-context';
export { buildFocusGraph } from './remote-debug-focus-graph';
export type { IFocusGraphNode, IFocusGraphResponse, FocusGraphLayoutType } from './remote-debug-focus-graph';

// ===============================
// findElementAtCoordinates
// ===============================

export function findElementAtCoordinates(
  x: number,
  y: number,
  view: BaseView<ViewState>,
  canReceiveFocus: boolean = false
): BaseView<ViewState> | undefined {
  // console.debug('[remote-debug-api] findElementAtCoordinates', { x, y, hasView: !!view });
  if (!view || !view.visible) return undefined;

  if (view instanceof CollectionViewView) {
    const rawBounds = view.getBoundsInApp();
    const widthCandidate = view.calculatedWidth || view.width || (rawBounds != undefined ? rawBounds.width : 0) || 0;
    const heightCandidate = view.calculatedHeight || view.height || (rawBounds != undefined ? rawBounds.height : 0) || 0;
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    const useFallbackWidth = !widthCandidate || Number(widthCandidate) <= 1;
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    const useFallbackHeight = !heightCandidate || Number(heightCandidate) <= 1;
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    const fallbackWidth = useFallbackWidth ? 1920 : Number(widthCandidate);
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    const fallbackHeight = useFallbackHeight ? 1080 : Number(heightCandidate);
    const cvBounds = rawBounds
      ? {
          x: rawBounds.x ?? 0,
          y: rawBounds.y ?? 0,
          width: rawBounds.width || fallbackWidth,
          height: rawBounds.height || fallbackHeight,
        }
      : { x: 0, y: 0, width: fallbackWidth, height: fallbackHeight };

    const insideCv =
      x >= cvBounds.x &&
      x <= cvBounds.x + Math.max(cvBounds.width || 0, 1) &&
      y >= cvBounds.y &&
      y <= cvBounds.y + Math.max(cvBounds.height || 0, 1);

    if (insideCv) {
      if (isDebuggerHiddenSubtreeRootView(view)) return undefined;
      return findElementInCollectionView(x, y, view, canReceiveFocus);
    }
  }

  const subViews = view.subViews;
  if (subViews != undefined && subViews.length > 0) {
    const getCn = (v: BaseView<ViewState>) => (v.constructor != undefined ? v.constructor.name : '');
    const dialogManagerView = subViews.find((v) => getCn(v) === 'DialogManagerView');
    const otherSubViews = subViews.filter((v) => getCn(v) !== 'DialogManagerView');
    const sortedChildren = dialogManagerView
      ? [dialogManagerView, ...otherSubViews.reverse()]
      : [...otherSubViews].reverse();

    const foundPopupChild = findPopupElementAtCoordinates(x, y, sortedChildren, canReceiveFocus);
    if (foundPopupChild) return foundPopupChild;

    for (const child of sortedChildren) {
      if (isDebuggerHiddenSubtreeRootView(child)) continue;
      const foundChild = findElementAtCoordinates(x, y, child, canReceiveFocus);
      if (foundChild) return foundChild;
    }
  }

  const bounds = getHitTestBoundsInApp(view);
  const calculatedWidth = view.calculatedWidth || 0;
  const calculatedHeight = view.calculatedHeight || 0;
  const isPointInside =
    bounds &&
    x >= bounds.x &&
    x <= bounds.x + Math.max(calculatedWidth, 100) &&
    y >= bounds.y &&
    y <= bounds.y + Math.max(calculatedHeight, 50);

  if (isPointInside || (calculatedWidth === 0 && calculatedHeight === 0)) {
    const subViews2 = view.subViews;
    if (subViews2 != undefined && subViews2.length > 0) {
      const getCn2 = (v: BaseView<ViewState>) => (v.constructor != undefined ? v.constructor.name : '');
      const dialogManagerView = subViews2.find((v) => getCn2(v) === 'DialogManagerView');
      const otherSubViews2 = subViews2.filter((v) => getCn2(v) !== 'DialogManagerView');
      const sortedChildren2 = dialogManagerView
        ? [dialogManagerView, ...otherSubViews2.reverse()]
        : [...otherSubViews2].reverse();
      const foundPopupChild = findPopupElementAtCoordinates(x, y, sortedChildren2, canReceiveFocus);
      if (foundPopupChild) return foundPopupChild;
      for (const child of sortedChildren2) {
        if (isDebuggerHiddenSubtreeRootView(child)) continue;
        const foundChild = findElementAtCoordinates(x, y, child, canReceiveFocus);
        if (foundChild) return foundChild;
      }
    }
    if (isPointInside) {
      if (isViewExcludedFromDebuggerHitTest(view)) return undefined;
      if (canReceiveFocus && !view.canReceiveFocus) return undefined;
      return view;
    }
  }

  return undefined;
}

function findPopupElementAtCoordinates(
  x: number,
  y: number,
  views: BaseView<ViewState>[],
  canReceiveFocus: boolean
): BaseView<ViewState> | undefined {
  for (const child of views) {
    if (isDebuggerHiddenSubtreeRootView(child)) continue;
    if (isPointerOverlayRoot(child)) {
      const found = findElementAtCoordinates(x, y, child, canReceiveFocus);
      if (found) return found;
      continue;
    }
    const subViews = child.subViews;
    if (subViews != undefined && subViews.length > 0) {
      const found = findPopupElementAtCoordinates(x, y, [...subViews].reverse(), canReceiveFocus);
      if (found) return found;
    }
  }
  return undefined;
}

function getHitTestBoundsInApp(view: BaseView<ViewState>) {
  const bounds = view.getBoundsInApp();
  const popupAncestor = getPopupAncestor(view);
  if (!popupAncestor || popupAncestor === view) return bounds;

  let x = 0;
  let y = 0;
  let current: BaseView<ViewState> | undefined = view;
  while (current && current !== popupAncestor) {
    const translation = (current as unknown as { _rendereredTranslation?: number[] })._rendereredTranslation ?? [0, 0];
    x += translation[0] ?? 0;
    y += translation[1] ?? 0;
    current = current.parent as BaseView<ViewState> | undefined;
  }

  return { ...bounds, x, y };
}

function getPopupAncestor(view: BaseView<ViewState>): BaseView<ViewState> | undefined {
  let current: BaseView<ViewState> | undefined = view;
  while (current) {
    if (isPopupView(current)) return current;
    current = current.parent as BaseView<ViewState> | undefined;
  }
  return undefined;
}

function isPopupView(view: BaseView<ViewState>): boolean {
  return view.constructor?.name === 'PopupView';
}

function isPointerOverlayRoot(view: BaseView<ViewState>): boolean {
  return isPopupView(view) || isOpenComboBoxView(view);
}

function isOpenComboBoxView(view: BaseView<ViewState>): boolean {
  if (view.constructor?.name !== 'ComboBoxView') return false;
  const candidate = view as unknown as {
    isDropdownOpen?: boolean;
    state?: { isDropdownOpen?: boolean };
    pendingState?: { isDropdownOpen?: boolean };
  };
  return candidate.isDropdownOpen === true ||
    candidate.state?.isDropdownOpen === true ||
    candidate.pendingState?.isDropdownOpen === true;
}

// ===============================
// getHighlightItemSelect / getHighlightItem
// ===============================

export function getHighlightItemSelect({
  x,
  y,
  view,
  isParent,
}: {
  x: number;
  y: number;
  view: BaseView<ViewState>;
  isParent: boolean;
  }): string | undefined {
  let resultView: BaseView<ViewState> | undefined | undefined = undefined;

  if (isParent) {
    const last = getLastSelectedView();
    if (last != undefined && (last as BaseView<ViewState>).parent) {
      resultView = (last as BaseView<ViewState>).parent as BaseView<ViewState>;
    } else {
      resultView = last as BaseView<ViewState> | undefined;
    }
    while (resultView && isViewExcludedFromDebuggerHitTest(resultView)) {
      resultView = resultView.parent as BaseView<ViewState> | undefined;
    }
    setLastSelectedView(resultView);
  } else {
    resultView = findElementAtCoordinates(x, y, view) ?? undefined;
    while (resultView && isViewExcludedFromDebuggerHitTest(resultView)) {
      resultView = resultView.parent as BaseView<ViewState> | undefined;
    }
    setLastSelectedView(resultView);
  }

  if (resultView) {
    const resultHid = getDebuggerHid(resultView);
    const ctor = (resultView as { constructor?: { name?: string } }).constructor;
    const viewType = ctor != undefined ? ctor.name : 'unknown';
    if (__REMOTE_LOGGING__) {
      console.debug('[remote-debug-api] getHighlightItemSelect found', {
        x,
        y,
        _hid: resultHid,
        viewType,
        hasGetBoundsInApp: 'getBoundsInApp' in resultView,
      });
    }
    // SG nodes (e.g. header fragments, channel labels) — use getSGBounds directly
    if (isSGNode(resultView)) {
      const sgBounds = getSGBounds(resultView as unknown as Parameters<typeof getSGBounds>[0]);
      if (sgBounds && isHighlightingCurrentlyEnabled()) {
        getStickyHighlighter().update(sgBounds);
        getStickyHighlighter().show();
        getCursorHighlighter().hide();
      }
      return resultHid ?? undefined;
    }
    const sgNode = findSGNodeForHosannaView(resultView);
    if (sgNode) {
      const sgBounds = getSGBounds(sgNode);
      if (sgBounds && isHighlightingCurrentlyEnabled()) {
        getStickyHighlighter().update(sgBounds);
        getStickyHighlighter().show();
        getCursorHighlighter().hide();
      }
      return resultHid ?? undefined;
    }
    // hs:disable-next-line HS-1103
    const bounds = typeof resultView.getBoundsInApp === 'function' ? resultView.getBoundsInApp() : undefined;
    if (bounds && isHighlightingCurrentlyEnabled()) {
      getStickyHighlighter().update(bounds);
      getStickyHighlighter().show();
      getCursorHighlighter().hide();
    }
    return resultHid ?? undefined;
  }

  if (isHighlightingCurrentlyEnabled() && x && y) {
    const cursorBounds = { x: x - 3, y: y - 3, width: 6, height: 6 };
    getCursorHighlighter().update(cursorBounds);
    getCursorHighlighter().show();
  }

  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-api] getHighlightItemSelect no result', { x, y, isParent });
  }
  return undefined;
}

export function getHighlightItem(
  x: number,
  y: number,
  view: BaseView<ViewState>,
  forceHighlighting: boolean = false
): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-api] getHighlightItem', { x, y, forceHighlighting });
  }
  if (!x || !y) return;

  const foundView = findElementAtCoordinates(x, y, view);

  if (isHighlightingCurrentlyEnabled() || forceHighlighting) {
    const cursorBounds = { x: x - 3, y: y - 3, width: 6, height: 6 };
    getCursorHighlighter().update(cursorBounds);
    getCursorHighlighter().show();
  } else {
    getCursorHighlighter().hide();
  }

  if (isHighlightingCurrentlyEnabled() || forceHighlighting) {
    if (foundView) {
      // SG nodes (e.g. header fragments, channel labels) — use getSGBounds directly
      if (isSGNode(foundView)) {
        const sgBounds = getSGBounds(foundView as unknown as Parameters<typeof getSGBounds>[0]);
        if (sgBounds) {
          getMovableHighlighter().update(sgBounds);
          getMovableHighlighter().show();
        } else {
          getMovableHighlighter().hide();
        }
      } else {
        const bounds = typeof foundView.getBoundsInApp === 'function' ? foundView.getBoundsInApp() : undefined;
        if (bounds) {
          getMovableHighlighter().update(bounds);
          getMovableHighlighter().show();
        } else {
          const sgNode = findSGNodeForHosannaView(foundView);
          if (sgNode) {
            const sgBounds = getSGBounds(sgNode);
            if (sgBounds) {
              getMovableHighlighter().update(sgBounds);
              getMovableHighlighter().show();
            } else {
              getMovableHighlighter().hide();
            }
          } else {
            getMovableHighlighter().hide();
          }
        }
      }
    } else {
      getMovableHighlighter().hide();
    }
  } else {
    getMovableHighlighter().hide();
  }
}

// ===============================
// Text to Speech panel
// ===============================

export function getTextToSpeechData(): JsonData {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-api] getTextToSpeechData');
  }
  try {
    const textToSpeechManager = AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager');
    return textToSpeechManager.getDebugState();
  } catch (error) {
    if (__REMOTE_LOGGING__) {
      console.error('[remote-debug-api] getTextToSpeechData error:', error);
    }
    return {
      error: 'Failed to retrieve text-to-speech data',
      message: error instanceof Error ? error.message : 'Unknown error',
      timestamp: HsDate.now(),
    };
  }
}

// ===============================
// Simulate press key
// ===============================

export function simulatePressOKById(_hid: string, app: BaseView<ViewState>): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-api] simulatePressOKById', { _hid });
  }
  let view = getSubViewByHid(_hid, app);
  if (!view) view = app.getSubView(_hid, true) as BaseView<ViewState>;
  if (view) {
    view.onInputEvent({
      key: Key.Ok,
      keyState: KeyState.Press,
      isKeyPress: true,
      isKeyRelease: false,
      timestamp: 0,
      view,
      type: HsInputEventType.Key,
      direction: Direction.Down,
      sourceAdapter: 'remoteDebug',
      sceneX: 0,
      sceneY: 0,
      consumed: false,
    });
  } else {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-api] simulatePressOKById view not found:', _hid);
    }
  }
}

export function simulatePressOKByCoordinates(x: number, y: number, app: BaseView<ViewState>): void {
  if (__REMOTE_LOGGING__) {
    console.debug('[remote-debug-api] simulatePressOKByCoordinates', { x, y });
  }
  let view = findElementAtCoordinates(x, y, app);
  while (view && !view?.canReceiveFocus) {
    view = view?.parent as BaseView<ViewState>;
  }
  if (view) {
    view.onInputEvent({
      key: Key.Ok,
      keyState: KeyState.Press,
      isKeyPress: true,
      isKeyRelease: false,
      timestamp: 0,
      view,
      type: HsInputEventType.Key,
      direction: Direction.Down,
      sourceAdapter: 'remoteDebug',
      sceneX: 0,
      sceneY: 0,
      consumed: false,
    });
  } else {
    if (__REMOTE_LOGGING__) {
      console.warn('[remote-debug-api] simulatePressOKByCoordinates no focusable view at coordinates:', x, y);
    }
  }
}
