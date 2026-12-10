/**
 * Optional navigation + route hints for remote debugging (GetDebugContext).
 * Uses structural checks only — no imports from TabController/NavController — to avoid circular deps with BaseApp.
 */
import { BaseView } from '../../views/lib/BaseView';
import { INavController, ViewState } from '../../views/lib/view-api';
import { JsonData } from '../../async/AsyncApi';

/** Minimal app shape for debug context (implemented by BaseApp). */
export interface IRemoteDebugAppLike {
  rootView?: BaseView<ViewState>;
  launchArgs?: object;
  /** Returns NavController (or compatible). */
  getNavController?: () => unknown;
  getSubView?: (id: string, deep?: boolean) => BaseView<ViewState> | undefined;
}

function isTabControllerLike(v: BaseView<ViewState>): boolean {
  const o = v as unknown as Record<string, unknown>;
  return typeof o.selectTab === 'function' && o.currentView !== undefined;
}

function getNavControllerLike(v: BaseView<ViewState> | undefined): INavController | undefined {
  if (!v) return undefined;
  const o = v as unknown as Record<string, unknown>;
  return o.isNavController === true ? (v as unknown as INavController) : undefined;
}

function walkFindTabController(root: BaseView<ViewState>): BaseView<ViewState> | undefined {
  const stack: BaseView<ViewState>[] = [root];
  while (stack.length > 0) {
    const v = stack.pop()!;
    if (isTabControllerLike(v)) {
      return v;
    }
    const children = getSafeChildViews(v);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }
  return undefined;
}

