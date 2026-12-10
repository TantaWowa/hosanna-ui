import {
  applyFragmentConstraints,
  applyFragmentConstraintsWithLayoutCache,
  clearFragmentConstraintLayoutCache,
} from './FragmentConstraints';
import {
  configureFragmentPerfInstrumentation,
  getFragmentPerfSnapshot,
  resetFragmentPerfInstrumentation,
  type IFragmentPerfSnapshot,
} from './FragmentPerfInstrumentation';
import { buildFullLayoutCacheKey } from './FragmentConstraintLayoutKey';
import {
  BENCHMARK_CELL_H,
  BENCHMARK_CELL_W,
  createFullCellFillPairBenchmark,
  createLayoutCacheRowBenchmark,
  createSingleFragmentBenchmark,
  LAYOUT_CACHE_CELL_COUNT,
} from './fragment-constraint-benchmark-fixtures';

export type FragmentConstraintBenchmarkScenarioId =
  | 'uncached_single'
  | 'layout_cache_row'
  | 'compiled_vs_uncompiled'
  | 'bind_same_key_twice'
  | 'full_cell_fill_pair'
  | 'full_cell_match_frame';

export interface IFragmentConstraintBenchmarkMetrics {
  medianMs: number;
  p95Ms: number;
  samples: number[];
  perf: Partial<IFragmentPerfSnapshot>;
}

export interface IFragmentConstraintBenchmarkOptions {
  warmupIterations?: number;
  timedIterations?: number;
  cellCount?: number;
  uncachedInnerIterations?: number;
}

/** Fixed export/CI config — keep in sync with `FragmentConstraints.benchmark.export.test.ts` and re-run `npm run test:perf:baseline` when changed. */
export const FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG = {
  warmupIterations: 3,
  timedIterations: 5,
  uncachedInnerIterations: 200,
  layoutCacheCellCount: LAYOUT_CACHE_CELL_COUNT,
} as const;

const DEFAULT_WARMUP = FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG.warmupIterations;
const DEFAULT_TIMED = FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG.timedIterations;
const DEFAULT_UNCACHED_INNER = FRAGMENT_CONSTRAINT_BENCHMARK_EXPORT_CONFIG.uncachedInnerIterations;

function perfNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function measureTimed(fn: () => void, warmup: number, timed: number): { medianMs: number; p95Ms: number; samples: number[] } {
  for (let i = 0; i < warmup; i++) {
    fn();
  }
  resetFragmentPerfInstrumentation();
  const samples: number[] = [];
  for (let i = 0; i < timed; i++) {
    const t0 = perfNow();
    fn();
    samples.push(perfNow() - t0);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    medianMs: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    samples,
  };
}

function snapshotPerf(): Partial<IFragmentPerfSnapshot> {
  const s = getFragmentPerfSnapshot();
  return { ...s };
}

export function runConstraintLayoutBenchmark(
  scenarioId: FragmentConstraintBenchmarkScenarioId,
  options: IFragmentConstraintBenchmarkOptions = {},
): IFragmentConstraintBenchmarkMetrics {
  const warmup = options.warmupIterations ?? DEFAULT_WARMUP;
  const timed = options.timedIterations ?? DEFAULT_TIMED;
  const ctx = { cellWidth: BENCHMARK_CELL_W, cellHeight: BENCHMARK_CELL_H };

  configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
  resetFragmentPerfInstrumentation();
  clearFragmentConstraintLayoutCache();

  if (scenarioId === 'uncached_single') {
    const fragment = createSingleFragmentBenchmark(true);
    const inner = options.uncachedInnerIterations ?? DEFAULT_UNCACHED_INNER;
    const timing = measureTimed(() => {
      for (let i = 0; i < inner; i++) {
        applyFragmentConstraints(fragment, ctx);
      }
    }, warmup, timed);
    return { ...timing, perf: snapshotPerf() };
  }

  if (scenarioId === 'compiled_vs_uncompiled') {
    const fragment = createSingleFragmentBenchmark(false);
    const inner = options.uncachedInnerIterations ?? DEFAULT_UNCACHED_INNER;
    const timing = measureTimed(() => {
      for (let i = 0; i < inner; i++) {
        applyFragmentConstraints(fragment, ctx);
      }
    }, warmup, timed);
    return { ...timing, perf: snapshotPerf() };
  }

  if (scenarioId === 'layout_cache_row') {
    const cellCount = options.cellCount ?? LAYOUT_CACHE_CELL_COUNT;
    const { fragments, cacheKey, ctx: rowCtx } = createLayoutCacheRowBenchmark(cellCount);
    const timing = measureTimed(() => {
      for (let i = 0; i < fragments.length; i++) {
        applyFragmentConstraintsWithLayoutCache(fragments[i], rowCtx, cacheKey);
      }
    }, warmup, timed);
    return { ...timing, perf: snapshotPerf() };
  }

  if (scenarioId === 'bind_same_key_twice') {
    const fragment = createSingleFragmentBenchmark(true);
    const cacheKey = buildFullLayoutCacheKey({
      styleLayoutRevision: 0,
      styleKey: 'cells.perf-bind',
      cellWidth: BENCHMARK_CELL_W,
      cellHeight: BENCHMARK_CELL_H,
      computed: {},
    });
    const timing = measureTimed(() => {
      applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);
      applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);
    }, warmup, timed);
    return { ...timing, perf: snapshotPerf() };
  }

  if (scenarioId === 'full_cell_fill_pair' || scenarioId === 'full_cell_match_frame') {
    const fragment = createFullCellFillPairBenchmark(scenarioId === 'full_cell_match_frame');
    const inner = options.uncachedInnerIterations ?? DEFAULT_UNCACHED_INNER;
    const timing = measureTimed(() => {
      for (let i = 0; i < inner; i++) {
        applyFragmentConstraints(fragment, ctx);
      }
    }, warmup, timed);
    return { ...timing, perf: snapshotPerf() };
  }

  throw new Error(`Unknown benchmark scenario: ${scenarioId}`);
}

export const FRAGMENT_CONSTRAINT_BENCHMARK_SCENARIOS: FragmentConstraintBenchmarkScenarioId[] = [
  'uncached_single',
  'layout_cache_row',
  'compiled_vs_uncompiled',
  'bind_same_key_twice',
  'full_cell_fill_pair',
  'full_cell_match_frame',
];

export function runAllConstraintLayoutBenchmarks(
  options: IFragmentConstraintBenchmarkOptions = {},
): Record<FragmentConstraintBenchmarkScenarioId, IFragmentConstraintBenchmarkMetrics> {
  const out = {} as Record<FragmentConstraintBenchmarkScenarioId, IFragmentConstraintBenchmarkMetrics>;
  for (const id of FRAGMENT_CONSTRAINT_BENCHMARK_SCENARIOS) {
    out[id] = runConstraintLayoutBenchmark(id, options);
  }
  return out;
}
