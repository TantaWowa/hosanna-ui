import { describe, expect, it } from 'vitest';
import { CVDiagnosticEngine } from './cv-diagnostic-engine.js';
import type { CVRecordingSnapshot, CVRecordingDiff, CVRecordingRow } from './types.js';

function makeRow(partial: Partial<CVRecordingRow> & { index: number; label: string; renderedCellCount: number }): CVRecordingRow {
  return {
    translation: [0, 300] as [number, number],
    isOnScreen: true,
    numberOfItems: partial.renderedCellCount,
    ...partial,
  };
}

function makeSnapshot(step: number, trigger: string, rows: CVRecordingRow[]): CVRecordingSnapshot {
  return {
    step,
    trigger,
    timestamp: 1000 + step,
    focusedRowIndex: 1,
    focusedItemIndex: 0,
    virtualY: 0,
    targetVirtualY: 0,
    firstVisibleRow: 0,
    lastVisibleRow: rows.length - 1,
    viewportHeight: 1080,
    cvIsAnimating: false,
    rows,
    logs: [],
  };
}

function makeDiff(step: number, key: string, rowChanges: CVRecordingDiff['rowChanges']): CVRecordingDiff {
  return {
    step,
    key,
    timestamp: 1000 + step,
    deltaMs: 100,
    focusChanged: false,
    focusedRowBefore: 1,
    focusedRowAfter: 1,
    focusedCellBefore: 0,
    focusedCellAfter: 0,
    virtualYBefore: 0,
    virtualYAfter: 0,
    virtualYDelta: 0,
    rowChanges,
  };
}

