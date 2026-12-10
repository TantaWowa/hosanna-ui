import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../features/CollectionViewPanel/CVDiffEngine', () => ({
  computeDiffs: vi.fn().mockReturnValue([{ step: 1, key: 'ArrowDown', deltaMs: 300, focusChanged: true, focusedRowBefore: 0, focusedRowAfter: 1, focusedItemBefore: 0, focusedItemAfter: 0, virtualYBefore: 0, virtualYAfter: 450, virtualYDelta: 450, rowChanges: [] }]),
}));

import { useCVRecorderStore } from './cv-recorder-store';
import type { CVSnapshot } from '../types/store';

function makeMinimalSnapshot(step: number): CVSnapshot {
  return {
    step,
    timestamp: Date.now() + step * 300,
    trigger: step === 0 ? 'initial' : 'ArrowDown',
    focusedRowIndex: step,
    focusedItemIndex: 0,
    virtualY: step * 450,
    targetVirtualY: step * 450,
    firstVisibleRow: Math.max(0, step - 2),
    lastVisibleRow: step + 3,
    viewportHeight: 1080,
    cvIsAnimating: false,
    rows: [],
  };
}

describe('cv-recorder-store', () => {
  beforeEach(() => {
    useCVRecorderStore.getState().reset();
  });

  describe('default config', () => {
    it('defaults to detailed preset', () => {
      const { config } = useCVRecorderStore.getState();
      expect(config.preset).toBe('detailed');
    });

    it('has expected detailed row fields', () => {
      const { config } = useCVRecorderStore.getState();
      expect(config.rowFields).toContain('translation');
      expect(config.rowFields).toContain('isOnScreen');
      expect(config.rowFields).toContain('height');
      expect(config.rowFields).toContain('isAnimating');
      expect(config.rowFields).toContain('focusedIndex');
      expect(config.rowFields).toContain('virtualPosition');
    });

    it('has captureAnimationFrames off by default', () => {
      const { config } = useCVRecorderStore.getState();
      expect(config.captureAnimationFrames).toBe(false);
    });
  });

  describe('applyPreset', () => {
    it('quick preset includes the essentials plus tab/sticky context and disables animation frames', () => {
      useCVRecorderStore.getState().applyPreset('quick');
      const { config } = useCVRecorderStore.getState();
      expect(config.preset).toBe('quick');
      // Core fields every preset needs.
      expect(config.rowFields).toEqual(
        expect.arrayContaining(['translation', 'isOnScreen', 'renderedCellCount', 'numberOfItems'])
      );
      // Diagnostic-engine signals: isSticky distinguishes sticky-row-cells-lost from
      // tab-switch false positives; parentTabGroupName / tabGroupSelector / tabGroupName
      // identify tab-switch row hides.
      expect(config.rowFields).toEqual(
        expect.arrayContaining(['isSticky', 'parentTabGroupName', 'tabGroupSelector', 'tabGroupName'])
      );
      expect(config.cellFields).toEqual(['translation']);
      expect(config.captureAnimationFrames).toBe(false);
    });

    it('full preset enables all fields and animation frames', () => {
      useCVRecorderStore.getState().applyPreset('full');
      const { config } = useCVRecorderStore.getState();
      expect(config.preset).toBe('full');
      expect(config.rowFields.length).toBeGreaterThanOrEqual(12);
      expect(config.rowFields).toContain('isHidden');
      expect(config.rowFields).toContain('renderedListPosition');
      expect(config.rowFields).toContain('viewportWidth');
      expect(config.cellFields).toContain('cellTitle');
      expect(config.cellFields).toContain('cellContentId');
      expect(config.captureAnimationFrames).toBe(true);
    });

    it('detailed preset adds height/animation/focus fields', () => {
      useCVRecorderStore.getState().applyPreset('detailed');
      const { config } = useCVRecorderStore.getState();
      expect(config.preset).toBe('detailed');
      expect(config.rowFields).toContain('height');
      expect(config.rowFields).toContain('isAnimating');
      expect(config.rowFields).not.toContain('isHidden');
    });
  });

  describe('setConfig', () => {
    it('switches preset to custom on manual config change', () => {
      useCVRecorderStore.getState().applyPreset('quick');
      expect(useCVRecorderStore.getState().config.preset).toBe('quick');

      useCVRecorderStore.getState().setConfig({ settleTimeMs: 500 });
      expect(useCVRecorderStore.getState().config.preset).toBe('custom');
      expect(useCVRecorderStore.getState().config.settleTimeMs).toBe(500);
    });
  });

  describe('recording lifecycle', () => {
    it('startRecording resets snapshots, diffs, diagnostics', () => {
      const store = useCVRecorderStore.getState();
      store.addSnapshot(makeMinimalSnapshot(0));
      store.startRecording();
      const state = useCVRecorderStore.getState();
      expect(state.state).toBe('recording');
      expect(state.snapshots).toHaveLength(0);
      expect(state.diffs).toHaveLength(0);
      expect(state.diagnosticResults).toBeNull();
    });

    it('addSnapshot appends to array', () => {
      useCVRecorderStore.getState().startRecording();
      useCVRecorderStore.getState().addSnapshot(makeMinimalSnapshot(0));
      useCVRecorderStore.getState().addSnapshot(makeMinimalSnapshot(1));
      expect(useCVRecorderStore.getState().snapshots).toHaveLength(2);
    });

    it('stopRecording computes diffs and sets state to stopped', () => {
      useCVRecorderStore.getState().startRecording();
      useCVRecorderStore.getState().addSnapshot(makeMinimalSnapshot(0));
      useCVRecorderStore.getState().addSnapshot(makeMinimalSnapshot(1));
      useCVRecorderStore.getState().stopRecording();
      const state = useCVRecorderStore.getState();
      expect(state.state).toBe('stopped');
      expect(state.diffs).toHaveLength(1);
    });

    it('reset clears everything back to idle', () => {
      useCVRecorderStore.getState().startRecording();
      useCVRecorderStore.getState().addSnapshot(makeMinimalSnapshot(0));
      useCVRecorderStore.getState().stopRecording();
      useCVRecorderStore.getState().reset();
      const state = useCVRecorderStore.getState();
      expect(state.state).toBe('idle');
      expect(state.snapshots).toHaveLength(0);
      expect(state.diffs).toHaveLength(0);
      expect(state.diagnosticResults).toBeNull();
    });
  });

  describe('diagnosticResults', () => {
    it('setDiagnosticResults stores results', () => {
      const results = [[{ name: 'test', status: 'pass' as const, message: 'ok' }]];
      useCVRecorderStore.getState().setDiagnosticResults(results);
      expect(useCVRecorderStore.getState().diagnosticResults).toEqual(results);
    });
  });
});
