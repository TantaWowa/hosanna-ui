/**
 * Types for the Hosanna Debugger MCP Server.
 * Mirrors types from hosanna-ui/lib/debugger/remote-debug-types.ts
 */

/**
 * Remote debug commands that can be sent to Hosanna apps.
 */
export enum RemoteDebugCommand {
  Connect = 'Connect',
  Initial = 'Initial',
  SendLogs = 'SendLogs',
  GetHsViews = 'GetHsViews',
  GetHsViewByHid = 'GetHsViewByHid',
  GetSGViews = 'GetSGViews',
  GetSGViewById = 'GetSGViewById',
  FindSGNodeForHosannaView = 'FindSGNodeForHosannaView',
  GetCollectionView = 'GetCollectionView',
  GetCollectionViewDetailsByIndex = 'GetCollectionViewDetailsByIndex',
  GetCollectionViewDetails = 'GetCollectionViewDetails',
  SetCollectionViewFields = 'SetCollectionViewFields',
  SetCollectionViewFieldsByIndex = 'SetCollectionViewFieldsByIndex',
  RefreshCollectionView = 'RefreshCollectionView',
  GetIOC = 'GetIOC',
  GetIoCDetails = 'GetIoCDetails',
  SetIoCFields = 'SetIoCFields',
  SetSGFields = 'SetSGFields',
  SetHSFields = 'SetHSFields',
  RokuConnected = 'RokuConnected',
  SelectItem = 'SelectItem',
  HighlightItem = 'HighlightItem',
  SetError = 'SetError',
  HighlightItemSelect = 'HighlightItemSelect',
  HighlightElementByHid = 'HighlightElementByHid',
  SetHighlightingEnabled = 'SetHighlightingEnabled',
  StartHighlighting = 'StartHighlighting',
  StopHighlighting = 'StopHighlighting',
  SendEvent = 'SendEvent',
  GetRegistry = 'GetRegistry',
  RemoveRegistry = 'RemoveRegistry',
  UpdateRegistry = 'UpdateRegistry',
  ClearRegistry = 'ClearRegistry',
  AddRegistryItem = 'AddRegistryItem',
  GetFileSystemTree = 'GetFileSystemTree',
  GetFileSystemEntry = 'GetFileSystemEntry',
  ReadFileSystemFile = 'ReadFileSystemFile',
  RenameFileSystemEntry = 'RenameFileSystemEntry',
  DeleteFileSystemEntry = 'DeleteFileSystemEntry',
  GetTextToSpeech = 'GetTextToSpeech',
  ToggleTextToSpeech = 'ToggleTextToSpeech',
  PauseTextToSpeech = 'PauseTextToSpeech',
  ResumeTextToSpeech = 'ResumeTextToSpeech',
  ClearTextToSpeechQueue = 'ClearTextToSpeechQueue',
  SetSceneOverflow = 'SetSceneOverflow',
  GetFragment = 'GetFragment',
  GetFragmentChildMappedProperties = 'GetFragmentChildMappedProperties',
  /** Navigation + route hints (tab stack, NavController, top bar); requires app with GetDebugContext handler */
  GetDebugContext = 'GetDebugContext',
  /** Test-only readiness and capability handshake. */
  GetTestStatus = 'GetTestStatus',
  GetFocusedView = 'GetFocusedView',
  SetFocusedView = 'SetFocusedView',
  SetHibernate = 'SetHibernate',
  SetWakeUp = 'SetWakeUp',
  SimulateKeyEvent = 'SimulateKeyEvent',
  SendKeyEvent = 'SendKeyEvent',
  SendTouchSequence = 'SendTouchSequence',
  HideSelectedElementHighlight = 'HideSelectedElementHighlight',
  PostToDevice = 'PostToDevice',

  /** Web only: capture the scene as PNG and return base64 data URL */
  CaptureScreenshot = 'CaptureScreenshot',

  /** Web only: full page reload in the connected browser tab (via in-app `location.reload`) */
  ReloadPage = 'ReloadPage',

  /** Returns app navigation structure (springboard sections/buttons or TabController tabs) for auto-discovery */
  GetAppStructure = 'GetAppStructure',

  /** Returns standalone hosanna-game runtime/menu/asset-bundle state. */
  GetGameDebugState = 'GetGameDebugState',

