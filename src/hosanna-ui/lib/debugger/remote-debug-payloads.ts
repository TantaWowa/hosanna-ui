/**
 * Remote debug WebSocket payload interfaces.
 * Mirrors extension's websocketPayloads.ts - keep in sync for message conformity.
 */
import {
  RemoteDebugCommand,
  IRenderTrace,
  IViewLifecycleInfo,
  IDataBindingValidation,
  IHandlerTrace,
  TracedHandlerName,
  ICVRowLifecycleTrace,
  IRenderFrequencyTrace,
} from './remote-debug-types';
import type { JsonData } from '../../async/AsyncApi';
import type {
  DebugFileSystemEntryResult,
  DebugFileSystemMutationResult,
  DebugFileSystemPreviewResult,
  DebugFileSystemTreeResult,
} from './DebugFileSystemUtil';

// =============================================================================
// Request payload interfaces (extension sends, client receives)
// SG/HS data rule: always _hid and id for any SG or HS data
// =============================================================================

export interface ISelectItemPayload {
  _hid: string;
  id: string;
  type: 'HS' | 'SG' | 'CV';
  fragmentId?: string;
  highlightCell?: boolean;
}

export interface IHighlightElementByHidPayload {
  /** Clear highlight when id is null */
  _hid?: string;
  id?: string | null;
  type?: 'HS' | 'SG' | 'CV';
  fragmentId?: string;
  /** CollectionView dynamic cell Hosanna _hid (pairs with fragmentId frag_<cellHid> for extension CV tree) */
  cvTreeHid?: string;
  highlightCell?: boolean;
  /** When true, extension should scroll the tree panel to this node (screen emulator click) */
  scrollToNode?: boolean;
  /** Panel to switch to before scrolling (SG | HS | CV) */
  activeTab?: 'HS' | 'SG' | 'CV';
}

export interface IGetHsViewByHidPayload {
  _hid?: string;
  id?: string;
  path: string;
  isFullObject?: boolean;
  fragmentId?: string;
}

export interface IGetSGViewByIdPayload {
  id: string;
  _hid?: string;
  path: string;
  isFullObject?: boolean;
}

export interface IFindSGNodePayload {
  _hid: string;
  path: string;
  isFullObject?: boolean;
}

export interface ISetFocusedViewPayload {
  _hid: string;
  id: string;
}

export interface IGetFocusedViewPayload {
  /** Keep the interactive debugger's existing highlight behavior unless explicitly disabled. */
  highlight?: boolean;
}

export interface ISetHibernatePayload {
  _hid: string;
  id: string;
}

export interface ISetWakeUpPayload {
  _hid: string;
  id: string;
}

export interface IGetCollectionViewDetailsPayload {
  _hid: string;
  path: string;
  isFullObject?: boolean;
  fragmentId?: string;
}

export interface ISetHSFieldsPayload {
  _hid: string;
  path: string;
  field: string;
  value: unknown;
  /** When set, used to resolve the view inside a CollectionView fragment (e.g. cell child). */
  fragmentId?: string;
}

export interface ISetSGFieldsPayload {
  id: string;
  _hid?: string;
  path: string;
  field: string;
  value: unknown;
}

export interface ISetHighlightingEnabledPayload {
  enabled: boolean;
}

export interface ISetDebuggerHiddenSubtreesPayload {
  hiddenRootHids: string[];
}

export interface IGetIoCDetailsPayload {
  id: string;
  path: string;
}

export interface ISetSceneOverflowPayload {
  value: boolean;
}

export interface IUpdateRegistryPayload {
  key: string;
  value: unknown;
}

export interface IRemoveRegistryPayload {
  key: string;
}

export interface IAddRegistryItemPayload {
  key: string;
  value: unknown;
}

export interface IGetCollectionViewDetailsByIndexPayload {
  index: number;
  rowIndex?: number;
  path: string;
  type: 'row' | 'cell' | 'collectionView';
  _hid?: string;
}

/**
 * Payload for GetHsViews command with targeted retrieval options.
 * All fields optional - empty payload returns full tree (backwards compatible).
 */
export interface IGetHsViewsPayload {
  /** Start from view with this _hid instead of app root */
  rootHid?: string;
  /** Start from view with this id instead of app root */
  rootId?: string;
  /** Max recursion depth (default: unlimited) */
  maxDepth?: number;
  /** Max children per node (default: unlimited) */
  maxChildren?: number;
  /** Don't expand CollectionView rows/cells (default: false) */
  skipCVExpansion?: boolean;
}

