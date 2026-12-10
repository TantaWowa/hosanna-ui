export enum NavTab {
  Hosanna = 'hosanna',
  SGNode = 'sgNode',
  CollectionView = 'collectionView',
  Fragment = 'fragment',
  IoC = 'ioc',
  InstancePool = 'instancePool',
  SendEvent = 'sendEvent',
  Registry = 'registry',
  Styles = 'styles',
  Game = 'game',
  Device = 'device',
  FileSystem = 'fileSystem',
  Diagnostics = 'diagnostics',
  TextToSpeech = 'textToSpeech',
  Logs = 'logs',
  Settings = 'settings',
  ScreenRecorder = 'screenRecorder',
  GameOverview = 'gameOverview',
  GameSprites = 'gameSprites',
  GameLayers = 'gameLayers',
  GameControls = 'gameControls',
  GameLogs = 'gameLogs',
}

export enum WebSocketConnection {
  Device = 'device',
  Web = 'web',
}

export type ErrorItemType = {
  errorField: {
    Hosanna: string;
    SG: string;
  };
  errorType: string;
  error: {
    message: string;
    stack: string[];
  };
};

export type FileSystemNodeKind = 'device' | 'volume' | 'directory' | 'file' | 'unknown';

export type FileSystemNode = {
  id: string;
  path: string;
  name: string;
  kind: FileSystemNodeKind;
  children?: FileSystemNode[];
  stat?: Record<string, unknown>;
  mutable: boolean;
};

export type ErrorComponentType = {
  _hid: string;
  id: string;
  renderer_hid?: string;
  errors: ErrorItemType[];
};

export type IoCNode = {
  id: string;
  text: string;
  state: {
    opened: boolean;
  };
  type: string;
  children: IoCNode[];
  li_attr: {
    style: string;
  };
  a_attr: {
    style: string;
  };
  data: string;
};

export type RegistryNode = {
  id: string;
  key: string;
  value: unknown;
};

export type RegistryTreeNode = {
  id: string;
  key: string;
  label: string;
  value: unknown;
  children: RegistryTreeNode[];
  isLeaf: boolean;
  originalNode?: RegistryNode;
};

export type TextToSpeechItem = {
  text: string;
  priority?: number;
  [key: string]: string | number | boolean | undefined;
};

//collection view
export type CollectionViewItem = {
  id: string;
  _hid: string;
  type: 'collectionView';
  label: string; // "CollectionView" or "EPGView"
  focusedRowIndex: number;
  focusedItemIndex: number;
  rows: CollectionViewRowType[];
  renderer_hid?: string;
  isCompositeView: boolean;
  epgInfo?: {
    channelOverlayWidth: number;
    secondsToPixels: number;
    headerHeight: number;
    epgStartTimeInSeconds: number;
  };
  /** EPG time header row (not part of regular rows — lives on the time overlay) */
  timeHeaderRow?: CollectionViewRowType & { isTimeHeader?: boolean };
};

/** Fragment node from GetCollectionView API (cell.children) */
export type CollectionViewCellFragmentNode = {
  id?: string;
  _hid?: string;
  label?: string;
  children?: CollectionViewCellFragmentNode[];
};

export type CollectionViewRowCellType = {
  index: number;
  id: string;
  _hid?: string;
  label: string;
  type: 'cell';
  constructor: string;
  cacheKey: string;
  rowIndex: number;
  /** Fragment nodes from GetCollectionView API */
  children?: CollectionViewCellFragmentNode[];
  viewFragment?: {
    id: string;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    dataMap: Record<string, Record<string, any>>;
    view?: {
      id: string;
      _hid: string;
      constructor: string;
      children: {
        id: string;
        _hid: string;
        constructor: string;
      }[];
    };
  };
};