  /** Returns a serializable focus graph for external BFS key-path planning */
  GetFocusGraph = 'GetFocusGraph',

  /** App → proxy: unsolicited physical/remote key notification used by debugger diagnostics and RASP certification capture. */
  NotifyKeyEvent = 'NotifyKeyEvent',

  /** Proxy → app: enable or disable NotifyKeyEvent push notifications. Must be sent with `{ enabled: true }` before recording starts. */
  SetKeyEventNotifications = 'SetKeyEventNotifications',

  // Focus resolution tracing (for diff_focus MCP tool)
  /** Enable/disable focus resolution tracing for debugging. */
  SetFocusTracing = 'SetFocusTracing',
  /** Get the focus resolution trace from the most recent focus navigation. */
  GetFocusResolutionTrace = 'GetFocusResolutionTrace',

  // New high-value debugging tools (Phase 2 MCP consolidation)
  /** Enable/disable render tracing to capture state mutations and re-renders. */
  SetRenderTracing = 'SetRenderTracing',
  /** Get the render trace from recent state changes and re-renders. */
  GetRenderTrace = 'GetRenderTrace',
  /** Get view lifecycle debugging info (viewPhase, mount time, render count). */
  GetViewLifecycle = 'GetViewLifecycle',
  /** Validate data bindings in a CollectionView cell against item data. */
  ValidateDataBindings = 'ValidateDataBindings',

  // Handler Tracing (for trace_handlers MCP tool)
  /** Enable/disable handler execution tracing to capture event handler calls and property changes. */
  SetHandlerTracing = 'SetHandlerTracing',
  /** Get the handler execution trace from recent handler invocations. */
  GetHandlerTrace = 'GetHandlerTrace',

  // Performance Tracking (for perf_tracking, get_perf_report, reset_perf_data MCP tools)
  /** Enable/disable performance tracking (frame timing, pool stats, setState monitoring). */
  SetPerfTracing = 'SetPerfTracing',
  /** Get the performance report with frame timing, pool utilization, and slow frame details. */
  GetPerfReport = 'GetPerfReport',
  /** Reset all collected performance data. */
  ResetPerfData = 'ResetPerfData',

  // Lightweight CV Data Fetching (for efficient diff_state row tracking)
  /**
   * Get row and cell data for specific CV rows (sliced by indices).
   * Much lighter than GetCollectionView (~114KB) when you only need specific rows.
   */
  GetRowsSlice = 'GetRowsSlice',

  // CV Row Lifecycle Tracing (for trace_cv_rows MCP tool)
  /**
   * Enable/disable CV row lifecycle tracing to track onEnterScreen/onExitScreen events.
   * For CustomViewRow, also tracks inner custom view hibernation/wake events.
   */
  SetCVRowLifecycleTracing = 'SetCVRowLifecycleTracing',
  /**
   * Get the CV row lifecycle trace with recorded events.
   */
  GetCVRowLifecycleTrace = 'GetCVRowLifecycleTrace',

  // Render Frequency Tracing (for render_frequency MCP tool)
  /**
   * Enable/disable render frequency tracing to capture high-frequency render() calls
   * and state cycling at both renderer (SG node) and view (BaseView) levels.
   */
  SetRenderFrequencyTracing = 'SetRenderFrequencyTracing',
  /**
   * Get the render frequency trace with collected events and hotspot analysis.
   */
  GetRenderFrequencyTrace = 'GetRenderFrequencyTrace',

  // =========================================================================
  // CV Recording Streaming (for passive observation debugging)
  // =========================================================================

  /**
   * Extension → MCP: Notification that a batch of CV snapshots is ready.
   * MCP can then pull the batch with GetCVBatch when ready to process.
   */
  NotifyBatchReady = 'NotifyBatchReady',

  /**
   * MCP → Extension: Request to pull a batch of CV snapshots by batchId.
   * Extension responds with the full CVRecordingBatch data.
   */
  GetCVBatch = 'GetCVBatch',

  /**
   * MCP → Extension: Enable/disable CV recording streaming.
   * When enabled, extension batches snapshots and sends NotifyBatchReady.
   */
  SetCVRecordingStream = 'SetCVRecordingStream',

