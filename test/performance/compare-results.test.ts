import { describe, expect, it } from 'vitest';
import { compareResults, formatComparison, summarize } from './compare-results.mjs';

const baseline = {
  scenario: 'cv-horizontal-navigation',
  platform: 'roku',
  revision: 'main@abc123',
  startIndex: 0,
  targetIndex: 100,
  samples: [100, 104, 102, 101, 103],
  tickCountSamples: [60, 61, 60, 59, 60],
  tickTotalDurationSamples: [20, 21, 20, 19, 20],
  tickMaxDurationSamples: [2, 3, 2, 2, 2],
  slowFrame16Samples: [2, 3, 2, 1, 2],
  slowFrame33Samples: [0, 1, 0, 0, 0],
  viewManagerTickCountSamples: [60, 61, 60, 59, 60],
  viewManagerTickTotalDurationSamples: [8, 9, 8, 7, 8],
  viewManagerTickMaxDurationSamples: [1, 2, 1, 1, 1],
  viewManagerDirtyStatePassCountSamples: [5, 6, 5, 4, 5],
  viewManagerLayoutPassCountSamples: [3, 4, 3, 2, 3],
  viewManagerCleanupPassCountSamples: [1, 2, 1, 1, 1],
  focusManagerTickCountSamples: [60, 61, 60, 59, 60],
  focusManagerTickTotalDurationSamples: [2, 3, 2, 2, 2],
  focusManagerTickMaxDurationSamples: [1, 1, 1, 1, 1],
  viewFragmentUpdateCountSamples: [10, 11, 10, 9, 10],
  sceneGraphNodeUpdateCountSamples: [20, 22, 21, 19, 20],
  sceneGraphDirectFieldWriteCountSamples: [30, 32, 31, 29, 30],
  sceneGraphDirectVisibleWriteCountSamples: [4, 5, 4, 3, 4],
  sceneGraphDirectTranslationWriteCountSamples: [12, 13, 12, 11, 12],
  sceneGraphDirectFieldWritesByNameSamples: [
    { visible: 4, translation: 12, opacity: 2 },
    { visible: 5, translation: 13, opacity: 3 },
    { visible: 4, translation: 12, opacity: 2 },
    { visible: 3, translation: 11, opacity: 1 },
    { visible: 4, translation: 12, opacity: 2 },
  ],
  sceneGraphAppendChildCountSamples: [3, 4, 3, 2, 3],
  sceneGraphAppendChildrenCountSamples: [1, 1, 1, 1, 1],
  sceneGraphCreateChildCountSamples: [2, 2, 2, 2, 2],
  sceneGraphCreateChildrenCountSamples: [0, 0, 0, 0, 0],
  sceneGraphInsertChildCountSamples: [1, 2, 1, 1, 1],
  sceneGraphInsertChildrenCountSamples: [0, 0, 0, 0, 0],
  sceneGraphRemoveChildCountSamples: [2, 3, 2, 1, 2],
  sceneGraphRemoveChildIndexCountSamples: [0, 0, 0, 0, 0],
  sceneGraphRemoveChildrenCountSamples: [0, 0, 0, 0, 0],
  sceneGraphRemoveChildrenIndexCountSamples: [0, 0, 0, 0, 0],
  sceneGraphReparentCountSamples: [0, 0, 0, 0, 0],
  sceneGraphReplaceChildCountSamples: [0, 0, 0, 0, 0],
  sceneGraphReplaceChildrenCountSamples: [0, 0, 0, 0, 0],
  createObjectCountSamples: [2, 2, 2, 2, 2],
  sceneGraphObserveFieldCountSamples: [1, 1, 1, 1, 1],
  sceneGraphObserveFieldScopedCountSamples: [2, 2, 2, 2, 2],
  sceneGraphUnobserveFieldCountSamples: [1, 1, 1, 1, 1],
  sceneGraphUnobserveFieldScopedCountSamples: [2, 2, 2, 2, 2],
  sceneGraphCallFuncCountSamples: [3, 3, 3, 3, 3],
  asyncTaskDispatchCountSamples: [1, 1, 1, 1, 1],
  asyncManagerCommandObserverCallbackCountSamples: [1, 1, 1, 1, 1],
};

