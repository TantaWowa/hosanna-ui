import { drainClosurePool } from '@hs-src/hosanna-bridge-core/closure-pool';
import type {
  HosannaMemoryPressureEvent,
  HosannaMemoryPressureListener,
  IHosannaMemoryPressureManager,
} from './memory-pressure';

export const DEFAULT_ROKU_GC_MIN_INTERVAL_MS = 10000;

export interface IThrottledGarbageCollectorOptions {
  /** Minimum elapsed milliseconds between GC runs on this thread. Default: 10000. */
  minIntervalMs?: number;
  /** Optional clock provider for deterministic tests. */
  now?: () => number;
  /** Optional GC invocation override for deterministic tests. */
  runner?: () => unknown;
}

export class TaskMemoryPressureGcHandle {
  readonly gc: ThrottledGarbageCollector;
  private readonly manager: IHosannaMemoryPressureManager;
  private readonly listener: HosannaMemoryPressureListener;

  constructor(
    manager: IHosannaMemoryPressureManager,
    gc: ThrottledGarbageCollector,
    listener: HosannaMemoryPressureListener,
  ) {
    this.manager = manager;
    this.gc = gc;
    this.listener = listener;
  }

  dispose(): void {
    this.manager.removeListener(this.listener);
  }
}

function normalizeNonNegativeInt(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

/**
 * Throttles BrightScript `RunGarbageCollector()` invocations per thread so
 * bursts of Critical memory warnings or repeated playback transitions do not
 * stall the Roku render or task thread with back-to-back GC pauses.
 */
export class ThrottledGarbageCollector {
  private minIntervalMs: number;
  private readonly now: () => number;
  private readonly runner?: () => unknown;
  private hasRun = false;
  private lastRunAtMs = 0;

  constructor(options?: IThrottledGarbageCollectorOptions) {
    this.minIntervalMs = normalizeNonNegativeInt(
      options?.minIntervalMs,
      DEFAULT_ROKU_GC_MIN_INTERVAL_MS,
    );
    this.now = options?.now ?? (() => Date.now());
    this.runner = options?.runner;
  }

  getMinIntervalMs(): number {
    return this.minIntervalMs;
  }

  setMinIntervalMs(minIntervalMs: number): void {
    this.minIntervalMs = normalizeNonNegativeInt(
      minIntervalMs,
      DEFAULT_ROKU_GC_MIN_INTERVAL_MS,
    );
  }

  reset(): void {
    this.hasRun = false;
    this.lastRunAtMs = 0;
  }

  /**
   * Runs GC if `force` is true or at least `minIntervalMs` has elapsed since the
   * previous run on this thread. Returns `true` when GC executed.
   */
  maybeRun(force = false): boolean {
    const currentTime = this.now();
    if (!force && this.hasRun && currentTime - this.lastRunAtMs < this.minIntervalMs) {
      return false;
    }
    this.hasRun = true;
    this.lastRunAtMs = currentTime;
    if (this.runner) {
      this.runner();
      return true;
    }
    if (__ROKU__) {
      RunGarbageCollector();
      return true;
    }
    return false;
  }
}

/**
 * Attaches a Critical memory-pressure listener for Roku Task threads so each
 * task VM runs a throttled `RunGarbageCollector()` when the main loop forwards
 * a Critical memory warning.
 */
export function attachTaskMemoryPressureGcListener(
  memoryPressureManager: IHosannaMemoryPressureManager,
  options?: IThrottledGarbageCollectorOptions,
): TaskMemoryPressureGcHandle {
  const gc = new ThrottledGarbageCollector(options);
  const listener: HosannaMemoryPressureListener = (event: HosannaMemoryPressureEvent) => {
    if (event.level === 'low' || event.level === 'critical') {
      drainClosurePool();
    }
    if (event.level === 'critical') {
      gc.maybeRun();
    }
  };
  memoryPressureManager.addListener(listener);
  return new TaskMemoryPressureGcHandle(memoryPressureManager, gc, listener);
}
