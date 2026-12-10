import type { ErrorItemType } from './store';

export interface TreeNodeData {
  id: string;
  _hid: string;
  itemType: string;
  label: string;
  children: TreeNodeData[];
  item: {
    state: Record<string, unknown>;
    allClassFields: Record<string, unknown>;
    summaryInfo: Record<string, unknown>;
  };
  errors: ErrorItemType[];
}

export type ShortTreeNodeType = {
  id: string;
  _hid: string;
  label: string;
  children: ShortTreeNodeType[];
  isCompositeView: boolean;
};

export type WebSocketMessage = {
  command: WebSocketMessageEnum;
  message: string;
  /** Source app identifier injected by the relay. */
  appId?: string;
  minExtensionVersion?: string;
  /** Set when inbound validation fails; handlers may bail */
  validationFailed?: boolean;
};

export enum WebSocketMessageEnum {
  Connect = 'Connect',
  Initial = 'Initial',
  ServerError = 'ServerError',
  Status = 'Status',
  GetHsViews = 'GetHsViews',
  GetHsViewByHid = 'GetHsViewByHid',
  GetSGViews = 'GetSGViews',
  GetSGViewById = 'GetSGViewById',
  FindSGNodeForHosannaView = 'FindSGNodeForHosannaView',
  GetIoCDetails = 'GetIoCDetails',
  GetIOC = 'GetIOC',
  SetIoCFields = 'SetIoCFields',
  GetInstancePool = 'GetInstancePool',
  GetDeviceInfo = 'GetDeviceInfo',
  GetNativeViewHierarchy = 'GetNativeViewHierarchy',
  SetHSFields = 'SetHSFields',
  SetSGFields = 'SetSGFields',
  RokuConnected = 'RokuConnected',
  SelectItem = 'SelectItem',
  SetError = 'SetError',
  HighlightItem = 'HighlightItem',
  HighlightElementByHid = 'HighlightElementByHid',
  SetHighlightingEnabled = 'SetHighlightingEnabled',
  HighlightItemSelect = 'HighlightItemSelect',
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
  SendLogs = 'SendLogs',
  GetCollectionView = 'GetCollectionView',
  GetCollectionViewDetailsByIndex = 'GetCollectionViewDetailsByIndex',
  GetCollectionViewDetails = 'GetCollectionViewDetails',
  SetCollectionViewFields = 'SetCollectionViewFields',
  SetCollectionViewFieldsByIndex = 'SetCollectionViewFieldsByIndex',
  RefreshCollectionView = 'RefreshCollectionView',
  GetFragment = 'GetFragment',
  GetFragmentChildMappedProperties = 'GetFragmentChildMappedProperties',

  // focusmanager
  GetFocusedView = 'GetFocusedView',
  SetFocusedView = 'SetFocusedView',

  // hibernate
  SetHibernate = 'SetHibernate',

  //wakeup
  SetWakeUp = 'SetWakeUp',

  // simulate key event
  SimulateKeyEvent = 'SimulateKeyEvent',

  // POST to device
  PostToDevice = 'PostToDevice',

  // hide selected element highlight
  HideSelectedElementHighlight = 'HideSelectedElementHighlight',

  // scene overflow set state
  SetSceneOverflow = 'SetSceneOverflow',

  /** Sync debugger subtree hide list to app for simulator / hit-test filtering */
  SetDebuggerHiddenSubtrees = 'SetDebuggerHiddenSubtrees',

  /** Fetch flattened style keys from AppConfig for autocompletion */
  GetStyles = 'GetStyles',

  /** File system debugger commands */
  GetFileSystemTree = 'GetFileSystemTree',
  GetFileSystemEntry = 'GetFileSystemEntry',
  ReadFileSystemFile = 'ReadFileSystemFile',
  RenameFileSystemEntry = 'RenameFileSystemEntry',
  DeleteFileSystemEntry = 'DeleteFileSystemEntry',

  /** Lightweight CV row/cell data for specific row indices (same as MCP GetRowsSlice) */
  GetRowsSlice = 'GetRowsSlice',

  /** Navigation context: tab, screen, stack depth, dialog state (MCP command) */
  GetDebugContext = 'GetDebugContext',

  /** Returns app navigation structure for springboard/tab/nav-controller automation. */
  GetAppStructure = 'GetAppStructure',

