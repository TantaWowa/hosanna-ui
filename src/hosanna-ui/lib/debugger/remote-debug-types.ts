/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../../async/AsyncApi';
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';

/**
 * Enum representing remote debug commands that can be sent or received.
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
  GetInstancePool = 'GetInstancePool',
  GetDeviceInfo = 'GetDeviceInfo',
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
  /** Extension: subtree roots hidden from debugger trees / simulator hit-testing */
  SetDebuggerHiddenSubtrees = 'SetDebuggerHiddenSubtrees',
  StartHighlighting = 'StartHighlighting',
  StopHighlighting = 'StopHighlighting',
  SendEvent = 'SendEvent',
  GetRegistry = 'GetRegistry',
  RemoveRegistry = 'RemoveRegistry',
  UpdateRegistry = 'UpdateRegistry',
  ClearRegistry = 'ClearRegistry',
  AddRegistryItem = 'AddRegistryItem',
  GetTextToSpeech = 'GetTextToSpeech',
  ToggleTextToSpeech = 'ToggleTextToSpeech',
  PauseTextToSpeech = 'PauseTextToSpeech',
  ResumeTextToSpeech = 'ResumeTextToSpeech',
  ClearTextToSpeechQueue = 'ClearTextToSpeechQueue',
  SetSceneOverflow = 'SetSceneOverflow',
  GetFragment = 'GetFragment',
  GetFragmentChildMappedProperties = 'GetFragmentChildMappedProperties',
  /** Navigation + route hints for automation (additive; no app behavior change). */
  GetDebugContext = 'GetDebugContext',
  /** Test-only readiness and capability handshake. */
  GetTestStatus = 'GetTestStatus',

  // focusManger
  GetFocusedView = 'GetFocusedView',
  SetFocusedView = 'SetFocusedView',
  SetHibernate = 'SetHibernate',
  SetWakeUp = 'SetWakeUp',
  SimulateKeyEvent = 'SimulateKeyEvent',
  SendKeyEvent = 'SendKeyEvent',
  /** Replay a timed sequence of scene-coordinate touch events through the native/canonical touch path. */
  SendTouchSequence = 'SendTouchSequence',
  HideSelectedElementHighlight = 'HideSelectedElementHighlight',

  // POST to device
  PostToDevice = 'PostToDevice',

  /** Returns app navigation structure (springboard sections/buttons or TabController tabs) for auto-discovery */
  GetAppStructure = 'GetAppStructure',

  /** Verify app is on expected screen (for navigation verification after navigate_to_target) */
  VerifyOnScreen = 'VerifyOnScreen',

  /** Returns a serializable focus graph for external BFS key-path planning */
  GetFocusGraph = 'GetFocusGraph',

  /** Web only: capture the root scene DOM as PNG (data URL in response). */
  CaptureScreenshot = 'CaptureScreenshot',

  /** Web only: full page reload via `location.reload()` (MCP / automation). */
  ReloadPage = 'ReloadPage',

  /** App → proxy: unsolicited notification when a physical/remote key is pressed. Used by interactive test recorders. */
  NotifyKeyEvent = 'NotifyKeyEvent',

  /** Enable/disable key event notifications for CV or screen recording. */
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
  /** Enable/disable lifecycle tracing to track viewPhase changes with timestamps. */
  SetLifecycleTracing = 'SetLifecycleTracing',
  /** Get view lifecycle debugging info (viewPhase, stuck duration, phase history). */
  GetViewLifecycle = 'GetViewLifecycle',
  /** Validate data bindings in a CollectionView cell against item data. */
  ValidateDataBindings = 'ValidateDataBindings',

  // Handler Tracing (for trace_handlers MCP tool)
  /** Enable/disable handler execution tracing to capture event handler calls and property changes. */
  SetHandlerTracing = 'SetHandlerTracing',
  /** Get the handler execution trace from recent handler invocations. */
  GetHandlerTrace = 'GetHandlerTrace',

  /** Returns flattened style keys from the app's AppConfig for autocompletion in the debugger extension. */
  GetStyles = 'GetStyles',

  /** Returns standalone hosanna-game runtime/menu/asset-bundle state. */
  GetGameDebugState = 'GetGameDebugState',
  GetGameControllerPairingState = 'GetGameControllerPairingState',
  OpenGameControllerPopup = 'OpenGameControllerPopup',
  CloseGameControllerPopup = 'CloseGameControllerPopup',
  SendGameControllerInput = 'SendGameControllerInput',
  ResetGameControllerPairings = 'ResetGameControllerPairings',

  /** File-system debugger commands for browsing tmp:/ and pkg:/. */
  GetFileSystemTree = 'GetFileSystemTree',
  GetFileSystemEntry = 'GetFileSystemEntry',
  ReadFileSystemFile = 'ReadFileSystemFile',
  RenameFileSystemEntry = 'RenameFileSystemEntry',
  DeleteFileSystemEntry = 'DeleteFileSystemEntry',

  // Lightweight CV Data Fetching (for efficient diff_state animation tracking)
  /**
   * Get row and cell data for specific CV rows (sliced by indices).
   * Much lighter than GetCollectionView (~114KB) when you only need specific rows.
   * Payload: { cv_hid?: string, row_indices?: number[] }
   * Response: { cv_hid, rows: [{ index, translation, rowLabel, cells: [{ index, translation, cellTitle, ... }] }] }
   */
  GetRowsSlice = 'GetRowsSlice',

  // CollectionView Row Lifecycle Tracing (for hibernation/restoration debugging)
  /**
   * Enable/disable CV row lifecycle tracing to track onEnterScreen/onExitScreen events.
   * For CustomViewRow, also tracks inner custom view hibernation/wake events.
   * Payload: { enabled?: boolean, cv_hid?: string, watch_row_indices?: number[] }
   */
  SetCVRowLifecycleTracing = 'SetCVRowLifecycleTracing',
  /**
   * Get the CV row lifecycle trace with recorded events.
   * Payload: { clear?: boolean }
   * Response: ICVRowLifecycleTrace
   */
  GetCVRowLifecycleTrace = 'GetCVRowLifecycleTrace',

  // Render Frequency Tracing (for render_frequency MCP tool)
  /**
   * Enable/disable render frequency tracing to capture high-frequency render() calls
   * and state cycling at both renderer (SG node) and view (BaseView) levels.
   * Payload: { enabled?: boolean, watch_hids?: string[], watch_renderer_types?: string[] }
   */
  SetRenderFrequencyTracing = 'SetRenderFrequencyTracing',
  /**
   * Get the render frequency trace with collected events and hotspot analysis.
   * Payload: { clear?: boolean }
   * Response: IRenderFrequencyTrace
   */
  GetRenderFrequencyTrace = 'GetRenderFrequencyTrace',

  // Performance Tracking compatibility aliases used by hosanna-tools
  /** Enable/disable performance tracking; aliases render-frequency tracing. */
  SetPerfTracing = 'SetPerfTracing',
  /** Get performance report; aliases render-frequency trace output. */
  GetPerfReport = 'GetPerfReport',
  /** Reset collected performance data. */
  ResetPerfData = 'ResetPerfData',
}

