 
import { describe, it, expect } from 'vitest';
import type { ScreenSnapshot } from '../../types/store';
import { computeScreenDiffs, computeSummary, detectPooledViewStaleFields } from './ScreenDiffEngine';

function makeSnapshot(overrides: Partial<ScreenSnapshot> & { step?: number; timestamp?: number; trigger?: string }): ScreenSnapshot {
  return {
    step: 0,
    timestamp: Date.now(),
    trigger: 'initial',
    focus: { _hid: 'hid1', id: 'viewA', name: 'ViewA' },
    ...overrides,
  };
}

describe('ScreenDiffEngine', () => {
  it('detects focus change between snapshots', () => {
    const s0 = makeSnapshot({ timestamp: 1000 });
    const s1 = makeSnapshot({ step: 1, timestamp: 1100, trigger: 'ArrowDown', focus: { _hid: 'hid2', id: 'viewB', name: 'ViewB' } });
    const diffs = computeScreenDiffs([s0, s1]);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].focusChanged).toBe(true);
    expect(diffs[0].focusBefore.id).toBe('viewA');
    expect(diffs[0].focusAfter.id).toBe('viewB');
  });

  it('detects navigation when previous snapshot had no navigation (fills with empty nav)', () => {
    const s0 = makeSnapshot({ timestamp: 1000, navigation: undefined });
    const s1 = makeSnapshot({
      step: 1,
      timestamp: 1100,
      trigger: 'OK',
      navigation: { selectedTabId: 'home', activeScreenId: 'scr1', stackDepth: 1, dialogOpen: false },
    });
    const diffs = computeScreenDiffs([s0, s1]);
    expect(diffs[0].navChanged).toBe(true);
    expect(diffs[0].navChanges?.screenChanged).toEqual({ before: '', after: 'scr1' });
  });

  it('detects tab switch', () => {
    const nav1 = { selectedTabId: 'a', activeScreenId: 's1', stackDepth: 0, dialogOpen: false };
    const nav2 = { selectedTabId: 'b', activeScreenId: 's1', stackDepth: 0, dialogOpen: false };
    const s0 = makeSnapshot({ timestamp: 1000, navigation: nav1 });
    const s1 = makeSnapshot({ step: 1, timestamp: 1100, trigger: 'Tab', navigation: nav2 });
    const diffs = computeScreenDiffs([s0, s1]);
    expect(diffs[0].navChanged).toBe(true);
    expect(diffs[0].navChanges?.tabChanged).toEqual({ before: 'a', after: 'b' });
    expect(diffs[0].transitionType).toBe('tab-switch');
  });

  it('detects CV virtualY / focus row changes', () => {
    const cv0 = {
      _hid: 'cv1',
      focusedRowIndex: 0,
      focusedItemIndex: 0,
      virtualY: 0,
      firstVisibleRow: 0,
      lastVisibleRow: 3,
      rows: [],
    };
    const cv1 = {
      ...cv0,
      focusedRowIndex: 1,
      virtualY: 450,
    };
    const s0 = makeSnapshot({ timestamp: 1000, cv: cv0 });
    const s1 = makeSnapshot({ step: 1, timestamp: 1100, trigger: 'ArrowDown', cv: cv1 });
    const diffs = computeScreenDiffs([s0, s1]);
    expect(diffs[0].cvChanged).toBe(true);
    expect(diffs[0].cvDiff?.focusedRowDelta).toBe(1);
    expect(diffs[0].cvDiff?.virtualYDelta).toBe(450);
  });

  it('includes handler and render trace from current snapshot', () => {
    const s0 = makeSnapshot({ timestamp: 1000 });
    const s1 = makeSnapshot({
      step: 1,
      timestamp: 1100,
      trigger: 'ArrowDown',
      handlerEvents: [{ handler: 'onKeyEvent', viewHid: 'h', viewId: 'k', eventData: { key: 'Down' } }],
      renderTrace: { mutationCount: 2, rebuildCount: 1 },
    });
    const diffs = computeScreenDiffs([s0, s1]);
    expect(diffs[0].handlerCount).toBe(1);
    expect(diffs[0].handlerEvents?.[0].handler).toBe('onKeyEvent');
    expect(diffs[0].renderMutations).toBe(2);
    expect(diffs[0].renderRebuilds).toBe(1);
  });

  it('diffs watched view property changes', () => {
    const s0 = makeSnapshot({
      timestamp: 1000,
      watchedViews: { '506': { visible: true, text: 'a' } },
    });
    const s1 = makeSnapshot({
      step: 1,
      timestamp: 1100,
      trigger: 'poll',
      watchedViews: { '506': { visible: true, text: 'b' } },
    });
    const diffs = computeScreenDiffs([s0, s1]);
    expect(diffs[0].viewChanges?.['506']?.text).toEqual({ before: 'a', after: 'b' });
  });

  it('computeSummary aggregates steps and handler totals', () => {
    const snapshots = [
      makeSnapshot({ timestamp: 0 }),
      makeSnapshot({ step: 1, timestamp: 100, trigger: 'x', handlerEvents: [{ handler: 'onKeyEvent', viewHid: '', viewId: '' }] }),
    ];
    const diffs = computeScreenDiffs(snapshots);
    const summary = computeSummary(snapshots, diffs);
    expect(summary.stepCount).toBe(1);
    expect(summary.totalHandlerEvents).toBe(1);
  });
});

