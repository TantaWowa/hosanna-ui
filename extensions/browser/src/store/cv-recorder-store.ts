import { create } from 'zustand';
import type {
  CVSnapshot,
  CVDiff,
  CVRecorderConfig,
  CVRecorderState,
  CVDiagnosticCheck,
  CVRecorderPreset,
} from '../types/store';
import { computeDiffs } from '../features/CollectionViewPanel/CVDiffEngine';

interface CVRecorderStore {
  state: CVRecorderState;
  config: CVRecorderConfig;
  snapshots: CVSnapshot[];
  diffs: CVDiff[];
  diagnosticResults: CVDiagnosticCheck[][] | null;
  recordingStartTime: number;

  setState: (state: CVRecorderState) => void;
  setConfig: (config: Partial<CVRecorderConfig>) => void;
  applyPreset: (preset: CVRecorderPreset) => void;
  addSnapshot: (snapshot: CVSnapshot) => void;
  startRecording: () => void;
  stopRecording: () => void;
  setDiagnosticResults: (results: CVDiagnosticCheck[][]) => void;
  reset: () => void;
}

// isSticky / parentTabGroupName / tabGroupSelector / tabGroupName included at every preset:
// they're tiny and critical for the diagnostic engine to distinguish tab-switch row hides from
// real row-vanished bugs (e.g. sticky-row cell reparent drift).
const QUICK_ROW_FIELDS: CVRecorderConfig['rowFields'] = ['translation', 'isOnScreen', 'renderedCellCount', 'numberOfItems', 'isSticky', 'parentTabGroupName', 'tabGroupSelector', 'tabGroupName'];
const DETAILED_ROW_FIELDS: CVRecorderConfig['rowFields'] = [...QUICK_ROW_FIELDS, 'height', 'isAnimating', 'focusedIndex', 'virtualPosition'];
const FULL_ROW_FIELDS: CVRecorderConfig['rowFields'] = [...DETAILED_ROW_FIELDS, 'isHidden', 'startIndex', 'targetIndex', 'direction', 'renderedListPosition', 'rowState', 'cellSize', 'viewportWidth'];

const CV_PRESETS: Record<CVRecorderPreset, Partial<CVRecorderConfig>> = {
  quick: { rowFields: QUICK_ROW_FIELDS, cellFields: ['translation'], watchCells: true, captureAnimationFrames: false },
  detailed: { rowFields: DETAILED_ROW_FIELDS, cellFields: ['translation', 'viewStatus'], watchCells: true, captureAnimationFrames: false },
  full: { rowFields: FULL_ROW_FIELDS, cellFields: ['translation', 'viewStatus', 'cellTitle', 'cellContentId'], watchCells: true, captureAnimationFrames: true },
  custom: {},
};

const DEFAULT_CONFIG: CVRecorderConfig = {
  preset: 'detailed',
  rowMode: 'auto',
  manualRowIndices: [],
  watchCells: true,
  captureAnimationFrames: false,
  rowFields: DETAILED_ROW_FIELDS,
  cellFields: ['translation', 'viewStatus'],
  settleTimeMs: 100,
  streamToMcp: false,
};

export const useCVRecorderStore = create<CVRecorderStore>((set, get) => ({
  state: 'idle',
  config: { ...DEFAULT_CONFIG },
  snapshots: [],
  diffs: [],
  diagnosticResults: null,
  recordingStartTime: 0,

  setState: (state) => set({ state }),

  setConfig: (partial) =>
    set((s) => ({ config: { ...s.config, ...partial, preset: 'custom' as const } })),

  applyPreset: (preset) =>
    set((s) => ({ config: { ...s.config, ...CV_PRESETS[preset], preset } })),

  addSnapshot: (snapshot) =>
    set((s) => ({ snapshots: [...s.snapshots, snapshot] })),

  startRecording: () =>
    set({
      state: 'recording',
      snapshots: [],
      diffs: [],
      diagnosticResults: null,
      recordingStartTime: Date.now(),
    }),

  stopRecording: () => {
    const { snapshots, config } = get();
    const diffs = computeDiffs(snapshots, config);
    set({ state: 'stopped', diffs });
  },

  setDiagnosticResults: (results) => set({ diagnosticResults: results }),

  reset: () =>
    set({
      state: 'idle',
      snapshots: [],
      diffs: [],
      diagnosticResults: null,
      recordingStartTime: 0,
    }),
}));
