import { JsonData } from '../../async/AsyncApi';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { BaseView } from '../../views/lib/BaseView';
import { IHosannaView, ViewState } from '../../views/lib/view-api';
import { IRemoteDebugAppLike, getDebugContext, getAppStructure } from './remote-debug-context';
import { resolveHosannaTestLaunchMetadata } from '../RuntimeLaunchParams';
import { buildFocusGraph } from './remote-debug-focus-graph';
import { findViewByHidInCollectionView, FindViewByHidResult } from './remote-debug-cv';
import { getErrorsList, getDebuggerHid } from './remote-debug-utils';
import { RemoteDebugClient } from './RemoteDebugClient';
import type { RemoteDebugResponsePayloadMap } from './remote-debug-payloads';
import {
  IRemoteDebugCommand,
  RemoteDebugCommand,
  IFocusContext,
  TracedHandlerName,
  IHandlerTraceEvent,
  IHandlerTraceViewInfo,
  IGetSubViewCall,
  IRowsSliceResult,
  IRowSliceRow,
  IRowSliceCell,
  ICVRowLifecycleEvent,
  ICVRowLifecycleTrace,
  ICVRowCustomViewState,
  IRendererCallEvent,
  IViewStateEvent,
  IStateCycleEvent,
  IRendererStats,
  IViewStats,
  IRenderFrequencyTrace,
} from './remote-debug-types';

/** Wrapped handler method (web-only MCP tracing). */
type TracedHandlerFn = (...args: unknown[]) => unknown;
/** Bound getSubView from a view instance. */
type BoundGetSubView = (id: string, deep?: boolean) => IHosannaView<ViewState> | undefined;

function resolveSafeReloadUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) return undefined;
  try {
    const currentLocation = globalThis.location;
    if (!currentLocation?.href) return undefined;
    const current = new URL(currentLocation.href);
    const resolved = new URL(value, currentLocation.href);

    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.origin === current.origin ? resolved.href : undefined;
    }

    return undefined;
  } catch {
    return undefined;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Duck-typed CV internals for extractRowsSlice (not exported — private to this file)
// ─────────────────────────────────────────────────────────────────────────────

interface ICVRowInternal {
  index?: number;
  _hid?: string;
  renderedListPosition?: number;
  lastRenderedY?: number;
  screenYPosition?: number;
  xOffset?: number;
  isAnimating?: boolean;
  focusedIndex?: number;
  rowState?: number;
  isOnScreen?: boolean;
  isHidden?: boolean;
  isSticky?: boolean;
  parentTabGroupName?: string;
  tabGroupSelector?: boolean;
  tabGroupName?: string;
  focusStrategy?: number;
  selectedIndex?: number;
  isVariableWidth?: boolean;
  cellSize?: [number, number];
  cellPadding?: number;
  numCols?: number;
  viewportWidth?: number;
  startIndex?: number;
  targetIndex?: number;
  direction?: number;
  content?: {
    id?: string;
    data?: { label?: string };
    items?: Array<{ title?: string; contentId?: string; id?: string }>;
  };
  getHeight?: () => number;
  getLayoutRenderedCells?: () => unknown[];
  layout?: {
    virtualPosition?: number;
    renderedCells?: unknown[];
    numberOfItems?: number;
    getCellPositions?: () => number[];
  };
}

interface ICVSliceInternals {
  rows?: ICVRowInternal[];
  focusedIndices?: number[];
  virtualY?: number;
  targetVirtualY?: number;
  isAnimating?: boolean;
  firstVisibleRow?: number;
  lastVisibleRow?: number;
  viewportHeight?: number;
  startIndices?: [number, number];
  targetIndices?: [number, number];
}

interface ICVRenderedCell {
  _hid?: string;
  viewStatus?: number;
  viewFragment?: { view?: { translation?: number[] } };
}

function numOr(v: unknown): number | undefined {
  return typeof v === 'number' ? v : undefined;
}
function boolOr(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}

function readTestGlobal(key: string): string {
  try {
    const value = (globalThis as unknown as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

function parseTestLaunchParams(): Record<string, string> {
  let search = readTestGlobal('__HS_WEB_LAUNCH_SEARCH');
  if (!search) {
    try {
      const location = (globalThis as unknown as { location?: { search?: unknown } }).location;
      search = typeof location?.search === 'string' ? location.search : '';
    } catch {
      search = '';
    }
  }
  const result: Record<string, string> = {};
  const normalized = search.startsWith('?') ? search.slice(1) : search;
  for (const pair of normalized.split('&')) {
    if (!pair) continue;
    const separator = pair.indexOf('=');
    const rawKey = separator >= 0 ? pair.slice(0, separator) : pair;
    const rawValue = separator >= 0 ? pair.slice(separator + 1) : '';
    try {
      result[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue.replace(/\+/g, ' '));
    } catch {
      result[rawKey] = rawValue;
    }
  }
  return result;
}

/**
 * Remote debug client extension for the hosanna-debugger MCP proxy:
 * - Correlates outbound responses with inbound command `id` (request/response matching).
 * - Handles {@link RemoteDebugCommand.GetDebugContext} for navigation/route hints.
 * - Handles {@link RemoteDebugCommand.GetAppStructure} for app navigation discovery.
 */
export class MCPRemoteDebugClient extends RemoteDebugClient {
  private currentRequestId?: string;

  /** Roku-safe value inequality (avoids `===` on IHsIdentifiable; HS-1054 / HS-1074). */
  private traceValuesDiffer(a: unknown, b: unknown): boolean {
    const ha = a as { _hid?: string } | undefined;
    const hb = b as { _hid?: string } | undefined;
    if (ha?._hid != null && hb?._hid != null) {
      return ha._hid !== hb._hid;
    }
    return JSON.stringify(a) !== JSON.stringify(b);
  }

  override processRemoteDebugCommand(command: IRemoteDebugCommand): void {
    if (__REMOTE_LOGGING__) {
      console.info('[MCPRemoteDebug] processRemoteDebugCommand:', command.command, 'id:', command.id);
    }
    // Set currentRequestId for correlation; cleared in finally to prevent stale id on unsolicited responses
    this.currentRequestId = command.id != null ? String(command.id) : undefined;
    try {
      if (command.command === RemoteDebugCommand.GetDebugContext) {
        if (__REMOTE_LOGGING__) {
          console.info('[MCPRemoteDebug] Handling GetDebugContext');
        }
        this.handleGetDebugContext();
        return;
      }
      if (command.command === RemoteDebugCommand.GetTestStatus) {
        this.handleGetTestStatus();
        return;
      }
      if (command.command === RemoteDebugCommand.GetAppStructure) {
        this.handleGetAppStructure();
        return;
      }
      if (command.command === RemoteDebugCommand.GetFocusGraph) {
        this.handleGetFocusGraph();
        return;
      }
      if (command.command === RemoteDebugCommand.CaptureScreenshot) {
        this.handleCaptureScreenshot();
        return;
      }
      if (command.command === RemoteDebugCommand.ReloadPage) {
        this.handleReloadPage(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetHsViewByHid) {
        // Try base implementation first, then fall back to CV rows/cells
        if (this.handleGetHsViewByHidWithCVFallback(command)) {
          return;
        }
      }
      if (command.command === RemoteDebugCommand.SetFocusTracing) {
        this.handleSetFocusTracing(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetFocusResolutionTrace) {
        this.handleGetFocusResolutionTrace();
        return;
      }
      // New Phase 2 tools
      if (command.command === RemoteDebugCommand.SetRenderTracing) {
        this.handleSetRenderTracing(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetRenderTrace) {
        this.handleGetRenderTrace();
        return;
      }
      if (command.command === RemoteDebugCommand.SetLifecycleTracing) {
        this.handleSetLifecycleTracing(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetViewLifecycle) {
        this.handleGetViewLifecycle(command);
        return;
      }
      if (command.command === RemoteDebugCommand.ValidateDataBindings) {
        this.handleValidateDataBindings(command);
        return;
      }
      // Handler Tracing
      if (command.command === RemoteDebugCommand.SetHandlerTracing) {
        this.handleSetHandlerTracing(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetHandlerTrace) {
        this.handleGetHandlerTrace(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetRowsSlice) {
        this.handleGetRowsSlice(command);
        return;
      }
      if (command.command === RemoteDebugCommand.SetCVRowLifecycleTracing) {
        this.handleSetCVRowLifecycleTracing(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetCVRowLifecycleTrace) {
        this.handleGetCVRowLifecycleTrace(command);
        return;
      }
      // Render Frequency Tracing
      if (command.command === RemoteDebugCommand.SetRenderFrequencyTracing) {
        this.handleSetRenderFrequencyTracing(command);
        return;
      }
      if (command.command === RemoteDebugCommand.GetRenderFrequencyTrace) {
        this.handleGetRenderFrequencyTrace(command);
        return;
      }
      if (command.command === RemoteDebugCommand.SetPerfTracing) {
        this.handleSetRenderFrequencyTracing(command, RemoteDebugCommand.SetPerfTracing);
        return;
      }
      if (command.command === RemoteDebugCommand.GetPerfReport) {
        this.handleGetRenderFrequencyTrace(command, RemoteDebugCommand.GetPerfReport);
        return;
      }
      if (command.command === RemoteDebugCommand.ResetPerfData) {
        this.handleResetPerfData();
        return;
      }
      super.processRemoteDebugCommand(command);
    } finally {
      // Clear currentRequestId after dispatch to prevent stale id tagging unsolicited responses.
      // Async handlers (screenshot, reload) use sendDebugResponseWithId() to restore id when needed.
      this.currentRequestId = undefined;
    }
  }

  private handleGetDebugContext(): void {
    try {
      const app = this.getAppForRemoteDebug();
      if (__REMOTE_LOGGING__) {
        console.info('[MCPRemoteDebug] handleGetDebugContext - app:', !!app, 'currentRequestId:', this.currentRequestId);
      }
      if (!app) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
        return;
      }
      const data = getDebugContext(app as IRemoteDebugAppLike);
      const errorsData = getErrorsList();
      if (__REMOTE_LOGGING__) {
        console.info('[MCPRemoteDebug] Sending GetDebugContext response, data keys:', Object.keys(data || {}));
      }
      this.sendDebugResponse(RemoteDebugCommand.GetDebugContext, { data, errorsData });
      if (__REMOTE_LOGGING__) {
        console.info('[MCPRemoteDebug] GetDebugContext response sent');
      }
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[MCPRemoteDebug] handleGetDebugContext error:', e);
      }
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  private handleGetTestStatus(): void {
    try {
      this.handleGetTestStatusInternal();
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[MCPRemoteDebug] handleGetTestStatus error:', e);
      }
      const error = e instanceof Error ? e.message : String(e);
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error });
    }
  }

  private handleGetTestStatusInternal(): void {
    if (__PROD__) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Hosanna test mode is not available in production builds.' });
      return;
    }
    const params = parseTestLaunchParams();
    const app = this.getAppForRemoteDebug();
    if (!app) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
      return;
    }
    const remoteDebugApp = app as IRemoteDebugAppLike;
    const launchArgs = (remoteDebugApp.launchArgs ?? {}) as Record<string, unknown>;
    const context = getDebugContext(remoteDebugApp) as unknown as Record<string, unknown>;
    const navigation = context.navigation as Record<string, unknown> | undefined;
    const testLaunch = resolveHosannaTestLaunchMetadata(launchArgs);
    const testMode = testLaunch.testMode;
    const testRunId = testLaunch.testRunId;
    if (!testMode || !testRunId) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Hosanna test mode is not enabled for this launch.' });
      return;
    }
    const platform = String(
      launchArgs.hsTestPlatform ??
      params.hsTestPlatform ??
      context.platform ??
      launchArgs.platform ??
      params.platform ??
      'web',
    );
    const expression = String(launchArgs.expression ?? params.expression ?? readTestGlobal('__hs_expression') ?? 'tv');
    const isBrowserPlatform = platform === 'browser' || platform === 'web';
    const touch = expression === 'phone' || expression === 'tablet' || isBrowserPlatform;
    const currentScreen = navigation?.activeTabNavCurrentScreenId ?? navigation?.selectedTabId;
    const root = (app as IRemoteDebugAppLike).rootView;
    const rootWidth = root?.calculatedWidth ?? root?.width ?? 0;
    const rootHeight = root?.calculatedHeight ?? root?.height ?? 0;
    const phase = !root
      ? 'booting'
      : rootWidth > 0 && rootHeight > 0
        ? 'ready'
        : 'root-mounted';
    this.sendDebugResponse(RemoteDebugCommand.GetTestStatus, {
      testRunId,
      appId: this.getEffectiveAppId(),
      platform,
      appConfig: typeof launchArgs.appConfig === 'string' ? launchArgs.appConfig : params.appConfig,
      phase,
      currentScreenId: typeof currentScreen === 'string' ? currentScreen : undefined,
      capabilities: {
        remote: true,
        touch,
        text: isBrowserPlatform,
        deepLink: isBrowserPlatform || platform === 'roku',
        screenshot: isBrowserPlatform || platform === 'roku',
        registry: true,
        logs: true,
      },
    });
  }

  private handleGetAppStructure(): void {
    try {
      const app = this.getAppForRemoteDebug();
      if (!app) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
        return;
      }
      const data = getAppStructure(app, {
        focusedView: this.focusManager.focusedView as BaseView<ViewState> | undefined,
      });
      this.sendDebugResponse(RemoteDebugCommand.GetAppStructure, data);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  private handleGetFocusGraph(): void {
    try {
      const app = this.getAppForRemoteDebug();
      if (!app) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
        return;
      }
      const root = (app as IRemoteDebugAppLike).rootView;
      if (!root) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No root view' });
        return;
      }
      const data = buildFocusGraph(
        root,
        this.focusManager.focusedView as BaseView<ViewState> | undefined
      );
      this.sendDebugResponse(RemoteDebugCommand.GetFocusGraph, data);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  private handleCaptureScreenshot(): void {
    if (!__WEB__) {
      this.sendDebugResponse(RemoteDebugCommand.CaptureScreenshot, {
        error: 'CaptureScreenshot is only supported in the web browser',
      });
      return;
    }

    // Capture the request id for async screenshot — response is sent after await, so we restore id per send.
    const requestId = this.currentRequestId;

    const sendResponse = (payload: RemoteDebugResponsePayloadMap[RemoteDebugCommand.CaptureScreenshot]): void => {
      this.sendDebugResponseWithId(RemoteDebugCommand.CaptureScreenshot, payload, requestId);
    };

    import('./web-capture-screenshot')
      .then(({ captureDomElementToPngDataUrl }) => {
        const sceneDiv = (this.scene as unknown as { div?: HTMLElement }).div;
        if (!sceneDiv) {
          sendResponse({ error: 'Scene has no DOM root (div)' });
          return undefined;
        }
        return captureDomElementToPngDataUrl(sceneDiv);
      })
      .then((data) => {
        if (data === undefined) {
          return;
        }
        sendResponse({ data });
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        sendResponse({ error: msg });
      });
  }

  private handleReloadPage(command: IRemoteDebugCommand): void {
    if (!__WEB__) {
      this.sendDebugResponse(RemoteDebugCommand.ReloadPage, {
        error: 'ReloadPage is only supported in the web browser',
      });
      return;
    }

    const requestId = this.currentRequestId;
    let payload: { url?: string } | undefined;
    if (typeof command.message === 'string') {
      try {
        payload = JSON.parse(command.message) as { url?: string };
      } catch {
        payload = undefined;
      }
    } else if (typeof command.message === 'object') {
      payload = command.message as { url?: string };
    }

    const sendResponse = (payload: RemoteDebugResponsePayloadMap[RemoteDebugCommand.ReloadPage]): void => {
      this.sendDebugResponseWithId(RemoteDebugCommand.ReloadPage, payload, requestId);
    };

    const hasUrl = payload != null && Object.getOwnPropertyNames(payload).includes('url');
    const safeUrl = hasUrl ? resolveSafeReloadUrl(payload?.url) : undefined;
    if (hasUrl && !safeUrl) {
      sendResponse({
        error: 'ReloadPage URL must be same-origin HTTP(S)',
      });
      return;
    }

    sendResponse({ ok: true });
    if (__WEB__) {
      setTimeout(() => {
        if (safeUrl) {
          location.replace(safeUrl);
        } else {
          location.reload();
        }
      }, 0);
    }
  }

  /**
   * Handle GetHsViewByHid with fallback to CollectionView rows/cells.
   * Returns true if handled (found in CV), false to let base class handle it.
   */
  private handleGetHsViewByHidWithCVFallback(command: IRemoteDebugCommand): boolean {
    // Parse message - can be string (JSON) or object
    let payload: { _hid?: string; id?: string } | undefined;
    if (typeof command.message === 'string') {
      try {
        payload = JSON.parse(command.message) as { _hid?: string; id?: string };
      } catch {
        return false;
      }
    } else if (typeof command.message === 'object') {
      payload = command.message as { _hid?: string; id?: string };
    }

    // If id is provided, let base class handle it (id lookup doesn't use CV fallback)
    if (payload?.id) {
      return false;
    }

    const _hid = payload?._hid;
    if (!_hid) {
      return false; // Let base class handle invalid payload
    }

    const app = this.getAppForRemoteDebug();
    if (!app?.rootView) {
      return false;
    }

    // Try to find in CollectionView rows/cells
    const cvResult = findViewByHidInCollectionView(_hid, app.rootView as BaseView<ViewState>);
    if (!cvResult) {
      return false; // Not found in CV, let base class try normal view hierarchy
    }

    // Serialize row/cell with debug-relevant properties
    const data = this.serializeCVElement(cvResult);
    const errorsData = getErrorsList();
    this.sendDebugResponse(RemoteDebugCommand.GetHsViewByHid, { data, errorsData });
    return true;
  }

  /**
   * Serialize a CollectionView row or cell with debug-relevant properties.
   */
  private serializeCVElement(element: FindViewByHidResult): JsonData {
    if (!element) return {};

    const result: JsonData = {
      _hid: getDebuggerHid(element),
    };

    // Use 'unknown' then Record for duck-typing since element can be row, cell, view, or SG node
    const obj = element as unknown as Record<string, unknown>;

    // Row properties
    if (typeof obj.getHeight === 'function') {
      result.height = (obj.getHeight as () => number)();
    }
    if ('isOnScreen' in obj) {
      result.isOnScreen = obj.isOnScreen;
    }
    if ('isHidden' in obj) {
      result.isHidden = obj.isHidden;
    }
    if ('rowState' in obj) {
      result.rowState = obj.rowState;
    }
    if ('renderedListPosition' in obj) {
      result.renderedListPosition = obj.renderedListPosition;
    }
    if ('index' in obj) {
      result.index = obj.index;
    }
    if ('focusedIndex' in obj) {
      result.focusedIndex = obj.focusedIndex;
    }

    // Animation properties (for stuck state detection: isAnimating=true + timeToNextItem=0)
    if ('isAnimating' in obj) {
      result.isAnimating = obj.isAnimating;
    }
    if ('timeToNextItem' in obj) {
      result.timeToNextItem = obj.timeToNextItem;
    }
    if ('currentTime' in obj) {
      result.currentTime = obj.currentTime;
    }

    // Layout properties (virtualPosition, numberOfItems for scroll debugging)
    const layout = obj.layout as Record<string, unknown> | undefined;
    if (layout) {
      if ('virtualPosition' in layout) {
        result.virtualPosition = layout.virtualPosition;
      }
      if ('numberOfItems' in layout) {
        result.numberOfItems = layout.numberOfItems;
      }
    }

    // Cell properties
    if ('viewStatus' in obj) {
      result.viewStatus = obj.viewStatus;
    }
    if ('cellSize' in obj) {
      result.cellSize = obj.cellSize;
    }
    if ('item' in obj && obj.item) {
      result.item = obj.item;
    }

    // Common properties
    if ('visible' in obj) {
      result.visible = obj.visible;
    }
    if ('translation' in obj) {
      result.translation = obj.translation;
    }

    // Constructor name for identification
    if (obj.constructor && typeof obj.constructor === 'function') {
      const ctorName = (obj.constructor as { name?: string }).name;
      if (ctorName) {
        result.type = ctorName;
      }
    }

    return result;
  }

  protected override buildDebugResponseWirePayload<T extends keyof RemoteDebugResponsePayloadMap>(
    command: T,
    data: RemoteDebugResponsePayloadMap[T]
  ): JsonData {
    const payload = super.buildDebugResponseWirePayload(command, data);
    if (this.currentRequestId) {
      return { ...payload, id: String(this.currentRequestId) };
    }
    return payload;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Focus Tracing Handlers (for diff_focus MCP tool)
  // ─────────────────────────────────────────────────────────────────────────

  private handleSetFocusTracing(command: IRemoteDebugCommand): void {
    try {
      // Parse message
      let payload: { enabled?: boolean; recordCandidates?: boolean } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { enabled?: boolean; recordCandidates?: boolean };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { enabled?: boolean; recordCandidates?: boolean };
      }

      const enabled = payload?.enabled ?? false;
      const recordCandidates = payload?.recordCandidates ?? false;

      // Focus tracing not implemented - return success but tracing is a no-op
      if (__REMOTE_LOGGING__) {
        console.info(`[FocusTracing] requested enabled=${enabled} (not implemented)`);
      }

      this.sendDebugResponse(RemoteDebugCommand.SetFocusTracing, {
        success: true,
        enabled,
        recordCandidates,
      });
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  private handleGetFocusResolutionTrace(): void {
    try {
      // Focus tracing not implemented - return null trace with context
      const context = this.buildFocusContext();

      this.sendDebugResponse(RemoteDebugCommand.GetFocusResolutionTrace, {
        trace: null,
        context,
      });
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  /**
   * Build focus context with siblings and parent focus manager info.
   */
  private buildFocusContext(): IFocusContext | null {
    const focusedView = this.focusManager.focusedView as BaseView<ViewState> | undefined;
    if (!focusedView) {
      return null;
    }

    // Determine layout type
    const viewName = focusedView.constructor?.name?.toLowerCase() ?? '';
    let layoutType: 'hgroup' | 'vgroup' | 'gridgroup' | 'generic' = 'generic';
    if (viewName.includes('hgroup')) {
      layoutType = 'hgroup';
    } else if (viewName.includes('vgroup')) {
      layoutType = 'vgroup';
    } else if (viewName.includes('gridgroup') || viewName.includes('grid')) {
      layoutType = 'gridgroup';
    }

    const hsView = focusedView as IHosannaView<ViewState>;

    // Get siblings (other children of the same parent)
    const siblings: IFocusContext['siblings'] = [];
    const parent = focusedView.parent as IHosannaView<ViewState> | undefined;
    if (parent) {
      const children = (parent.children ?? []) as Array<IHosannaView<ViewState>>;
      children.forEach((child, index) => {
        if (child.canReceiveFocus) {
          siblings.push({
            _hid: child._hid ?? '',
            id: child.id ?? '',
            name: child.constructor?.name ?? 'unknown',
            isFocused: (child._hid ?? '') === (focusedView._hid ?? ''),
            index,
          });
        }
      });
    }

    // Note: nextFocusMap info is captured in the trace itself via recordNextFocusMapHit
    // We don't need to walk up parents here since state is protected

    return {
      focusedView: {
        _hid: hsView._hid ?? '',
        id: focusedView.id ?? '',
        name: focusedView.constructor?.name ?? 'unknown',
        layoutType,
      },
      // Note: nextFocusMap info is captured in the trace itself via recordNextFocusMapHit
      siblings,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Render Tracing (for trace_render MCP tool)
  // ─────────────────────────────────────────────────────────────────────────────
  //
  // ARCHITECTURE: Targeted View Wrapping (Zero Overhead Design)
  //
  // Instead of instrumenting BaseView.setState() globally (which would add overhead
  // to ALL views even when tracing is disabled), we use targeted wrapping:
  //
  // 1. When tracing is enabled with watch_hids, we dynamically wrap ONLY those
  //    specific views' setState methods
  // 2. All other views remain untouched - zero performance impact
  // 3. When tracing is disabled, we restore original methods - clean unwrap
  //
  // Flow:
  //   trace_render({ watch_hids: ["506", "434"] })
  //     → wrapViewSetState(view506)  // Only these 2 views wrapped
  //     → wrapViewSetState(view434)
  //     → [user presses keys, mutations logged]
  //   trace_render({ enabled: false })
  //     → unwrapAllTracedViews()     // Restore originals, clear state
  //
  // Benefits:
  //   - No BaseView modifications required
  //   - Zero overhead for non-traced views
  //   - Clean separation: debug logic stays in debug client
  //   - Production builds unaffected (this code only runs when MCP connected)
  // ─────────────────────────────────────────────────────────────────────────────

  /** Whether render tracing is currently active */
  private renderTraceEnabled = false;

  /** Timestamp when tracing started (for duration calculation) */
  private renderTraceStart = 0;

  /**
   * Stores original setField methods for wrapped views.
   * Key: view._hid, Value: original bound setField function
   * Used to restore views when tracing is disabled.
   *
   * Note: We use `any` here because BaseView.setField has a generic signature
   * `setField<K extends keyof T>(field: K, value: T[K])` where T varies per view.
   * Since we're storing/restoring without modification, the exact type doesn't matter.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private originalSetStateMethods = new Map<string, (field: string, value: any) => void>();
  private tracedViews = new Map<string, BaseView<ViewState>>();

  /**
   * List of _hids currently being traced.
   * Used for reporting and cleanup.
   */
  private tracedViewHids: string[] = [];

  /**
   * Recorded state mutations from wrapped views.
   * Each entry captures: which view, what property, old/new values.
   */
  private renderTraceMutations: Array<{
    timestamp: number;
    viewHid: string;
    viewId: string;
    viewType: string;
    property: string;
    oldValue: unknown;
    newValue: unknown;
    triggeredRebuild: boolean;
  }> = [];

  /**
   * Recorded rebuild events (when getViews is called).
   * Note: Rebuild tracking requires additional instrumentation not yet implemented.
   */
  private renderTraceRebuilds: Array<{
    timestamp: number;
    viewHid: string;
    viewId: string;
    viewType: string;
    duration_ms: number;
    childrenRebuilt: number;
    trigger: 'setState' | 'mount' | 'parent' | 'unknown';
    triggerProperty?: string;
  }> = [];

  /**
   * Handles SetRenderTracing command.
   *
   * When enabled with watch_hids:
   *   - Wraps setState on each specified view
   *   - Mutations are logged to renderTraceMutations
   *
   * When disabled:
   *   - Restores original setState methods
   *   - Clears mutation/rebuild arrays
   *
   * @example
   * // Enable tracing for specific views
   * SetRenderTracing({ enabled: true, watch_hids: ["506", "434"] })
   *
   * // Disable and cleanup
   * SetRenderTracing({ enabled: false })
   */
  private handleSetRenderTracing(command: IRemoteDebugCommand): void {
    try {
      let payload: { enabled?: boolean; watch_hids?: string[] } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { enabled?: boolean; watch_hids?: string[] };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { enabled?: boolean; watch_hids?: string[] };
      }

      const enabled = payload?.enabled ?? false;
      const watchHids = payload?.watch_hids ?? [];

      if (enabled && watchHids.length > 0) {
        // Start tracing: wrap specified views
        this.renderTraceEnabled = true;
        this.renderTraceStart = HsDate.now();
        this.renderTraceMutations = [];
        this.renderTraceRebuilds = [];
        this.tracedViewHids = [];

        for (const hid of watchHids) {
          const wrapped = this.wrapViewSetState(hid);
          if (wrapped) {
            this.tracedViewHids.push(hid);
          }
        }

        this.sendDebugResponse(RemoteDebugCommand.SetRenderTracing, {
          success: true,
          enabled: true,
          watchedViews: this.tracedViewHids,
        });
      } else {
        // Stop tracing: restore original methods
        this.unwrapAllTracedViews();
        this.renderTraceEnabled = false;

        this.sendDebugResponse(RemoteDebugCommand.SetRenderTracing, {
          success: true,
          enabled: false,
          watchedViews: [],
        });
      }
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Wraps a view's setField method to intercept state mutations.
   *
   * The wrapper:
   *   1. Logs each property change to renderTraceMutations
   *   2. Calls the original setField to apply changes normally
   *
   * Note: We wrap setField instead of setState because:
   *   - @state decorator calls setField() directly
   *   - @layoutState decorator calls setLayoutField() which calls setField()
   *   - setState() internally calls setField() for each property
   * So setField() is the true bottleneck for all state mutations.
   *
   * @param hid - The _hid of the view to wrap
   * @returns true if view was found and wrapped, false otherwise
   */
  private wrapViewSetState(hid: string): boolean {
    const app = this.getAppForRemoteDebug();
    if (!app?.rootView) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[RenderTrace] No app root view available`);
      }
      return false;
    }

    const view = this.findViewByHid(app.rootView as BaseView<ViewState>, hid);
    if (!view) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[RenderTrace] View not found for wrapping: ${hid}`);
      }
      return false;
    }

    // Don't double-wrap
    if (this.originalSetStateMethods.has(hid)) {
      return true;
    }

    // Store original method (bound to view)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const originalSetField = (view.setField as any).bind(view) as (field: string, value: unknown) => void;
    this.originalSetStateMethods.set(hid, originalSetField);
    this.tracedViews.set(hid, view);

    // Get view metadata once (not on every setField call)
    const viewId = view.id ?? '';
    const viewType = view.constructor?.name ?? 'unknown';

    // Replace with instrumented version
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (view as any).setField = (field: string, value: unknown) => {
      // Get old value from current state
      const tracedView = this.tracedViews.get(hid);
      const currentState = (tracedView as unknown as { state?: Record<string, unknown> } | undefined)?.state ?? {};
      const oldValue = currentState[field];

      // Only log if value actually changed
      if (this.traceValuesDiffer(oldValue, value)) {
        this.renderTraceMutations.push({
          timestamp: HsDate.now(),
          viewHid: hid,
          viewId,
          viewType,
          property: field,
          oldValue,
          newValue: value,
          triggeredRebuild: true, // setField triggers rebuild when value changes
        });
      }

      // Call original to apply the state change
      return originalSetField(field, value);
    };

    return true;
  }

  /**
   * Restores original setField methods on all traced views.
   *
   * Called when tracing is disabled to ensure views return to their
   * normal behavior with zero overhead.
   */
  private unwrapAllTracedViews(): void {
    const app = this.getAppForRemoteDebug();
    const rootView = app?.rootView as BaseView<ViewState> | undefined;

    for (const [hid, originalSetField] of this.originalSetStateMethods) {
      // Only restore if we can find the view (it might have been unmounted)
      const view = this.tracedViews.get(hid) ?? (rootView ? this.findViewByHid(rootView, hid) : undefined);
      if (view) {
        // Restore original method
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (view as any).setField = originalSetField;
      }
    }

    // Clear tracking state
    this.originalSetStateMethods.clear();
    this.tracedViews.clear();
    this.tracedViewHids = [];
  }

  /**
   * Returns the collected render trace data.
   *
   * Includes:
   *   - enabled: whether tracing is currently active
   *   - startTime: when tracing began
   *   - mutations: array of state changes with before/after values
   *   - rebuilds: array of getViews calls (if instrumented)
   */
  private handleGetRenderTrace(): void {
    try {
      const trace = {
        enabled: this.renderTraceEnabled,
        startTime: this.renderTraceStart,
        endTime: this.renderTraceEnabled ? undefined : HsDate.now(),
        mutations: this.renderTraceMutations,
        rebuilds: this.renderTraceRebuilds,
      };

      this.sendDebugResponse(RemoteDebugCommand.GetRenderTrace, trace);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // View Lifecycle Tracing (for inspect_lifecycle MCP tool)
  // ─────────────────────────────────────────────────────────────────────────────
  //
  // ARCHITECTURE: Targeted ViewPhase Wrapping (Zero Overhead Design)
  //
  // Similar to render tracing, lifecycle tracing uses targeted wrapping:
  //
  // 1. When SetLifecycleTracing is called with watch_hids, we wrap ONLY those
  //    views' viewPhase setters
  // 2. Phase changes are timestamped for duration calculation
  // 3. All other views remain untouched - zero performance impact
  // 4. When disabled, we restore original property descriptors - clean unwrap
  //
  // Flow:
  //   SetLifecycleTracing({ enabled: true, watch_hids: ["506", "434"] })
  //     → wrapViewPhase(view506)  // Only these 2 views wrapped
  //     → wrapViewPhase(view434)
  //     → Record initial phase and timestamp
  //   [view changes phase → timestamp recorded]
  //   GetViewLifecycle({ _hid: "506" })
  //     → Returns current phase + duration since last change
  //   SetLifecycleTracing({ enabled: false })
  //     → unwrapAllTracedLifecycleViews()  // Restore originals, clear state
  //
  // Benefits:
  //   - No BaseView modifications required
  //   - Zero overhead for non-traced views
  //   - Clean separation: debug logic stays in debug client
  //   - Can calculate actual stuck duration
  // ─────────────────────────────────────────────────────────────────────────────

  /** Whether lifecycle tracing is currently active */
  private lifecycleTraceEnabled = false;

  /**
   * Tracks phase timestamps for wrapped views.
   * Key: view._hid
   * Value: { phase, since (timestamp), history of changes }
   */
  private phaseTimestamps = new Map<
    string,
    {
      phase: number;
      since: number;
      history: Array<{
        timestamp: number;
        fromPhase: number;
        toPhase: number;
      }>;
    }
  >();

  /**
   * Stores original viewPhase property descriptors for wrapped views.
   * Key: view._hid
   * Value: original property descriptor from prototype
   * Used to restore views when tracing is disabled.
   */
  private originalViewPhaseDescriptors = new Map<string, PropertyDescriptor>();

  /** List of _hids currently being lifecycle-traced */
  private tracedLifecycleViewHids: string[] = [];

  /**
   * Handles SetLifecycleTracing command.
   *
   * When enabled with watch_hids:
   *   - Wraps viewPhase setter on each specified view
   *   - Records initial phase and timestamp
   *   - Subsequent phase changes are logged with timestamps
   *
   * When disabled:
   *   - Restores original viewPhase property descriptors
   *   - Clears timestamp tracking
   *
   * @example
   * // Enable tracing for specific views
   * SetLifecycleTracing({ enabled: true, watch_hids: ["506", "434"] })
   *
   * // Disable and cleanup
   * SetLifecycleTracing({ enabled: false })
   */
  private handleSetLifecycleTracing(command: IRemoteDebugCommand): void {
    try {
      let payload: { enabled?: boolean; watch_hids?: string[] } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { enabled?: boolean; watch_hids?: string[] };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { enabled?: boolean; watch_hids?: string[] };
      }

      const enabled = payload?.enabled ?? false;
      const watchHids = payload?.watch_hids ?? [];

      if (enabled && watchHids.length > 0) {
        // Start tracing: wrap specified views
        this.lifecycleTraceEnabled = true;
        this.tracedLifecycleViewHids = [];

        for (const hid of watchHids) {
          const wrapped = this.wrapViewPhase(hid);
          if (wrapped) {
            this.tracedLifecycleViewHids.push(hid);
          }
        }

        this.sendDebugResponse(RemoteDebugCommand.SetLifecycleTracing, {
          success: true,
          enabled: true,
          watchedViews: this.tracedLifecycleViewHids,
        });
      } else {
        // Stop tracing: restore original descriptors
        this.unwrapAllTracedLifecycleViews();
        this.lifecycleTraceEnabled = false;

        this.sendDebugResponse(RemoteDebugCommand.SetLifecycleTracing, {
          success: true,
          enabled: false,
          watchedViews: [],
        });
      }
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Wraps a view's viewPhase property to intercept phase changes.
   *
   * The wrapper:
   *   1. Records timestamp when phase changes
   *   2. Maintains history of phase transitions
   *   3. Calls original setter to apply the change
   *
   * Uses Object.defineProperty to override the prototype's getter/setter
   * with an instance-level property that intercepts writes.
   *
   * @param hid - The _hid of the view to wrap
   * @returns true if view was found and wrapped, false otherwise
   */
  private wrapViewPhase(hid: string): boolean {
    const app = this.getAppForRemoteDebug();
    if (!app?.rootView) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[LifecycleTrace] No app root view available`);
      }
      return false;
    }

    const view = this.findViewByHid(app.rootView as BaseView<ViewState>, hid);
    if (!view) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[LifecycleTrace] View not found for wrapping: ${hid}`);
      }
      return false;
    }

    // Don't double-wrap
    if (this.originalViewPhaseDescriptors.has(hid)) {
      return true;
    }

    // hs:disable-next-line HS-1051
    const proto = Object.getPrototypeOf(view);
    // hs:disable-next-line HS-1051
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'viewPhase');
    if (!descriptor || !descriptor.set || !descriptor.get) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[LifecycleTrace] viewPhase property not found on prototype: ${hid}`);
      }
      return false;
    }

    // Store original descriptor for restoration
    this.originalViewPhaseDescriptors.set(hid, descriptor);

    // Record initial state
    const initialPhase = view.viewPhase ?? 0;
    this.phaseTimestamps.set(hid, {
      phase: initialPhase,
      since: HsDate.now(),
      history: [],
    });

    // Create instrumented property on the instance (shadows prototype).
    // HS-1024: no `function` bodies on the anonymous defineProperty object — assign accessors to locals first.
    // Roku Community BS: use arrow functions (not nested `function` declarations) and lexical `this` (no `this` alias).
    const origViewPhaseGet = descriptor.get;
    const origViewPhaseSet = descriptor.set;
    const mcpViewPhaseGet = (): number => origViewPhaseGet.call(view) as number;
    const mcpViewPhaseSet = (newPhase: number): void => {
      const tracking = this.phaseTimestamps.get(hid);
      if (tracking && tracking.phase !== newPhase) {
        tracking.history.push({
          timestamp: HsDate.now(),
          fromPhase: tracking.phase,
          toPhase: newPhase,
        });
        tracking.phase = newPhase;
        tracking.since = HsDate.now();
      }
      origViewPhaseSet.call(view, newPhase);
    };
    Object.defineProperty(view, 'viewPhase', {
      configurable: true, // Allow deletion to restore prototype property
      enumerable: true,
      // HS-1135 false positive: descriptor accessors are invoked via .call by
      // the defineProperty shim; arrows are required here for lexical this
      // (see HS-1024 note above)
      // eslint-disable-next-line -- hs:disable-next-line HS-1135
      get: mcpViewPhaseGet,
      // eslint-disable-next-line -- hs:disable-next-line HS-1135
      set: mcpViewPhaseSet,
    });

    return true;
  }

  /**
   * Restores original viewPhase property descriptors on all traced views.
   *
   * Deletes the instance-level property override, which automatically
   * restores access to the prototype's getter/setter.
   *
   * Called when tracing is disabled to ensure views return to their
   * normal behavior with zero overhead.
   */
  private unwrapAllTracedLifecycleViews(): void {
    const app = this.getAppForRemoteDebug();
    const rootView = app?.rootView as BaseView<ViewState> | undefined;

    for (const hid of this.originalViewPhaseDescriptors.keys()) {
      // Only restore if we can find the view (it might have been unmounted)
      if (rootView) {
        const view = this.findViewByHid(rootView, hid);
        if (view) {
          // Delete instance property to restore prototype access
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          delete (view as any).viewPhase;
        }
      }
    }

    // Clear tracking state
    this.originalViewPhaseDescriptors.clear();
    this.phaseTimestamps.clear();
    this.tracedLifecycleViewHids = [];
  }

  /**
   * Handles GetViewLifecycle command.
   *
   * Returns lifecycle info for a view including:
   * - Current viewPhase and human-readable name
   * - If tracing enabled: duration in current phase, phase history
   * - Stuck views (phase < 2) with optional duration
   */
  private handleGetViewLifecycle(command: IRemoteDebugCommand): void {
    try {
      let payload: { _hid?: string; include_children?: boolean } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { _hid?: string; include_children?: boolean };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { _hid?: string; include_children?: boolean };
      }

      const _hid = payload?._hid;
      const includeChildren = payload?.include_children ?? true;

      const app = this.getAppForRemoteDebug();
      if (!app?.rootView) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
        return;
      }

      // Find the view by _hid, or use root if not specified
      let targetView: BaseView<ViewState> | undefined;
      if (_hid) {
        const found = this.findViewByHid(app.rootView as BaseView<ViewState>, _hid);
        if (found) {
          targetView = found;
        }
      } else {
        targetView = app.rootView as BaseView<ViewState>;
      }

      if (!targetView) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `View not found: ${_hid}` });
        return;
      }

      const lifecycle = this.buildViewLifecycleInfo(targetView, includeChildren);
      this.sendDebugResponse(RemoteDebugCommand.GetViewLifecycle, lifecycle);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  private findViewByHid(root: BaseView<ViewState>, targetHid: string): BaseView<ViewState> | undefined {
    const hsView = root as IHosannaView<ViewState>;
    if (hsView._hid === targetHid) {
      return root;
    }
    const children = (hsView.children ?? []) as Array<BaseView<ViewState>>;
    for (const child of children) {
      const found = this.findViewByHid(child, targetHid);
      if (found) return found;
    }
    return undefined;
  }

  /** Map phase number to human-readable name */
  private readonly phaseNames = ['Initial', 'Pending', 'Mounted', 'Unmounted', 'Hibernating'];

  /**
   * Gets phase info for a view, including duration if tracing is enabled.
   *
   * @param view - The view to inspect
   * @returns Phase number, name, and optional tracking data
   */
  private getPhaseInfo(view: BaseView<ViewState>): {
    phase: number;
    name: string;
    tracking?: { since: number; history: Array<{ timestamp: number; fromPhase: number; toPhase: number }> };
  } {
    const phase = view.viewPhase ?? 2;
    const hid = (view as IHosannaView<ViewState>)._hid ?? '';
    const tracking = this.phaseTimestamps.get(hid);

    return {
      phase,
      name: this.phaseNames[phase] ?? 'Unknown',
      tracking,
    };
  }

  /**
   * Builds lifecycle info for a view and optionally its descendants.
   *
   * When lifecycle tracing is enabled for a view:
   * - currentPhaseDuration_ms shows how long it's been in current phase
   * - phaseHistory shows all transitions since tracing started
   * - stuckViews include stuckDuration_ms
   *
   * When tracing is disabled:
   * - Only point-in-time phase snapshot is available
   * - No duration information
   *
   * @param view - The view to inspect
   * @param includeChildren - Whether to recursively check children for stuck views
   */
  private buildViewLifecycleInfo(
    view: BaseView<ViewState>,
    includeChildren: boolean
  ): {
    _hid: string;
    id: string;
    type: string;
    viewPhase: number;
    viewPhaseName: string;
    tracingEnabled: boolean;
    currentPhaseDuration_ms?: number;
    phaseHistory?: Array<{ timestamp: number; fromPhase: number; fromPhaseName: string; toPhase: number; toPhaseName: string }>;
    childrenCount: number;
    stuckViews: Array<{ _hid: string; id: string; viewPhase: number; viewPhaseName: string; stuckDuration_ms?: number }>;
    // NEW: Renderer attachment state
    rendererAttached: boolean;
    rendererParentHid?: string;
    // NEW: CV row state
    isOnScreen?: boolean;
    rowIndex?: number;
    // NEW: CustomViewRow inner view state
    customViewInfo?: {
      viewPhase: number;
      viewPhaseName: string;
      rendererAttached: boolean;
      _hid: string;
      id: string;
      type: string;
    };
  } {
    const hsView = view as IHosannaView<ViewState>;
    const children = (hsView.children ?? []) as Array<IHosannaView<ViewState>>;
    const viewHid = hsView._hid ?? '';

    const { phase, name, tracking } = this.getPhaseInfo(view);
    const isTraced = this.phaseTimestamps.has(viewHid);
    const now = HsDate.now();

    // Build phase history with human-readable names
    let phaseHistory: Array<{ timestamp: number; fromPhase: number; fromPhaseName: string; toPhase: number; toPhaseName: string }> | undefined;
    if (tracking?.history && tracking.history.length > 0) {
      phaseHistory = tracking.history.map((h) => ({
        timestamp: h.timestamp,
        fromPhase: h.fromPhase,
        fromPhaseName: this.phaseNames[h.fromPhase] ?? 'Unknown',
        toPhase: h.toPhase,
        toPhaseName: this.phaseNames[h.toPhase] ?? 'Unknown',
      }));
    }

    const stuckViews: Array<{ _hid: string; id: string; viewPhase: number; viewPhaseName: string; stuckDuration_ms?: number }> = [];

    // Check for views currently in Initial or Pending phase (not fully mounted)
    if (includeChildren) {
      const stack: Array<BaseView<ViewState>> = [view];
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current) continue;
        const info = this.getPhaseInfo(current);
        // Phase 0 (Initial) or 1 (Pending) = not mounted yet
        if (info.phase < 2) {
          const vhs = current as IHosannaView<ViewState>;
          const vhid = vhs._hid ?? '';
          stuckViews.push({
            _hid: vhid,
            id: current.id ?? '',
            viewPhase: info.phase,
            viewPhaseName: info.name,
            // Include duration only if this view is being traced
            stuckDuration_ms: info.tracking ? now - info.tracking.since : undefined,
          });
        }
        const childViews = ((current as IHosannaView<ViewState>).children ?? []) as Array<BaseView<ViewState>>;
        for (let i = childViews.length - 1; i >= 0; i--) {
          stack.push(childViews[i]);
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // NEW: Check renderer attachment state
    // ─────────────────────────────────────────────────────────────────────────
    const viewWithRenderer = view as unknown as { renderer?: { parent?: { _hid?: string } } };
    const renderer = viewWithRenderer.renderer;
    const rendererAttached = renderer !== undefined;
    let rendererParentHid: string | undefined;
    if (renderer?.parent) {
      rendererParentHid = renderer.parent._hid;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // NEW: Check if this is a CV row (has isOnScreen and index properties)
    // ─────────────────────────────────────────────────────────────────────────
    const viewAsRow = view as unknown as { isOnScreen?: boolean; index?: number };
    let isOnScreen: boolean | undefined;
    let rowIndex: number | undefined;
    if (typeof viewAsRow.isOnScreen === 'boolean') {
      isOnScreen = viewAsRow.isOnScreen;
      rowIndex = viewAsRow.index;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // NEW: Check for CustomViewRow inner view state
    // ─────────────────────────────────────────────────────────────────────────
    let customViewInfo: {
      viewPhase: number;
      viewPhaseName: string;
      rendererAttached: boolean;
      _hid: string;
      id: string;
      type: string;
    } | undefined;

    const viewAsCustomRow = view as unknown as { customView?: BaseView<ViewState> };
    if (viewAsCustomRow.customView) {
      const cv = viewAsCustomRow.customView;
      const cvHsView = cv as IHosannaView<ViewState>;
      const cvWithRenderer = cv as unknown as { renderer?: unknown };
      const cvPhaseInfo = this.getPhaseInfo(cv);
      customViewInfo = {
        viewPhase: cvPhaseInfo.phase,
        viewPhaseName: cvPhaseInfo.name,
        rendererAttached: cvWithRenderer.renderer !== undefined,
        _hid: cvHsView._hid ?? '',
        id: cv.id ?? '',
        type: cv.constructor?.name ?? 'unknown',
      };
    }

    return {
      _hid: viewHid,
      id: view.id ?? '',
      type: view.constructor?.name ?? 'unknown',
      viewPhase: phase,
      viewPhaseName: name,
      tracingEnabled: isTraced,
      currentPhaseDuration_ms: tracking ? now - tracking.since : undefined,
      phaseHistory,
      childrenCount: children.length,
      stuckViews,
      // NEW fields
      rendererAttached,
      rendererParentHid,
      isOnScreen,
      rowIndex,
      customViewInfo,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Data Binding Validation Handler (for validate_data MCP tool)
  // ─────────────────────────────────────────────────────────────────────────

  private handleValidateDataBindings(command: IRemoteDebugCommand): void {
    try {
      let payload: { cv_hid?: string; row_index?: number; cell_index?: number } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { cv_hid?: string; row_index?: number; cell_index?: number };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { cv_hid?: string; row_index?: number; cell_index?: number };
      }

      const cvHid = payload?.cv_hid;
      const rowIndex = payload?.row_index ?? 0;
      const cellIndex = payload?.cell_index ?? 0;

      const app = this.getAppForRemoteDebug();
      if (!app?.rootView) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
        return;
      }

      // Find CollectionView
      const cv = this.findCollectionViewByHid(app.rootView as BaseView<ViewState>, cvHid);
      if (!cv) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `CollectionView not found${cvHid ? `: ${cvHid}` : ''}` });
        return;
      }

      // Get cell data and config
      const validation = this.validateCellDataBindings(cv, rowIndex, cellIndex);
      this.sendDebugResponse(RemoteDebugCommand.ValidateDataBindings, validation);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: JSON.stringify(e) });
    }
  }

  private findCollectionViewByHid(
    root: BaseView<ViewState>,
    targetHid?: string
  ): BaseView<ViewState> | undefined {
    // Use duck typing to check if this is a CollectionView
    const isCV = (v: unknown): boolean => {
      const obj = v as Record<string, unknown>;
      return typeof obj.getDataSourceProvider === 'function' ||
             (typeof obj.rows === 'object' && typeof obj.focusedIndices === 'object');
    };

    if (isCV(root)) {
      if (!targetHid) return root;
      const hsView = root as IHosannaView<ViewState>;
      if (hsView._hid === targetHid || root.id === targetHid) return root;
    }

    const children = ((root as IHosannaView<ViewState>).children ?? []) as Array<BaseView<ViewState>>;
    for (const child of children) {
      const found = this.findCollectionViewByHid(child, targetHid);
      if (found) return found;
    }
    return undefined;
  }

  private validateCellDataBindings(
    cv: BaseView<ViewState>,
    rowIndex: number,
    cellIndex: number
  ): {
    cellHid: string;
    settingsKey: string;
    configBindings: string[];
    itemFields: string[];
    mismatches: Array<{ binding: string; expectedField: string; suggestion?: string }>;
    unusedFields: string[];
  } {
    const result: {
      cellHid: string;
      settingsKey: string;
      configBindings: string[];
      itemFields: string[];
      mismatches: Array<{ binding: string; expectedField: string; suggestion?: string }>;
      unusedFields: string[];
    } = {
      cellHid: '',
      settingsKey: '',
      configBindings: [],
      itemFields: [],
      mismatches: [],
      unusedFields: [],
    };

    try {
      // Access CV internals via duck typing
      const cvObj = cv as unknown as {
        rows?: Array<{
          getCell?: (index: number) => unknown;
          layout?: { cells?: unknown[] };
        }>;
        getDataSourceProvider?: () => {
          getRow?: (index: number) => { content?: { data?: Record<string, unknown> } };
        };
      };

      // Get row and cell
      const rows = cvObj.rows;
      if (!rows || rowIndex >= rows.length) {
        return result;
      }

      const row = rows[rowIndex];
      const cell = row?.getCell?.(cellIndex) as unknown as {
        _hid?: string;
        settingsKey?: string;
        item?: Record<string, unknown>;
        fragment?: { dataMap?: Record<string, string> };
      };

      if (cell) {
        result.cellHid = cell._hid ?? '';
        result.settingsKey = cell.settingsKey ?? '';

        // Get item data fields
        const item = cell.item;
        if (item) {
          result.itemFields = Object.keys(item);
        }

        // Get config bindings from fragment dataMap
        const dataMap = cell.fragment?.dataMap;
        if (dataMap) {
          // Extract binding patterns like ${data.title}
          const bindings = Object.values(dataMap)
            .filter((v): v is string => typeof v === 'string')
            .flatMap((bindingPattern) => {
              const matches = bindingPattern.match(/\$\{data\.([^}]+)\}/g) ?? [];
              return matches.map((bindingMatch) =>
                String(bindingMatch).replace(/\$\{data\.([^}]+)\}/, '$1')
              );
            });
          result.configBindings = [...new Set(bindings)];
        }

        // Find mismatches
        for (const binding of result.configBindings) {
          if (!result.itemFields.includes(binding)) {
            // Try to find a similar field
            const similar = result.itemFields.find(f =>
              f.toLowerCase() === binding.toLowerCase() ||
              f.toLowerCase().includes(binding.toLowerCase()) ||
              binding.toLowerCase().includes(f.toLowerCase())
            );
            result.mismatches.push({
              binding: `\${data.${binding}}`,
              expectedField: binding,
              suggestion: similar ? `Did you mean \${data.${similar}}?` : undefined,
            });
          }
        }

        // Find unused fields
        result.unusedFields = result.itemFields.filter(f =>
          !result.configBindings.includes(f) &&
          !['id', '_hid', '__typename'].includes(f)
        );
      }
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.warn('[MCPRemoteDebug] validateCellDataBindings error:', e);
      }
    }

    return result;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Handler Tracing (for trace_handlers MCP tool)
  // ─────────────────────────────────────────────────────────────────────────────
  //
  // ARCHITECTURE: Targeted Handler Wrapping (Zero Overhead Design)
  //
  // Similar to render/lifecycle tracing, handler tracing uses targeted wrapping:
  //
  // 1. When tracing is enabled with watch_hids and handlers, we dynamically wrap
  //    ONLY those specific views' handler methods
  // 2. All other views remain untouched - zero performance impact
  // 3. When tracing is disabled, we restore original methods - clean unwrap
  //
  // Key debugging insights this provides:
  // - event.view vs event.focusTarget distinction (common confusion)
  // - getSubView calls (id, deepSearch, found)
  // - Property changes made by handler (which view, which property, old/new)
  // - Handler execution order (parent after child due to event bubbling)
  // ─────────────────────────────────────────────────────────────────────────────

  /** Whether handler tracing is currently active */
  private handlerTraceEnabled = false;

  /** Timestamp when handler tracing started */
  private handlerTraceStart = 0;

  /** List of _hids currently being handler-traced */
  private tracedHandlerViewHids: string[] = [];

  /** Which handlers are being traced */
  private tracedHandlerNames: TracedHandlerName[] = [];

  /** Whether to track property changes during handler execution */
  private trackPropertyChanges = true;

  /** Whether to track getSubView calls during handler execution */
  private trackGetSubView = true;

  /** Recorded handler execution events */
  private handlerTraceEvents: IHandlerTraceEvent[] = [];

  /**
   * Stores original handler methods for wrapped views.
   * Key: `${viewHid}:${handlerName}`
   * Value: original bound handler function
   */
  private originalHandlerMethods = new Map<string, TracedHandlerFn>();

  /**
   * Stores original getSubView methods for wrapped views (when tracking getSubView).
   * Key: viewHid
   * Value: original bound getSubView function
   */
  private originalGetSubViewMethods = new Map<string, BoundGetSubView>();

  /**
   * Current trace event being recorded (set during handler execution).
   * Used by property change and getSubView wrappers to append data.
   */
  private currentTraceEvent: IHandlerTraceEvent | null = null;

  /**
   * Handles SetHandlerTracing command.
   *
   * @example
   * // Enable tracing for specific views and handlers
   * SetHandlerTracing({
   *   enabled: true,
   *   watch_hids: ["1234"],
   *   handlers: ["onFocusedChildChange"],
   *   track_property_changes: true,
   *   track_getSubView: true
   * })
   *
   * // Disable and cleanup
   * SetHandlerTracing({ enabled: false })
   */
  private handleSetHandlerTracing(command: IRemoteDebugCommand): void {
    try {
      let payload:
        | {
            enabled?: boolean;
            watch_hids?: string[];
            handlers?: TracedHandlerName[];
            track_property_changes?: boolean;
            track_getSubView?: boolean;
          }
        | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as typeof payload;
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as typeof payload;
      }

      const enabled = payload?.enabled ?? false;
      const watchHids = payload?.watch_hids ?? [];
      const handlers = payload?.handlers ?? ['onFocusedChildChange', 'onInputEvent', 'onFocus', 'onBlur'];
      this.trackPropertyChanges = payload?.track_property_changes ?? true;
      this.trackGetSubView = payload?.track_getSubView ?? true;

      if (enabled && watchHids.length > 0) {
        // Start tracing: wrap specified views' handlers
        this.handlerTraceEnabled = true;
        this.handlerTraceStart = HsDate.now();
        this.handlerTraceEvents = [];
        this.tracedHandlerViewHids = [];
        this.tracedHandlerNames = handlers as TracedHandlerName[];

        for (const hid of watchHids) {
          const wrapped = this.wrapViewHandlers(hid, handlers as TracedHandlerName[]);
          if (wrapped) {
            this.tracedHandlerViewHids.push(hid);
          }
        }

        this.sendDebugResponse(RemoteDebugCommand.SetHandlerTracing, {
          success: true,
          enabled: true,
          watchedViews: this.tracedHandlerViewHids,
          watchedHandlers: this.tracedHandlerNames,
        });
      } else {
        // Stop tracing: restore original methods
        this.unwrapAllTracedHandlers();
        this.handlerTraceEnabled = false;

        this.sendDebugResponse(RemoteDebugCommand.SetHandlerTracing, {
          success: true,
          enabled: false,
          watchedViews: [],
          watchedHandlers: [],
        });
      }
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Wraps a view's event handlers to intercept calls and log trace data.
   *
   * @param hid - The _hid of the view to wrap
   * @param handlers - Which handlers to wrap
   * @returns true if view was found and at least one handler wrapped
   */
  private wrapViewHandlers(hid: string, handlers: TracedHandlerName[]): boolean {
    const app = this.getAppForRemoteDebug();
    if (!app?.rootView) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[HandlerTrace] No app root view available`);
      }
      return false;
    }

    const view = this.findViewByHid(app.rootView as BaseView<ViewState>, hid);
    if (!view) {
      if (__REMOTE_LOGGING__) {
        console.warn(`[HandlerTrace] View not found for wrapping: ${hid}`);
      }
      return false;
    }

    let wrappedAny = false;

    for (const handlerName of handlers) {
      const key = `${hid}:${handlerName}`;

      // Don't double-wrap
      if (this.originalHandlerMethods.has(key)) {
        wrappedAny = true;
        continue;
      }

      // Get the original handler
      const viewDyn = view as unknown as Record<string, unknown>;
      // hs:disable-next-line HS-1044
      const original = viewDyn[handlerName];
      if (typeof original !== 'function') {
        continue;
      }

      // Store original (bound to view)
      this.originalHandlerMethods.set(key, original.bind(view) as TracedHandlerFn);

      // Get view metadata once
      const viewId = view.id ?? '';
      const viewType = view.constructor?.name ?? 'unknown';

      // Create wrapped handler
      // hs:disable-next-line HS-1044
      viewDyn[handlerName] = (...args: unknown[]) => {
        const startTime = HsDate.now();

        // Create trace event
        const traceEvent: IHandlerTraceEvent = {
          timestamp: startTime,
          viewHid: hid,
          viewId,
          viewType,
          handlerName,
          eventData: {},
          getSubViewCalls: [],
          propertyChanges: [],
          duration_ms: 0,
        };

        // Extract event data based on handler type
        if (handlerName === 'onFocusedChildChange' && args[0]) {
          const event = args[0] as { view?: IHosannaView<ViewState>; focusTarget?: IHosannaView<ViewState> };
          if (event.view) {
            traceEvent.eventData.view = this.extractViewInfo(event.view);
          }
          if (event.focusTarget) {
            traceEvent.eventData.focusTarget = this.extractViewInfo(event.focusTarget);
          }
        } else if (handlerName === 'onInputEvent' && args[0]) {
          const event = args[0] as { key?: string; pressed?: boolean };
          traceEvent.eventData.key = event.key;
          traceEvent.eventData.pressed = event.pressed;
        } else if ((handlerName === 'onFocus' || handlerName === 'onBlur') && args[0]) {
          const event = args[0] as { focusTarget?: IHosannaView<ViewState> };
          if (event.focusTarget) {
            traceEvent.eventData.focusTarget = this.extractViewInfo(event.focusTarget);
          }
        } else if (handlerName === 'onMount') {
          // onMount(parent: IHosannaView, childIndex?: number)
          if (args[0]) {
            traceEvent.eventData.parent = this.extractViewInfo(args[0] as IHosannaView<ViewState>);
          }
          const childIndexArg = args[1];
          if (typeof childIndexArg === 'number') {
            traceEvent.eventData.childIndex = childIndexArg;
          }
        } else if (handlerName === 'hibernateView' || handlerName === 'wakeView') {
          // Capture renderer state before hibernation/wake
          const viewWithRenderer = view as unknown as { renderer?: { _hid?: string; parent?: { _hid?: string } }; viewPhase?: number };
          traceEvent.eventData.viewPhaseBefore = viewWithRenderer.viewPhase;
          traceEvent.eventData.rendererAttachedBefore = viewWithRenderer.renderer !== undefined;
          if (viewWithRenderer.renderer?.parent?._hid) {
            traceEvent.eventData.rendererParentBefore = viewWithRenderer.renderer.parent._hid;
          }
        } else if (handlerName === 'onWillRelease' || handlerName === 'onWillReuse') {
          // Pool lifecycle: capture the pool key so the trace can be correlated
          // with InstancePool bookkeeping. propertyChanges (captured via the setter
          // wrappers) will show every write the handler made — that's how you see
          // whether an override actually resets the fields it claims to.
          const viewWithCacheKey = view as unknown as { _cacheKey?: string };
          if (viewWithCacheKey._cacheKey !== undefined) {
            traceEvent.eventData.cacheKey = viewWithCacheKey._cacheKey;
          }
        }
        // onUnmount, onAppear, onDisappear have no arguments - eventData stays empty

        // Set current trace event so getSubView/property wrappers can append to it
        const previousTraceEvent = this.currentTraceEvent;
        this.currentTraceEvent = traceEvent;

        // Wrap getSubView temporarily if tracking
        let originalGetSubView: BoundGetSubView | undefined;
        if (this.trackGetSubView) {
          originalGetSubView = this.wrapGetSubViewTemporarily(view, hid, traceEvent);
        }

        try {
          // Call original handler
          const result = this.originalHandlerMethods.get(key)!.apply(view, args);

          // Capture "after" state for hibernation handlers
          if (handlerName === 'hibernateView' || handlerName === 'wakeView') {
            const viewWithRenderer = view as unknown as { renderer?: { _hid?: string; parent?: { _hid?: string } }; viewPhase?: number };
            traceEvent.eventData.viewPhaseAfter = viewWithRenderer.viewPhase;
            traceEvent.eventData.rendererAttachedAfter = viewWithRenderer.renderer !== undefined;
            if (viewWithRenderer.renderer?.parent?._hid) {
              traceEvent.eventData.rendererParentAfter = viewWithRenderer.renderer.parent._hid;
            }
          }

          traceEvent.duration_ms = HsDate.now() - startTime;
          this.handlerTraceEvents.push(traceEvent);

          return result;
        } finally {
          // Restore getSubView if wrapped
          if (originalGetSubView) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (view as any).getSubView = originalGetSubView;
          }
          // Restore previous trace event context
          this.currentTraceEvent = previousTraceEvent;
        }
      };

      wrappedAny = true;
    }

    // Also wrap property setters if tracking property changes
    if (wrappedAny && this.trackPropertyChanges) {
      this.wrapViewPropertySetters(view, hid);
    }

    return wrappedAny;
  }

  /**
   * Temporarily wraps getSubView on a view to log calls during handler execution.
   *
   * @returns The original getSubView method to restore after handler completes
   */
  private wrapGetSubViewTemporarily(
    view: BaseView<ViewState>,
    viewHid: string,
    traceEvent: IHandlerTraceEvent
  ): BoundGetSubView {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const originalGetSubView = (view as any).getSubView.bind(view);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (view as any).getSubView = (id: string, deep?: boolean): any => {
      const result = originalGetSubView(id, deep);

      const call: IGetSubViewCall = {
        id,
        deepSearch: !!deep,
        found: !!result,
        resultHid: result ? (result as IHosannaView<ViewState>)._hid : undefined,
      };
      traceEvent.getSubViewCalls.push(call);

      return result;
    };

    return originalGetSubView;
  }

  /**
   * Wraps common property setters on a view to track changes.
   *
   * We wrap the 'visible' property since that's a common source of bugs
   * (parent handler setting visible=true after child set it false).
   */
  private wrapViewPropertySetters(view: BaseView<ViewState>, viewHid: string): void {
    // Properties commonly involved in focus handler bugs
    const propertiesToWatch = ['visible', 'viewStatus', 'opacity'];

    for (const prop of propertiesToWatch) {
      // hs:disable-next-line HS-1051
      const ownDesc = Object.getOwnPropertyDescriptor(view, prop);
      // hs:disable-next-line HS-1051
      const protoDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(view), prop);
      const descriptor = ownDesc || protoDesc;

      if (!descriptor || !descriptor.set) continue;

      const descGet = descriptor.get;
      const descSet = descriptor.set;

      // HS-1115: avoid .bind() on native accessors — use descriptor.get/set.call(view).
      const mcpWrappedPropGet = (): unknown => (descGet ? descGet.call(view) : undefined);
      const mcpWrappedPropSet = (newValue: unknown): void => {
        if (this.currentTraceEvent) {
          const oldValue = descGet ? descGet.call(view) : undefined;
          if (this.traceValuesDiffer(oldValue, newValue)) {
            this.currentTraceEvent.propertyChanges.push({
              targetHid: viewHid,
              property: prop,
              oldValue,
              newValue,
            });
          }
        }
        descSet.call(view, newValue);
      };
      Object.defineProperty(view, prop, {
        configurable: true,
        enumerable: true,
        // HS-1135 false positive: descriptor accessors are invoked via .call
        // by the defineProperty shim; arrows required for lexical this
        // eslint-disable-next-line -- hs:disable-next-line HS-1135
        get: mcpWrappedPropGet,
        // eslint-disable-next-line -- hs:disable-next-line HS-1135
        set: mcpWrappedPropSet,
      });
    }
  }

  /**
   * Restores all original handler methods and getSubView methods.
   */
  private unwrapAllTracedHandlers(): void {
    const app = this.getAppForRemoteDebug();
    const rootView = app?.rootView as BaseView<ViewState> | undefined;

    // Restore handlers
    for (const [key, original] of this.originalHandlerMethods) {
      const [hid, handlerName] = key.split(':');
      if (rootView) {
        const view = this.findViewByHid(rootView, hid);
        if (view) {
          const viewDyn = view as unknown as Record<string, unknown>;
          // hs:disable-next-line HS-1044
          viewDyn[handlerName] = original;
        }
      }
    }

    // Note: Property setter wrapping is per-instance and will be cleaned up
    // when the view is garbage collected. For proper cleanup, we'd need to
    // track which views had properties wrapped and restore their descriptors.

    // Clear tracking state
    this.originalHandlerMethods.clear();
    this.originalGetSubViewMethods.clear();
    this.tracedHandlerViewHids = [];
    this.tracedHandlerNames = [];
  }

  /**
   * Handles GetHandlerTrace command.
   *
   * Returns the collected trace data and optionally clears it.
   */
  private handleGetHandlerTrace(command: IRemoteDebugCommand): void {
    try {
      let payload: { clear?: boolean } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { clear?: boolean };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { clear?: boolean };
      }

      const clear = payload?.clear ?? false;

      const trace = {
        enabled: this.handlerTraceEnabled,
        watchedHids: this.tracedHandlerViewHids,
        watchedHandlers: this.tracedHandlerNames,
        startTime: this.handlerTraceStart,
        endTime: this.handlerTraceEnabled ? undefined : HsDate.now(),
        events: this.handlerTraceEvents,
      };

      if (clear) {
        this.handlerTraceEvents = [];
      }

      this.sendDebugResponse(RemoteDebugCommand.GetHandlerTrace, trace);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Extracts minimal view info for trace events.
   */
  private extractViewInfo(view: IHosannaView<ViewState>): IHandlerTraceViewInfo {
    return {
      _hid: view._hid ?? '',
      id: view.id ?? '',
      type: view.constructor?.name,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Lightweight CV Data Fetching (for efficient diff_state animation tracking)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Handles GetRowsSlice command.
   *
   * Returns row and cell data for specific row indices - much lighter than GetCollectionView
   * when you only need specific rows. Includes essential data for animation tracking and debugging.
   *
   * Payload: {
   *   cv_hid?: string,
   *   row_indices?: number[],
   *   include_cells?: boolean,
   *   max_cells_per_row?: number,
   *   include_cell_identity?: boolean,
   *   include_cell_translation?: boolean
   * }
   * Response: { cv_hid, rows: [{ index, translation, rowLabel, cells: [{ index, translation, cellTitle, ... }] }] }
   *
   * @example
   * // Get data for rows 0, 1, 2 of a specific CV
   * GetRowsSlice({ cv_hid: "506", row_indices: [0, 1, 2] })
   *
   * // Get only row-level state for animation/focus tracking without rendered cell extraction
   * GetRowsSlice({ row_indices: [0], include_cells: false })
   *
   * // Limit cell payload size and omit expensive identity/translation fields
   * GetRowsSlice({
   *   row_indices: [0],
   *   max_cells_per_row: 4,
   *   include_cell_identity: false,
   *   include_cell_translation: false
   * })
   *
   * // Get all rows of first CV found (use sparingly - prefer specific indices)
   * GetRowsSlice({})
   */
  private handleGetRowsSlice(command: IRemoteDebugCommand): void {
    try {
      let payload: {
        cv_hid?: string;
        row_indices?: number[];
        include_cells?: boolean;
        max_cells_per_row?: number;
        include_cell_identity?: boolean;
        include_cell_translation?: boolean;
      } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as typeof payload;
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as typeof payload;
      }

      const cvHid = payload?.cv_hid;
      const rowIndices = payload?.row_indices;

      const app = this.getAppForRemoteDebug();
      if (!app?.rootView) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
        return;
      }

      // Find CollectionView
      const cv = this.findCollectionViewByHid(app.rootView as BaseView<ViewState>, cvHid);
      if (!cv) {
        this.sendDebugResponse(RemoteDebugCommand.SetError, {
          error: `CollectionView not found${cvHid ? `: ${cvHid}` : ''}`,
        });
        return;
      }

      const result = this.extractRowsSlice(cv, rowIndices, {
        includeCells: payload?.include_cells !== false,
        maxCellsPerRow: payload?.max_cells_per_row,
        includeCellIdentity: payload?.include_cell_identity !== false,
        includeCellTranslation: payload?.include_cell_translation !== false,
      });
      this.sendDebugResponse(RemoteDebugCommand.GetRowsSlice, result);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Extracts row and cell data from CV for specific row indices.
   * Much lighter than full GetCollectionView serialization when targeting specific rows.
   */
  private extractRowsSlice(
    cv: BaseView<ViewState>,
    rowIndices?: number[],
    options: {
      includeCells?: boolean;
      maxCellsPerRow?: number;
      includeCellIdentity?: boolean;
      includeCellTranslation?: boolean;
    } = {},
  ): IRowsSliceResult {
    const cvHid = (cv as IHosannaView<ViewState>)._hid ?? '';
    const cvObj = cv as unknown as ICVSliceInternals;
    const allRows = cvObj.rows ?? [];
    const focusedIndices = cvObj.focusedIndices ?? [-1, -1];
    const indicesToProcess = rowIndices ?? allRows.map((_, i) => i);

    const rows: IRowSliceRow[] = [];
    for (const rowIdx of indicesToProcess) {
      if (rowIdx < 0 || rowIdx >= allRows.length) continue;
      const row = allRows[rowIdx];
      if (!row) continue;
      rows.push(this.extractSingleRow(rowIdx, row, options));
    }

    return {
      cv_hid: cvHid,
      cv_id: cv.id,
      focusedRowIndex: focusedIndices[0] ?? -1,
      focusedItemIndex: focusedIndices[1] ?? -1,
      totalRowCount: allRows.length,
      requestedIndices: indicesToProcess,
      virtualY: numOr(cvObj.virtualY),
      targetVirtualY: numOr(cvObj.targetVirtualY),
      cvIsAnimating: boolOr(cvObj.isAnimating),
      firstVisibleRow: numOr(cvObj.firstVisibleRow),
      lastVisibleRow: numOr(cvObj.lastVisibleRow),
      viewportHeight: numOr(cvObj.viewportHeight),
      startIndices: Array.isArray(cvObj.startIndices) ? cvObj.startIndices : undefined,
      targetIndices: Array.isArray(cvObj.targetIndices) ? cvObj.targetIndices : undefined,
      rows,
    };
  }

  private extractSingleRow(
    rowIdx: number,
    row: ICVRowInternal,
    options: {
      includeCells?: boolean;
      maxCellsPerRow?: number;
      includeCellIdentity?: boolean;
      includeCellTranslation?: boolean;
    } = {},
  ): IRowSliceRow {
    const ctorName = (row.constructor as { name?: string } | undefined)?.name;
    const rowKind = ctorName || undefined;

    const includeCells = options.includeCells !== false;
    const renderedCells = includeCells ? this.getRenderedCells(row) : this.peekRenderedCells(row);
    const items = row.content?.items ?? [];
    // For virtualized horizontal rows, startIndex tells us which data item the first rendered cell corresponds to
    const startIndex = row.startIndex ?? 0;

    const cells: IRowSliceCell[] = [];
    const maxCells = typeof options.maxCellsPerRow === 'number' && Number.isFinite(options.maxCellsPerRow)
      ? Math.max(0, Math.min(renderedCells.length, Math.floor(options.maxCellsPerRow)))
      : renderedCells.length;
    const cellsToProcess = includeCells ? maxCells : 0;
    for (let i = 0; i < cellsToProcess; i++) {
      const cell = renderedCells[i] as ICVRenderedCell;
      const trans = options.includeCellTranslation !== false ? cell?.viewFragment?.view?.translation : undefined;
      // Map rendered cell to correct data item: renderedCells[i] corresponds to items[startIndex + i]
      const dataItemIndex = startIndex + i;
      const item = dataItemIndex < items.length ? items[dataItemIndex] : undefined;
      cells.push({
        index: i,
        _hid: cell?._hid,
        translation: Array.isArray(trans) ? trans : undefined,
        viewStatus: cell?.viewStatus,
        ...(options.includeCellIdentity !== false ? { cellTitle: item?.title, cellContentId: item?.contentId ?? item?.id } : {}),
      });
    }

    const rowY = row.lastRenderedY ?? row.screenYPosition ?? 0;
    const label = row.content?.data?.label;

    return {
      index: rowIdx,
      _hid: row._hid ?? getDebuggerHid(row),
      translation: [0, rowY],
      rowLabel: typeof label === 'string' ? label : undefined,
      renderedListPosition: row.renderedListPosition,
      lastRenderedY: row.lastRenderedY,
      height: this.safeCall(row.getHeight, row),
      isAnimating: row.isAnimating,
      focusedIndex: row.focusedIndex,
      xOffset: numOr(row.xOffset),
      dataSourceRowId: typeof row.content?.id === 'string' ? row.content.id : undefined,
      rowKind,
      rowState: numOr(row.rowState),
      virtualPosition: numOr(row.layout?.virtualPosition),
      startIndex: numOr(row.startIndex),
      targetIndex: numOr(row.targetIndex),
      direction: numOr(row.direction),
      cellSize: Array.isArray(row.cellSize) ? row.cellSize : undefined,
      cellPadding: numOr(row.cellPadding),
      numCols: numOr(row.numCols),
      viewportWidth: numOr(row.viewportWidth),
      isOnScreen: boolOr(row.isOnScreen),
      isHidden: boolOr(row.isHidden),
      isSticky: boolOr(row.isSticky),
      parentTabGroupName: typeof row.parentTabGroupName === 'string' ? row.parentTabGroupName : undefined,
      tabGroupSelector: boolOr(row.tabGroupSelector),
      tabGroupName: typeof row.tabGroupName === 'string' ? row.tabGroupName : undefined,
      focusStrategy: numOr(row.focusStrategy),
      selectedIndex: numOr(row.selectedIndex),
      isVariableWidth: boolOr(row.isVariableWidth),
      cellPositions: this.safeCall(row.layout?.getCellPositions, row.layout),
      renderedCellCount: renderedCells.length,
      numberOfItems: numOr(row.layout?.numberOfItems),
      cells,
    };
  }

  private getRenderedCells(row: ICVRowInternal): unknown[] {
    try {
      const getLayoutRenderedCells = row.getLayoutRenderedCells;
      if (typeof getLayoutRenderedCells === 'function') {
        return getLayoutRenderedCells.call(row) ?? [];
      }
    } catch { /* fallthrough */ }
    return row.layout?.renderedCells ?? [];
  }

  private peekRenderedCells(row: ICVRowInternal): unknown[] {
    const renderedCells = row.layout?.renderedCells;
    return Array.isArray(renderedCells) ? renderedCells : [];
  }

  /** Call a method if it exists, swallowing errors. Returns undefined on failure. */
  private safeCall<T>(fn: (() => T) | undefined, thisArg: unknown): T | undefined {
    if (typeof fn !== 'function') return undefined;
    try { return fn.call(thisArg); } catch { return undefined; }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CV Row Lifecycle Tracing (for hibernation/restoration debugging)
  // ─────────────────────────────────────────────────────────────────────────────

  /** Whether CV row lifecycle tracing is enabled */
  private cvRowTraceEnabled = false;
  /** When tracing started */
  private cvRowTraceStart = 0;
  /** _hid of the traced CollectionView */
  private tracedCvHid = '';
  /** Row indices being watched */
  private tracedRowIndices: number[] = [];
  /** Recorded row lifecycle events */
  private cvRowTraceEvents: ICVRowLifecycleEvent[] = [];
  /**
   * Stores original row methods for wrapped rows.
   * Key: `${rowHid}:${methodName}` (methodName = 'onEnterScreen' | 'onExitScreen')
   * Value: original bound method
   */
  private originalRowMethods = new Map<string, (...args: unknown[]) => unknown>();
  /**
   * Stores original CustomViewRow inner view methods (hibernateView, wakeView).
   * Key: `${customViewHid}:${methodName}`
   * Value: original bound method
   */
  private originalCustomViewMethods = new Map<string, (...args: unknown[]) => unknown>();

  /**
   * Handles SetCVRowLifecycleTracing command.
   *
   * @example
   * // Enable tracing for specific rows
   * SetCVRowLifecycleTracing({
   *   enabled: true,
   *   cv_hid: "506",
   *   watch_row_indices: [0, 1, 2]
   * })
   *
   * // Disable and cleanup
   * SetCVRowLifecycleTracing({ enabled: false })
   */
  private handleSetCVRowLifecycleTracing(command: IRemoteDebugCommand): void {
    try {
      let payload: { enabled?: boolean; cv_hid?: string; watch_row_indices?: number[] } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as typeof payload;
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as typeof payload;
      }

      const enabled = payload?.enabled ?? false;
      const cvHid = payload?.cv_hid;
      const watchRowIndices = payload?.watch_row_indices ?? [];

      if (enabled) {
        // Stop any existing tracing
        this.unwrapAllTracedRows();

        // Find the CollectionView
        const app = this.getAppForRemoteDebug();
        if (!app?.rootView) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
          return;
        }

        const cv = this.findCollectionViewByHid(app.rootView as BaseView<ViewState>, cvHid);
        if (!cv) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, {
            error: `CollectionView not found${cvHid ? `: ${cvHid}` : ''}`,
          });
          return;
        }

        const cvHsView = cv as IHosannaView<ViewState>;
        this.cvRowTraceEnabled = true;
        this.cvRowTraceStart = HsDate.now();
        this.tracedCvHid = cvHsView._hid ?? '';
        this.tracedRowIndices = [];
        this.cvRowTraceEvents = [];

        // Wrap rows
        const cvObj = cv as unknown as { rows?: unknown[] };
        const rows = cvObj.rows ?? [];

        // If no specific indices provided, watch all rows
        const indicesToWatch = watchRowIndices.length > 0 ? watchRowIndices : rows.map((_, i) => i);

        for (const rowIdx of indicesToWatch) {
          if (rowIdx >= 0 && rowIdx < rows.length && rows[rowIdx]) {
            const wrapped = this.wrapRowLifecycle(rows[rowIdx], rowIdx);
            if (wrapped) {
              this.tracedRowIndices.push(rowIdx);
            }
          }
        }

        this.sendDebugResponse(RemoteDebugCommand.SetCVRowLifecycleTracing, {
          success: true,
          enabled: true,
          cvHid: this.tracedCvHid,
          watchedRowIndices: this.tracedRowIndices,
        });
      } else {
        // Stop tracing
        this.unwrapAllTracedRows();
        this.cvRowTraceEnabled = false;

        this.sendDebugResponse(RemoteDebugCommand.SetCVRowLifecycleTracing, {
          success: true,
          enabled: false,
          cvHid: '',
          watchedRowIndices: [],
        });
      }
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Wraps a row's lifecycle methods (onEnterScreen, onExitScreen).
   * For CustomViewRow, also wraps the inner customView's hibernateView/wakeView.
   */
  private wrapRowLifecycle(row: unknown, rowIndex: number): boolean {
    const rowObj = row as Record<string, unknown>;
    const rowHid = (row as { _hid?: string })._hid ?? getDebuggerHid(row) ?? `row_${rowIndex}`;
    const rowType = (row as { constructor?: { name?: string } }).constructor?.name ?? 'unknown';

    let wrappedAny = false;

    // Wrap onEnterScreen
    const onEnterKey = `${rowHid}:onEnterScreen`;
    if (!this.originalRowMethods.has(onEnterKey) && typeof rowObj['onEnterScreen'] === 'function') {
      const original = rowObj['onEnterScreen'] as (...args: unknown[]) => unknown;
      this.originalRowMethods.set(onEnterKey, original.bind(row));

      rowObj['onEnterScreen'] = (...args: unknown[]) => {
        // Record event BEFORE calling original
        const customViewState = this.captureCustomViewState(row);
        const event: ICVRowLifecycleEvent = {
          timestamp: HsDate.now(),
          rowIndex,
          rowHid,
          rowType,
          event: 'enterScreen',
          customViewState,
        };
        this.cvRowTraceEvents.push(event);

        // Call original
        return original.apply(row, args);
      };
      wrappedAny = true;
    }

    // Wrap onExitScreen
    const onExitKey = `${rowHid}:onExitScreen`;
    if (!this.originalRowMethods.has(onExitKey) && typeof rowObj['onExitScreen'] === 'function') {
      const original = rowObj['onExitScreen'] as (...args: unknown[]) => unknown;
      this.originalRowMethods.set(onExitKey, original.bind(row));

      rowObj['onExitScreen'] = (...args: unknown[]) => {
        // Record event BEFORE calling original
        const customViewState = this.captureCustomViewState(row);
        const event: ICVRowLifecycleEvent = {
          timestamp: HsDate.now(),
          rowIndex,
          rowHid,
          rowType,
          event: 'exitScreen',
          customViewState,
        };
        this.cvRowTraceEvents.push(event);

        // Call original
        return original.apply(row, args);
      };
      wrappedAny = true;
    }

    // For CustomViewRow: wrap inner customView's hibernateView/wakeView
    const customView = (row as { customView?: unknown }).customView;
    if (customView) {
      this.wrapCustomViewLifecycle(customView, rowIndex, rowHid, rowType);
    }

    return wrappedAny;
  }

  /**
   * Wraps a CustomViewRow's inner customView's hibernateView and wakeView methods.
   */
  private wrapCustomViewLifecycle(
    customView: unknown,
    rowIndex: number,
    rowHid: string,
    rowType: string
  ): void {
    const cvObj = customView as Record<string, unknown>;
    const cvHsView = customView as IHosannaView<ViewState>;
    const cvHid = cvHsView._hid ?? '';

    // Wrap hibernateView
    const hibernateKey = `${cvHid}:hibernateView`;
    if (!this.originalCustomViewMethods.has(hibernateKey) && typeof cvObj['hibernateView'] === 'function') {
      const original = cvObj['hibernateView'] as (...args: unknown[]) => unknown;
      this.originalCustomViewMethods.set(hibernateKey, original.bind(customView));

      cvObj['hibernateView'] = (...args: unknown[]) => {
        // Record event BEFORE calling original
        const customViewState = this.captureCustomViewStateFromView(customView);
        customViewState.event = 'hibernate';
        const event: ICVRowLifecycleEvent = {
          timestamp: HsDate.now(),
          rowIndex,
          rowHid,
          rowType,
          event: 'hibernate',
          customViewState,
        };
        this.cvRowTraceEvents.push(event);

        // Call original
        return original.apply(customView, args);
      };
    }

    // Wrap wakeView
    const wakeKey = `${cvHid}:wakeView`;
    if (!this.originalCustomViewMethods.has(wakeKey) && typeof cvObj['wakeView'] === 'function') {
      const original = cvObj['wakeView'] as (...args: unknown[]) => unknown;
      this.originalCustomViewMethods.set(wakeKey, original.bind(customView));

      cvObj['wakeView'] = (...args: unknown[]) => {
        // Call original
        const result = original.apply(customView, args);

        // Record event AFTER calling original (so we can capture state after wake)
        const customViewState = this.captureCustomViewStateFromView(customView);
        customViewState.event = 'wake';
        const event: ICVRowLifecycleEvent = {
          timestamp: HsDate.now(),
          rowIndex,
          rowHid,
          rowType,
          event: 'wake',
          customViewState,
        };
        this.cvRowTraceEvents.push(event);

        return result;
      };
    }
  }

  /**
   * Captures the current state of a CustomViewRow's inner customView.
   */
  private captureCustomViewState(row: unknown): ICVRowCustomViewState | undefined {
    const customView = (row as { customView?: unknown }).customView;
    if (!customView) return undefined;
    return this.captureCustomViewStateFromView(customView);
  }

  /**
   * Captures the state of a custom view directly.
   */
  private captureCustomViewStateFromView(customView: unknown): ICVRowCustomViewState {
    const cv = customView as BaseView<ViewState>;
    const cvWithRenderer = customView as unknown as { renderer?: unknown };
    const phaseInfo = this.getPhaseInfo(cv);
    return {
      viewPhase: phaseInfo.phase,
      viewPhaseName: phaseInfo.name,
      rendererAttached: cvWithRenderer.renderer !== undefined,
    };
  }

  /**
   * Restores all wrapped row methods to their originals.
   */
  private unwrapAllTracedRows(): void {
    // Restore row methods
    const app = this.getAppForRemoteDebug();
    if (app?.rootView && this.tracedCvHid) {
      const cv = this.findCollectionViewByHid(app.rootView as BaseView<ViewState>, this.tracedCvHid);
      if (cv) {
        const cvObj = cv as unknown as { rows?: unknown[] };
        const rows = cvObj.rows ?? [];

        for (const entry of this.originalRowMethods.entries()) {
          const [key, original] = entry;
          const [rowHid, methodName] = key.split(':');

          // Find the row by hid
          for (const row of rows) {
            const rHid = (row as { _hid?: string })._hid ?? getDebuggerHid(row);
            if (rHid === rowHid) {
              const rowObj = row as Record<string, unknown>;
              rowObj[methodName] = original;
              break;
            }
          }
        }

        // Restore custom view methods
        for (const entry of this.originalCustomViewMethods.entries()) {
          const [key, original] = entry;
          const [cvHid, methodName] = key.split(':');

          // Find the row with this custom view
          for (const row of rows) {
            const customView = (row as { customView?: unknown }).customView;
            if (customView) {
              const cvHsView = customView as IHosannaView<ViewState>;
              if ((cvHsView._hid ?? '') === cvHid) {
                const cvObj = customView as Record<string, unknown>;
                cvObj[methodName] = original;
                break;
              }
            }
          }
        }
      }
    }

    this.originalRowMethods.clear();
    this.originalCustomViewMethods.clear();
    this.tracedCvHid = '';
    this.tracedRowIndices = [];
  }

  /**
   * Handles GetCVRowLifecycleTrace command.
   *
   * Returns the collected trace data and optionally clears it.
   */
  private handleGetCVRowLifecycleTrace(command: IRemoteDebugCommand): void {
    try {
      let payload: { clear?: boolean } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { clear?: boolean };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { clear?: boolean };
      }

      const clear = payload?.clear ?? false;

      const trace: ICVRowLifecycleTrace = {
        enabled: this.cvRowTraceEnabled,
        cvHid: this.tracedCvHid,
        watchedRowIndices: this.tracedRowIndices,
        startTime: this.cvRowTraceStart,
        endTime: this.cvRowTraceEnabled ? undefined : HsDate.now(),
        events: this.cvRowTraceEvents,
      };

      if (clear) {
        this.cvRowTraceEvents = [];
      }

      this.sendDebugResponse(RemoteDebugCommand.GetCVRowLifecycleTrace, trace);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Render Frequency Tracing (for render_frequency MCP tool)
  // ─────────────────────────────────────────────────────────────────────────────
  //
  // ARCHITECTURE: Tracks two layers of the Hosanna stack
  //
  // 1. RENDERER LEVEL (SG Nodes like WebSGPoster, WebSGLabel):
  //    - Wraps render() method to count calls per node
  //    - Intercepts @sgField setters to detect which field triggered the render
  //    - Detects state cycling (e.g., loadStatus: ready→loading→ready)
  //
  // 2. VIEW LEVEL (BaseView):
  //    - Wraps setState() to count state changes
  //    - Wraps getViews() to count rebuilds (future work)
  //
  // Key debugging insights:
  // - High-frequency render() from animation (60/sec) that triggers image reloads
  // - @sgField setters that cause render() side effects
  // - State cycling patterns that cause visual flicker
  //
  // Design decisions:
  // - We wrap at the SG node level (renderer), not CSS/DOM, so it works on Roku too
  // - State cycling detection uses a sliding window (250ms default) to detect A→B→A patterns
  // - Hotspot threshold defaults to 10/sec (anything above is likely a problem)
  // ─────────────────────────────────────────────────────────────────────────────

  /** Whether render frequency tracing is enabled */
  private renderFreqEnabled = false;
  /** When tracing started */
  private renderFreqStart = 0;
  /** When tracing ended (for duration calculation after disable) */
  private renderFreqEnd = 0;
  /** Hotspot threshold in calls/sec */
  private renderFreqHotspotThreshold = 10;
  /** Recorded renderer-level events */
  private rendererEvents: IRendererCallEvent[] = [];
  /** Recorded view-level events */
  private viewStateEvents: IViewStateEvent[] = [];
  /** List of renderer _hids being traced */
  private tracedRendererHids: string[] = [];
  /** List of view _hids being traced */
  private tracedFreqViewHids: string[] = [];
  /** Original render methods for wrapped renderers */
  private originalRenderMethods = new Map<string, () => void>();
  /**
   * Original field setter functions for wrapped renderers.
   * Key: `${nodeHid}:${fieldName}`
   * Value: original setter function
   */
  private originalFieldSetters = new Map<string, (value: unknown) => void>();
  /**
   * Recent field values for cycle detection.
   * Key: `${targetHid}:${fieldName}`
   * Value: { values: [], timestamps: [] }
   */
  private recentFieldValues = new Map<string, { values: unknown[]; timestamps: number[] }>();
  /** Cycle detection window in ms */
  private static readonly CYCLE_WINDOW_MS = 250;
  /** Pending trigger field (set by field setter, consumed by render wrapper) */
  private pendingTriggerField?: string;

  /**
   * Handles SetRenderFrequencyTracing command.
   *
   * When enabled:
   * - Wraps render() on specified renderers or renderers of specified types
   * - Wraps @sgField setters to detect trigger fields
   * - Records events for analysis
   *
   * When disabled:
   * - Restores original methods
   * - Clears recorded events
   */
  private handleSetRenderFrequencyTracing(
    command: IRemoteDebugCommand,
    responseCommand: RemoteDebugCommand.SetRenderFrequencyTracing | RemoteDebugCommand.SetPerfTracing = RemoteDebugCommand.SetRenderFrequencyTracing
  ): void {
    try {
      let payload:
        | {
            enabled?: boolean;
            watch_hids?: string[];
            watch_renderer_types?: string[];
            hotspot_threshold?: number;
          }
        | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as typeof payload;
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as typeof payload;
      }

      const enabled = payload?.enabled ?? false;
      const watchHids = payload?.watch_hids ?? [];
      const watchRendererTypes = payload?.watch_renderer_types ?? ['WebSGPoster'];
      const hotspotThreshold = payload?.hotspot_threshold ?? 10;

      if (enabled) {
        // Stop any existing tracing
        this.unwrapAllRenderFreqTracedNodes();

        const app = this.getAppForRemoteDebug();
        if (!app?.rootView) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
          return;
        }

        this.renderFreqEnabled = true;
        this.renderFreqStart = HsDate.now();
        this.renderFreqEnd = 0;
        this.renderFreqHotspotThreshold = hotspotThreshold;
        this.rendererEvents = [];
        this.viewStateEvents = [];
        this.tracedRendererHids = [];
        this.tracedFreqViewHids = [];
        this.recentFieldValues.clear();

        // If watch_hids provided, find those views and wrap their renderers
        if (watchHids.length > 0) {
          for (const hid of watchHids) {
            const view = this.findViewByHid(app.rootView as BaseView<ViewState>, hid);
            if (view) {
              this.tracedFreqViewHids.push(hid);
              this.wrapViewForRenderFreq(view, hid);
            }
          }
        }

        // Also auto-wrap renderers of specified types
        if (watchRendererTypes.length > 0) {
          this.wrapRenderersByType(app.rootView as BaseView<ViewState>, watchRendererTypes);
        }

        this.sendDebugResponse(responseCommand, {
          success: true,
          enabled: true,
          watchedRendererHids: this.tracedRendererHids,
          watchedViewHids: this.tracedFreqViewHids,
          hotspotThreshold,
        });
      } else {
        // Stop tracing — record end time before clearing, then clean up
        this.renderFreqEnd = HsDate.now();
        this.unwrapAllRenderFreqTracedNodes();
        this.renderFreqEnabled = false;

        this.sendDebugResponse(responseCommand, {
          success: true,
          enabled: false,
          watchedRendererHids: [],
          watchedViewHids: [],
          hotspotThreshold: this.renderFreqHotspotThreshold,
        });
      }
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  /**
   * Wraps a view's renderer for render frequency tracking.
   */
  private wrapViewForRenderFreq(view: BaseView<ViewState>, viewHid: string): void {
    // Access the renderer via duck typing
    const viewWithRenderer = view as unknown as { renderer?: unknown };
    const renderer = viewWithRenderer.renderer;
    if (!renderer) return;

    this.wrapRendererNode(renderer, viewHid);
  }

  /**
   * Recursively finds and wraps all renderers of specified types.
   */
  private wrapRenderersByType(root: BaseView<ViewState>, types: string[]): void {
    const hsView = root as IHosannaView<ViewState>;
    const viewHid = hsView._hid ?? '';

    // Check this view's renderer
    const viewWithRenderer = root as unknown as { renderer?: unknown };
    const renderer = viewWithRenderer.renderer;
    if (renderer) {
      const rendererType = this.getRendererType(renderer);
      if (types.includes(rendererType)) {
        this.wrapRendererNode(renderer, viewHid);
      }
    }

    // Recurse to children
    const children = (hsView.children ?? []) as Array<BaseView<ViewState>>;
    for (const child of children) {
      this.wrapRenderersByType(child, types);
    }
  }

  /**
   * Gets the renderer type name (e.g., 'WebSGPoster').
   */
  private getRendererType(renderer: unknown): string {
    const ctorName = (renderer as { constructor?: { name?: string } }).constructor?.name;
    return ctorName ?? 'unknown';
  }

  /**
   * Wraps a single renderer node for render frequency tracking.
   */
  private wrapRendererNode(renderer: unknown, boundViewHid: string): void {
    const node = renderer as Record<string, unknown>;
    const nodeHid = (renderer as { _hid?: string })._hid ?? '';

    // Don't double-wrap
    if (this.originalRenderMethods.has(nodeHid)) return;

    const nodeType = this.getRendererType(renderer);

    // Wrap render() method
    if (typeof node.render === 'function') {
      const originalRender = node.render.bind(renderer) as () => void;
      this.originalRenderMethods.set(nodeHid, originalRender);

      node.render = () => {
        // Record the event
        const event: IRendererCallEvent = {
          timestamp: HsDate.now(),
          nodeHid,
          nodeType,
          triggerField: this.pendingTriggerField,
          boundViewHid,
        };
        this.rendererEvents.push(event);
        this.pendingTriggerField = undefined;

        // Call original
        originalRender();
      };

      this.tracedRendererHids.push(nodeHid);
    }

    // Wrap common @sgField setters to detect trigger fields
    // These are the fields that typically cause unnecessary re-renders
    const fieldsToWatch = ['rotation', 'scale', 'opacity', 'translation', 'uri', 'loadStatus', 'text'];
    for (const field of fieldsToWatch) {
      this.wrapFieldSetter(renderer, field, nodeHid);
    }
  }

  /**
   * Wraps a single field setter on a renderer to detect trigger fields.
   */
  private wrapFieldSetter(renderer: unknown, field: string, nodeHid: string): void {
    const key = `${nodeHid}:${field}`;
    if (this.originalFieldSetters.has(key)) return;

    // Try to get the property descriptor from the instance or prototype chain
    // hs:disable-next-line HS-1051
    let descriptor: PropertyDescriptor | undefined;
    let target: unknown = renderer;
    while (target && !descriptor) {
      // hs:disable-next-line HS-1051
      descriptor = Object.getOwnPropertyDescriptor(target, field);
      // hs:disable-next-line HS-1051
      target = Object.getPrototypeOf(target);
    }

    if (!descriptor?.set) return;

    const originalSet = descriptor.set.bind(renderer);
    const originalGet = descriptor.get?.bind(renderer);
    this.originalFieldSetters.set(key, originalSet);

    // Create wrapped setter
    const wrappedSet = (value: unknown): void => {
      // Mark this field as the trigger for the next render() call
      this.pendingTriggerField = field;

      // Track value for cycle detection
      this.trackValueForCycleDetection(nodeHid, field, value, 'renderer');

      // Call original setter
      // hs:disable-next-line HS-1115
      originalSet(value);
    };

    // Apply wrapped property
    Object.defineProperty(renderer, field, {
      configurable: true,
      enumerable: true,
      // HS-1135 false positive: descriptor accessors are invoked via .call
      // by the defineProperty shim; arrows required for lexical this
      // hs:disable-next-line HS-1135
      get: originalGet ?? (() => undefined),
      // eslint-disable-next-line -- hs:disable-next-line HS-1135
      set: wrappedSet,
    });
  }

  /**
   * Tracks a value for state cycling detection.
   * Detects patterns like A→B→A within a short window.
   */
  private trackValueForCycleDetection(
    targetHid: string,
    field: string,
    value: unknown,
    targetType: 'renderer' | 'view'
  ): void {
    const key = `${targetHid}:${field}`;
    const now = HsDate.now();

    let tracking = this.recentFieldValues.get(key);
    if (!tracking) {
      tracking = { values: [], timestamps: [] };
      this.recentFieldValues.set(key, tracking);
    }

    // Add new value
    tracking.values.push(value);
    tracking.timestamps.push(now);

    // Trim old values outside the window
    const windowStart = now - MCPRemoteDebugClient.CYCLE_WINDOW_MS;
    while (tracking.timestamps.length > 0 && tracking.timestamps[0] < windowStart) {
      tracking.timestamps.shift();
      tracking.values.shift();
    }

    // Keep at most 100 values to prevent memory issues
    while (tracking.values.length > 100) {
      tracking.timestamps.shift();
      tracking.values.shift();
    }
  }

  /**
   * Unwraps all render frequency traced nodes.
   */
  private unwrapAllRenderFreqTracedNodes(): void {
    const app = this.getAppForRemoteDebug();
    const rootView = app?.rootView as BaseView<ViewState> | undefined;

    // Restore render methods
    for (const [nodeHid, originalRender] of this.originalRenderMethods) {
      const renderer = rootView ? this.findRendererByHid(rootView, nodeHid) : undefined;
      if (renderer) {
        const node = renderer as Record<string, unknown>;
        node.render = originalRender;
      }
    }

    // Restore field setters — re-define property with stored original setter
    for (const [key, originalSetter] of this.originalFieldSetters) {
      const [nodeHid, field] = key.split(':');
      const renderer = rootView ? this.findRendererByHid(rootView, nodeHid) : undefined;
      if (renderer && field) {
        // hs:disable-next-line HS-1051
        const desc = Object.getOwnPropertyDescriptor(renderer, field);
        if (desc) {
          Object.defineProperty(renderer, field, { ...desc, set: originalSetter });
        }
      }
    }

    // Clear state
    this.originalRenderMethods.clear();
    this.originalFieldSetters.clear();
    this.recentFieldValues.clear();
    this.tracedRendererHids = [];
    this.tracedFreqViewHids = [];
    this.pendingTriggerField = undefined;
  }

  /**
   * Finds a renderer by its _hid in the view hierarchy.
   */
  private findRendererByHid(root: BaseView<ViewState>, targetHid: string): unknown | undefined {
    const viewWithRenderer = root as unknown as { renderer?: { _hid?: string } };
    if (viewWithRenderer.renderer?._hid === targetHid) {
      return viewWithRenderer.renderer;
    }

    const hsView = root as IHosannaView<ViewState>;
    const children = (hsView.children ?? []) as Array<BaseView<ViewState>>;
    for (const child of children) {
      const found = this.findRendererByHid(child, targetHid);
      if (found) return found;
    }
    return undefined;
  }

  /**
   * Handles GetRenderFrequencyTrace command.
   *
   * Analyzes collected events and returns:
   * - Per-renderer stats (render count, renders/sec, trigger fields)
   * - Per-view stats (setState count, getViews count)
   * - Detected hotspots
   * - Detected state cycles
   */
  private handleGetRenderFrequencyTrace(
    command: IRemoteDebugCommand,
    responseCommand: RemoteDebugCommand.GetRenderFrequencyTrace | RemoteDebugCommand.GetPerfReport = RemoteDebugCommand.GetRenderFrequencyTrace
  ): void {
    try {
      let payload: { clear?: boolean } | undefined;
      if (typeof command.message === 'string') {
        try {
          payload = JSON.parse(command.message) as { clear?: boolean };
        } catch {
          payload = {};
        }
      } else if (typeof command.message === 'object') {
        payload = command.message as { clear?: boolean };
      }

      const clear = payload?.clear ?? false;
      const now = HsDate.now();
      const endTime = this.renderFreqEnabled ? now : (this.renderFreqEnd || now);
      const durationMs = this.renderFreqStart > 0 ? endTime - this.renderFreqStart : 0;
      const durationSec = durationMs / 1000 || 1; // Avoid division by zero

      // Analyze renderer events
      const rendererStats = this.analyzeRendererEvents(durationSec);
      const rendererHotspots = rendererStats.filter((s) => s.isHotspot);

      // View-level tracing (setState/getViews) is not yet instrumented.
      // viewStateEvents is always empty — omit from trace to avoid confusion.
      const viewStats = this.analyzeViewEvents(durationSec);
      const viewHotspots = viewStats.filter((s) => s.isHotspot);

      // Detect state cycles
      const stateCycles = this.detectStateCycles(durationMs);

      const trace: IRenderFrequencyTrace = {
        enabled: this.renderFreqEnabled,
        durationMs,
        startTime: this.renderFreqStart,
        endTime: this.renderFreqEnabled ? undefined : now,
        hotspotThreshold: this.renderFreqHotspotThreshold,
        rendererStats,
        rendererHotspots,
        rendererEventCount: this.rendererEvents.length,
        viewStats,
        viewHotspots,
        viewEventCount: this.viewStateEvents.length,
        stateCycles,
      };

      if (clear) {
        this.rendererEvents = [];
        this.viewStateEvents = [];
        this.recentFieldValues.clear();
      }

      this.sendDebugResponse(responseCommand, trace);
    } catch (e) {
      this.sendDebugResponse(RemoteDebugCommand.SetError, { error: String(e) });
    }
  }

  private handleResetPerfData(): void {
    this.rendererEvents = [];
    this.viewStateEvents = [];
    this.recentFieldValues.clear();
    this.sendDebugResponse(RemoteDebugCommand.ResetPerfData, { success: true });
  }

  /**
   * Analyzes renderer events and produces per-renderer stats.
   */
  private analyzeRendererEvents(durationSec: number): IRendererStats[] {
    // Group events by nodeHid
    const eventsByNode = new Map<string, IRendererCallEvent[]>();
    for (const event of this.rendererEvents) {
      const events = eventsByNode.get(event.nodeHid) ?? [];
      events.push(event);
      eventsByNode.set(event.nodeHid, events);
    }

    const stats: IRendererStats[] = [];
    for (const [nodeHid, events] of eventsByNode) {
      const firstEvent = events[0];
      const renderCount = events.length;
      const rendersPerSecond = renderCount / durationSec;
      const isHotspot = rendersPerSecond > this.renderFreqHotspotThreshold;

      // Count trigger fields
      const triggerFields: Record<string, number> = {};
      for (const event of events) {
        if (event.triggerField) {
          triggerFields[event.triggerField] = (triggerFields[event.triggerField] ?? 0) + 1;
        }
      }

      // Generate diagnosis
      let diagnosis: string | undefined;
      if (isHotspot) {
        const topTrigger = Object.entries(triggerFields).sort((a, b) => b[1] - a[1])[0];
        if (topTrigger) {
          const [field, count] = topTrigger;
          const pct = Math.round((count / renderCount) * 100);
          diagnosis = `@sgField '${field}' triggers ${pct}% of render() calls (${count}/${renderCount})`;
          if (field === 'rotation' || field === 'scale' || field === 'translation') {
            diagnosis += '. Animation causing re-render - consider caching loaded state.';
          }
        } else {
          diagnosis = `High-frequency render() with no detected trigger field`;
        }
      }

      stats.push({
        nodeHid,
        nodeType: firstEvent.nodeType,
        boundViewHid: firstEvent.boundViewHid,
        renderCount,
        rendersPerSecond: Math.round(rendersPerSecond * 10) / 10,
        triggerFields,
        isHotspot,
        diagnosis,
      });
    }

    // Sort by rendersPerSecond descending
    stats.sort((a, b) => b.rendersPerSecond - a.rendersPerSecond);
    return stats;
  }

  /**
   * Analyzes view events and produces per-view stats.
   */
  private analyzeViewEvents(durationSec: number): IViewStats[] {
    // Group events by viewHid
    const eventsByView = new Map<string, IViewStateEvent[]>();
    for (const event of this.viewStateEvents) {
      const events = eventsByView.get(event.viewHid) ?? [];
      events.push(event);
      eventsByView.set(event.viewHid, events);
    }

    const stats: IViewStats[] = [];
    for (const [viewHid, events] of eventsByView) {
      const firstEvent = events[0];
      const setStateEvents = events.filter((e) => e.eventType === 'setState');
      const getViewsEvents = events.filter((e) => e.eventType === 'getViews');

      const setStateCount = setStateEvents.length;
      const getViewsCount = getViewsEvents.length;
      const setStatePerSecond = setStateCount / durationSec;
      const getViewsPerSecond = getViewsCount / durationSec;

      const isHotspot =
        setStatePerSecond > this.renderFreqHotspotThreshold || getViewsPerSecond > this.renderFreqHotspotThreshold;

      let diagnosis: string | undefined;
      if (isHotspot) {
        if (setStatePerSecond > this.renderFreqHotspotThreshold) {
          diagnosis = `setState() called ${Math.round(setStatePerSecond)} times/sec - check _tick() or animation handlers`;
        } else if (getViewsPerSecond > this.renderFreqHotspotThreshold) {
          diagnosis = `getViews() rebuilt ${Math.round(getViewsPerSecond)} times/sec - excessive re-renders`;
        }
      }

      stats.push({
        viewHid,
        viewType: firstEvent.viewType,
        setStateCount,
        setStatePerSecond: Math.round(setStatePerSecond * 10) / 10,
        getViewsCount,
        getViewsPerSecond: Math.round(getViewsPerSecond * 10) / 10,
        isHotspot,
        diagnosis,
      });
    }

    // Sort by total events descending
    stats.sort((a, b) => b.setStateCount + b.getViewsCount - (a.setStateCount + a.getViewsCount));
    return stats;
  }

  /**
   * Detects state cycling patterns from tracked field values.
   * A cycle is when value goes A→B→A (or more) within the window.
   */
  private detectStateCycles(durationMs: number): IStateCycleEvent[] {
    const cycles: IStateCycleEvent[] = [];

    for (const [key, tracking] of this.recentFieldValues) {
      // Need at least 3 values for A→B→A
      if (tracking.values.length < 3) continue;

      const [targetHid, field] = key.split(':');
      if (!targetHid || !field) continue;

      // Look for value cycles: count how many times we see A→B→A pattern
      let cycleCount = 0;
      for (let i = 2; i < tracking.values.length; i++) {
        const v0 = tracking.values[i - 2];
        const v1 = tracking.values[i - 1];
        const v2 = tracking.values[i];

        // A→B→A pattern: v0 === v2 && v0 !== v1
        if (!this.traceValuesDiffer(v0, v2) && this.traceValuesDiffer(v0, v1)) {
          cycleCount++;
        }
      }

      if (cycleCount >= 2) {
        // Significant cycling detected
        const frequencyHz = durationMs > 0 ? (cycleCount * 1000) / durationMs : 0;

        // Get unique values in the sequence
        const uniqueValues: unknown[] = [];
        for (const v of tracking.values) {
          const exists = uniqueValues.some((u) => !this.traceValuesDiffer(u, v));
          if (!exists) uniqueValues.push(v);
        }

        cycles.push({
          targetHid,
          targetType: 'renderer', // We're only tracking renderer fields currently
          field,
          valueSequence: uniqueValues.slice(0, 5), // Cap at 5 unique values for readability
          frequencyHz: Math.round(frequencyHz * 10) / 10,
          cycleCount,
        });
      }
    }

    // Sort by frequency descending
    cycles.sort((a, b) => b.frequencyHz - a.frequencyHz);
    return cycles;
  }
}