function readOptionalString(o: unknown, key: string): string | undefined {
  if (o == null || typeof o !== 'object') return undefined;
  const v = (o as Record<string, unknown>)[key];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function tryLabelText(parent: BaseView<ViewState> | undefined, childId: string): string | undefined {
  if (!parent?.getSubView) return undefined;
  const child = parent.getSubView(childId, true) as { text?: string } | undefined;
  return typeof child?.text === 'string' ? child.text : undefined;
}

/**
 * Best-effort tab + stack + dialog snapshot. Omitted fields mean unknown or not applicable.
 */
export function getNavigationDebugContext(app: IRemoteDebugAppLike): JsonData {
  const nav: JsonData = {};
  const root = app.rootView;
  if (!root) {
    return nav;
  }

  const tabController = walkFindTabController(root);
  if (tabController) {
    const t = tabController as unknown as Record<string, unknown>;
    const selectedTabId =
      readOptionalString(t, 'selectedTab') ?? readOptionalString(t, 'selectedTabId');
    if (selectedTabId != null) {
      nav.selectedTabId = selectedTabId;
    }

    const currentNav = t.currentView as BaseView<ViewState> | undefined;
    const nc = getNavControllerLike(currentNav);
    if (nc) {
      nav.activeTabNavStackDepth = nc.numberOfViews;
      const cur = nc.currentView as { id?: string } | undefined;
      if (typeof cur?.id === 'string') {
        nav.activeTabNavCurrentScreenId = cur.id;
      }
    }
  }

  const rootNav = app.getNavController?.() as BaseView<ViewState> | undefined;
  const nc = getNavControllerLike(rootNav);
  if (nc) {
    nav.rootNavStackDepth = nc.numberOfViews;
  }

  const dialogRoot = app.getSubView?.('dialogManager', true) as BaseView<ViewState> | undefined;
  if (dialogRoot?.getSubView) {
    const dialogNav = dialogRoot.getSubView('dialogNavController', true) as BaseView<ViewState> | undefined;
    const dialogNc = getNavControllerLike(dialogNav);
    if (dialogNc) {
      const depth = dialogNc.numberOfViews;
      nav.dialogNavStackDepth = depth;
      nav.dialogOpen = depth > 0;
    }
  }
  if (nav.dialogOpen === undefined) {
    nav.dialogOpen = false;
    nav.dialogNavStackDepth = 0;
  }

  return nav;
}

/**
 * Best-effort route chrome (top bar labels). Apps without these ids simply omit fields.
 */
export function getScreenRouteDebugContext(app: IRemoteDebugAppLike): JsonData {
  const route: JsonData = {};
  const topBar = app.getSubView?.('topBar', true) as BaseView<ViewState> | undefined;
  if (topBar) {
    const appTitle = tryLabelText(topBar, 'appTitleLabel');
    const category = tryLabelText(topBar, 'categoryLabel');
    const sep = tryLabelText(topBar, 'separatorLabel');
    const time = tryLabelText(topBar, 'timeLabel');
    if (appTitle != null) route.topBarAppTitle = appTitle;
    if (category != null) route.topBarCategoryLabel = category;
    if (sep != null) route.topBarSeparatorLabel = sep;
    if (time != null) route.topBarTimeLabel = time;
  }
  return route;
}

// =============================================================================
// Reference Integrity Validation (for stale/orphaned reference detection)
// =============================================================================

import type {
  IReferenceWarnings,
  ReferenceIntegrityStatus,
} from './remote-debug-types';

/** Check if a _hid exists in the view tree (used to detect orphaned renderers) */
function isHidInViewTree(root: BaseView<ViewState>, targetHid: string): boolean {
  const stack: BaseView<ViewState>[] = [root];
  while (stack.length > 0) {
    const v = stack.pop()!;
    const vHid = (v as unknown as { _hid?: string })._hid;
    if (vHid === targetHid) {
      return true;
    }
    // Also check renderer _hid
    const renderer = (v as unknown as { renderer?: { _hid?: string } }).renderer;
    if (renderer?._hid === targetHid) {
      return true;
    }
    const children = getSafeChildViews(v);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }
  return false;
}

/**
 * Validate reference integrity for a single view.
 * Checks if the renderer's parent exists in the active tree.
 */
function validateViewReferences(view: BaseView<ViewState>, root: BaseView<ViewState>): {
  status: ReferenceIntegrityStatus;
  issues: string[];
} {
  const issues: string[] = [];
  const renderer = (view as unknown as { renderer?: { parent?: { _hid?: string }; _hid?: string } }).renderer;

  if (!renderer) {
    return { status: 'detached', issues: ['No renderer attached'] };
  }

  const parentHid = renderer.parent?._hid;
  if (!parentHid) {
    issues.push('Renderer has no parent');
    return { status: 'orphaned', issues };
  }

  // Walk tree to verify parent exists
  if (!isHidInViewTree(root, parentHid)) {
    issues.push(`Renderer parent ${parentHid} not in active view tree`);
    return { status: 'orphaned', issues };
  }

  return { status: 'valid', issues: [] };
}

/** CollectionView type check */
function isCollectionViewLike(v: BaseView<ViewState>): v is BaseView<ViewState> & {
  container: { _hid?: string };
  stickyRowsContainer?: { _hid?: string };
  rows: Array<{
    container?: { _hid?: string };
    isSticky?: boolean;
    rowIndex?: number;
  }>;
} {
  const o = v as unknown as Record<string, unknown>;
  return o.container !== undefined && Array.isArray(o.rows);
}

/**
 * Validate CV row container references.
 * Returns list of rows with stale container references.
 */
function validateCVRowReferences(cv: BaseView<ViewState> & {
  container: { _hid?: string };
  stickyRowsContainer?: { _hid?: string };
  rows: Array<{
    container?: { _hid?: string };
    isSticky?: boolean;
    rowIndex?: number;
  }>;
}): {
  staleRowCount: number;
  staleRowIndices: number[];
  issues: string[];
} {
  const cvContainerHid = cv.container?._hid;
  const stickyRowsContainerHid = cv.stickyRowsContainer?._hid;
  const staleRowIndices: number[] = [];
  const issues: string[] = [];

  if (!cvContainerHid) {
    issues.push('CV has no container _hid');
    return { staleRowCount: 0, staleRowIndices, issues };
  }

  for (let i = 0; i < cv.rows.length; i++) {
    const row = cv.rows[i];
    if (!row) continue;

    const rowContainerHid = row.container?._hid;
    const expectedContainerHid = row.isSticky === true
      ? stickyRowsContainerHid
      : cvContainerHid;
    if (rowContainerHid && rowContainerHid !== expectedContainerHid) {
      // Store array index (i) for cv.rows[...] access, not logical rowIndex
      staleRowIndices.push(i);
    }
  }

  if (staleRowIndices.length > 0) {
    // Use array index to access cv.rows safely
    const firstStaleArrayIdx = staleRowIndices[0];
    const sampleRow = cv.rows[firstStaleArrayIdx];
    const sampleRowHid = sampleRow?.container?._hid;
    const logicalRowIdx = sampleRow?.rowIndex ?? firstStaleArrayIdx;
    const expectedContainerKind = sampleRow?.isSticky === true ? 'sticky' : 'scrolling';
    const expectedContainerHid = sampleRow?.isSticky === true
      ? stickyRowsContainerHid
      : cvContainerHid;
    issues.push(
      `${staleRowIndices.length} rows point to the wrong container ` +
      `(e.g., array index ${firstStaleArrayIdx}, logical row ${logicalRowIdx}, ` +
      `actual ${sampleRowHid}, expected ${expectedContainerKind} container ${expectedContainerHid})`
    );
  }

  return { staleRowCount: staleRowIndices.length, staleRowIndices, issues };
}

/**
 * Build reference warnings for GetDebugContext response.
 * Aggregates all reference issues across views and CVs.
 */
export function getReferenceWarnings(app: IRemoteDebugAppLike): IReferenceWarnings {
  const viewIssues: IReferenceWarnings['viewIssues'] = [];
  const cvIssues: IReferenceWarnings['cvIssues'] = [];
  const root = app.rootView;

  if (!root) {
    return {
      hasIssues: false,
      viewIssues: [],
      cvIssues: [],
      summary: 'No root view',
    };
  }

  // Walk tree to find views with orphaned renderers and CVs with stale row references
  const stack: BaseView<ViewState>[] = [root];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const v = stack.pop()!;
    const vHid = (v as unknown as { _hid?: string })._hid;

    // Skip if already visited (by _hid)
    if (vHid && visited.has(vHid)) continue;
    if (vHid) visited.add(vHid);

    // Check for CollectionView with stale row references
    if (isCollectionViewLike(v)) {
      const cvValidation = validateCVRowReferences(v);
      if (cvValidation.staleRowCount > 0) {
        cvIssues.push({
          _hid: vHid ?? 'unknown',
          id: v.id ?? 'unknown',
          staleRowCount: cvValidation.staleRowCount,
          staleRowIndices: cvValidation.staleRowIndices,
          issues: cvValidation.issues,
        });
      }
    }

    // Check for orphaned renderer (only if view has renderer)
    const renderer = (v as unknown as { renderer?: unknown }).renderer;
    if (renderer) {
      const viewValidation = validateViewReferences(v, root);
      if (viewValidation.status === 'orphaned') {
        viewIssues.push({
          _hid: vHid ?? 'unknown',
          id: v.id ?? 'unknown',
          status: viewValidation.status,
          issues: viewValidation.issues,
        });
      }
    }

    // Continue walking tree
    const children = getSafeChildViews(v);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  const hasIssues = viewIssues.length > 0 || cvIssues.length > 0;
  const summaryParts: string[] = [];
  if (cvIssues.length > 0) {
    const totalStale = cvIssues.reduce((sum, cv) => sum + cv.staleRowCount, 0);
    summaryParts.push(`${cvIssues.length} CV(s) with ${totalStale} stale row references`);
  }
  if (viewIssues.length > 0) {
    summaryParts.push(`${viewIssues.length} view(s) with orphaned renderers`);
  }

  return {
    hasIssues,
    viewIssues,
    cvIssues,
    summary: hasIssues ? summaryParts.join(', ') : 'No reference issues detected',
  };
}

/** Combined payload for {@link RemoteDebugCommand.GetDebugContext}. */
export function getDebugContext(app: IRemoteDebugAppLike): JsonData {
  return {
    navigation: getNavigationDebugContext(app),
    route: getScreenRouteDebugContext(app),
    referenceWarnings: getReferenceWarnings(app),
  };
}

// =============================================================================
// Navigation Verification (for navigate_to_target verification)
// =============================================================================

export interface INavigationVerification {
  passed: boolean;
  expectedScreen: string;
  actualScreen: string | null;
  message: string;
}

/**
 * Verify that the app is on the expected screen.
 * Used after navigate_to_target to confirm navigation succeeded.
 */
export function verifyOnScreen(
  app: IRemoteDebugAppLike,
  expectedScreen: string
): INavigationVerification {
  const context = getNavigationDebugContext(app);
  const actualScreen = (context.activeTabNavCurrentScreenId as string) ?? null;

  // Flexible matching: exact match, contains, or is contained
  const screenMatch =
    actualScreen === expectedScreen ||
    (actualScreen && actualScreen.includes(expectedScreen)) ||
    (actualScreen && expectedScreen.includes(actualScreen));

  return {
    passed: !!screenMatch,
    expectedScreen,
    actualScreen,
    message: screenMatch
      ? `Verified: on ${actualScreen}`
      : `WRONG SCREEN: expected "${expectedScreen}", got "${actualScreen}"`,
  };
}

// =============================================================================
// App Structure Discovery (for GetAppStructure command)
// =============================================================================

import type {
  IGetAppStructureResponse,
  IAppStructureSection,
  IAppStructureButton,
  IAppStructureTab,
  ICurrentScreenInfo,
} from './remote-debug-payloads';
import {
  getSafeChildViews,
  resolveGridNavigationMeta,
  type IGridNavigationOverride,
} from './remote-debug-grid-introspection';

/** Shape of springboard view data */
interface ISpringboardViewData {
  title: string;
  buttons: Array<{ label: string; view?: () => unknown }>;
}

/** Check if a view is a SpringboardScreen by its viewData structure */
function isSpringboardLike(v: BaseView<ViewState>): v is BaseView<ViewState> & {
  viewData: ISpringboardViewData[];
  selectedSectionIndex?: number;
  selectedButtonIndex?: number;
} {
  const o = v as unknown as Record<string, unknown>;
  if (!Array.isArray(o.viewData)) return false;
  const vd = o.viewData as unknown[];
  if (vd.length === 0) return true; // Empty springboard is still a springboard
  // Check first item has expected shape
  const first = vd[0] as Record<string, unknown>;
  return typeof first.title === 'string' && Array.isArray(first.buttons);
}

/** Walk view tree to find springboard screen */
function walkFindSpringboard(root: BaseView<ViewState>): (BaseView<ViewState> & {
  viewData: ISpringboardViewData[];
  selectedSectionIndex?: number;
  selectedButtonIndex?: number;
}) | undefined {
  const stack: BaseView<ViewState>[] = [root];
  while (stack.length > 0) {
    const v = stack.pop()!;
    if (isSpringboardLike(v)) {
      return v;
    }
    const children = getSafeChildViews(v);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }
  return undefined;
}

/** Get focused view info */
function getFocusedViewInfo(
  focusManager: { focusedView?: BaseView<ViewState> | null } | undefined
): { viewId?: string; viewHid?: string } {
  if (!focusManager?.focusedView) return {};
  const fv = focusManager.focusedView;
  return {
    viewId: fv.id,
    viewHid: (fv as unknown as { _hid?: string })._hid,
  };
}

/**
 * Primary label for a focused button/label in the springboard (matches `state.text` on Button).
 */
function getFocusedViewDisplayText(fv: BaseView<ViewState>): string | undefined {
  const st = (fv as unknown as { state?: { text?: string } }).state;
  if (typeof st?.text === 'string' && st.text.length > 0) return st.text.trim();
  return undefined;
}

type SpringboardFocusZone = 'sectionMenu' | 'rigButtons' | 'other';

/**
 * Match focused view text against section titles and rig button labels (case-insensitive).
 */
function resolveSpringboardFocusLabels(
  viewData: ISpringboardViewData[],
  focusedView: BaseView<ViewState> | null | undefined
): { sectionIndex?: number; buttonIndex?: number; focusZone: SpringboardFocusZone } {
  if (!focusedView) {
    return { focusZone: 'other' };
  }
  const text = getFocusedViewDisplayText(focusedView);
  if (!text) {
    return { focusZone: 'other' };
  }
  const lower = text.toLowerCase();

  for (let si = 0; si < viewData.length; si++) {
    if (viewData[si].title.toLowerCase() === lower) {
      return { sectionIndex: si, focusZone: 'sectionMenu' };
    }
  }

  for (let si = 0; si < viewData.length; si++) {
    for (let bi = 0; bi < viewData[si].buttons.length; bi++) {
      if (viewData[si].buttons[bi].label.toLowerCase() === lower) {
        return { sectionIndex: si, buttonIndex: bi, focusZone: 'rigButtons' };
      }
    }
  }

  return { focusZone: 'other' };
}

/**
 * Walk from `from` toward the root and return the nearest TabController ancestor
 * (innermost controller that contains the view). Used so embedded apps (e.g. Hosanna Channel
 * inside ExampleSpringboard) report tab structure instead of the outer springboard catalog.
 */
function walkAncestorsFindTabController(from: BaseView<ViewState>): BaseView<ViewState> | undefined {
  let cur: BaseView<ViewState> | undefined = from;
  while (cur) {
    if (isTabControllerLike(cur)) {
      return cur;
    }
    cur = cur.parent as BaseView<ViewState> | undefined;
  }
  return undefined;
}

function buildTabControllerAppStructure(
  tabController: BaseView<ViewState>,
  focusInfo: ReturnType<typeof getFocusedViewInfo>
): IGetAppStructureResponse {
  const t = tabController as unknown as Record<string, unknown>;
  const selectedTabId =
    readOptionalString(t, 'selectedTab') ?? readOptionalString(t, 'selectedTabId');

  const tabsArray = t.tabs as Array<{ id?: string; label?: string; text?: string }> | undefined;
  const tabs: IAppStructureTab[] = [];

  if (Array.isArray(tabsArray)) {
    for (const tabEntry of tabsArray) {
      const tabId = tabEntry.id ?? '';
      const isSelected = tabId === selectedTabId;

      let navStackDepth = 0;
      let currentScreenId: string | undefined;

      if (isSelected) {
        const currentNav = t.currentView as BaseView<ViewState> | undefined;
        const nc = getNavControllerLike(currentNav);
        if (nc) {
          navStackDepth = nc.numberOfViews;
          const cur = nc.currentView as { id?: string } | undefined;
          currentScreenId = cur?.id;
        }
      }

      tabs.push({
        id: tabId,
        label: tabEntry.label ?? tabEntry.text,
        isSelected,
        navStackDepth,
        currentScreenId,
      });
    }
  }

  let selectedScreenId: string | undefined;
  for (const tabItem of tabs) {
    if (tabItem.isSelected) {
      selectedScreenId = tabItem.currentScreenId;
      break;
    }
  }

  return {
    appType: 'tabController',
    tabs,
    currentFocus: {
      tabId: selectedTabId,
      screenId: selectedScreenId,
      ...focusInfo,
    },
  };
}

/**
 * Build current screen info for a pushed view.
 */
function buildCurrentScreenInfo(
  currentView: BaseView<ViewState>,
  navStackDepth: number,
  focusManager?: { focusedView?: BaseView<ViewState> | null }
): ICurrentScreenInfo {
  const viewType =
    (currentView as unknown as { _cacheKey?: string })._cacheKey ??
    currentView.constructor?.name ??
    'unknown';
  const viewHid = (currentView as unknown as { _hid?: string })._hid;

  const info: ICurrentScreenInfo = {
    type: viewType,
    id: currentView.id,
    _hid: viewHid,
    navStackDepth,
  };

  // Check for TabSelector-like views (has buttonGroup with tab buttons)
  const buttonGroup = currentView.getSubView?.('buttonGroup', true) as BaseView<ViewState> | undefined;
  if (buttonGroup) {
    const children = getSafeChildViews(buttonGroup);
    if (children.length > 0) {
      const tabs: ICurrentScreenInfo['tabs'] = [];
      for (const child of children) {
        const text = (child as unknown as { state?: { text?: string } }).state?.text;
        const isFocused = focusManager?.focusedView === child;
        tabs.push({
          id: child.id ?? '',
          label: text,
          isFocused,
        });
      }
      if (tabs.length > 0) {
        info.tabs = tabs;
        info.description = `${viewType} with ${tabs.length} tabs`;
      }
    }
  }

  // Collect focusable children (top-level only, limit to 10)
  const focusableChildren: ICurrentScreenInfo['focusableChildren'] = [];
  const stack: BaseView<ViewState>[] = [currentView];
  const visited = new Set<BaseView<ViewState>>();
  while (stack.length > 0 && focusableChildren.length < 10) {
    const v = stack.pop()!;
    if (visited.has(v)) continue;
    visited.add(v);

    if (v._hid !== currentView._hid && v.canReceiveFocus !== false) {
      const childType =
        (v as unknown as { _cacheKey?: string })._cacheKey ?? v.constructor?.name ?? 'unknown';
      const text = (v as unknown as { state?: { text?: string } }).state?.text;
      const isFocused = focusManager?.focusedView === v;
      focusableChildren.push({
        id: v.id ?? '',
        type: childType,
        text,
        isFocused,
      });
    }

    const children = getSafeChildViews(v);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  if (focusableChildren.length > 0) {
    info.focusableChildren = focusableChildren;
  }

  // Set description if not already set
  if (!info.description) {
    info.description = `${viewType} (${focusableChildren.length} focusable elements)`;
  }

  return info;
}

/**
 * Get app structure for navigation discovery.
 * Returns springboard sections/buttons or TabController tabs depending on app type.
 * When focus lies inside an embedded TabController (e.g. a channel opened from the springboard),
 * returns that controller's tabs instead of the outer springboard.
 *
 * IMPORTANT: When on a pushed screen (rootNavStackDepth > 1), the response includes
 * `currentScreen` which describes the ACTUAL screen the user is on, not the underlying
 * springboard/tabs structure.
 */
export function getAppStructure(
  app: IRemoteDebugAppLike,
  focusManager?: { focusedView?: BaseView<ViewState> | null }
): IGetAppStructureResponse {
  const root = app.rootView;
  const focusInfo = getFocusedViewInfo(focusManager);

  if (!root) {
    return {
      appType: 'custom',
      currentFocus: focusInfo,
    };
  }

  // Check if we're on a pushed screen (rootNavStackDepth > 1)
  const rootNav = app.getNavController?.() as BaseView<ViewState> | undefined;
  let currentScreenInfo: ICurrentScreenInfo | undefined;
  let navStackDepth = 1;
  const rootNc = getNavControllerLike(rootNav);

  if (rootNc) {
    navStackDepth = rootNc.numberOfViews ?? 1;

    if (navStackDepth > 1) {
      // We're on a pushed screen - get its info
      const currentView = rootNc.currentView as BaseView<ViewState> | undefined;
      if (currentView) {
        currentScreenInfo = buildCurrentScreenInfo(currentView, navStackDepth, focusManager);
      }
    }
  }

  const focusedView = focusManager?.focusedView ?? undefined;
  if (focusedView) {
    const tabFromFocus = walkAncestorsFindTabController(focusedView);
    if (tabFromFocus) {
      const result = buildTabControllerAppStructure(tabFromFocus, focusInfo);
      if (currentScreenInfo) {
        result.currentScreen = currentScreenInfo;
      }
      return result;
    }
  }

  // Check for Springboard first
  const springboard = walkFindSpringboard(root);
  if (springboard) {
    const sections: IAppStructureSection[] = [];
    for (let sectionIndex = 0; sectionIndex < springboard.viewData.length; sectionIndex++) {
      const section = springboard.viewData[sectionIndex];
      const buttons: IAppStructureButton[] = [];
      for (let btnIndex = 0; btnIndex < section.buttons.length; btnIndex++) {
        const btn = section.buttons[btnIndex];
        // viewClass extraction is not supported on Roku (function.name not available)
        // Only extract on web platform
        const viewClass: string | undefined = undefined;
        buttons.push({
          index: btnIndex,
          label: btn.label,
          viewClass,
        });
      }

      sections.push({
        index: sectionIndex,
        title: section.title,
        buttons,
      });
    }

    const sectionCount = springboard.viewData.length;
    const navOverride = (
      springboard as unknown as {
        getRemoteDebugGridNavigationMeta?: () => IGridNavigationOverride | undefined;
      }
    ).getRemoteDebugGridNavigationMeta?.();
    const gridMeta = resolveGridNavigationMeta(springboard, sectionCount, navOverride);
    const resolved = resolveSpringboardFocusLabels(springboard.viewData, focusManager?.focusedView ?? null);

    const currentFocus: IGetAppStructureResponse['currentFocus'] = {
      ...focusInfo,
      focusZone: resolved.focusZone,
    };
    if (resolved.focusZone === 'sectionMenu' || resolved.focusZone === 'rigButtons') {
      if (resolved.sectionIndex !== undefined) {
        currentFocus.sectionIndex = resolved.sectionIndex;
      }
      if (resolved.focusZone === 'rigButtons' && resolved.buttonIndex !== undefined) {
        currentFocus.buttonIndex = resolved.buttonIndex;
      }
    }

    const springboardResult: IGetAppStructureResponse = {
      appType: 'springboard',
      springboard: {
        sections,
        selectedSectionIndex: springboard.selectedSectionIndex,
        selectedButtonIndex: springboard.selectedButtonIndex,
        sectionMenuColumns: gridMeta.primaryGridColumns,
        rigGridColumns: gridMeta.secondaryGridColumns,
        rigEntryRightCount: gridMeta.secondaryEntryRightCount,
        gridNavigation: {
          source: gridMeta.source,
          primaryGridColumns: gridMeta.primaryGridColumns,
          secondaryGridColumns: gridMeta.secondaryGridColumns,
          secondaryEntryRightCount: gridMeta.secondaryEntryRightCount,
        },
      },
      currentFocus,
    };

    // Include currentScreen if we're on a pushed screen
    if (currentScreenInfo) {
      springboardResult.currentScreen = currentScreenInfo;
      // Update focusZone to indicate we're NOT on the springboard
      springboardResult.currentFocus.focusZone = 'other';
    }

    return springboardResult;
  }

  // Check for TabController (first in tree when focus is not inside a TabController subtree)
  const tabController = walkFindTabController(root);
  if (tabController) {
    const result = buildTabControllerAppStructure(tabController, focusInfo);
    if (currentScreenInfo) {
      result.currentScreen = currentScreenInfo;
    }
    return result;
  }

  // Check for simple NavController at root (already handled above, but keep for non-springboard apps)
  if (rootNc) {
    const cur = rootNc.currentView as { id?: string } | undefined;

    const result: IGetAppStructureResponse = {
      appType: 'navController',
      currentFocus: {
        screenId: cur?.id,
        ...focusInfo,
      },
    };
    if (currentScreenInfo) {
      result.currentScreen = currentScreenInfo;
    }
    return result;
  }

  // Unknown app type
  const customResult: IGetAppStructureResponse = {
    appType: 'custom',
    currentFocus: focusInfo,
  };
  if (currentScreenInfo) {
    customResult.currentScreen = currentScreenInfo;
  }
  return customResult;
}