describe('detectPooledViewStaleFields', () => {
  function snap(step: number, watchedViews: Record<string, Record<string, unknown>> | undefined = undefined): ScreenSnapshot {
    return {
      step,
      timestamp: 1000 + step * 100,
      trigger: step === 0 ? 'initial' : `key${step}`,
      focus: { _hid: '1', id: 'root', name: 'Root' },
      watchedViews,
    };
  }

  it('flags a view whose 3+ fields survived a dismiss/re-present round-trip', () => {
    const staleProps = { firstPlayback: false, firstRender: false, lastReportedItem: 'contentA', controlVisible: false };
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': staleProps }),
      snap(1, {}), // view dismissed (not in watchedViews)
      snap(2, { '100': staleProps }), // same instance pulled from pool, same stale values
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].viewHid).toBe('100');
    expect(warnings[0].confidence).toBe('likely');
    expect(warnings[0].retainedFields.map((r) => r.field)).toEqual(
      expect.arrayContaining(['firstPlayback', 'firstRender', 'lastReportedItem', 'controlVisible'])
    );
    expect(warnings[0].roundTripSteps).toEqual([0, 2]);
  });

  it('uses "possible" confidence when only 2 fields retained', () => {
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': { firstPlayback: false, lastReportedItem: 'A' } }),
      snap(1, {}),
      snap(2, { '100': { firstPlayback: false, lastReportedItem: 'A' } }),
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].confidence).toBe('possible');
  });

  it('does NOT flag when only a single field matches (likely a prop)', () => {
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': { userId: 'abc', position: 50 } }),
      snap(1, {}),
      snap(2, { '100': { userId: 'abc', position: 0 } }), // only userId matches
    ]);
    expect(warnings).toHaveLength(0);
  });

  it('does NOT flag matches on always-default-looking values (0, "", null, undefined)', () => {
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': { a: 0, b: '', c: null, d: undefined } }),
      snap(1, {}),
      snap(2, { '100': { a: 0, b: '', c: null, d: undefined } }),
    ]);
    expect(warnings).toHaveLength(0);
  });

  it('DOES flag a carried-over `false` — common for first* flags whose default is true', () => {
    // `firstPlayback = false` / `firstRender = false` is exactly the PlayerScreen
    // leak signature: class default is `true`, `false` means "used in a prior session".
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': { firstPlayback: false, firstRender: false, controlVisible: false } }),
      snap(1, {}),
      snap(2, { '100': { firstPlayback: false, firstRender: false, controlVisible: false } }),
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].retainedFields.map((r) => r.field)).toEqual(
      expect.arrayContaining(['firstPlayback', 'firstRender', 'controlVisible'])
    );
  });

  it('does NOT flag when the view was never absent (no round-trip)', () => {
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': { x: 1, y: 2, z: 3 } }),
      snap(1, { '100': { x: 1, y: 2, z: 3 } }),
      snap(2, { '100': { x: 1, y: 2, z: 3 } }),
    ]);
    expect(warnings).toHaveLength(0);
  });

  it('does NOT fire when no snapshots have watchedViews', () => {
    const warnings = detectPooledViewStaleFields([snap(0), snap(1), snap(2)]);
    expect(warnings).toHaveLength(0);
  });

  it('flags each disappearance/reappearance round-trip independently', () => {
    const stale = { firstPlayback: false, firstRender: false, session: 'S1' };
    const warnings = detectPooledViewStaleFields([
      snap(0, { '100': stale }),
      snap(1, {}),
      snap(2, { '100': stale }),
      snap(3, {}),
      snap(4, { '100': stale }),
    ]);
    expect(warnings).toHaveLength(2);
    expect(warnings[0].roundTripSteps).toEqual([0, 2]);
    expect(warnings[1].roundTripSteps).toEqual([2, 4]);
  });

  it('reports ScreenSnapshot.step values instead of array positions', () => {
    const stale = { firstPlayback: false, firstRender: false, session: 'S1' };
    const warnings = detectPooledViewStaleFields([
      snap(10, { '100': stale }),
      snap(20, {}),
      snap(30, { '100': stale }),
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].step).toBe(30);
    expect(warnings[0].roundTripSteps).toEqual([10, 30]);
    expect(warnings[0].message).toContain('step 10');
    expect(warnings[0].message).toContain('30');
  });

  it('suggestedFix references trace_handlers with the correct hid and handler', () => {
    const warnings = detectPooledViewStaleFields([
      snap(0, { '456': { a: 'x', b: 'y', c: 'z' } }),
      snap(1, {}),
      snap(2, { '456': { a: 'x', b: 'y', c: 'z' } }),
    ]);
    expect(warnings[0].suggestedFix).toContain('trace_handlers');
    expect(warnings[0].suggestedFix).toContain('"456"');
    expect(warnings[0].suggestedFix).toContain('onWillReuse');
  });

  it('surfaces the finding in computeSummary.warnings', () => {
    const staleProps = { firstPlayback: false, firstRender: false, lastItem: 'A' };
    const snapshots = [
      snap(0, { '100': staleProps }),
      snap(1, {}),
      snap(2, { '100': staleProps }),
    ];
    const diffs = computeScreenDiffs(snapshots);
    const summary = computeSummary(snapshots, diffs);
    expect(summary.warnings.some((w) => w.includes('pool-reuse state leak'))).toBe(true);
  });
});