/**
 * Interface representing a remote debug command.
 */
export interface IRemoteDebugCommand {
  /** Optional unique identifier for the command. */
  id?: string;
  /** The command type. */
  command: RemoteDebugCommand;
  /** Optional data payload: string (JSON to parse) or pre-parsed object (e.g. from management server keypress endpoint). */
  message?: string | object;
  /** Minimum required extension version (semver format). Automatically included by RemoteDebugClient. */
  minExtensionVersion?: string;
}

/**
 * Enum representing the type of debug-selected item.
 */
export enum IDebugSelectedItemType {
  SGNode = 'SGNode',
  HSView = 'HSView',
  None = 'None',
}

/**
 * Interface representing a selected item for debugging.
 */
export interface IDebugSelectedItem {
  /** The unique identifier of the selected item. */
  id: string;
  /** The type of the selected item (SGNode, HSView, or None). */
  type: IDebugSelectedItemType;
  /** The view or node associated with the selected item. */
  view?: ISGNGroup | BaseView<ViewState>;
}

/**
 * Interface for the RFC 6455 WebSocket client API.
 * Which is implemented using the xml node WebSocketClient
 */
export interface IWebSocketClient extends ISGNNode {
  /** Event handlers */
  on_open: JsonData; // Called when connection opens
  on_close: string; // Called when connection closes
  on_message: JsonData; // Called when message is received
  on_error: JsonData; // Called when an error occurs

  /** Connection state constants */
  STATE_CONNECTING: number;
  STATE_OPEN: number;
  STATE_CLOSING: number;
  STATE_CLOSED: number;