export interface ISetCollectionViewFieldsByIndexPayload {
  index: number;
  rowIndex?: number;
  path: string;
  field: string;
  value: unknown;
  type: 'row' | 'cell' | 'collectionView';
  _hid?: string;
}

export interface IHighlightItemPayload {
  x: number;
  y: number;
}

export interface IHighlightItemSelectPayload {
  x: number;
  y: number;
  isParent: boolean;
}

export interface IGetFragmentChildMappedPropertiesPayload {
  _hid: string;
}

export interface ISetIoCFieldsPayload {
  id: string;
  path: string;
  field: string;
  value: unknown;
}

export interface IPostToDevicePayload {
  type: string;
  deviceIp: string;
  query: string;
  params?: Record<string, string | number | boolean | null | undefined>;
  method?: string;
  body?: string;
  timeoutMs?: number;
}

export interface ISendEventPayload {
  type: string;
  data: Record<string, unknown>;
}

/** hosannaCommand data (when SendEvent data.mediaType === 'hosannaCommand'). full and root_id are optional. */
export interface IHosannaCommandData {
  mediaType: 'hosannaCommand';
  contentId: string;
  /** When true, print commands include full node state/fields. */
  full?: boolean;
  /** _hid of the element to use as root for printHSTree/printSGTree/printFullTree. */
  root_id?: string;
}

/** SimulateKeyEvent: type is 'coordinates' | 'id', data is {x,y} or _hid */
export interface ISimulateKeyEventPayload {
  type: 'coordinates' | 'id';
  data: { x: number; y: number } | string;
}

/** SendKeyEvent: Roku ECP-style key injection into HS_RokuGlobalInputManager.onKeyEvent */
export interface ISendKeyEventPayload {
  key: string;
  pressed: boolean;
}

export type RemoteTouchPhase = 'start' | 'move' | 'end' | 'cancel';

/** One event in a debugger-driven touch gesture, timed relative to the start of the sequence. */
export interface IRemoteTouchSequenceEvent {
  phase: RemoteTouchPhase;
  x: number;
  y: number;
  atMs: number;
}

/**
 * Replays one pointer gesture in canonical Hosanna scene coordinates.
 * Sending the complete timeline at once keeps gesture velocity and long-press
 * timing stable when the debugger connection has variable latency.
 */
export interface ISendTouchSequencePayload {
  coordinateSpace?: 'scene';
  pointerId?: number;
  pointerType?: string;
  events: IRemoteTouchSequenceEvent[];
}

// =============================================================================
// App Structure Types (for GetAppStructure command)
// =============================================================================

/** A button in a springboard section */
export interface IAppStructureButton {
  index: number;
  label: string;
  viewClass?: string;
}

/** A section in a springboard app */
export interface IAppStructureSection {
  index: number;
  title: string;
  buttons: IAppStructureButton[];
}

/** A tab in a TabController app */
export interface IAppStructureTab {
  id: string;
  label?: string;
  isSelected: boolean;
  navStackDepth: number;
  currentScreenId?: string;
}

/** Info about the currently pushed screen (when rootNavStackDepth > 1) */
export interface ICurrentScreenInfo {
  /** View type/class name of the current screen */
  type: string;
  /** View id of the current screen */
  id?: string;
  /** _hid of the current screen */
  _hid?: string;
  /** Nav stack depth (1 = root, 2+ = pushed) */
  navStackDepth: number;
  /** Brief description of the screen content (e.g., "TabSelector with 2 tabs") */
  description?: string;
  /** If the screen contains tabs, list them */
  tabs?: Array<{ id: string; label?: string; isFocused: boolean }>;
  /** If the screen contains a CollectionView, basic info */
  hasCollectionView?: boolean;
  /** Focusable children summary */
  focusableChildren?: Array<{ id: string; type: string; text?: string; isFocused: boolean }>;
}