  /**
   * Extension → MCP: Notification that CV recording has stopped.
   * Agent should finalize its session when receiving this.
   */
  NotifyRecordingStopped = 'NotifyRecordingStopped',
}

/**
 * App information from the proxy server.
 */
export interface AppInfo {
  appId: string;
  port: number;
  appType: 'web' | 'device';
  connected: boolean;
  connectedAt?: number;
  metadata?: {
    name?: string;
    version?: string;
    expression?: string;
    platform?: string;
    platformId?: string;
    platformOS?: string;
    testRunId?: string;
  };
}

export interface GameDebugDefinition {
  id: string;
  label: string;
  description: string;
  assetBundleId?: string;
  appConfig?: string;
}

export interface GameAssetBundleDebugState {
  bundleId: string;
  manifestUrl: string;
  state: 'not-loaded' | 'loading' | 'ready' | 'failed';
  manifest?: unknown;
  error?: string;
}

export interface GamePerformanceDebugState {
  fps: number;
  frameCount: number;
  lastFrameMs: number;
  lastUpdateMs: number;
  lastRenderMs: number;
  lastPresentMs: number;
}

export interface GameDebugState {
  runtime: 'hosanna-game';
  route: 'menu' | 'game';
  currentGameId?: string;
  currentGameLabel?: string;
  unknownGameId?: string;
  screen: {
    width: number;
    height: number;
  };
  appConfig?: {
    path?: string;
    gamePath?: string;
  };
  assetBundles: GameAssetBundleDebugState[];
  performance?: GamePerformanceDebugState;
  hosanna2d?: unknown;
  focusedNode?: {
    id?: string;
    text?: string;
    bounds?: { x: number; y: number; width: number; height: number };
  };
  availableGames: GameDebugDefinition[];
  capturedAt: number;
}

/**
 * Response from /connected-apps endpoint.
 */
export interface ConnectedAppsResponse {
  apps: AppInfo[];
}

/**
 * Remote debug command message format.
 */
export interface RemoteDebugMessage {
  id?: string;
  command: RemoteDebugCommand;
  message?: string | object;
  appId?: string;
}

/**
 * Generic JSON data type.
 */
export type JsonData =
  | string
  | number
  | boolean
  | null
  | JsonData[]
  | { [key: string]: JsonData };

/**
 * Standard key names for remote control (Roku ECP-style).
 * These are the keys supported by the FocusManager keyMap.
 * @see hosanna-bridge-lib/FocusManager.ts keyMap
 */
export const RemoteKeys = {
  // Directional keys
  Left: 'Left',
  Right: 'Right',
  Up: 'Up',
  Down: 'Down',
  // Action keys
  Select: 'Select',  // Maps to Key.Ok
  Back: 'Back',
  Play: 'Play',
  // Transport keys
  Rev: 'Rev',        // Rewind
  Fwd: 'Fwd',        // Fast Forward
  InstantReplay: 'InstantReplay',
  // Info/Options keys
  Info: 'Info',      // Maps to Key.Options
  Search: 'Search',  // Maps to Key.Options
  Options: 'Options',
} as const;

export type RemoteKey = typeof RemoteKeys[keyof typeof RemoteKeys];

// =============================================================================
// App Structure Types (for GetAppStructure command)
// =============================================================================

/** A button in a springboard section */
export interface AppStructureButton {
  index: number;
  label: string;
  viewClass?: string;
}

/** A section in a springboard app */
export interface AppStructureSection {
  index: number;
  title: string;
  buttons: AppStructureButton[];
}

/** A tab in a TabController app */
export interface AppStructureTab {
  id: string;
  label?: string;
  isSelected: boolean;
  navStackDepth: number;
  currentScreenId?: string;
}

// =============================================================================
// Focus Graph Types (for GetFocusGraph command)
// =============================================================================

export type FocusGraphLayoutType = 'hgroup' | 'vgroup' | 'gridgroup' | 'scrollview' | 'generic';

export interface FocusGraphNode {
  _hid: string;
  id: string;
  type: string;
  canReceiveFocus: boolean;
  visible: boolean;
  text?: string;
  translation: [number, number];
  width: number;
  height: number;
  parentHid?: string;
  focusableChildHids: string[];
  layoutType: FocusGraphLayoutType;
  gridColumns?: number;
  nextFocusMap?: Record<string, string>;
  isInitialFocus?: boolean;
  isFocused?: boolean;
}