describe('performance result comparison', () => {
  it('summarizes raw samples without discarding outliers', () => {
    expect(summarize([100, 103, 180])).toEqual({
      averageMs: 127.66666666666667,
      medianMs: 103,
      minMs: 100,
      maxMs: 180,
    });
  });

  it('compares compatible benchmark results using the median', () => {
    const comparison = compareResults(baseline, {
      ...baseline,
      revision: 'HEAD@def456',
      samples: [110, 114, 112, 111, 113],
    });

    expect(comparison.baselineSummary.medianMs).toBe(102);
    expect(comparison.candidateSummary.medianMs).toBe(112);
    expect(comparison.medianChangePercent).toBeCloseTo(9.8039);
    expect(comparison.metrics.tickCountSamples.baselineSummary.medianMs).toBe(60);
    expect(formatComparison(comparison)).toContain('Human review required.');
    expect(formatComparison(comparison)).toContain('Metric (median)');
    expect(formatComparison(comparison)).toContain('Difference');
    expect(formatComparison(comparison)).toContain('+9.8%');
    expect(formatComparison(comparison)).toContain('Baseline valid trajectories: 5/5 attempts (0 discarded)');
    expect(formatComparison(comparison)).toContain('Maximum tick work');
    expect(formatComparison(comparison)).toContain('ViewManager total work');
    expect(formatComparison(comparison)).toContain('VM dirty-state passes');
    expect(formatComparison(comparison)).toContain('VM layout passes');
    expect(formatComparison(comparison)).toContain('VM cleanup passes');
    expect(formatComparison(comparison)).toContain('ViewFragment updates');
    expect(formatComparison(comparison)).toContain('SG direct field writes');
    expect(formatComparison(comparison)).not.toContain('SG direct visible writes');
    expect(formatComparison(comparison)).not.toContain('SG direct translation writes');
    expect(formatComparison(comparison)).toContain('SG appendChild calls');
    expect(formatComparison(comparison)).toContain('SG reparent calls');
    expect(formatComparison(comparison)).toContain('CreateObject calls');
    expect(formatComparison(comparison)).toContain('SG observeField calls');
    expect(formatComparison(comparison)).toContain('Async task dispatches');
    expect(formatComparison(comparison)).toContain('Async command callbacks');
    expect(formatComparison(comparison)).toContain('Tick gaps >16.7 ms');
    expect(formatComparison(comparison)).toContain('not a confirmed dropped-frame count');
    expect(formatComparison(comparison)).toContain('Slowest single CollectionView tick; lower is better.');
  });

  it('rejects incompatible scenarios, platforms, and index ranges', () => {
    expect(() => compareResults(baseline, { ...baseline, scenario: 'other' })).toThrow('Scenario mismatch');
    expect(() => compareResults(baseline, { ...baseline, platform: 'web' })).toThrow('Platform mismatch');
    expect(() => compareResults(baseline, { ...baseline, targetIndex: 99 })).toThrow('index range');
  });

  it('requires at least three valid samples and leaves invalid entries visible in the source result', () => {
    expect(() => compareResults(baseline, { ...baseline, samples: [110, Number.NaN, 112] })).toThrow(
      'at least 3 valid samples',
    );
  });

  it('requires workload metrics for every measured run', () => {
    expect(() => compareResults(baseline, { ...baseline, tickCountSamples: [] })).toThrow('tickCountSamples');
  });

  it('aligns long metric labels and colors differences by severity when requested', () => {
    const comparison = compareResults(baseline, {
      ...baseline,
      samples: [110, 114, 112, 111, 113],
      tickTotalDurationSamples: [24, 25, 24, 25, 24],
    });
    const colored = formatComparison(comparison, { color: true });
    expect(colored).toContain('\u001b[38;5;208m');
    expect(colored).toContain('\u001b[31m');

    const plain = formatComparison(comparison, { color: false });
    const tableLines = plain.split('\n').filter(line => line.includes(' | '));
    const separators = tableLines.map(line => line.indexOf(' | '));
    expect(new Set(separators).size).toBe(1);
    expect(plain).toMatch(/SG removeChildrenIndex calls\s+\|/);

    const detailed = formatComparison(comparison, { color: false, includeSceneGraphFields: true });
    expect(detailed).toContain('SG field: opacity');
    expect(detailed).toContain('SG field: translation');
    expect(detailed).toContain('SG field: visible');
    expect(detailed).not.toContain('SG direct visible writes');
    expect(detailed).not.toContain('SG direct translation writes');
    expect(detailed.indexOf('SG node updates')).toBeLessThan(detailed.indexOf('SG direct field writes'));
    expect(detailed.indexOf('SG direct field writes')).toBeLessThan(detailed.indexOf('SG field: opacity'));
    expect(detailed.indexOf('SG field: translation')).toBeLessThan(detailed.indexOf('SG appendChild calls'));
  });
});


it('rejects mixed timing protocols instead of comparing different precision', () => {
  expect(() => compareResults(baseline, { ...baseline, timingProtocol: 'cv-tick-v2' })).toThrow(/timing protocol/i);
});

it('compares active and idle tick metrics while preserving old artifacts', () => {
  const result = { ...baseline, timingProtocol: 'cv-tick-v2', activeTickCountSamples: [42, 42, 42, 42, 42], idleTickCountSamples: [0, 1, 0, 1, 0], activeTickTotalDurationSamples: [420, 420, 420, 420, 420], idleTickTotalDurationSamples: [0, 0.035, 0, 0.035, 0] };
  const comparison = compareResults(result, result);
  expect(formatComparison(comparison)).toContain('Active tick work');
  expect(formatComparison(comparison)).toContain('Idle tick work');
  expect(() => compareResults(baseline, baseline)).not.toThrow();
});


it('rejects a v2 result with missing active and idle measurements', () => {
  expect(() => compareResults({ ...baseline, timingProtocol: 'cv-tick-v2' }, { ...baseline, timingProtocol: 'cv-tick-v2' })).toThrow(/Incomplete timing partition/);
});