/** Response payload for GetAppStructure command */
export interface IGetAppStructureResponse {
  appType: 'springboard' | 'tabController' | 'navController' | 'custom';
  /**
   * When on a pushed screen (rootNavStackDepth > 1), this field describes the CURRENT screen.
   * The springboard/tabs fields still describe the underlying app structure for reference.
   */
  currentScreen?: ICurrentScreenInfo;
  /** For springboard apps */
  springboard?: {
    sections: IAppStructureSection[];
    selectedSectionIndex?: number;
    selectedButtonIndex?: number;
    /**
     * Primary grid column count (section strip). Same as `gridNavigation.primaryGridColumns` when present.
     * @deprecated Prefer `gridNavigation` for new tooling.
     */
    sectionMenuColumns?: number;
    /**
     * Secondary grid column count (e.g. rig tiles). Same as `gridNavigation.secondaryGridColumns` when present.
     * @deprecated Prefer `gridNavigation` for new tooling.
     */
    rigGridColumns?: number;
    /** Right presses before the secondary grid receives focus (layout-dependent). */
    rigEntryRightCount?: number;
    /**
     * Resolved from runtime GridGroup introspection, optional screen override, or heuristic fallback.
     */
    gridNavigation?: {
      source: 'introspected' | 'override' | 'heuristic';
      primaryGridColumns: number;
      secondaryGridColumns: number;
      secondaryEntryRightCount: number;
    };
  };
  /** For TabController apps */
  tabs?: IAppStructureTab[];
  /** Current focus context */
  currentFocus: {
    sectionIndex?: number;
    buttonIndex?: number;
    /** Where focus is relative to the springboard layout (derived from focused view label vs section/button titles). */
    focusZone?: 'sectionMenu' | 'rigButtons' | 'other';
    tabId?: string;
    screenId?: string;
    viewId?: string;
    viewHid?: string;
  };
}

// =============================================================================
// Request payload map - maps each command to its request payload (or void)
// =============================================================================