export interface FocusGraphResponse {
  nodes: FocusGraphNode[];
  focusedHid?: string;
  rootHid?: string;
  timestamp: number;
}

/** Response payload for GetAppStructure command */
export interface AppStructureResponse {
  appType: 'springboard' | 'tabController' | 'navController' | 'custom';
  /** For springboard apps */
  springboard?: {
    sections: AppStructureSection[];
    selectedSectionIndex?: number;
    selectedButtonIndex?: number;
  };
  /** For TabController apps */
  tabs?: AppStructureTab[];
  /** Current focus context */
  currentFocus: {
    sectionIndex?: number;
    buttonIndex?: number;
    tabId?: string;
    screenId?: string;
    viewId?: string;
    viewHid?: string;
  };
}

// =============================================================================
// Focus Resolution Trace Types (for diff_focus tool)
// =============================================================================

export type FocusResolutionMethod =
  | 'nextFocusMap'
  | 'groupNavigation'
  | 'customHandler'
  | 'bubbleUp'
  | 'noResolution';

export type FocusLayoutType = 'hgroup' | 'vgroup' | 'gridgroup' | 'generic';

export interface FocusViewInfo {
  _hid: string;
  id: string;
  name: string;
}

export interface NextFocusMapHit {
  direction: string;
  targetId: string;
  resolved: boolean;
  resolvedTo?: FocusViewInfo;
  failureReason?: string;
}

export interface BubbleChainEntry {
  _hid: string;
  id: string;
  type: string;
  returned: string;
}

export interface FocusCandidate {
  _hid: string;
  id: string;
  rejected: boolean;
  reason?: string;
}

export interface FocusResolutionTrace {
  trigger: string;
  startTime: number;
  endTime?: number;
  focusBefore: FocusViewInfo | null;
  focusAfter: FocusViewInfo | null;
  focusMoved: boolean;
  resolvedBy: (FocusViewInfo & { type: string; layoutType: FocusLayoutType }) | null;
  method: FocusResolutionMethod;
  nextFocusMapHit?: NextFocusMapHit;
  bubbleChain: BubbleChainEntry[];
  candidates?: FocusCandidate[];
}

export interface FocusContext {
  focusedView: FocusViewInfo & {
    layoutType: FocusLayoutType;
    gridPosition?: { row: number; col: number };
  };
  focusManager?: FocusViewInfo & {
    nextFocusMap?: Record<string, string>;
  };
  siblings: Array<FocusViewInfo & {
    isFocused: boolean;
    index: number;
    text?: string;
  }>;
}

/**
 * A *programmatic* setFocus call captured during tracing — answers "who called setFocus
 * on view X". This is distinct from directional resolution (FocusResolutionMethod): it is
 * a direct `focusManager.setFocus(...)` (e.g. an app `onInputEvent` handler doing
 * `setFocusedSubview('sideMenu')`), which the resolution trace does NOT otherwise surface.
 *
 * Populated only when SetFocusTracing was enabled with `captureOrigins: true` AND the
 * framework records origins — i.e. FocusManager.setFocus emits `new Error().stack` into the
 * focus-trace buffer when capture is on. Without that framework emit this stays empty.
 */
export interface ProgrammaticFocusOrigin {
  targetHid: string;
  targetId: string;
  /** FocusChangeSource, e.g. 'programmatic' | 'key' | 'mouseHover' | 'pointerTap' */
  source: string;
  /** JS call stack captured at the setFocus call site — the "who set focus" answer. */
  callStack?: string;
}

export interface FocusResolutionTraceResponse {
  trace: FocusResolutionTrace | null;
  context: FocusContext | null;
  /** Programmatic setFocus calls captured since the last trace read (newest last). */
  programmaticOrigins?: ProgrammaticFocusOrigin[];
}

// =============================================================================
// Render Tracing Types (for trace_render tool)
// =============================================================================

/** A single state mutation event */
export interface RenderTraceStateMutation {
  timestamp: number;
  viewHid: string;
  viewId: string;
  viewType: string;
  property: string;
  oldValue: unknown;
  newValue: unknown;
  triggeredRebuild: boolean;
}

