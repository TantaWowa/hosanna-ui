/**
 * not-ci: Exports fragment constraint benchmark metrics for CI baseline scripts.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG,
  FRAGMENT_CONSTRAINT_BENCHMARK_SCENARIOS,
  runAllConstraintLayoutBenchmarks,
  runConstraintLayoutBenchmark,
} from './FragmentConstraintBenchmark';
import { clearFragmentConstraintLayoutCache } from './FragmentConstraints';
import { configureFragmentPerfInstrumentation } from './FragmentPerfInstrumentation';

const OUTPUT_PATH = path.resolve(process.cwd(), '.tmp/fragment-constraint-benchmark-output.json');

describe('not-ci: FragmentConstraints benchmark export', () => {
  it('writes benchmark metrics JSON for CI scripts', () => {
    clearFragmentConstraintLayoutCache();
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });

    const scenarios = runAllConstraintLayoutBenchmarks({
      ...FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG,
    });

    const payload = {
      updatedAt: new Date().toISOString(),
      config: { ...FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG },
      scenarios: Object.fromEntries(
        FRAGMENT_CONSTRAINT_BENCHMARK_SCENARIOS.map((id) => [
          id,
          {
            medianMs: scenarios[id].medianMs,
            p95Ms: scenarios[id].p95Ms,
            applyFragmentConstraintsPasses: scenarios[id].perf.applyFragmentConstraintsPasses ?? 0,
            constraintRulesApplied: scenarios[id].perf.constraintRulesApplied ?? 0,
            constraintLayoutCacheHits: scenarios[id].perf.constraintLayoutCacheHits ?? 0,
            constraintLayoutCacheMisses: scenarios[id].perf.constraintLayoutCacheMisses ?? 0,
            getNodeBoundsCalls: scenarios[id].perf.getNodeBoundsCalls ?? 0,
            getMeasuredBoundsCalls: scenarios[id].perf.getMeasuredBoundsCalls ?? 0,
            constraintNodeUpdates: scenarios[id].perf.constraintNodeUpdates ?? 0,
          },
        ]),
      ),
    };

    fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf-8');

    expect(payload.scenarios.uncached_single.medianMs).toBeGreaterThan(0);
    expect(payload.scenarios.layout_cache_row.medianMs).toBeGreaterThan(0);
  });

  it('A/B: layout cache row is faster than uncached single (median)', () => {
    clearFragmentConstraintLayoutCache();
    const uncached = runConstraintLayoutBenchmark('uncached_single', {
      warmupIterations: 2,
      timedIterations: 5,
      uncachedInnerIterations: 100,
    });
    const cached = runConstraintLayoutBenchmark('layout_cache_row', {
      warmupIterations: 2,
      timedIterations: 5,
      cellCount: 64,
    });
    expect(cached.medianMs).toBeLessThanOrEqual(uncached.medianMs * 1.05);
  });

  it('A/B: bind_same_key_twice skips second full constraint pass', () => {
    clearFragmentConstraintLayoutCache();
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
    const result = runConstraintLayoutBenchmark('bind_same_key_twice', {
      warmupIterations: 1,
      timedIterations: 3,
    });
    expect(result.perf.applyFragmentConstraintsPasses).toBeLessThanOrEqual(3);
    expect(result.perf.constraintNodeUpdates ?? 0).toBeLessThanOrEqual(6);
  });

  it('A/B: full-cell fill pairs compile down to matchFrame-level work', () => {
    clearFragmentConstraintLayoutCache();
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
    const fillPair = runConstraintLayoutBenchmark('full_cell_fill_pair', {
      warmupIterations: 1,
      timedIterations: 3,
      uncachedInnerIterations: 20,
    });
    const matchFrame = runConstraintLayoutBenchmark('full_cell_match_frame', {
      warmupIterations: 1,
      timedIterations: 3,
      uncachedInnerIterations: 20,
    });
    expect(fillPair.perf.constraintRulesApplied).toBe(matchFrame.perf.constraintRulesApplied);
    expect(fillPair.perf.constraintNodeUpdates).toBe(matchFrame.perf.constraintNodeUpdates);
    expect(fillPair.perf.constraintRulesApplied ?? 0).toBeLessThanOrEqual(60);
  });
});