export type RemoteDebugRequestPayloadMap = {
  [RemoteDebugCommand.Connect]: void;
  [RemoteDebugCommand.Initial]: void;
  [RemoteDebugCommand.SendLogs]: void;
  [RemoteDebugCommand.GetHsViews]: IGetHsViewsPayload | void;
  [RemoteDebugCommand.GetHsViewByHid]: IGetHsViewByHidPayload;
  [RemoteDebugCommand.GetSGViews]: void;
  [RemoteDebugCommand.GetSGViewById]: IGetSGViewByIdPayload;
  [RemoteDebugCommand.FindSGNodeForHosannaView]: IFindSGNodePayload;
  [RemoteDebugCommand.GetCollectionView]: void;
  [RemoteDebugCommand.GetCollectionViewDetailsByIndex]: IGetCollectionViewDetailsByIndexPayload;
  [RemoteDebugCommand.GetCollectionViewDetails]: IGetCollectionViewDetailsPayload;
  [RemoteDebugCommand.SetCollectionViewFields]: ISetHSFieldsPayload;
  [RemoteDebugCommand.SetCollectionViewFieldsByIndex]: ISetCollectionViewFieldsByIndexPayload;
  [RemoteDebugCommand.RefreshCollectionView]: void;
  [RemoteDebugCommand.GetIOC]: void;
  [RemoteDebugCommand.GetInstancePool]: void;
  [RemoteDebugCommand.GetDeviceInfo]: void;
  [RemoteDebugCommand.GetIoCDetails]: IGetIoCDetailsPayload;
  [RemoteDebugCommand.SetIoCFields]: ISetIoCFieldsPayload;
  [RemoteDebugCommand.SetSGFields]: ISetSGFieldsPayload;
  [RemoteDebugCommand.SetHSFields]: ISetHSFieldsPayload;
  [RemoteDebugCommand.RokuConnected]: void;
  [RemoteDebugCommand.SelectItem]: ISelectItemPayload;
  [RemoteDebugCommand.HighlightItem]: IHighlightItemPayload;
  [RemoteDebugCommand.SetError]: void;
  [RemoteDebugCommand.HighlightItemSelect]: IHighlightItemSelectPayload;
  [RemoteDebugCommand.HighlightElementByHid]: IHighlightElementByHidPayload;
  [RemoteDebugCommand.SetHighlightingEnabled]: ISetHighlightingEnabledPayload;
  [RemoteDebugCommand.SetDebuggerHiddenSubtrees]: ISetDebuggerHiddenSubtreesPayload;
  [RemoteDebugCommand.StartHighlighting]: void;
  [RemoteDebugCommand.StopHighlighting]: void;
  [RemoteDebugCommand.SendEvent]: ISendEventPayload;
  [RemoteDebugCommand.GetRegistry]: void;
  [RemoteDebugCommand.RemoveRegistry]: IRemoveRegistryPayload;
  [RemoteDebugCommand.UpdateRegistry]: IUpdateRegistryPayload;
  [RemoteDebugCommand.ClearRegistry]: void;
  [RemoteDebugCommand.AddRegistryItem]: IAddRegistryItemPayload;
  [RemoteDebugCommand.GetTextToSpeech]: void;
  [RemoteDebugCommand.ToggleTextToSpeech]: void;
  [RemoteDebugCommand.PauseTextToSpeech]: void;
  [RemoteDebugCommand.ResumeTextToSpeech]: void;
  [RemoteDebugCommand.ClearTextToSpeechQueue]: void;
  [RemoteDebugCommand.SetSceneOverflow]: ISetSceneOverflowPayload;
  [RemoteDebugCommand.GetFragment]: void;
  [RemoteDebugCommand.GetFragmentChildMappedProperties]: IGetFragmentChildMappedPropertiesPayload;
  [RemoteDebugCommand.GetDebugContext]: void;
  [RemoteDebugCommand.GetTestStatus]: void;
  [RemoteDebugCommand.GetFocusedView]: IGetFocusedViewPayload | void;
  [RemoteDebugCommand.SetFocusedView]: ISetFocusedViewPayload;
  [RemoteDebugCommand.SetHibernate]: ISetHibernatePayload;
  [RemoteDebugCommand.SetWakeUp]: ISetWakeUpPayload;
  [RemoteDebugCommand.SimulateKeyEvent]: ISimulateKeyEventPayload;
  [RemoteDebugCommand.SendKeyEvent]: ISendKeyEventPayload;
  [RemoteDebugCommand.SendTouchSequence]: ISendTouchSequencePayload;
  [RemoteDebugCommand.SetKeyEventNotifications]: { enabled: boolean; recorder?: 'cv' | 'screen' };
  [RemoteDebugCommand.HideSelectedElementHighlight]: void;
  [RemoteDebugCommand.PostToDevice]: IPostToDevicePayload;
  [RemoteDebugCommand.GetAppStructure]: void;
  [RemoteDebugCommand.GetFocusGraph]: void;
  [RemoteDebugCommand.CaptureScreenshot]: void;
  [RemoteDebugCommand.ReloadPage]: { url?: string } | void;
  [RemoteDebugCommand.SetFocusTracing]: { enabled?: boolean; recordCandidates?: boolean };
  [RemoteDebugCommand.GetFocusResolutionTrace]: void;
  // Phase 2 new tools
  [RemoteDebugCommand.SetRenderTracing]: { enabled?: boolean; watch_hids?: string[] };
  [RemoteDebugCommand.GetRenderTrace]: void;
  [RemoteDebugCommand.SetLifecycleTracing]: { enabled?: boolean; watch_hids?: string[] };
  [RemoteDebugCommand.GetViewLifecycle]: { _hid?: string; include_children?: boolean };
  [RemoteDebugCommand.ValidateDataBindings]: { cv_hid?: string; row_index?: number; cell_index?: number };
  // Handler Tracing
  [RemoteDebugCommand.SetHandlerTracing]: {
    enabled?: boolean;
    watch_hids?: string[];
    handlers?: TracedHandlerName[];
    track_property_changes?: boolean;
    track_getSubView?: boolean;
  };
  [RemoteDebugCommand.GetHandlerTrace]: { clear?: boolean };

  // Styles
  [RemoteDebugCommand.GetStyles]: void;
  [RemoteDebugCommand.GetGameDebugState]: void;
  // File system
  [RemoteDebugCommand.GetFileSystemTree]: { root?: string; maxDepth?: number } | void;
  [RemoteDebugCommand.GetFileSystemEntry]: { path: string };
  [RemoteDebugCommand.ReadFileSystemFile]: { path: string; maxBytes?: number };
  [RemoteDebugCommand.RenameFileSystemEntry]: { fromPath: string; toPath: string };
  [RemoteDebugCommand.DeleteFileSystemEntry]: { path: string; recursive?: boolean };
  // Lightweight CV Data Fetching
  [RemoteDebugCommand.GetRowsSlice]: {
    cv_hid?: string;
    row_indices?: number[];
    include_cells?: boolean;
    max_cells_per_row?: number;
    include_cell_identity?: boolean;
    include_cell_translation?: boolean;
  };
  // CV Row Lifecycle Tracing
  [RemoteDebugCommand.SetCVRowLifecycleTracing]: {
    enabled?: boolean;
    cv_hid?: string;
    watch_row_indices?: number[];
  };
  [RemoteDebugCommand.GetCVRowLifecycleTrace]: { clear?: boolean };
  // Render Frequency Tracing
  [RemoteDebugCommand.SetRenderFrequencyTracing]: {
    enabled?: boolean;
    /** View _hids to watch (auto-detects their renderers) */
    watch_hids?: string[];
    /** Renderer types to auto-watch (e.g., ['WebSGPoster']) */
    watch_renderer_types?: string[];
    /** Hotspot threshold in calls/sec (default: 10) */
    hotspot_threshold?: number;
  };
  [RemoteDebugCommand.GetRenderFrequencyTrace]: { clear?: boolean };
  // Performance Tracking aliases used by hosanna-tools
  [RemoteDebugCommand.SetPerfTracing]: {
    enabled?: boolean;
    watch_hids?: string[];
    watch_renderer_types?: string[];
    hotspot_threshold?: number;
  };
  [RemoteDebugCommand.GetPerfReport]: void;
  [RemoteDebugCommand.ResetPerfData]: void;
};