export type CollectionViewRowType = {
  index: number;
  id: string;
  _hid?: string;
  label: string;
  type: 'row';
  constructor: string;
  cells: CollectionViewRowCellType[];
  /** CustomViewRow: hosanna views (customView and its children) - same structure as fragment nodes */
  hosannaViews?: { id?: string; _hid?: string; label?: string; children?: unknown[] }[];
  /** Row header: fragment-based, label-based, or EPG channel label */
  header?: {
    type: 'fragment' | 'label' | 'channelLabel';
    id?: string;
    _hid?: string;
    label?: string;
    visible?: boolean;
    children?: CollectionViewCellFragmentNode[];
  };
  /** Whether this is the EPG time header row */
  isTimeHeader?: boolean;
};

// fragment
export type FragmentType = {
  id?: string;
  styleKey?: string;
  viewStatus?: string;
  dataMap?: Record<string, Record<string, unknown>>;
  view?: {
    id?: string;
    _hid?: string;
    constructor?: string;
    visible?: boolean;
    opacity?: number;
  };
  dataMapViewsById?: {
    key: string;
    view: {
      id?: string;
      _hid?: string;
      constructor?: string;
    };
  }[];
  /** Cell / holder that owns this fragment (used for CV tree navigation `frag_<cellHid>`). */
  owner?: {
    id: string;
    _hid: string;
    constructor?: string;
  };
  /** From GetFragment snapshot (focused row / cells). */
  rowIndex?: number;
  cellIndex?: number;
  rowTitle?: string;
};

export type FragmentCountsType = {
  availableFragmentsById: Record<string, unknown>;
  createdFragmentsById: Record<string, unknown>;
  total: number;
};

export type FragmentResponseType = {
  fragments: FragmentType[];
  fragmentCounts: FragmentCountsType;
};

// CV Recorder types
export interface CVSnapshotCell {
  index: number;
  translation: [number, number];
  viewStatus?: number;
  cellTitle?: string;
  cellContentId?: string;
}

export interface CVSnapshotRow {
  index: number;
  label: string;
  translation: [number, number];
  isOnScreen: boolean;
  renderedCellCount: number;
  numberOfItems: number;
  height?: number;
  isHidden?: boolean;
  isSticky?: boolean;
  parentTabGroupName?: string;
  tabGroupSelector?: boolean;
  tabGroupName?: string;
  isAnimating?: boolean;
  focusedIndex?: number;
  virtualPosition?: number;
  startIndex?: number;
  targetIndex?: number;
  direction?: number;
  renderedListPosition?: number;
  rowState?: number;
  cellSize?: [number, number];
  viewportWidth?: number;
  cells: CVSnapshotCell[];
}

export interface CVAnimFrame {
  timestamp_ms: number;
  rows: Array<{ index: number; y: number }>;
}

export type CVAnimVerdict = 'smooth' | 'jump' | 'no_change' | 'overshoot';

export interface CVSnapshot {
  step: number;
  timestamp: number;
  trigger: string;
  focusedRowIndex: number;
  focusedItemIndex: number;
  virtualY: number;
  targetVirtualY: number;
  firstVisibleRow: number;
  lastVisibleRow: number;
  viewportHeight: number;
  cvIsAnimating: boolean;
  rows: CVSnapshotRow[];
  animFrames?: CVAnimFrame[];
  animVerdict?: CVAnimVerdict;
}

export interface CVDiffCellChange {
  index: number;
  xDelta: number;
  yDelta: number;
  fieldChanges: Array<{ field: string; before: unknown; after: unknown }>;
}

export interface CVDiffRowChange {
  index: number;
  label: string;
  yDelta: number;
  enteredScreen: boolean;
  exitedScreen: boolean;
  cellCountBefore: number;
  cellCountAfter: number;
  fieldChanges: Array<{ field: string; before: unknown; after: unknown }>;
  cellChanges: CVDiffCellChange[];
}