  /** Test-runtime readiness and touch automation shared with hst. */
  GetTestStatus = 'GetTestStatus',
  SendTouchSequence = 'SendTouchSequence',

  /** Verify the app is on an expected screen. */
  VerifyOnScreen = 'VerifyOnScreen',

  /** Returns serializable focus graph data for key-path planning. */
  GetFocusGraph = 'GetFocusGraph',

  /** Web only: capture root scene DOM as a PNG data URL. */
  CaptureScreenshot = 'CaptureScreenshot',

  /** Web only: reload the connected page. */
  ReloadPage = 'ReloadPage',

  /** App push: key event notification on each key press (used by recorders) */
  SendKeyEvent = 'SendKeyEvent',

  /** App push: key press notification from FocusManager (sent on every keydown when notifications enabled) */
  NotifyKeyEvent = 'NotifyKeyEvent',

  /** Enable/disable key event notifications from the app (must send before recording) */
  SetKeyEventNotifications = 'SetKeyEventNotifications',

  /** Enable/disable handler execution tracing */
  SetHandlerTracing = 'SetHandlerTracing',
  /** Get recorded handler execution trace events */
  GetHandlerTrace = 'GetHandlerTrace',

  /** Enable/disable focus resolution tracing */
  SetFocusTracing = 'SetFocusTracing',
  /** Get focus resolution trace from recent focus navigation */
  GetFocusResolutionTrace = 'GetFocusResolutionTrace',

  /** Enable/disable render tracing (state mutations + rebuilds) */
  SetRenderTracing = 'SetRenderTracing',
  /** Get render trace (mutations + rebuilds) */
  GetRenderTrace = 'GetRenderTrace',

  /** Enable/disable lifecycle tracing */
  SetLifecycleTracing = 'SetLifecycleTracing',
  /** Get view lifecycle state and stuck-view diagnostics */
  GetViewLifecycle = 'GetViewLifecycle',
  /** Validate CollectionView cell bindings against item data */
  ValidateDataBindings = 'ValidateDataBindings',

  /** Returns standalone hosanna-game runtime/menu/asset-bundle state */
  GetGameDebugState = 'GetGameDebugState',
  /** Returns HS2D controller pairing/socket state */
  GetGameControllerPairingState = 'GetGameControllerPairingState',
  /** Opens browser controller popup windows for HS2D games */
  OpenGameControllerPopup = 'OpenGameControllerPopup',
  /** Closes browser controller popup windows for HS2D games */
  CloseGameControllerPopup = 'CloseGameControllerPopup',
  /** Sends synthetic HS2D controller input */
  SendGameControllerInput = 'SendGameControllerInput',
  /** Clears HS2D controller pairings */
  ResetGameControllerPairings = 'ResetGameControllerPairings',

  /** Enable/disable performance tracking aliases used by hosanna-tools */
  SetPerfTracing = 'SetPerfTracing',
  /** Get performance report alias used by hosanna-tools */
  GetPerfReport = 'GetPerfReport',
  /** Reset performance report data alias used by hosanna-tools */
  ResetPerfData = 'ResetPerfData',

  /** Enable/disable CV row lifecycle tracing */
  SetCVRowLifecycleTracing = 'SetCVRowLifecycleTracing',
  /** Get CV row lifecycle trace */
  GetCVRowLifecycleTrace = 'GetCVRowLifecycleTrace',

  /** Enable/disable render frequency tracing */
  SetRenderFrequencyTracing = 'SetRenderFrequencyTracing',
  /** Get render frequency trace */
  GetRenderFrequencyTrace = 'GetRenderFrequencyTrace',

  // =========================================================================
  // CV Recording Streaming (for passive observation debugging via MCP)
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

export enum CollectionViewElementType {
  Row = 'row',
  Cell = 'cell',
  CollectionView = 'collectionView',
}

export interface CustomEvent {
  type: string;
  data: Record<string, unknown>;
}

/** hosannaCommand data shape. mediaType and contentId are required; full and root_id are optional. */
export interface IHosannaCommandData {
  mediaType: 'hosannaCommand';
  contentId: string;
  /** When true, print commands include full node state/fields. */
  full?: boolean;
  /** _hid of the element to use as root for printHSTree/printSGTree/printFullTree. */
  root_id?: string;
}