// =============================================================================
// Response payload interfaces (client sends, extension receives)
// =============================================================================

export interface IGetHsViewsResponse {
  data: JsonData;
  errorsData?: unknown[];
}

export interface IGetHsViewByHidResponse {
  data: JsonData;
  errorsData?: unknown[];
}

export interface IGetSGViewsResponse {
  data: JsonData;
  errorsData?: unknown[];
}

export interface ISetErrorResponse {
  error?: string;
  message?: string;
  sourceCommand?: JsonData;
}

export interface IRokuConnectedResponse {
  appId: string;
  appName: string;
  testRunId?: string;
  assignedPort?: number;
  timestamp: string;
  sourcePath?: string;
}

export interface IGetFocusedViewResponse {
  id?: string;
  _hid?: string;
  name?: string;
  /** For CV cells: fragmentId (e.g. frag_dbg_5) so extension can fetch GetCollectionViewDetails */
  fragmentId?: string;
}

export interface IHighlightItemSelectResponse {
  id: string;
}

export interface IGetTextToSpeechResponse {
  enabled?: boolean;
  [key: string]: unknown;
}

export interface ISetSGFieldsSuccessResponse {
  success: boolean;
}

export interface ISetSceneOverflowResponse {
  success: boolean;
}

/** Generic response for commands that return arbitrary JSON (e.g. GetCollectionViewDetails) */
export type IGenericDataResponse = JsonData;

export interface IGetDeviceInfoResponse {
  capturedAt: number;
  platform: string;
  platformId?: string;
  platformOS?: string;
  hosanna: JsonData;
  launch: JsonData;
  preset?: JsonData;
  native: JsonData & {
    /** Raw CanDecodeAudio results keyed by the codec queried. */
    audioDecodeCapabilities?: Partial<Record<'aac' | 'ac3' | 'eac3', JsonData>>;
    /** Raw CanDecodeVideo results keyed by the codec queried. */
    videoDecodeCapabilities?: Partial<Record<'h264' | 'hevc' | 'vp9', JsonData>>;
  };
  app: JsonData;
  playback: JsonData;
  unavailable: Record<string, string>;
}

/** PNG as data URL (web CaptureScreenshot) or error string */
export interface ICaptureScreenshotResponse {
  data?: string;
  error?: string;
}

/** Web-only full reload acknowledgement */
export interface IReloadPageResponse {
  ok?: boolean;
  error?: string;
}

/** Focus resolution trace response */
export interface IGetFocusResolutionTraceResponse {
  trace: {
    trigger: string;
    startTime: number;
    endTime?: number;
    focusBefore: { _hid: string; id: string; name: string } | null;
    focusAfter: { _hid: string; id: string; name: string } | null;
    focusMoved: boolean;
    resolvedBy: {
      _hid: string;
      id: string;
      type: string;
      layoutType: 'hgroup' | 'vgroup' | 'gridgroup' | 'generic';
    } | null;
    method: 'nextFocusMap' | 'groupNavigation' | 'customHandler' | 'bubbleUp' | 'noResolution';
    nextFocusMapHit?: {
      direction: string;
      targetId: string;
      resolved: boolean;
      resolvedTo?: { _hid: string; id: string; name: string };
      failureReason?: string;
    };
    bubbleChain: Array<{
      _hid: string;
      id: string;
      type: string;
      returned: string;
    }>;
    candidates?: Array<{
      _hid: string;
      id: string;
      rejected: boolean;
      reason?: string;
    }>;
  } | null;
  context: {
    focusedView: {
      _hid: string;
      id: string;
      name: string;
      layoutType: 'hgroup' | 'vgroup' | 'gridgroup' | 'generic';
      gridPosition?: { row: number; col: number };
    };
    focusManager?: {
      _hid: string;
      id: string;
      name: string;
      nextFocusMap?: Record<string, string>;
    };
    siblings: Array<{
      _hid: string;
      id: string;
      name: string;
      isFocused: boolean;
      index: number;
      text?: string;
    }>;
  } | null;
}