describe('CVDiagnosticEngine', () => {
  const engine = new CVDiagnosticEngine();

  describe('row-vanished check', () => {
    it('flags a row that loses all cells while on-screen with no tab-switch sibling', () => {
      const before = makeSnapshot(0, 'initial', [
        makeRow({ index: 0, label: 'row0', renderedCellCount: 5 }),
      ]);
      const after = makeSnapshot(1, 'Right', [
        makeRow({ index: 0, label: 'row0', renderedCellCount: 0 }),
      ]);
      const diff = makeDiff(1, 'Right', [
        { index: 0, label: 'row0', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 5, cellCountAfter: 0 },
      ]);

      const results = engine.analyze([before, after], [diff]);
      const rowVanished = results.filter((r) => r.type === 'row-vanished');
      expect(rowVanished).toHaveLength(1);
      expect(rowVanished[0].values.rowIndex).toBe(0);
    });

    it('suppresses row-vanished for tab-content rows when another tab activated in the same diff', () => {
      const before = makeSnapshot(0, 'initial', [
        makeRow({ index: 2, label: 'supplements', renderedCellCount: 12, parentTabGroupName: 'mainTabs' }),
        makeRow({ index: 3, label: 'collections', renderedCellCount: 0, parentTabGroupName: 'mainTabs', isOnScreen: false }),
      ]);
      const after = makeSnapshot(1, 'Right', [
        makeRow({ index: 2, label: 'supplements', renderedCellCount: 0, parentTabGroupName: 'mainTabs', isOnScreen: false }),
        makeRow({ index: 3, label: 'collections', renderedCellCount: 7, parentTabGroupName: 'mainTabs' }),
      ]);
      const diff = makeDiff(1, 'Right', [
        { index: 2, label: 'supplements', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 12, cellCountAfter: 0 },
        { index: 3, label: 'collections', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 0, cellCountAfter: 7 },
      ]);

      const results = engine.analyze([before, after], [diff]);
      expect(results.filter((r) => r.type === 'row-vanished')).toHaveLength(0);
    });

    it('suppresses row-vanished when row is explicitly hidden (isHidden=true)', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 0, label: 'row0', renderedCellCount: 5 })]);
      const after = makeSnapshot(1, 'Right', [makeRow({ index: 0, label: 'row0', renderedCellCount: 0, isHidden: true })]);
      const diff = makeDiff(1, 'Right', [
        { index: 0, label: 'row0', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 5, cellCountAfter: 0 },
      ]);
      expect(engine.analyze([before, after], [diff]).filter((r) => r.type === 'row-vanished')).toHaveLength(0);
    });

    it('suppresses row-vanished when row is off-screen (isOnScreen=false)', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 0, label: 'row0', renderedCellCount: 5 })]);
      const after = makeSnapshot(1, 'Down', [makeRow({ index: 0, label: 'row0', renderedCellCount: 0, isOnScreen: false })]);
      const diff = makeDiff(1, 'Down', [
        { index: 0, label: 'row0', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 5, cellCountAfter: 0 },
      ]);
      expect(engine.analyze([before, after], [diff]).filter((r) => r.type === 'row-vanished')).toHaveLength(0);
    });

    it('defers to sticky-row-cells-lost when row was and remains sticky', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4, isSticky: true })]);
      const after = makeSnapshot(1, 'Right', [makeRow({ index: 1, label: 'header', renderedCellCount: 0, isSticky: true })]);
      const diff = makeDiff(1, 'Right', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 0 },
      ]);

      const results = engine.analyze([before, after], [diff]);
      expect(results.filter((r) => r.type === 'row-vanished')).toHaveLength(0);
      expect(results.filter((r) => r.type === 'sticky-row-cells-lost')).toHaveLength(1);
    });
  });

  describe('sticky-row-cells-lost check', () => {
    it('flags a sticky row that loses all cells while still pinned', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4, isSticky: true })]);
      const after = makeSnapshot(1, 'Right', [makeRow({ index: 1, label: 'header', renderedCellCount: 0, isSticky: true })]);
      const diff = makeDiff(1, 'Right', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 0 },
      ]);

      const results = engine.analyze([before, after], [diff]);
      const sticky = results.filter((r) => r.type === 'sticky-row-cells-lost');
      expect(sticky).toHaveLength(1);
      expect(sticky[0].confidence).toBe('definite');
      expect(sticky[0].values.rowIndex).toBe(1);
    });

    it('flags with "likely" confidence when only some cells are lost', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4, isSticky: true })]);
      const after = makeSnapshot(1, 'Right', [makeRow({ index: 1, label: 'header', renderedCellCount: 1, isSticky: true })]);
      const diff = makeDiff(1, 'Right', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 1 },
      ]);

      const sticky = engine.analyze([before, after], [diff]).filter((r) => r.type === 'sticky-row-cells-lost');
      expect(sticky).toHaveLength(1);
      expect(sticky[0].confidence).toBe('likely');
    });

    it('does NOT fire when the row became non-sticky (legitimate unstick)', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4, isSticky: true })]);
      const after = makeSnapshot(1, 'Down', [makeRow({ index: 1, label: 'header', renderedCellCount: 0, isSticky: false, isOnScreen: false })]);
      const diff = makeDiff(1, 'Down', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 0 },
      ]);
      expect(engine.analyze([before, after], [diff]).filter((r) => r.type === 'sticky-row-cells-lost')).toHaveLength(0);
    });

    it('does NOT fire when the row was never sticky', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4 })]);
      const after = makeSnapshot(1, 'Right', [makeRow({ index: 1, label: 'header', renderedCellCount: 0 })]);
      const diff = makeDiff(1, 'Right', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 0 },
      ]);
      expect(engine.analyze([before, after], [diff]).filter((r) => r.type === 'sticky-row-cells-lost')).toHaveLength(0);
    });

    it('does NOT fire when the row goes off-screen during the diff', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4, isSticky: true })]);
      const after = makeSnapshot(1, 'Down', [makeRow({ index: 1, label: 'header', renderedCellCount: 0, isSticky: true, isOnScreen: false })]);
      const diff = makeDiff(1, 'Down', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 0 },
      ]);
      expect(engine.analyze([before, after], [diff]).filter((r) => r.type === 'sticky-row-cells-lost')).toHaveLength(0);
    });

    it('includes the setStickyRow/DynamicCell hint in the suggestedFix', () => {
      const before = makeSnapshot(0, 'initial', [makeRow({ index: 1, label: 'header', renderedCellCount: 4, isSticky: true })]);
      const after = makeSnapshot(1, 'Right', [makeRow({ index: 1, label: 'header', renderedCellCount: 0, isSticky: true })]);
      const diff = makeDiff(1, 'Right', [
        { index: 1, label: 'header', yDelta: 0, enteredScreen: false, exitedScreen: false, cellCountBefore: 4, cellCountAfter: 0 },
      ]);

      const sticky = engine.analyze([before, after], [diff]).filter((r) => r.type === 'sticky-row-cells-lost');
      expect(sticky[0].suggestedFix).toContain('setStickyRow');
      expect(sticky[0].suggestedFix).toContain('DynamicCell');
    });
  });
});