/** A single render/rebuild event */
export interface RenderTraceRebuild {
  timestamp: number;
  viewHid: string;
  viewId: string;
  viewType: string;
  duration_ms: number;
  childrenRebuilt: number;
  trigger: 'setState' | 'mount' | 'parent' | 'unknown';
  triggerProperty?: string;
}

/** Complete render trace */
export interface RenderTrace {
  enabled: boolean;
  startTime: number;
  endTime?: number;
  mutations: RenderTraceStateMutation[];
  rebuilds: RenderTraceRebuild[];
}

// =============================================================================
// View Lifecycle Types (for inspect_lifecycle tool)
// =============================================================================

export interface ViewLifecycleInfo {
  _hid: string;
  id: string;
  type: string;
  /** View phase: 0=init, 1=mounting, 2=mounted, 3=unmounting */
  _viewPhase: number;
  /** Timestamp when view was mounted */
  mountedAt?: number;
  /** Timestamp of last render */
  lastRenderAt?: number;
  /** Number of times getViews() was called */
  renderCount: number;
  /** Number of children currently in view tree */
  childrenCount: number;
  /** Number of pooled/recycled children */
  pooledChildren: number;
  /** Views stuck in wrong phase for >1s */
  stuckViews: Array<{
    _hid: string;
    id: string;
    _viewPhase: number;
    stuckDuration_ms: number;
  }>;
}

// =============================================================================
// Data Binding Validation Types (for validate_data tool)
// =============================================================================

export interface DataBindingMismatch {
  binding: string;
  expectedField: string;
  suggestion?: string;
}

export interface DataBindingValidation {
  cellHid: string;
  settingsKey: string;
  configBindings: string[];
  itemFields: string[];
  mismatches: DataBindingMismatch[];
  unusedFields: string[];
}

// =============================================================================
// Handler Tracing Types (for trace_handlers tool)
// =============================================================================

/** Types of handlers that can be traced */
export type TracedHandlerName =
  | 'onFocusedChildChange'
  | 'onKeyEvent'
  | 'onFocus'
  | 'onBlur'
  // Lifecycle handlers
  | 'onMount'
  | 'onUnmount'
  | 'onAppear'
  | 'onDisappear'
  // Hibernation handlers
  | 'hibernateView'
  | 'wakeView'
  // Pool lifecycle handlers (InstancePool-managed views).
  // onWillRelease fires when the view is returned to the pool; onWillReuse fires
  // when it is popped back out. Wrap these to debug pooled-view state leaks.
  | 'onWillRelease'
  | 'onWillReuse';

/** Minimal view info for trace events */
export interface HandlerTraceViewInfo {
  _hid: string;
  id: string;
  type?: string;
}

/** Record of a getSubView call during handler execution */
export interface GetSubViewCall {
  /** The id argument passed to getSubView */
  id: string;
  /** Whether deep search (second arg true) was used */
  deepSearch: boolean;
  /** Whether a view was found */
  found: boolean;
  /** The _hid of the found view (if found) */
  resultHid?: string;
}

/** Record of a property change during handler execution */
export interface HandlerPropertyChange {
  /** _hid of the view whose property was changed */
  targetHid: string;
  /** The property name that was changed */
  property: string;
  /** Value before the change */
  oldValue: unknown;
  /** Value after the change */
  newValue: unknown;
}

/**
 * A single handler execution event.
 *
 * Captures everything that happened when an event handler fired:
 * - Which view's handler was called
 * - The event properties (view vs focusTarget for focus events)
 * - All getSubView calls made by the handler
 * - All property changes made by the handler
 */
