/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  applyFragmentConstraints,
  applyFragmentConstraintsWithLayoutCache,
  clearFragmentConstraintLayoutCache,
} from './FragmentConstraints';
import { compileConstraintPlan } from './FragmentConstraintPlan';
import { splitConstraintsByComputedUsage } from './FragmentConstraintRuleSplit';
import { buildFullLayoutCacheKey } from './FragmentConstraintLayoutKey';
import { ConstraintFunctionName, ConstraintProperty, IViewFragment } from '../views/lib/AppConfig';
import {
  configureFragmentPerfInstrumentation,
  getFragmentPerfSnapshot,
  resetFragmentPerfInstrumentation,
} from './FragmentPerfInstrumentation';
import { createSingleFragmentBenchmark, createLayoutCacheRowBenchmark } from './fragment-constraint-benchmark-fixtures';

describe('not-ci: FragmentConstraints A/B', () => {
  beforeEach(() => {
    clearFragmentConstraintLayoutCache();
    resetFragmentPerfInstrumentation();
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
  });

  it('path B (layout cache) matches path A positions on first cell', () => {
    const { fragments, cacheKey, ctx } = createLayoutCacheRowBenchmark(4);
    applyFragmentConstraintsWithLayoutCache(fragments[0], ctx, cacheKey);
    const titleA = (fragments[0].viewsById as any).title.translation.slice();

    applyFragmentConstraintsWithLayoutCache(fragments[1], ctx, cacheKey);
    const titleB = (fragments[1].viewsById as any).title.translation;
    expect(titleB).toEqual(titleA);
  });

  it('path B is faster than repeated uncached applies (same fragment)', () => {
    const fragment = createSingleFragmentBenchmark(true);
    const ctx = { cellWidth: 400, cellHeight: 240 };
    const cacheKey = buildFullLayoutCacheKey({
      styleLayoutRevision: 0,
      styleKey: 'cells.perf',
      cellWidth: 400,
      cellHeight: 240,
      computed: {},
    });

    const t0 = performance.now();
    for (let i = 0; i < 50; i++) {
      applyFragmentConstraints(fragment, ctx);
    }
    const uncachedMs = performance.now() - t0;

    clearFragmentConstraintLayoutCache();
    fragment.lastAppliedLayoutCacheKey = undefined;
    resetFragmentPerfInstrumentation();
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });

    const t1 = performance.now();
    for (let i = 0; i < 50; i++) {
      fragment.lastAppliedLayoutCacheKey = undefined;
      applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);
    }
    const cachedMs = performance.now() - t1;

    expect(cachedMs).toBeLessThanOrEqual(uncachedMs * 1.1);
  });

  it('bind_same_key_twice: second call skips constraint passes', () => {
    const fragment = createSingleFragmentBenchmark(true);
    const ctx = { cellWidth: 400, cellHeight: 240 };
    const cacheKey = buildFullLayoutCacheKey({
      styleLayoutRevision: 0,
      styleKey: 'cells.perf',
      cellWidth: 400,
      cellHeight: 240,
      computed: {},
    });

    applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);
    resetFragmentPerfInstrumentation();
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });

    applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);
    const snap = getFragmentPerfSnapshot();
    expect(snap.applyFragmentConstraintsPasses).toBe(0);
    expect(snap.constraintNodeUpdates).toBe(0);
  });

  it('splits static vs dynamic rules by computed args', () => {
    const rules = [
      { viewId: 'a', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['b', 'left', 'right', 1] },
      { viewId: 'c', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['b', 'left', 'right', 'computed.margin'] },
    ] as any;
    const split = splitConstraintsByComputedUsage(rules);
    expect(split.staticRules).toHaveLength(1);
    expect(split.dynamicRules).toHaveLength(1);
  });
});
