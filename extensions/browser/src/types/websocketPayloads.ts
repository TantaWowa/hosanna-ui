import { WebSocketMessageEnum } from './index';
import type { CustomEvent } from './index';

// =============================================================================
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
  /** When type is CV: _hid used for tree selection (cell _hid from GetCollectionView tree). Omitted when app sends SG node _hid. */
  cvTreeHid?: string;
  fragmentId?: string;
  highlightCell?: boolean;
  scrollToNode?: boolean;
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
  fragmentId?: string;
}

export interface ISetSGFieldsPayload {
  id: string;
  _hid?: string;
  path: string;
  field: string;
  value: unknown;
}

// =============================================================================
// Other payload interfaces
// =============================================================================

export interface ISetHighlightingEnabledPayload {
  enabled: boolean;
}

export interface IGetIoCDetailsPayload {
  id: string;
  path: string;
}

export interface ISetSceneOverflowPayload {
  value: boolean;
}

export interface ISetDebuggerHiddenSubtreesPayload {
  hiddenRootHids: string[];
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

export interface ISetHandlerTracingPayload {
  enabled?: boolean;
  watch_hids?: string[];
  handlers?: TracedHandlerName[];
  track_property_changes?: boolean;
  track_getSubView?: boolean;
}

export interface ISetRenderTracingPayload {
  enabled?: boolean;
  watch_hids?: string[];
}

export interface IGetHandlerTracePayload {
  clear?: boolean;
}

export interface IGetRowsSlicePayload {
  cv_hid?: string;
  row_indices?: number[];
  include_cells?: boolean;
  max_cells_per_row?: number;
  include_cell_identity?: boolean;
  include_cell_translation?: boolean;
}

export interface ISimulateKeyEventPayload {
  type: 'coordinates' | 'id';
  data: { x: number; y: number } | string;
}

export interface ISendKeyEventPayload {
  key: string;
  pressed: boolean;
}

export interface IOpenGameControllerPopupPayload {
  count?: number;
  playerIndex?: number;
}

export type GameControllerInputPhase = 'press' | 'held' | 'release' | 'axis';

export interface ISendGameControllerInputPayload {
  playerIndex?: number;
  control?: string;
  phase?: GameControllerInputPhase;
  x?: number;
  y?: number;
}

export type TracedHandlerName =
  | 'onFocusedChildChange'
  | 'onInputEvent'
  | 'onFocus'
  | 'onBlur'
  | 'onMount'
  | 'onUnmount'
  | 'onAppear'
  | 'onDisappear'
  | 'hibernateView'
  | 'wakeView'
  | 'onWillRelease'
  | 'onWillReuse';

export interface ISetFocusTracingPayload {
  enabled?: boolean;
  recordCandidates?: boolean;
}

export interface ISetLifecycleTracingPayload {
  enabled?: boolean;
  watch_hids?: string[];
}

export interface IGetViewLifecyclePayload {
  _hid?: string;
  include_children?: boolean;
}

export interface IValidateDataBindingsPayload {
  cv_hid?: string;
  row_index?: number;
  cell_index?: number;
}

export interface ISetPerfTracingPayload {
  enabled?: boolean;
  watch_hids?: string[];
}

export interface ISetCVRowLifecycleTracingPayload {
  enabled?: boolean;
  cv_hid?: string;
  watch_row_indices?: number[];
}

export interface IGetCVRowLifecycleTracePayload {
  clear?: boolean;
}

export interface ISetRenderFrequencyTracingPayload {
  enabled?: boolean;
  watch_hids?: string[];
  watch_renderer_types?: string[];
  hotspot_threshold?: number;
}

export interface IGetRenderFrequencyTracePayload {
  clear?: boolean;
}

export interface IGetFileSystemTreePayload {
  root?: string;
  maxDepth?: number;
}

export interface IGetFileSystemEntryPayload {
  path: string;
}

export interface IReadFileSystemFilePayload {
  path: string;
  maxBytes?: number;
}

export interface IRenameFileSystemEntryPayload {
  fromPath: string;
  toPath: string;
}

export interface IDeleteFileSystemEntryPayload {
  path: string;
  recursive?: boolean;
}

// =============================================================================
// WebSocketPayloadMap - maps each message type to its payload (or void)
// =============================================================================

export type WebSocketPayloadMap = {
  [WebSocketMessageEnum.Connect]: void;
  [WebSocketMessageEnum.Initial]: void;
  [WebSocketMessageEnum.ServerError]: void;
  [WebSocketMessageEnum.Status]: void;
  [WebSocketMessageEnum.GetHsViews]: void;
  [WebSocketMessageEnum.GetHsViewByHid]: IGetHsViewByHidPayload;
  [WebSocketMessageEnum.GetSGViews]: void;
  [WebSocketMessageEnum.GetSGViewById]: IGetSGViewByIdPayload;
  [WebSocketMessageEnum.FindSGNodeForHosannaView]: IFindSGNodePayload;
  [WebSocketMessageEnum.GetIoCDetails]: IGetIoCDetailsPayload;
  [WebSocketMessageEnum.GetIOC]: void;
  [WebSocketMessageEnum.SetIoCFields]: ISetIoCFieldsPayload;
  [WebSocketMessageEnum.GetInstancePool]: void;
  [WebSocketMessageEnum.GetDeviceInfo]: void;
  [WebSocketMessageEnum.GetNativeViewHierarchy]: void;
  [WebSocketMessageEnum.SetHSFields]: ISetHSFieldsPayload;
  [WebSocketMessageEnum.SetSGFields]: ISetSGFieldsPayload;
  [WebSocketMessageEnum.RokuConnected]: void;
  [WebSocketMessageEnum.SelectItem]: ISelectItemPayload;
  [WebSocketMessageEnum.SetError]: void;
  [WebSocketMessageEnum.HighlightItem]: IHighlightItemPayload;
  [WebSocketMessageEnum.HighlightElementByHid]: IHighlightElementByHidPayload;
  [WebSocketMessageEnum.SetHighlightingEnabled]: ISetHighlightingEnabledPayload;
  [WebSocketMessageEnum.HighlightItemSelect]: IHighlightItemSelectPayload;
  [WebSocketMessageEnum.StartHighlighting]: void;
  [WebSocketMessageEnum.StopHighlighting]: void;
  [WebSocketMessageEnum.SendEvent]: CustomEvent;
  [WebSocketMessageEnum.GetRegistry]: void;
  [WebSocketMessageEnum.RemoveRegistry]: IRemoveRegistryPayload;
  [WebSocketMessageEnum.UpdateRegistry]: IUpdateRegistryPayload;
  [WebSocketMessageEnum.ClearRegistry]: void;
  [WebSocketMessageEnum.AddRegistryItem]: IAddRegistryItemPayload;
  [WebSocketMessageEnum.GetTextToSpeech]: void;
  [WebSocketMessageEnum.ToggleTextToSpeech]: void;
  [WebSocketMessageEnum.PauseTextToSpeech]: void;
  [WebSocketMessageEnum.ResumeTextToSpeech]: void;
  [WebSocketMessageEnum.ClearTextToSpeechQueue]: void;
  [WebSocketMessageEnum.SendLogs]: void;
  [WebSocketMessageEnum.GetCollectionView]: void;
  [WebSocketMessageEnum.GetCollectionViewDetailsByIndex]: IGetCollectionViewDetailsByIndexPayload;
  [WebSocketMessageEnum.GetCollectionViewDetails]: IGetCollectionViewDetailsPayload;
  [WebSocketMessageEnum.SetCollectionViewFields]: ISetHSFieldsPayload;
  [WebSocketMessageEnum.SetCollectionViewFieldsByIndex]: ISetCollectionViewFieldsByIndexPayload;
  [WebSocketMessageEnum.RefreshCollectionView]: void;
  [WebSocketMessageEnum.GetFragment]: void;
  [WebSocketMessageEnum.GetFragmentChildMappedProperties]: IGetFragmentChildMappedPropertiesPayload;
  [WebSocketMessageEnum.GetFocusedView]: void;
  [WebSocketMessageEnum.SetFocusedView]: ISetFocusedViewPayload;
  [WebSocketMessageEnum.SetHibernate]: ISetHibernatePayload;
  [WebSocketMessageEnum.SetWakeUp]: ISetWakeUpPayload;
  [WebSocketMessageEnum.SimulateKeyEvent]: ISimulateKeyEventPayload;
  [WebSocketMessageEnum.PostToDevice]: IPostToDevicePayload;
  [WebSocketMessageEnum.HideSelectedElementHighlight]: void;
  [WebSocketMessageEnum.SetSceneOverflow]: ISetSceneOverflowPayload;
  [WebSocketMessageEnum.SetDebuggerHiddenSubtrees]: ISetDebuggerHiddenSubtreesPayload;
  [WebSocketMessageEnum.GetStyles]: void;
  [WebSocketMessageEnum.GetRowsSlice]: IGetRowsSlicePayload;
  [WebSocketMessageEnum.GetFileSystemTree]: IGetFileSystemTreePayload | void;
  [WebSocketMessageEnum.GetFileSystemEntry]: IGetFileSystemEntryPayload;
  [WebSocketMessageEnum.ReadFileSystemFile]: IReadFileSystemFilePayload;
  [WebSocketMessageEnum.RenameFileSystemEntry]: IRenameFileSystemEntryPayload;
  [WebSocketMessageEnum.DeleteFileSystemEntry]: IDeleteFileSystemEntryPayload;
  [WebSocketMessageEnum.SendKeyEvent]: ISendKeyEventPayload;
  [WebSocketMessageEnum.NotifyKeyEvent]: void;
  [WebSocketMessageEnum.SetKeyEventNotifications]: { enabled: boolean };
  [WebSocketMessageEnum.GetDebugContext]: void;
  [WebSocketMessageEnum.GetAppStructure]: void;
  [WebSocketMessageEnum.GetTestStatus]: void;
  [WebSocketMessageEnum.SendTouchSequence]: {
    coordinateSpace?: 'scene';
    pointerId?: number;
    pointerType?: string;
    events: Array<{
      phase: 'start' | 'move' | 'end' | 'cancel';
      x: number;
      y: number;
      atMs: number;
    }>;
  };
  [WebSocketMessageEnum.VerifyOnScreen]: void;
  [WebSocketMessageEnum.GetFocusGraph]: void;
  [WebSocketMessageEnum.CaptureScreenshot]: void;
  [WebSocketMessageEnum.ReloadPage]: void;
  [WebSocketMessageEnum.SetFocusTracing]: ISetFocusTracingPayload;
  [WebSocketMessageEnum.GetFocusResolutionTrace]: void;
  [WebSocketMessageEnum.SetHandlerTracing]: ISetHandlerTracingPayload;
  [WebSocketMessageEnum.GetHandlerTrace]: IGetHandlerTracePayload;
  [WebSocketMessageEnum.SetRenderTracing]: ISetRenderTracingPayload;
  [WebSocketMessageEnum.GetRenderTrace]: void;
  [WebSocketMessageEnum.SetLifecycleTracing]: ISetLifecycleTracingPayload;
  [WebSocketMessageEnum.GetViewLifecycle]: IGetViewLifecyclePayload;
  [WebSocketMessageEnum.ValidateDataBindings]: IValidateDataBindingsPayload;
  [WebSocketMessageEnum.GetGameDebugState]: void;
  [WebSocketMessageEnum.GetGameControllerPairingState]: void;
  [WebSocketMessageEnum.OpenGameControllerPopup]: IOpenGameControllerPopupPayload | void;
  [WebSocketMessageEnum.CloseGameControllerPopup]: void;
  [WebSocketMessageEnum.SendGameControllerInput]: ISendGameControllerInputPayload;
  [WebSocketMessageEnum.ResetGameControllerPairings]: void;
  [WebSocketMessageEnum.SetPerfTracing]: ISetPerfTracingPayload;
  [WebSocketMessageEnum.GetPerfReport]: void;
  [WebSocketMessageEnum.ResetPerfData]: void;
  [WebSocketMessageEnum.SetCVRowLifecycleTracing]: ISetCVRowLifecycleTracingPayload;
  [WebSocketMessageEnum.GetCVRowLifecycleTrace]: IGetCVRowLifecycleTracePayload | void;
  [WebSocketMessageEnum.SetRenderFrequencyTracing]: ISetRenderFrequencyTracingPayload;
  [WebSocketMessageEnum.GetRenderFrequencyTrace]: IGetRenderFrequencyTracePayload | void;

  // CV Recording Streaming (MCP integration)
  [WebSocketMessageEnum.NotifyBatchReady]: ICVBatchNotificationPayload;
  [WebSocketMessageEnum.GetCVBatch]: IGetCVBatchPayload;
  [WebSocketMessageEnum.SetCVRecordingStream]: ISetCVRecordingStreamPayload;
  [WebSocketMessageEnum.NotifyRecordingStopped]: IRecordingStoppedPayload;
};

// =============================================================================
// CV Recording payload interfaces
// =============================================================================

/** Notification payload sent when a batch is ready */
export interface ICVBatchNotificationPayload {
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

/** Request to pull a batch by ID */
export interface IGetCVBatchPayload {
  batchId: string;
}

/** Control CV recording streaming */
export interface ISetCVRecordingStreamPayload {
  enabled: boolean;
  sessionId?: string;
  config?: {
    preset?: 'quick' | 'detailed' | 'full';
    watchCells?: boolean;
    captureAnimationFrames?: boolean;
    settleTimeMs?: number;
    batchSize?: number;
    batchTimeoutMs?: number;
  };
}

/** Notification sent when recording stops */
export interface IRecordingStoppedPayload {
  sessionId: string;
  appId: string;
  totalSnapshots: number;
  totalBatches: number;
  reason: 'user_stopped' | 'error' | 'timeout';
}