  /** Current connection state */
  ready_state: number;

  /** Configuration fields */
  protocols: string[];
  headers: string[];
  secure: boolean;
  buffer_size: number;
  log_level: string;

  /** Control fields */
  open: string; // Set this to initiate a connection (e.g., "ws://ip:port")
  send: string[]; // Set this to send a message (array of 1 string)
  close: any[]; // Set this to close the socket (e.g., `[code, reason]`)
}

// ─────────────────────────────────────────────────────────────────────────────
// Focus Resolution Tracing Types (for diff_focus MCP tool)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Resolution method used to find the next focusable view.
 */
export type FocusResolutionMethod =
  | 'nextFocusMap'      // Resolved via nextFocusMap lookup
  | 'groupNavigation'   // Resolved by HGroup/VGroup/GridGroup internal navigation
  | 'customHandler'     // Resolved by onFindNextFocusable event handler
  | 'bubbleUp'          // Bubbled up to parent and resolved there
  | 'noResolution';     // No target found

/**
 * Layout type of the view that resolved focus.
 */
export type FocusLayoutType = 'hgroup' | 'vgroup' | 'gridgroup' | 'generic';

/**
 * Information about a view in the focus resolution trace.
 */
export interface IFocusViewInfo {
  _hid: string;
  id: string;
  name: string;  // Constructor name / component type
}

/**
 * Record of a nextFocusMap lookup attempt.
 */
export interface INextFocusMapHit {
  direction: 'Left' | 'Right' | 'Up' | 'Down';
  targetId: string;
  resolved: boolean;
  resolvedTo?: IFocusViewInfo;
  failureReason?: string;  // "target not found", "invisible", "canReceiveFocus=false"
}

/**
 * Record of a view in the bubble-up chain.
 */
export interface IBubbleChainEntry {
  _hid: string;
  id: string;
  type: string;  // Constructor name
  returned: 'undefined' | 'NextViewFocus.None' | 'NextViewFocus.Exit' | 'NextViewFocus.Maintain' | 'view';
}

/**
 * Record of a candidate view that was considered for focus.
 */
export interface IFocusCandidate {
  _hid: string;
  id: string;
  rejected: boolean;
  reason?: 'invisible' | 'canReceiveFocus=false' | 'outOfBounds';
}

/**
 * Complete trace of a focus resolution operation.
 */
export interface IFocusResolutionTrace {
  /** The key/direction that triggered this focus resolution */
  trigger: string;
  /** Timestamp when resolution started */
  startTime: number;
  /** Timestamp when resolution ended */
  endTime?: number;

  /** View that had focus before this navigation */
  focusBefore: IFocusViewInfo | null;
  /** View that has focus after this navigation */
  focusAfter: IFocusViewInfo | null;
  /** Whether focus actually changed */
  focusMoved: boolean;

  /** The view that resolved the focus target */
  resolvedBy: (IFocusViewInfo & {
    layoutType: FocusLayoutType;
  }) | null;

  /** How the focus target was resolved */
  method: FocusResolutionMethod;

  /** Details if resolved via nextFocusMap */
  nextFocusMapHit?: INextFocusMapHit;

  /** Chain of views consulted during bubble-up */
  bubbleChain: IBubbleChainEntry[];

  /** Candidate views that were considered (when show_candidates=true) */
  candidates?: IFocusCandidate[];
}

/**
 * Context information about the focus environment.
 */
export interface IFocusContext {
  /** The currently focused view */
  focusedView: IFocusViewInfo & {
    layoutType: FocusLayoutType;
    gridPosition?: { row: number; col: number };
  };

  /** The view managing focus for the focused view (parent with focus logic) */
  focusManager?: IFocusViewInfo & {
    nextFocusMap?: Record<string, string>;
  };