export interface HandlerTraceEvent {
  /** When the handler was called */
  timestamp: number;
  /** _hid of the view whose handler was called */
  viewHid: string;
  /** id of the view whose handler was called */
  viewId: string;
  /** View type/class name */
  viewType: string;
  /** Which handler was called */
  handlerName: TracedHandlerName;
  /**
   * Event data passed to the handler.
   *
   * For focus events:
   * - view: The PARENT view that detected the focus change (NOT the focused view!)
   * - focusTarget: The actual view that now has focus
   *
   * For key events:
   * - key: The key that was pressed
   */
  eventData: {
    /** For focus events: the parent view (event.view) - common confusion source */
    view?: HandlerTraceViewInfo;
    /** For focus events: the actually focused view (event.focusTarget) */
    focusTarget?: HandlerTraceViewInfo;
    /** For key events: the key string */
    key?: string;
    /** For key events: whether the key is pressed down */
    pressed?: boolean;
    /** For onMount: the parent view being mounted to */
    parent?: HandlerTraceViewInfo;
    /** For onMount: the child index in the parent */
    childIndex?: number;
    // Hibernation handler fields (hibernateView, wakeView)
    /** For hibernation: view phase before the call */
    viewPhaseBefore?: number;
    /** For hibernation: view phase after the call */
    viewPhaseAfter?: number;
    /** For hibernation: whether renderer was attached before */
    rendererAttachedBefore?: boolean;
    /** For hibernation: whether renderer was attached after */
    rendererAttachedAfter?: boolean;
    /** For hibernation: renderer parent _hid before */
    rendererParentBefore?: string;
    /** For hibernation: renderer parent _hid after */
    rendererParentAfter?: string;

    // Pool lifecycle handler fields (onWillRelease, onWillReuse)
    /** The view's InstancePool `_cacheKey` — correlate with pool bookkeeping. */
    cacheKey?: string;
  };
  /** All getSubView calls made during this handler execution */
  getSubViewCalls: GetSubViewCall[];
  /** All property changes made during this handler execution */
  propertyChanges: HandlerPropertyChange[];
  /** Duration of handler execution in ms */
  duration_ms: number;
}

/** Complete handler trace state */
export interface HandlerTrace {
  /** Whether tracing is currently enabled */
  enabled: boolean;
  /** _hids of views being traced */
  watchedHids: string[];
  /** Which handlers are being traced */
  watchedHandlers: TracedHandlerName[];
  /** When tracing started */
  startTime: number;
  /** When tracing ended (if disabled) */
  endTime?: number;
  /** All recorded handler executions */
  events: HandlerTraceEvent[];
}

// =============================================================================
// Render Frequency Tracing Types (for render_frequency MCP tool)
// =============================================================================

/** A single renderer-level render() call event */
export interface RendererCallEvent {
  timestamp: number;
  nodeHid: string;
  nodeType: string;
  triggerField?: string;
  boundViewHid?: string;
}

/** A single view-level state event */
export interface ViewStateEvent {
  timestamp: number;
  viewHid: string;
  viewType: string;
  eventType: 'setState' | 'getViews';
  changedFields?: string[];
}

/** Detected state cycling pattern */
export interface StateCycleEvent {
  targetHid: string;
  targetType: 'renderer' | 'view';
  field: string;
  valueSequence: unknown[];
  frequencyHz: number;
  cycleCount: number;
}

/** Stats for a renderer (SG node) */
export interface RendererStats {
  nodeHid: string;
  nodeType: string;
  boundViewHid?: string;
  boundViewId?: string;
  renderCount: number;
  rendersPerSecond: number;
  triggerFields: Record<string, number>;
  stateCycles?: StateCycleEvent[];
  isHotspot: boolean;
  diagnosis?: string;
}

/** Stats for a view (BaseView) */
export interface ViewStats {
  viewHid: string;
  viewId?: string;
  viewType: string;
  setStateCount: number;
  setStatePerSecond: number;
  getViewsCount: number;
  getViewsPerSecond: number;
  isHotspot: boolean;
  diagnosis?: string;
}

/** Complete render frequency trace */
export interface RenderFrequencyTrace {
  enabled: boolean;
  durationMs: number;
  startTime: number;
  endTime?: number;
  hotspotThreshold: number;
  rendererStats: RendererStats[];
  rendererHotspots: RendererStats[];
  rendererEventCount: number;
  viewStats: ViewStats[];
  viewHotspots: ViewStats[];
  viewEventCount: number;
  stateCycles: StateCycleEvent[];
}

// =============================================================================
// Animation Frame Types (for diff_state animation_frames mode)
// =============================================================================

/**
 * A single frame captured during animation.
 * Used when diff_state is called with animation_frames: true to detect
 * smooth vs immediate transitions.
 */
