import { create } from 'zustand';
import type {
  ScreenSnapshot,
  ScreenDiff,
  ScreenRecorderConfig,
  ScreenRecorderState,
  ScreenRecorderPreset,
  ScreenRecordingSummary,
} from '../types/store';
import { computeScreenDiffs, computeSummary } from '../features/ScreenRecorder/ScreenDiffEngine';

interface ScreenRecorderStore {
  state: ScreenRecorderState;
  config: ScreenRecorderConfig;
  snapshots: ScreenSnapshot[];
  diffs: ScreenDiff[];
  summary: ScreenRecordingSummary | null;
  recordingStartTime: number;

  setState: (state: ScreenRecorderState) => void;
  setConfig: (config: Partial<ScreenRecorderConfig>) => void;
  applyPreset: (preset: ScreenRecorderPreset) => void;
  addSnapshot: (snapshot: ScreenSnapshot) => void;
  startRecording: () => void;
  stopRecording: () => void;
  reset: () => void;
}

const DEFAULT_CONFIG: ScreenRecorderConfig = {
  preset: 'custom',
  cvMode: 'auto',
  cvRowMode: 'auto',
  cvManualRowIndices: [],
  watchCells: false,
  cvRowFields: ['translation', 'isOnScreen', 'renderedCellCount', 'numberOfItems', 'height', 'isAnimating', 'focusedIndex', 'virtualPosition'],
  cvCellFields: ['translation', 'viewStatus'],
  watchViewHids: [],
  watchSGNodeIds: [],
  watchProperties: ['translation', 'visible', 'opacity', 'text'],
  includeStateFields: false,
  enableHandlerTracing: false,
  enableRenderTracing: false,
  settleTimeMs: 300,
  triggerMode: 'keyEvent',
  pollingIntervalMs: 1000,
};

const PRESETS: Record<ScreenRecorderPreset, Partial<ScreenRecorderConfig>> = {
  focusOnly: {
    cvMode: 'off',
    enableHandlerTracing: false,
    enableRenderTracing: false,
    includeStateFields: false,
    watchViewHids: [],
    watchSGNodeIds: [],
  },
  cvDebug: {
    cvMode: 'auto',
    watchCells: true,
    enableHandlerTracing: false,
    enableRenderTracing: false,
    includeStateFields: false,
  },
  fullDebug: {
    cvMode: 'auto',
    watchCells: true,
    enableHandlerTracing: true,
    enableRenderTracing: true,
    includeStateFields: true,
  },
  custom: {},
};

export const useScreenRecorderStore = create<ScreenRecorderStore>((set, get) => ({
  state: 'idle',
  config: { ...DEFAULT_CONFIG },
  snapshots: [],
  diffs: [],
  summary: null,
  recordingStartTime: 0,

  setState: (state) => set({ state }),

  setConfig: (partial) =>
    set((s) => ({ config: { ...s.config, ...partial, preset: 'custom' as const } })),

  applyPreset: (preset) =>
    set((s) => ({ config: { ...s.config, ...PRESETS[preset], preset } })),

  addSnapshot: (snapshot) =>
    set((s) => ({ snapshots: [...s.snapshots, snapshot] })),

  startRecording: () =>
    set({
      state: 'recording',
      snapshots: [],
      diffs: [],
      summary: null,
      recordingStartTime: Date.now(),
    }),

  stopRecording: () => {
    const { snapshots } = get();
    const diffs = computeScreenDiffs(snapshots);
    const summary = computeSummary(snapshots, diffs);
    set({ state: 'stopped', diffs, summary });
  },

  reset: () =>
    set({
      state: 'idle',
      snapshots: [],
      diffs: [],
      summary: null,
      recordingStartTime: 0,
    }),
}));