  /** Sibling views at the same level */
  siblings: Array<IFocusViewInfo & {
    isFocused: boolean;
    index: number;
    text?: string;
  }>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Render Tracing Types (for trace_render MCP tool)
// ─────────────────────────────────────────────────────────────────────────────

/** A single state mutation event */
export interface IRenderTraceStateMutation {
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
export interface IRenderTraceRebuild {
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
export interface IRenderTrace {
  enabled: boolean;
  startTime: number;
  endTime?: number;
  mutations: IRenderTraceStateMutation[];
  rebuilds: IRenderTraceRebuild[];
}

// ─────────────────────────────────────────────────────────────────────────────
// View Lifecycle Types (for inspect_lifecycle MCP tool)
// ─────────────────────────────────────────────────────────────────────────────
//
// ARCHITECTURE: Targeted ViewPhase Wrapping (Zero Overhead Design)
//
// Similar to render tracing, lifecycle tracing uses targeted wrapping:
// 1. Call SetLifecycleTracing with watch_hids to enable
// 2. We wrap the viewPhase setter on ONLY those views
// 3. Phase changes are timestamped for duration calculation
// 4. Call SetLifecycleTracing({ enabled: false }) to restore originals
//
// When tracing is DISABLED:
// - stuckDuration_ms will be undefined (no timestamps available)
// - stuckViews still reports views in Initial/Pending phase (snapshot)
//
// When tracing is ENABLED:
// - stuckDuration_ms shows how long the view has been in current phase
// - phaseHistory shows all phase transitions with timestamps
// ─────────────────────────────────────────────────────────────────────────────

/** Recorded phase change event (when lifecycle tracing is enabled) */
export interface IPhaseChangeEvent {
  timestamp: number;
  fromPhase: number;
  fromPhaseName: string;
  toPhase: number;
  toPhaseName: string;
}

/** Inner custom view state for CustomViewRow */
export interface ICustomViewInfo {
  viewPhase: number;
  viewPhaseName: string;
  rendererAttached: boolean;
  _hid: string;
  id: string;
  type: string;
}

export interface IViewLifecycleInfo {
  _hid: string;
  id: string;
  type: string;
  /** View phase: 0=Initial, 1=Pending, 2=Mounted, 3=Unmounted, 4=Hibernating */
  viewPhase: number;
  /** Human-readable phase name */
  viewPhaseName: string;
  /** Whether lifecycle tracing is currently enabled for this view */
  tracingEnabled: boolean;
  /**
   * How long the view has been in the current phase (ms).
   * Only available when lifecycle tracing is enabled for this view.
   */
  currentPhaseDuration_ms?: number;
  /**
   * Phase change history (when lifecycle tracing is enabled).
   * Shows all transitions since tracing was enabled.
   */
  phaseHistory?: IPhaseChangeEvent[];
  /** Number of children currently in view tree */
  childrenCount: number;
  /**
   * Views currently in Initial or Pending phase (not fully mounted).
   * When tracing is enabled, includes stuckDuration_ms.
   */
  stuckViews: Array<{
    _hid: string;
    id: string;
    viewPhase: number;
    viewPhaseName: string;
    /** Duration in current phase (only when tracing enabled for this view) */
    stuckDuration_ms?: number;
  }>;

  // ─────────────────────────────────────────────────────────────────────────
  // NEW: Renderer attachment state (for hibernation/restoration debugging)
  // ─────────────────────────────────────────────────────────────────────────

  /** Whether the view has a renderer attached (renderer !== undefined) */
  rendererAttached: boolean;
  /** _hid of the renderer's parent node (if renderer is attached to a parent) */
  rendererParentHid?: string;

  // ─────────────────────────────────────────────────────────────────────────
  // NEW: CV row state (when view is a CollectionView row)
  // ─────────────────────────────────────────────────────────────────────────

  /** For CV rows: whether the row is currently on screen */
  isOnScreen?: boolean;
  /** For CV rows: the row index in the CollectionView */
  rowIndex?: number;

  // ─────────────────────────────────────────────────────────────────────────
  // NEW: CustomViewRow inner view state
  // ─────────────────────────────────────────────────────────────────────────

