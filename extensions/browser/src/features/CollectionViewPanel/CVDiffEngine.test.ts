import { describe, it, expect, beforeEach } from 'vitest';
import type { CVRecorderConfig, CVSnapshot } from '../../types/store';
import { makeSnapshot, makeRow, makeCell } from './__test-utils__/snapshotFactory';
import { computeDiffs } from './CVDiffEngine';

const QUICK_FIELDS = ['translation', 'isOnScreen', 'renderedCellCount', 'numberOfItems'];
const DETAILED_FIELDS = [...QUICK_FIELDS, 'height', 'isAnimating', 'focusedIndex', 'virtualPosition'];
const FULL_FIELDS = [...DETAILED_FIELDS, 'isHidden', 'startIndex', 'targetIndex', 'direction', 'renderedListPosition', 'rowState', 'cellSize', 'viewportWidth'];

function baseRecorderConfig(): CVRecorderConfig {
  return {
    preset: 'custom',
    rowMode: 'auto',
    manualRowIndices: [],
    watchCells: true,
    captureAnimationFrames: false,
    rowFields: QUICK_FIELDS as CVRecorderConfig['rowFields'],
    cellFields: ['translation'],
    settleTimeMs: 300,
  };
}

let recorderConfig: CVRecorderConfig = baseRecorderConfig();

function setConfig(rowFields: string[], cellFields: string[] = ['translation'], watchCells = true) {
  recorderConfig = {
    ...baseRecorderConfig(),
    rowFields: rowFields as CVRecorderConfig['rowFields'],
    cellFields: cellFields as CVRecorderConfig['cellFields'],
    watchCells,
  };
}

function runDiffs(snapshots: CVSnapshot[]) {
  return computeDiffs(snapshots, recorderConfig);
}

beforeEach(() => {
  recorderConfig = baseRecorderConfig();
  setConfig(QUICK_FIELDS);
});