// =============================================================================
// Response payload map - maps each command to its response payload type
// =============================================================================

export type RemoteDebugResponsePayloadMap = {
  [RemoteDebugCommand.Connect]: IGenericDataResponse;
  [RemoteDebugCommand.Initial]: IGenericDataResponse;
  [RemoteDebugCommand.SendLogs]: IGenericDataResponse;
  [RemoteDebugCommand.GetHsViews]: IGetHsViewsResponse;
  [RemoteDebugCommand.GetHsViewByHid]: IGetHsViewByHidResponse;
  [RemoteDebugCommand.GetSGViews]: IGetSGViewsResponse;
  [RemoteDebugCommand.GetSGViewById]: IGenericDataResponse;
  [RemoteDebugCommand.FindSGNodeForHosannaView]: IGenericDataResponse;
  [RemoteDebugCommand.GetCollectionView]: IGenericDataResponse;
  [RemoteDebugCommand.GetCollectionViewDetailsByIndex]: IGenericDataResponse;
  [RemoteDebugCommand.GetCollectionViewDetails]: IGenericDataResponse;
  [RemoteDebugCommand.SetCollectionViewFields]: IGenericDataResponse;
  [RemoteDebugCommand.SetCollectionViewFieldsByIndex]: IGenericDataResponse;
  [RemoteDebugCommand.RefreshCollectionView]: IGenericDataResponse;
  [RemoteDebugCommand.GetIOC]: IGenericDataResponse;
  [RemoteDebugCommand.GetInstancePool]: IGenericDataResponse;
  [RemoteDebugCommand.GetDeviceInfo]: IGetDeviceInfoResponse;
  [RemoteDebugCommand.GetIoCDetails]: IGenericDataResponse;
  [RemoteDebugCommand.SetIoCFields]: IGenericDataResponse;
  [RemoteDebugCommand.SetSGFields]: ISetSGFieldsSuccessResponse | ISetErrorResponse;
  [RemoteDebugCommand.SetHSFields]: IGenericDataResponse;
  [RemoteDebugCommand.RokuConnected]: IRokuConnectedResponse;
  [RemoteDebugCommand.SelectItem]: IGenericDataResponse;
  [RemoteDebugCommand.HighlightItem]: IGenericDataResponse;
  [RemoteDebugCommand.SetError]: ISetErrorResponse;
  [RemoteDebugCommand.HighlightItemSelect]: IHighlightItemSelectResponse | ISetErrorResponse;
  [RemoteDebugCommand.HighlightElementByHid]: IGenericDataResponse;
  [RemoteDebugCommand.SetHighlightingEnabled]: IGenericDataResponse;
  [RemoteDebugCommand.SetDebuggerHiddenSubtrees]: IGenericDataResponse;
  [RemoteDebugCommand.StartHighlighting]: IGenericDataResponse;
  [RemoteDebugCommand.StopHighlighting]: IGenericDataResponse;
  [RemoteDebugCommand.SendEvent]: IGenericDataResponse;
  [RemoteDebugCommand.GetRegistry]: IGenericDataResponse;
  [RemoteDebugCommand.RemoveRegistry]: IGenericDataResponse;
  [RemoteDebugCommand.UpdateRegistry]: IGenericDataResponse;
  [RemoteDebugCommand.ClearRegistry]: IGenericDataResponse;
  [RemoteDebugCommand.AddRegistryItem]: IGenericDataResponse;
  [RemoteDebugCommand.GetTextToSpeech]: IGetTextToSpeechResponse | ISetErrorResponse;
  [RemoteDebugCommand.ToggleTextToSpeech]: IGenericDataResponse;
  [RemoteDebugCommand.PauseTextToSpeech]: IGenericDataResponse;
  [RemoteDebugCommand.ResumeTextToSpeech]: IGenericDataResponse;
  [RemoteDebugCommand.ClearTextToSpeechQueue]: IGenericDataResponse;
  [RemoteDebugCommand.SetSceneOverflow]: ISetSceneOverflowResponse | ISetErrorResponse;
  [RemoteDebugCommand.GetFragment]: IGenericDataResponse;
  [RemoteDebugCommand.GetFragmentChildMappedProperties]: IGenericDataResponse;
  [RemoteDebugCommand.GetDebugContext]: IGenericDataResponse;
  [RemoteDebugCommand.GetTestStatus]: {
    testRunId: string;
    appId: string;
    platform: string;
    appConfig?: string;
    phase: 'booting' | 'root-mounted' | 'ready';
    currentScreenId?: string;
    capabilities: {
      remote: boolean;
      touch: boolean;
      text: boolean;
      deepLink: boolean;
      screenshot: boolean;
      registry: boolean;
      logs: boolean;
    };
  };
  [RemoteDebugCommand.GetFocusedView]: IGetFocusedViewResponse;
  [RemoteDebugCommand.SetFocusedView]: IGenericDataResponse;
  [RemoteDebugCommand.SetHibernate]: IGenericDataResponse;
  [RemoteDebugCommand.SetWakeUp]: IGenericDataResponse;
  [RemoteDebugCommand.SimulateKeyEvent]: IGenericDataResponse;
  [RemoteDebugCommand.SendKeyEvent]: IGenericDataResponse;
  [RemoteDebugCommand.SendTouchSequence]: IGenericDataResponse;
  [RemoteDebugCommand.HideSelectedElementHighlight]: IGenericDataResponse;
  [RemoteDebugCommand.PostToDevice]: IGenericDataResponse;
  [RemoteDebugCommand.GetAppStructure]: IGetAppStructureResponse;
  [RemoteDebugCommand.GetFocusGraph]: IGenericDataResponse;
  [RemoteDebugCommand.CaptureScreenshot]: ICaptureScreenshotResponse | ISetErrorResponse;
  [RemoteDebugCommand.ReloadPage]: IReloadPageResponse | ISetErrorResponse;
  [RemoteDebugCommand.NotifyKeyEvent]: { key: string; id: string; _hid: string; name: string };
  [RemoteDebugCommand.SetKeyEventNotifications]: {
    success: boolean;
    enabled: boolean;
    recorder?: 'cv' | 'screen';
    supported: boolean;
    requiredBuildFlag?: 'REMOTE_DEBUG_CV_RECORDING' | 'REMOTE_DEBUG_SCREEN_RECORDING';
    warning?: string;
  };
  [RemoteDebugCommand.SetFocusTracing]: { success: boolean; enabled: boolean; recordCandidates: boolean };
  [RemoteDebugCommand.GetFocusResolutionTrace]: IGetFocusResolutionTraceResponse;

  // New high-value debugging tools (Phase 2 MCP consolidation)
  [RemoteDebugCommand.SetRenderTracing]: { success: boolean; enabled: boolean; watchedViews: string[] };
  [RemoteDebugCommand.GetRenderTrace]: IRenderTrace;
  [RemoteDebugCommand.SetLifecycleTracing]: { success: boolean; enabled: boolean; watchedViews: string[] };
  [RemoteDebugCommand.GetViewLifecycle]: IViewLifecycleInfo;
  [RemoteDebugCommand.ValidateDataBindings]: IDataBindingValidation;
  // Handler Tracing
  [RemoteDebugCommand.SetHandlerTracing]: {
    success: boolean;
    enabled: boolean;
    watchedViews: string[];
    watchedHandlers: TracedHandlerName[];
  };
  [RemoteDebugCommand.GetHandlerTrace]: IHandlerTrace;

  // Styles
  [RemoteDebugCommand.GetStyles]: {
    keys: Array<{ path: string; type: string }>;
    tree: JsonData;
  };
  [RemoteDebugCommand.GetGameDebugState]: IGenericDataResponse;
  // File system
  [RemoteDebugCommand.GetFileSystemTree]: DebugFileSystemTreeResult;
  [RemoteDebugCommand.GetFileSystemEntry]: DebugFileSystemEntryResult;
  [RemoteDebugCommand.ReadFileSystemFile]: DebugFileSystemPreviewResult;
  [RemoteDebugCommand.RenameFileSystemEntry]: DebugFileSystemMutationResult;
  [RemoteDebugCommand.DeleteFileSystemEntry]: DebugFileSystemMutationResult;
  // Lightweight CV Data Fetching
  [RemoteDebugCommand.GetRowsSlice]: IGetRowsSliceResponse;
  // CV Row Lifecycle Tracing
  [RemoteDebugCommand.SetCVRowLifecycleTracing]: {
    success: boolean;
    enabled: boolean;
    cvHid: string;
    watchedRowIndices: number[];
  };
  [RemoteDebugCommand.GetCVRowLifecycleTrace]: ICVRowLifecycleTrace;
  // Render Frequency Tracing
  [RemoteDebugCommand.SetRenderFrequencyTracing]: {
    success: boolean;
    enabled: boolean;
    watchedRendererHids: string[];
    watchedViewHids: string[];
    hotspotThreshold: number;
  };
  [RemoteDebugCommand.GetRenderFrequencyTrace]: IRenderFrequencyTrace;
  // Performance Tracking aliases used by hosanna-tools
  [RemoteDebugCommand.SetPerfTracing]: {
    success: boolean;
    enabled: boolean;
    watchedRendererHids: string[];
    watchedViewHids: string[];
    hotspotThreshold: number;
  };
  [RemoteDebugCommand.GetPerfReport]: IRenderFrequencyTrace;
  [RemoteDebugCommand.ResetPerfData]: { success: boolean };
};