export interface AnimationFrame {
  /** Frame number (0-based) */
  frameIndex: number;
  /** Time since animation started (ms) */
  timestamp_ms: number;
  /** Whether the view reports isAnimating=true */
  isAnimating: boolean;
  /** Captured properties at this frame */
  properties: Record<string, unknown>;
  /** Human-readable notes (e.g., "Animation started", "IMMEDIATE JUMP") */
  notes?: string;
}

/**
 * Complete animation capture result.
 * Returned when diff_state has animation_frames: true.
 */
export interface AnimationCapture {
  /** The _hid of the view being captured */
  viewHid: string;
  /** View id for identification */
  viewId?: string;
  /** View type/class name */
  viewType?: string;
  /** All captured frames */
  frames: AnimationFrame[];
  /** Total animation duration in ms */
  totalDuration_ms: number;
  /** Whether a smooth animation was detected (multiple frames with isAnimating=true) */
  isSmoothAnimation: boolean;
  /** Whether an immediate jump was detected (value changed but isAnimating=false) */
  isImmediateJump: boolean;
}

// =============================================================================
// Property History Types (for get_view_details include_history mode)
// =============================================================================

/**
 * A single property change record for history tracking.
 * Used when get_view_details is called with include_history: true.
 */
export interface PropertyChangeRecord {
  /** When the change occurred */
  timestamp: number;
  /** The property that changed */
  property: string;
  /** Value before the change */
  oldValue: unknown;
  /** Value after the change */
  newValue: unknown;
  /** Blame attribution (handler name, or "setState", or "direct") */
  blame: string;
  /** _hid of the view that initiated the change (if via handler) */
  blameViewHid?: string;
}

// =============================================================================
// GetRowsSlice Types (for efficient diff_state row tracking)
// =============================================================================

/** Cell data in GetRowsSlice response */
export interface RowsSliceCell {
  index: number;
  _hid?: string;
  translation?: number[];
  viewStatus?: number;
  cellTitle?: string;
  cellContentId?: string;
}

/** Row data in GetRowsSlice response */
export interface RowsSliceRow {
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
  xOffset?: number;
  dataSourceRowId?: string;
  rowKind?: string;
  rowState?: number;
  virtualPosition?: number;
  startIndex?: number;
  targetIndex?: number;
  direction?: number;
  cellSize?: [number, number];
  cellPadding?: number;
  numCols?: number;
  viewportWidth?: number;
  isOnScreen?: boolean;
  isHidden?: boolean;
  isFloatingFocus?: boolean;
  focusStrategy?: number;
  selectedIndex?: number;
  isVariableWidth?: boolean;
  cellPositions?: number[];
  cells: RowsSliceCell[];
}

/** Response for GetRowsSlice - row/cell data for specific indices */
export interface GetRowsSliceResponse {
  cv_hid: string;
  cv_id?: string;
  focusedRowIndex: number;
  focusedItemIndex: number;
  totalRowCount: number;
  requestedIndices: number[];
  rows: RowsSliceRow[];
}

// =============================================================================
// CV Recording Batch Types (for passive observation debugging via MCP)
// =============================================================================

/** Log entry captured during CV recording */
export interface CVRecordingLogEntry {
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

/** Cell data in a CV recording snapshot */
export interface CVRecordingCell {
  index: number;
  translation: [number, number];
  cellTitle?: string;
  cellContentId?: string;
  viewStatus?: number;
}

/** Row data in a CV recording snapshot */
export interface CVRecordingRow {
  index: number;
  label: string;
  translation: [number, number];
  isOnScreen: boolean;
  renderedCellCount: number;
  numberOfItems: number;
  height?: number;
  virtualPosition?: number;
  isHidden?: boolean;
  /** Row is currently pinned in the sticky stack. */
  isSticky?: boolean;
  /** Tab group this row is a content member of (only the active tab renders). */
  parentTabGroupName?: string;
  /** Whether this row is the tab selector for a tab group. */
  tabGroupSelector?: boolean;
  /** Tab group this row selects (meaningful when tabGroupSelector=true). */
  tabGroupName?: string;
  isAnimating?: boolean;
  focusedIndex?: number;
  startIndex?: number;
  targetIndex?: number;
  direction?: number;
  cells?: CVRecordingCell[];
}

/** Single snapshot in a CV recording batch */
export interface CVRecordingSnapshot {
  step: number;
  trigger: string; // Key name: "Down", "Right", "Select", or "initial"
  timestamp: number;