export interface CVDiff {
  step: number;
  key: string;
  timestamp: number;
  deltaMs: number;
  focusChanged: boolean;
  focusedRowBefore: number;
  focusedRowAfter: number;
  focusedItemBefore: number;
  focusedItemAfter: number;
  virtualYBefore: number;
  virtualYAfter: number;
  virtualYDelta: number;
  rowChanges: CVDiffRowChange[];
}

export type CVRecorderRowMode = 'auto' | 'manual';
export type CVRecorderPreset = 'quick' | 'detailed' | 'full' | 'custom';

export const CV_ROW_FIELDS = ['translation', 'isOnScreen', 'renderedCellCount', 'numberOfItems', 'height', 'isHidden', 'isSticky', 'parentTabGroupName', 'tabGroupSelector', 'tabGroupName', 'isAnimating', 'focusedIndex', 'virtualPosition', 'startIndex', 'targetIndex', 'direction', 'renderedListPosition', 'rowState', 'cellSize', 'viewportWidth'] as const;
export type CVRowField = typeof CV_ROW_FIELDS[number];

export const CV_CELL_FIELDS = ['translation', 'viewStatus', 'cellTitle', 'cellContentId'] as const;
export type CVCellField = typeof CV_CELL_FIELDS[number];

export interface CVRecorderConfig {
  preset: CVRecorderPreset;
  rowMode: CVRecorderRowMode;
  manualRowIndices: number[];
  watchCells: boolean;
  captureAnimationFrames: boolean;
  rowFields: CVRowField[];
  cellFields: CVCellField[];
  settleTimeMs: number;
  /** When true, recording batches are streamed to MCP for AI agent analysis */
  streamToMcp: boolean;
}

export type CVRecorderState = 'idle' | 'configuring' | 'recording' | 'stopped';

export interface CVDiagnosticCheck {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  message: string;
  /** Where the diagnostic came from. Defaults to 'local' for backwards compat. */
  source?: 'local' | 'mcp';
  /** Suggested fix from MCP diagnostic engine. */
  suggestedFix?: string;
  /** Confidence level from MCP engine. */
  confidence?: 'definite' | 'likely' | 'possible';
  /** Number of snapshots where this issue was detected (deduped). */
  occurrences?: number;
  /** Steps where this issue appeared (first 5). */
  steps?: number[];
}

// focus manager
export type FocusedElementType = {
  id: string;
  _hid: string;
  name: string;
};
 export interface ViewElement {
  id?: string;
  _hid?: string;
  label: string;
  type?: string;
  dataMap?: Record<string, Record<string, unknown>>;
  children?: ViewElement[];
  isCompositeView?: boolean;
 }
 export interface FragmentElement {
  id?: string;
  _hid?: string;
  type: 'fragment';
  label: string;
  dataMap?: Record<string, Record<string, unknown>>;
  styleKey?: string;
  view?: ViewElement;
  dataMapViewsById?: ViewElement[];
  isCompositeView?: boolean;
 }

// Screen Recorder types
export interface ScreenSnapshotFocus {
  _hid: string;
  id: string;
  name: string;
}

export interface ScreenSnapshotNav {
  selectedTabId: string;
  activeScreenId: string;
  stackDepth: number;
  dialogOpen: boolean;
}

export interface ScreenSnapshotCV {
  _hid: string;
  focusedRowIndex: number;
  focusedItemIndex: number;
  virtualY: number;
  firstVisibleRow: number;
  lastVisibleRow: number;
  rows: Array<{
    index: number;
    label: string;
    y: number;
    isOnScreen: boolean;
    renderedCellCount: number;
    numberOfItems: number;
  }>;
}

export interface ScreenHandlerEvent {
  handler: string;
  viewHid: string;
  viewId: string;
  eventData?: { key?: string; focusTarget?: string };
  propertyWrites?: Array<{ field: string; value: unknown }>;
}

export interface ScreenRenderTrace {
  mutationCount: number;
  rebuildCount: number;
  mutations?: Array<{ viewId: string; fields: string[] }>;
}