// =============================================================================
// GetRowsSlice Response (lightweight CV data for specific rows)
// =============================================================================

/** Cell data in GetRowsSlice response */
export interface IRowsSliceCell {
  index: number;
  _hid?: string;
  translation?: number[];
  viewStatus?: number;
  cellTitle?: string;
  cellContentId?: string;
}

/** Row data in GetRowsSlice response */
export interface IRowsSliceRow {
  index: number;
  _hid?: string;
  /** Row translation [x, y] where y is derived from lastRenderedY (actual screen Y position) */
  translation?: number[];
  rowLabel?: string;
  renderedListPosition?: number;
  /** The actual Y position where the row was last rendered on screen */
  lastRenderedY?: number;
  height?: number;
  isAnimating?: boolean;
  focusedIndex?: number;
  /** Horizontal content offset for the row */
  xOffset?: number;
  /** Data-source row id (stable) */
  dataSourceRowId?: string;
  /** Row class name, e.g. HorizontalRow, ListRow */
  rowKind?: string;
  /** Row lifecycle / loading state */
  rowState?: number;
  /** Layout scroll offset along the row axis (horizontal carousels) */
  virtualPosition?: number;
  /** Focus/scroll animation endpoints */
  startIndex?: number;
  targetIndex?: number;
  /** Scroll direction for row animation (-1, 0, 1) */
  direction?: number;
  cellSize?: [number, number];
  cellPadding?: number;
  numCols?: number;
  viewportWidth?: number;
  isOnScreen?: boolean;
  isHidden?: boolean;
  /** Row is currently pinned in the sticky stack (reparented to stickyRowsContainer). */
  isSticky?: boolean;
  /** Name of the tab group this row is a content member of (hidden when other tabs active). */
  parentTabGroupName?: string;
  /** Whether this row itself is the tab selector for a tab group. */
  tabGroupSelector?: boolean;
  /** Tab group this row selects (only meaningful when tabGroupSelector=true). */
  tabGroupName?: string;
  focusStrategy?: number;
  selectedIndex?: number;
  isVariableWidth?: boolean;
  /** Variable-width horizontal row: X positions per cell */
  cellPositions?: number[];
  cells: IRowsSliceCell[];
}

/** Response for GetRowsSlice - row/cell data for specific indices */
export interface IGetRowsSliceResponse {
  cv_hid: string;
  cv_id?: string;
  focusedRowIndex: number;
  focusedItemIndex: number;
  totalRowCount: number;
  requestedIndices: number[];
  /** Vertical scroll position (virtual Y coordinate) */
  virtualY?: number;
  /** Target vertical scroll position during animation */
  targetVirtualY?: number;
  /** Whether CV is currently animating */
  cvIsAnimating?: boolean;
  /** Index of first visible row in viewport */
  firstVisibleRow?: number;
  /** Index of last visible row in viewport */
  lastVisibleRow?: number;
  /** Viewport height in pixels */
  viewportHeight?: number;
  /** Current [rowIndex, itemIndex] focus position */
  startIndices?: [number, number];
  /** Target [rowIndex, itemIndex] focus position during animation */
  targetIndices?: [number, number];
  rows: IRowsSliceRow[];
}
