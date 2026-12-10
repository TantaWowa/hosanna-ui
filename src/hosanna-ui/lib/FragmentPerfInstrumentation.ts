import type { JsonData } from '../async/AsyncApi';

/**
 * Optional counters/timers for fragment data map, computed, and constraint passes.
 * Enable via debug flags: `{ "fragmentPerf": { "instrumentation": true } }`
 * (loaded with other debug flags in {@link BaseApp.loadDebugFlags}).
 *
 * Timestamps use `Date.now()` for BrightScript/Roku compatibility (`performance.now` is not universal).
 */

export interface IFragmentPerfSnapshot {
  applyDataMapCalls: number;
  applyDataMapMs: number;
  applyFragmentComputedCalls: number;
  applyFragmentComputedMs: number;
  applyFragmentConstraintsPasses: number;
  applyFragmentConstraintsMs: number;
  constraintRulesApplied: number;
  constraintLayoutCacheHits: number;
  constraintLayoutCacheMisses: number;
  getNodeBoundsCalls: number;
  getNodeBoundsCacheHits: number;
  getNodeBoundsMisses: number;
  getMeasuredBoundsCalls: number;
  constraintNodeUpdates: number;
}

export type FragmentPerfAbMode = 'off' | 'cacheOnly' | 'fullPipeline';

let instrumentationEnabled = false;
let abMode: FragmentPerfAbMode = 'cacheOnly';

const stats: IFragmentPerfSnapshot = {
  applyDataMapCalls: 0,
  applyDataMapMs: 0,
  applyFragmentComputedCalls: 0,
  applyFragmentComputedMs: 0,
  applyFragmentConstraintsPasses: 0,
  applyFragmentConstraintsMs: 0,
  constraintRulesApplied: 0,
  constraintLayoutCacheHits: 0,
  constraintLayoutCacheMisses: 0,
  getNodeBoundsCalls: 0,
  getNodeBoundsCacheHits: 0,
  getNodeBoundsMisses: 0,
  getMeasuredBoundsCalls: 0,
  constraintNodeUpdates: 0,
};

function nowMs(): number {
  return Date.now();
}

/** Called from {@link BaseApp.loadDebugFlags} after JSON is loaded. */
export function configureFragmentPerfInstrumentation(debugFlags: JsonData | undefined): void {
  const fp = debugFlags?.fragmentPerf as { instrumentation?: boolean; abMode?: FragmentPerfAbMode } | undefined;
  instrumentationEnabled = fp?.instrumentation === true;
  const mode = fp?.abMode;
  if (mode === 'off' || mode === 'cacheOnly' || mode === 'fullPipeline') {
    abMode = mode;
  } else {
    abMode = 'cacheOnly';
  }
}

export function getFragmentPerfAbMode(): FragmentPerfAbMode {
  return abMode;
}

export function fragmentPerfInstrumentationActive(): boolean {
  return instrumentationEnabled;
}

export function resetFragmentPerfInstrumentation(): void {
  stats.applyDataMapCalls = 0;
  stats.applyDataMapMs = 0;
  stats.applyFragmentComputedCalls = 0;
  stats.applyFragmentComputedMs = 0;
  stats.applyFragmentConstraintsPasses = 0;
  stats.applyFragmentConstraintsMs = 0;
  stats.constraintRulesApplied = 0;
  stats.constraintLayoutCacheHits = 0;
  stats.constraintLayoutCacheMisses = 0;
  stats.getNodeBoundsCalls = 0;
  stats.getNodeBoundsCacheHits = 0;
  stats.getNodeBoundsMisses = 0;
  stats.getMeasuredBoundsCalls = 0;
  stats.constraintNodeUpdates = 0;
}

export function getFragmentPerfSnapshot(): Readonly<IFragmentPerfSnapshot> {
  return stats;
}

export function logFragmentPerfSnapshot(tag?: string): void {
  if (!instrumentationEnabled) {
    return;
  }
  const label = tag ? `[fragmentPerf] ${tag}` : '[fragmentPerf]';
  console.info(`${label} ${JSON.stringify(stats)}`);
}

export function fragmentPerfWrapApplyDataMap(fn: () => void): void {
  if (!instrumentationEnabled) {
    fn();
    return;
  }
  const t0 = nowMs();
  stats.applyDataMapCalls++;
  try {
    fn();
  } finally {
    stats.applyDataMapMs += nowMs() - t0;
  }
}

export function fragmentPerfWrapApplyFragmentComputed<T>(fn: () => T): T {
  if (!instrumentationEnabled) {
    return fn();
  }
  const t0 = nowMs();
  stats.applyFragmentComputedCalls++;
  try {
    return fn();
  } finally {
    stats.applyFragmentComputedMs += nowMs() - t0;
  }
}

export function fragmentPerfWrapApplyFragmentConstraints(ruleCount: number, fn: () => void): void {
  if (!instrumentationEnabled) {
    fn();
    return;
  }
  const t0 = nowMs();
  stats.applyFragmentConstraintsPasses++;
  stats.constraintRulesApplied += ruleCount;
  try {
    fn();
  } finally {
    stats.applyFragmentConstraintsMs += nowMs() - t0;
  }
}

export function fragmentPerfNoteConstraintLayoutCacheHit(): void {
  if (instrumentationEnabled) {
    stats.constraintLayoutCacheHits++;
  }
}

export function fragmentPerfNoteConstraintLayoutCacheMiss(): void {
  if (instrumentationEnabled) {
    stats.constraintLayoutCacheMisses++;
  }
}

export function fragmentPerfNoteGetNodeBoundsCall(): void {
  if (instrumentationEnabled) {
    stats.getNodeBoundsCalls++;
  }
}

export function fragmentPerfNoteGetNodeBoundsCacheHit(): void {
  if (instrumentationEnabled) {
    stats.getNodeBoundsCacheHits++;
  }
}

export function fragmentPerfNoteGetNodeBoundsMiss(): void {
  if (instrumentationEnabled) {
    stats.getNodeBoundsMisses++;
  }
}

export function fragmentPerfNoteGetMeasuredBounds(): void {
  if (instrumentationEnabled) {
    stats.getMeasuredBoundsCalls++;
  }
}

export function fragmentPerfNoteConstraintNodeUpdate(): void {
  if (instrumentationEnabled) {
    stats.constraintNodeUpdates++;
  }
}