export interface ScreenSnapshot {
  appId?: string;
  appType?: 'web' | 'device';
  step: number;
  timestamp: number;
  trigger: string;
  focus: ScreenSnapshotFocus;
  navigation?: ScreenSnapshotNav;
  cv?: ScreenSnapshotCV;
  watchedViews?: Record<string, Record<string, unknown>>;
  watchedSGNodes?: Record<string, Record<string, unknown>>;
  handlerEvents?: ScreenHandlerEvent[];
  renderTrace?: ScreenRenderTrace;
}

export interface ScreenDiffNavChanges {
  tabChanged?: { before: string; after: string };
  screenChanged?: { before: string; after: string };
  stackChanged?: { before: number; after: number };
  dialogChanged?: { before: boolean; after: boolean };
}

export type ScreenTransitionType = 'push' | 'pop' | 'tab-switch' | 'screen-change' | null;

export interface ScreenDiff {
  step: number;
  key: string;
  deltaMs: number;
  focusChanged: boolean;
  focusBefore: { id: string; name: string };
  focusAfter: { id: string; name: string };
  navChanged: boolean;
  navChanges?: ScreenDiffNavChanges;
  transitionType: ScreenTransitionType;
  cvChanged: boolean;
  cvDiff?: {
    focusedRowDelta: number;
    focusedItemDelta: number;
    virtualYDelta: number;
  };
  viewChanges?: Record<string, Record<string, { before: unknown; after: unknown }>>;
  sgNodeChanges?: Record<string, Record<string, { before: unknown; after: unknown }>>;
  handlerCount: number;
  handlerEvents?: ScreenHandlerEvent[];
  renderMutations: number;
  renderRebuilds: number;
}

export type ScreenRecorderCVMode = 'auto' | 'off' | 'always';
export type ScreenRecorderPreset = 'focusOnly' | 'cvDebug' | 'fullDebug' | 'custom';

export interface ScreenRecorderConfig {
  preset: ScreenRecorderPreset;
  cvMode: ScreenRecorderCVMode;
  cvRowMode: CVRecorderRowMode;
  cvManualRowIndices: number[];
  watchCells: boolean;
  cvRowFields: CVRowField[];
  cvCellFields: CVCellField[];
  watchViewHids: string[];
  watchSGNodeIds: string[];
  watchProperties: string[];
  includeStateFields: boolean;
  enableHandlerTracing: boolean;
  enableRenderTracing: boolean;
  settleTimeMs: number;
  triggerMode: 'keyEvent' | 'polling';
  pollingIntervalMs: number;
}

export type ScreenRecorderState = 'idle' | 'configuring' | 'recording' | 'stopped';

export interface ScreenRecordingSummary {
  duration: number;
  stepCount: number;
  focusChanges: number;
  tabSwitches: number;
  cvScrolls: number;
  pushPops: number;
  totalHandlerEvents: number;
  totalRenderMutations: number;
  focusPath: string[];
  screensVisited: string[];
  warnings: string[];
}

/**
 * Structured diagnostic for pooled views whose watched fields survived a navigation
 * round-trip (dismiss → re-present) with identical values. Indicates the view was
 * likely reused from InstancePool without a proper onWillReuse reset.
 *
 * Required recorder config: at least one entry in `watchViewHids` so we have a
 * before / after snapshot to compare.
 */
export interface PooledViewStaleFieldWarning {
  type: 'pooled-view-retained-state';
  severity: 'warning';
  /** Higher when more fields carry over (>= 3 = likely, 2 = possible). */
  confidence: 'likely' | 'possible';
  /** _hid of the watched view. */
  viewHid: string;
  /** Step index where the re-presentation was captured (view re-entered watchedViews). */
  step: number;
  /** [beforeDismissStep, afterRePresentStep] — the round-trip endpoints. */
  roundTripSteps: [number, number];
  /** Fields whose values match bit-for-bit across the round-trip. */
  retainedFields: Array<{ field: string; value: unknown }>;
  message: string;
  suggestedFix: string;
}