  /** For CustomViewRow: state of the inner custom view */
  customViewInfo?: ICustomViewInfo;
}

// ─────────────────────────────────────────────────────────────────────────────
// Data Binding Validation Types (for validate_data MCP tool)
// ─────────────────────────────────────────────────────────────────────────────

export interface IDataBindingMismatch {
  binding: string;
  expectedField: string;
  suggestion?: string;
}

export interface IDataBindingValidation {
  cellHid: string;
  settingsKey: string;
  configBindings: string[];
  itemFields: string[];
  mismatches: IDataBindingMismatch[];
  unusedFields: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Handler Tracing Types (for trace_handlers MCP tool)
// ─────────────────────────────────────────────────────────────────────────────
//
// ARCHITECTURE: Targeted Handler Wrapping (Zero Overhead Design)
//
// Similar to render/lifecycle tracing, handler tracing uses dynamic wrapping:
// 1. Call SetHandlerTracing with watch_hids and handlers to trace
// 2. We wrap ONLY those specific views' handler methods
// 3. Handler calls are logged with event properties and property changes
// 4. Call SetHandlerTracing({ enabled: false }) to restore originals
//
// Key insights this tracing reveals:
// - event.view vs event.focusTarget (common confusion source)
// - getSubView calls and whether deep search was used
// - Property assignments made by the handler
// - Which parent handler might be overriding child handler effects
// ─────────────────────────────────────────────────────────────────────────────

/** Types of handlers that can be traced */
export type TracedHandlerName =
  | 'onFocusedChildChange'
  | 'onInputEvent'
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
  // when it is popped back out. Wrap these to debug pooled-view state leaks
  // (e.g. `firstPlayback` stuck at `false` across reuses, owned observables
  // retaining stale position/tracks).
  | 'onWillRelease'
  | 'onWillReuse';

/** Minimal view info for trace events */
export interface IHandlerTraceViewInfo {
  _hid: string;
  id: string;
  type?: string;
}

/** Record of a getSubView call during handler execution */
export interface IGetSubViewCall {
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
export interface IHandlerPropertyChange {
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
export interface IHandlerTraceEvent {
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
    view?: IHandlerTraceViewInfo;
    /** For focus events: the actually focused view (event.focusTarget) */
    focusTarget?: IHandlerTraceViewInfo;
    /** For key events: the key string */
    key?: string;
    /** For key events: whether the key is pressed down */
    pressed?: boolean;
    /** For onMount: the parent view being mounted to */
    parent?: IHandlerTraceViewInfo;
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
    /** For pool hooks: the InstancePool key (`_cacheKey`) so the trace can be
     *  correlated with InstancePool bookkeeping. Undefined if the view has never
     *  been through the pool. */
    cacheKey?: string;
  };
  /** All getSubView calls made during this handler execution */
  getSubViewCalls: IGetSubViewCall[];
  /** All property changes made during this handler execution */
  propertyChanges: IHandlerPropertyChange[];
  /** Duration of handler execution in ms */
  duration_ms: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Rows Slice Types (for GetRowsSlice / get_collection_view_slice MCP tool)
// ─────────────────────────────────────────────────────────────────────────────

export interface IRowSliceCell {
  index: number;
  _hid?: string;
  translation?: number[];
  viewStatus?: number;
  cellTitle?: string;
  cellContentId?: string;
}

export interface IRowSliceRow {
  index: number;
  _hid?: string;
  translation?: number[];
  rowLabel?: string;
  renderedListPosition?: number;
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
  isSticky?: boolean;
  parentTabGroupName?: string;
  tabGroupSelector?: boolean;
  tabGroupName?: string;
  focusStrategy?: number;
  selectedIndex?: number;
  isVariableWidth?: boolean;
  cellPositions?: number[];
  renderedCellCount?: number;
  numberOfItems?: number;
  cells: IRowSliceCell[];
}

export interface IRowsSliceResult {
  cv_hid: string;
  cv_id?: string;
  focusedRowIndex: number;
  focusedItemIndex: number;
  totalRowCount: number;
  requestedIndices: number[];
  virtualY?: number;
  targetVirtualY?: number;
  cvIsAnimating?: boolean;
  firstVisibleRow?: number;
  lastVisibleRow?: number;
  viewportHeight?: number;
  startIndices?: [number, number];
  targetIndices?: [number, number];
  rows: IRowSliceRow[];
}

/** Complete handler trace state */
export interface IHandlerTrace {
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
  events: IHandlerTraceEvent[];
}

// ─────────────────────────────────────────────────────────────────────────────
// CV Row Lifecycle Tracing Types (for trace_cv_rows MCP tool)
// ─────────────────────────────────────────────────────────────────────────────
//
// ARCHITECTURE: Targeted Row Method Wrapping (Zero Overhead Design)
//
// Similar to handler tracing, CV row lifecycle tracing uses dynamic wrapping:
// 1. Call SetCVRowLifecycleTracing with cv_hid and watch_row_indices
// 2. We wrap ONLY those specific rows' onEnterScreen/onExitScreen methods
// 3. For CustomViewRow: also wrap inner customView's hibernateView/wakeView
// 4. Row lifecycle events are logged with timestamps and CustomViewRow state
// 5. Call SetCVRowLifecycleTracing({ enabled: false }) to restore originals
//
// Key insights this tracing reveals:
// - When rows enter/exit screen during navigation
// - Whether CustomViewRow's inner view is properly hibernated/woken
// - Renderer attachment state at each lifecycle event
// - Missing onEnterScreen calls after restoration (bug detection)
// ─────────────────────────────────────────────────────────────────────────────

/** Types of CV row lifecycle events */
export type CVRowLifecycleEventType =
  | 'enterScreen'   // Row's onEnterScreen called
  | 'exitScreen'    // Row's onExitScreen called
  | 'mount'         // Row mounted
  | 'unmount'       // Row unmounted
  | 'hibernate'     // CustomViewRow's inner view hibernated
  | 'wake';         // CustomViewRow's inner view woken

/** CustomViewRow inner view state at time of event */
export interface ICVRowCustomViewState {
  /** View phase of the inner custom view */
  viewPhase: number;
  /** Human-readable phase name */
  viewPhaseName: string;
  /** Whether the inner view's renderer is attached */
  rendererAttached: boolean;
  /** The specific event on the inner view (if this event is about the inner view) */
  event?: 'mount' | 'unmount' | 'hibernate' | 'wake';
}

/** A single CV row lifecycle event */
export interface ICVRowLifecycleEvent {
  /** When the event occurred */
  timestamp: number;
  /** Row index in the CollectionView */
  rowIndex: number;
  /** _hid of the row */
  rowHid: string;
  /** Row type/class name (e.g., 'HorizontalRow', 'GridRow', 'CustomViewRow') */
  rowType: string;
  /** The lifecycle event that occurred */
  event: CVRowLifecycleEventType;
  /** For CustomViewRow: state of the inner custom view at time of event */
  customViewState?: ICVRowCustomViewState;
}

/** Complete CV row lifecycle trace */
export interface ICVRowLifecycleTrace {
  /** Whether tracing is currently enabled */
  enabled: boolean;
  /** _hid of the CollectionView being traced */
  cvHid: string;
  /** Row indices being watched */
  watchedRowIndices: number[];
  /** When tracing started */
  startTime: number;
  /** When tracing ended (if disabled) */
  endTime?: number;
  /** All recorded row lifecycle events */
  events: ICVRowLifecycleEvent[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Reference Integrity Types (for stale/orphaned reference detection)
// ─────────────────────────────────────────────────────────────────────────────
//
// PROBLEM: After hibernate/wake or pooling operations, views/rows may have
// renderer references pointing to stale or orphaned containers. The view
// reports rendererAttached=true but the parent no longer exists in the tree.
//
// These types enable automatic validation at multiple levels:
// - Per-view: Is the renderer's parent in the active tree?
// - Per-row (CV): Does the row's container reference match the CV's container?
// - Per-CV: Summary of all row reference issues
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Status of reference integrity validation.
 *
 * | Status | Meaning |
 * |--------|---------|
 * | valid | All references point to live, correct objects |
 * | stale | References exist but point to wrong/old objects (e.g., row→old container) |
 * | orphaned | Renderer attached but parent not in active tree |
 * | detached | Expected reference is null/undefined |
 */
export type ReferenceIntegrityStatus = 'valid' | 'stale' | 'orphaned' | 'detached';

/**
 * Reference integrity validation result for a single view.
 */
export interface IViewReferenceIntegrity {
  /** Overall status of the view's references */
  status: ReferenceIntegrityStatus;
  /** Whether the renderer's parent _hid exists in the active view tree */
  rendererParentExists: boolean;
  /** Class/type name of the renderer's parent node (if available) */
  rendererParentType?: string;
  /** Human-readable issue descriptions */
  issues: string[];
}

/**
 * Reference integrity validation result for a CollectionView row.
 * Checks whether the row's stored container reference matches the CV's current container.
 */
export interface IRowReferenceIntegrity {
  /** Overall status: 'valid' if container matches, 'stale' if mismatched */
  status: ReferenceIntegrityStatus;
  /** _hid of the row's stored container reference */
  containerHid: string | null;
  /** _hid of the CV's current container (expected value) */
  expectedContainerHid: string;
  /** Whether containerHid === expectedContainerHid */
  containerMatch: boolean;
  /** Human-readable issue descriptions */
  issues: string[];
}

/**
 * CV-level summary of reference integrity across all rows.
 */
export interface ICVReferenceIntegrity {
  /** Overall status: 'valid' if all rows match, 'stale' if any mismatch */
  status: ReferenceIntegrityStatus;
  /** Total number of rows in the CV */
  totalRows: number;
  /** Number of rows with valid container references */
  validRows: number;
  /** Number of rows with stale container references */
  staleRows: number;
  /** Indices of rows with stale references (for quick identification) */
  staleRowIndices: number[];
  /** Human-readable issue descriptions */
  issues: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Render Frequency Tracing Types (for render_frequency MCP tool)
// ─────────────────────────────────────────────────────────────────────────────
//
// ARCHITECTURE: Tracks two layers of the Hosanna stack
//
// 1. RENDERER LEVEL (SG Nodes like WebSGPoster, WebSGLabel):
//    - Wraps render() method to count calls
//    - Intercepts @sgField setters to detect which field triggered render()
//    - Detects state cycling (e.g., loadStatus: ready→loading→ready)
//
// 2. VIEW LEVEL (BaseView):
//    - Wraps setState() to count state changes
//    - Wraps getViews() to count rebuilds
//
// Key debugging insights:
// - High-frequency render() from animation (60/sec) triggering image reloads
// - @sgField setters that unnecessarily call render()
// - State cycling patterns that cause visual flicker
// ─────────────────────────────────────────────────────────────────────────────

/** A single renderer-level render() call event */
export interface IRendererCallEvent {
  timestamp: number;
  nodeHid: string;
  nodeType: string; // WebSGPoster, WebSGLabel, etc.
  /** Which @sgField triggered this render (if detected) */
  triggerField?: string;
  /** Link to the Hosanna view that owns this renderer */
  boundViewHid?: string;
}

/** A single view-level state event */
export interface IViewStateEvent {
  timestamp: number;
  viewHid: string;
  viewType: string; // ImageView, CollectionView, etc.
  eventType: 'setState' | 'getViews';
  /** For setState: which fields changed */
  changedFields?: string[];
}

/** Detected state cycling pattern (rapid A→B→A transitions) */
export interface IStateCycleEvent {
  targetHid: string;
  targetType: 'renderer' | 'view';
  field: string;
  /** Sequence of values observed during the cycle */
  valueSequence: unknown[];
  /** Frequency of cycles in Hz */
  frequencyHz: number;
  /** Number of complete A→B→A cycles observed */
  cycleCount: number;
}

/** Stats for a renderer (SG node) */
export interface IRendererStats {
  nodeHid: string;
  nodeType: string;
  boundViewHid?: string;
  boundViewId?: string;
  renderCount: number;
  rendersPerSecond: number;
  /** Map of trigger field to call count */
  triggerFields: Record<string, number>;
  stateCycles?: IStateCycleEvent[];
  isHotspot: boolean;
  /** Auto-generated diagnosis message */
  diagnosis?: string;
}

/** Stats for a view (BaseView) */
export interface IViewStats {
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
export interface IRenderFrequencyTrace {
  enabled: boolean;
  durationMs: number;
  startTime: number;
  endTime?: number;
  /** Hotspot threshold (calls/sec) used for classification */
  hotspotThreshold: number;
  // Renderer level
  rendererStats: IRendererStats[];
  rendererHotspots: IRendererStats[];
  rendererEventCount: number;
  // View level
  viewStats: IViewStats[];
  viewHotspots: IViewStats[];
  viewEventCount: number;
  // All detected cycles
  stateCycles: IStateCycleEvent[];
}

/**
 * Top-level reference warnings for GetDebugContext response.
 * Aggregates all reference issues across views and CVs.
 */
export interface IReferenceWarnings {
  /** Whether any reference issues were detected */
  hasIssues: boolean;
  /** Views with orphaned or invalid renderer references */
  viewIssues: Array<{
    _hid: string;
    id: string;
    status: ReferenceIntegrityStatus;
    issues: string[];
  }>;
  /** CVs with stale row container references */
  cvIssues: Array<{
    _hid: string;
    id: string;
    staleRowCount: number;
    staleRowIndices: number[];
    issues: string[];
  }>;
  /** Human-readable summary (e.g., "2 CVs have stale row references, 3 views orphaned") */
  summary: string;
}