describe('CVDiffEngine', () => {
  describe('row diffs', () => {
    it('detects row Y translation change when delta > 0.5', () => {
      const snap1 = makeSnapshot({ rows: [makeRow(0, { translation: [0, 100] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { translation: [0, -350] })] });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs).toHaveLength(1);
      expect(diffs[0].rowChanges).toHaveLength(1);
      expect(diffs[0].rowChanges[0].yDelta).toBe(-450);
    });

    it('reports row via fieldChanges even when Y delta <= 0.5 (translation array differs)', () => {
      const snap1 = makeSnapshot({ rows: [makeRow(0, { translation: [0, 100] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { translation: [0, 100.3] })] });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges).toHaveLength(1);
      expect(diffs[0].rowChanges[0].yDelta).toBe(0.3);
      expect(diffs[0].rowChanges[0].fieldChanges.find((f) => f.field === 'translation')).toBeDefined();
    });

    it('detects row entering screen', () => {
      const snap1 = makeSnapshot({ rows: [makeRow(3, { isOnScreen: false, renderedCellCount: 0 })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(3, { isOnScreen: true, renderedCellCount: 6 })] });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges[0].enteredScreen).toBe(true);
      expect(diffs[0].rowChanges[0].exitedScreen).toBe(false);
    });

    it('detects row exiting screen', () => {
      const snap1 = makeSnapshot({ rows: [makeRow(0, { isOnScreen: true, renderedCellCount: 6 })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { isOnScreen: false, renderedCellCount: 0 })] });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges[0].exitedScreen).toBe(true);
      expect(diffs[0].rowChanges[0].enteredScreen).toBe(false);
    });

    it('pins translation and virtualPosition first when row exits (Quick preset)', () => {
      setConfig(QUICK_FIELDS);
      const snap1 = makeSnapshot({
        rows: [makeRow(0, { translation: [0, 100], virtualPosition: 2, isOnScreen: true, renderedCellCount: 6 })],
      });
      const snap2 = makeSnapshot({
        step: 1,
        trigger: 'ArrowDown',
        rows: [makeRow(0, { translation: [0, -997], virtualPosition: 2, isOnScreen: false, renderedCellCount: 0 })],
      });
      const diffs = runDiffs([snap1, snap2]);
      const fc = diffs[0].rowChanges[0].fieldChanges;
      expect(fc[0]?.field).toBe('translation');
      expect(fc[1]?.field).toBe('virtualPosition');
      expect(fc[0]?.before).toEqual([0, 100]);
      expect(fc[0]?.after).toEqual([0, -997]);
      expect(fc[1]?.before).toBe(2);
      expect(fc[1]?.after).toBe(2);
    });

    it('pins translation and virtualPosition first when row enters (Quick preset)', () => {
      setConfig(QUICK_FIELDS);
      const snap1 = makeSnapshot({
        rows: [makeRow(4, { translation: [0, 700], virtualPosition: undefined, isOnScreen: false, renderedCellCount: 0 })],
      });
      const snap2 = makeSnapshot({
        step: 1,
        trigger: 'ArrowDown',
        rows: [makeRow(4, { translation: [0, 100], virtualPosition: 0, isOnScreen: true, renderedCellCount: 6 })],
      });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges[0].enteredScreen).toBe(true);
      const fc = diffs[0].rowChanges[0].fieldChanges;
      expect(fc[0]?.field).toBe('translation');
      expect(fc[1]?.field).toBe('virtualPosition');
      expect(fc[0]?.before).toEqual([0, 700]);
      expect(fc[0]?.after).toEqual([0, 100]);
      expect(fc[1]?.before).toBeUndefined();
      expect(fc[1]?.after).toBe(0);
    });

    it('pins translation and virtualPosition when row is missing in next snapshot (off slice)', () => {
      setConfig(QUICK_FIELDS);
      const snap1 = makeSnapshot({
        rows: [makeRow(0, { translation: [0, -350], virtualPosition: 1, isOnScreen: true, renderedCellCount: 6 })],
      });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [] });
      const diffs = runDiffs([snap1, snap2]);
      const rc = diffs[0].rowChanges[0];
      expect(rc.exitedScreen).toBe(true);
      expect(rc.fieldChanges[0]?.field).toBe('translation');
      expect(rc.fieldChanges[1]?.field).toBe('virtualPosition');
      expect(rc.fieldChanges[0]?.before).toEqual([0, -350]);
      expect(rc.fieldChanges[0]?.after).toBeUndefined();
      expect(rc.fieldChanges[1]?.before).toBe(1);
      expect(rc.fieldChanges[1]?.after).toBeUndefined();
    });

    it('detects cell count change', () => {
      const snap1 = makeSnapshot({ rows: [makeRow(0, { renderedCellCount: 6 })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { renderedCellCount: 0 })] });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges[0].cellCountBefore).toBe(6);
      expect(diffs[0].rowChanges[0].cellCountAfter).toBe(0);
    });

    it('produces empty rowChanges when nothing changed', () => {
      const row = makeRow(0);
      const snap1 = makeSnapshot({ rows: [row] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [{ ...row }] });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges).toHaveLength(0);
    });

    it('handles multiple rows changing simultaneously', () => {
      const snap1 = makeSnapshot({
        rows: [makeRow(0, { translation: [0, 100] }), makeRow(1, { translation: [0, 550] }), makeRow(2, { translation: [0, 1000] })],
      });
      const snap2 = makeSnapshot({
        step: 1, trigger: 'ArrowDown',
        rows: [makeRow(0, { translation: [0, -350] }), makeRow(1, { translation: [0, 100] }), makeRow(2, { translation: [0, 550] })],
      });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].rowChanges).toHaveLength(3);
      expect(diffs[0].rowChanges.map((r) => r.index)).toEqual([0, 1, 2]);
    });
  });

  describe('field filtering by preset', () => {
    it('Quick preset: only tracks 4 basic fields', () => {
      setConfig(QUICK_FIELDS);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { height: 400, isAnimating: false })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { height: 500, isAnimating: true })] });
      const diffs = runDiffs([snap1, snap2]);
      const fc = diffs[0].rowChanges[0]?.fieldChanges ?? [];
      expect(fc.find((f) => f.field === 'height')).toBeUndefined();
      expect(fc.find((f) => f.field === 'isAnimating')).toBeUndefined();
    });

    it('Detailed preset: tracks height, isAnimating, focusedIndex, virtualPosition', () => {
      setConfig(DETAILED_FIELDS);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { height: 400, isAnimating: false, focusedIndex: 0, virtualPosition: 0 })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { height: 500, isAnimating: true, focusedIndex: 1, virtualPosition: 500 })] });
      const diffs = runDiffs([snap1, snap2]);
      const fc = diffs[0].rowChanges[0]?.fieldChanges ?? [];
      expect(fc.find((f) => f.field === 'height')).toBeDefined();
      expect(fc.find((f) => f.field === 'isAnimating')).toBeDefined();
      expect(fc.find((f) => f.field === 'focusedIndex')).toBeDefined();
      expect(fc.find((f) => f.field === 'virtualPosition')).toBeDefined();
    });

    it('Full preset: tracks all 16 fields', () => {
      setConfig(FULL_FIELDS);
      const snap1 = makeSnapshot({ rows: [makeRow(0, {
        height: 400, isAnimating: false, focusedIndex: 0, virtualPosition: 0,
        isHidden: false, startIndex: 0, targetIndex: 0, direction: 0,
        renderedListPosition: 100, rowState: 0, cellSize: [480, 350], viewportWidth: 1920,
      })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, {
        height: 500, isAnimating: true, focusedIndex: 1, virtualPosition: 500,
        isHidden: true, startIndex: 0, targetIndex: 1, direction: 1,
        renderedListPosition: 550, rowState: 1, cellSize: [480, 350], viewportWidth: 1920,
      })] });
      const diffs = runDiffs([snap1, snap2]);
      const fc = diffs[0].rowChanges[0]?.fieldChanges ?? [];
      expect(fc.find((f) => f.field === 'isHidden')).toBeDefined();
      expect(fc.find((f) => f.field === 'targetIndex')).toBeDefined();
      expect(fc.find((f) => f.field === 'direction')).toBeDefined();
      expect(fc.find((f) => f.field === 'renderedListPosition')).toBeDefined();
      expect(fc.find((f) => f.field === 'rowState')).toBeDefined();
    });

    it('unchanged field not included even when watched', () => {
      setConfig(DETAILED_FIELDS);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { height: 400, isAnimating: false, translation: [0, 100] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', rows: [makeRow(0, { height: 400, isAnimating: true, translation: [0, -350] })] });
      const diffs = runDiffs([snap1, snap2]);
      const fc = diffs[0].rowChanges[0]?.fieldChanges ?? [];
      expect(fc.find((f) => f.field === 'height')).toBeUndefined();
      expect(fc.find((f) => f.field === 'isAnimating')).toBeDefined();
    });
  });

  describe('cell diffs', () => {
    it('detects cell X translation change (horizontal scroll)', () => {
      setConfig(QUICK_FIELDS, ['translation'], true);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0, { translation: [0, 151] }), makeCell(1, { translation: [500, 151] })] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0, { translation: [-337, 151] }), makeCell(1, { translation: [163, 151] })] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc).toHaveLength(2);
      expect(cc[0].xDelta).toBe(-337);
      expect(cc[1].xDelta).toBe(-337);
    });

    it('detects cell viewStatus change when tracked', () => {
      setConfig(QUICK_FIELDS, ['translation', 'viewStatus'], true);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0, { viewStatus: 0 })] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0, { viewStatus: 1 })] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc).toHaveLength(1);
      expect(cc[0].fieldChanges.find((f) => f.field === 'viewStatus')).toBeDefined();
    });

    it('detects cellTitle change when tracked', () => {
      setConfig(QUICK_FIELDS, ['translation', 'cellTitle'], true);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0, { cellTitle: 'Movie A' })] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0, { cellTitle: 'Movie B' })] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc[0].fieldChanges.find((f) => f.field === 'cellTitle')).toBeDefined();
    });

    it('does not compare cell fields when not in config', () => {
      setConfig(QUICK_FIELDS, ['translation'], true);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0, { viewStatus: 0, cellTitle: 'A' })] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0, { viewStatus: 1, cellTitle: 'B' })] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc).toHaveLength(0);
    });

    it('does not compare cells when watchCells is false', () => {
      setConfig(QUICK_FIELDS, ['translation', 'viewStatus'], false);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0, { translation: [0, 151] })] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0, { translation: [-500, 151] })] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc).toHaveLength(0);
    });

    it('handles new cell appearing', () => {
      setConfig(QUICK_FIELDS, ['translation'], true);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0)] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0), makeCell(1, { translation: [500, 151] })] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc.find((c) => c.index === 1)).toBeDefined();
    });

    it('handles cell disappearing', () => {
      setConfig(QUICK_FIELDS, ['translation'], true);
      const snap1 = makeSnapshot({ rows: [makeRow(0, { cells: [makeCell(0), makeCell(1, { translation: [500, 151] })] })] });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', rows: [makeRow(0, { cells: [makeCell(0)] })] });
      const diffs = runDiffs([snap1, snap2]);
      const cc = diffs[0].rowChanges[0]?.cellChanges ?? [];
      expect(cc.find((c) => c.index === 1)).toBeDefined();
    });
  });

  describe('focus and virtualY changes', () => {
    it('detects focusedRowIndex change', () => {
      const snap1 = makeSnapshot({ focusedRowIndex: 0 });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', focusedRowIndex: 1 });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].focusChanged).toBe(true);
      expect(diffs[0].focusedRowBefore).toBe(0);
      expect(diffs[0].focusedRowAfter).toBe(1);
    });

    it('detects focusedItemIndex change', () => {
      const snap1 = makeSnapshot({ focusedItemIndex: 0 });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowRight', focusedItemIndex: 1 });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].focusChanged).toBe(true);
      expect(diffs[0].focusedItemBefore).toBe(0);
      expect(diffs[0].focusedItemAfter).toBe(1);
    });

    it('computes virtualY delta correctly', () => {
      const snap1 = makeSnapshot({ virtualY: 0 });
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown', virtualY: 450 });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].virtualYDelta).toBe(450);
    });

    it('no change when identical snapshots', () => {
      const snap1 = makeSnapshot();
      const snap2 = makeSnapshot({ step: 1, trigger: 'ArrowDown' });
      const diffs = runDiffs([snap1, snap2]);
      expect(diffs[0].focusChanged).toBe(false);
      expect(diffs[0].virtualYDelta).toBe(0);
      expect(diffs[0].rowChanges).toHaveLength(0);
    });
  });
});