  // CV state
  focusedRowIndex: number;
  focusedItemIndex: number;
  virtualY: number;
  targetVirtualY: number;
  firstVisibleRow: number;
  lastVisibleRow: number;
  viewportHeight: number;
  cvIsAnimating: boolean;

  // Row data (windowed around focus)
  rows: CVRecordingRow[];

  // Logs captured between this key and the previous
  logs: CVRecordingLogEntry[];

  // Animation verdict (if animation frames were captured)
  animVerdict?: 'smooth' | 'jump' | 'no_change' | 'overshoot';
}

/** Row change in a CV recording diff */
export interface CVRecordingRowChange {
  index: number;
  label: string;
  yDelta: number;
  enteredScreen: boolean;
  exitedScreen: boolean;
  cellCountBefore: number;
  cellCountAfter: number;
}

/** Diff between consecutive snapshots */
export interface CVRecordingDiff {
  step: number;
  key: string;
  timestamp: number;
  deltaMs: number;

  // Focus changes
  focusChanged: boolean;
  focusedRowBefore: number;
  focusedRowAfter: number;
  focusedItemBefore: number;
  focusedItemAfter: number;

  // Scroll changes
  virtualYBefore: number;
  virtualYAfter: number;
  virtualYDelta: number;

  // Row changes
  rowChanges: CVRecordingRowChange[];
}

/** Summary statistics for a batch */
export interface CVRecordingBatchSummary {
  totalKeys: number;
  errorLogs: number;
  rowsEntered: number;
  rowsExited: number;
}

/**
 * A batch of CV recording snapshots sent from extension to MCP.
 * Contains multiple snapshots, pre-computed diffs, and logs.
 */
export interface CVRecordingBatch {
  batchId: string;
  appId: string;
  sessionId: string;

  // Time range of this batch
  startTime: number;
  endTime: number;

  // Snapshots captured in this batch
  snapshots: CVRecordingSnapshot[];

  // Pre-computed diffs between consecutive snapshots
  diffs: CVRecordingDiff[];

  // Lightweight summary for quick prioritization
  summary: CVRecordingBatchSummary;
}

/**
 * Notification payload sent when a batch is ready.
 * MCP can decide whether to pull the full batch based on this summary.
 */
export interface CVBatchNotification {
  batchId: string;
  appId: string;
  sessionId: string;
  snapshotCount: number;
  errorLogCount: number;
  timeRange: {
    start: number;
    end: number;
  };
}

/**
 * Payload for SetCVRecordingStream command (MCP → Extension).
 */
export interface SetCVRecordingStreamPayload {
  enabled: boolean;
  sessionId?: string;
  config?: {
    /** Recording preset: quick (minimal), detailed (more fields), full (everything) */
    preset?: 'quick' | 'detailed' | 'full';
    /** Track cell-level data */
    watchCells?: boolean;
    /** Capture animation frames for smooth/jump detection */
    captureAnimationFrames?: boolean;
    /** Wait time after key press before snapshot (ms) */
    settleTimeMs?: number;
    /** Batch size before auto-notification */
    batchSize?: number;
    /** Max time before batch notification (ms) */
    batchTimeoutMs?: number;
  };
}

/**
 * Payload for GetCVBatch request (MCP → Extension).
 */
export interface GetCVBatchRequest {
  batchId: string;
}

/**
 * Result from CV diagnostic engine analysis.
 */
export interface CVDiagnosticResult {
  type: string;
  severity: 'error' | 'warning' | 'info';
  confidence: 'definite' | 'likely' | 'possible';
  step: number;
  message: string;
  values?: Record<string, unknown>;
  suggestedFix?: string;
  /** Number of snapshots where this issue was detected (set by dedup pass). */
  occurrences?: number;
  /** Steps where this issue appeared (first 5, set by dedup pass). */
  steps?: number[];
}

/**
 * Notification payload sent when recording stops.
 */
export interface CVRecordingStoppedNotification {
  sessionId: string;
  appId: string;
  totalSnapshots: number;
  totalBatches: number;
  reason: 'user_stopped' | 'error' | 'timeout';
}
