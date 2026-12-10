import { describe, expect, it, vi } from 'vitest';
import { HosannaMemoryPressureManager } from './memory-pressure';
import {
  attachTaskMemoryPressureGcListener,
  DEFAULT_ROKU_GC_MIN_INTERVAL_MS,
  ThrottledGarbageCollector,
} from './roku-gc';

describe('ThrottledGarbageCollector', () => {
  it('runs immediately on first call and throttles repeats within minIntervalMs', () => {
    let nowMs = 1000;
    const runner = vi.fn();
    const gc = new ThrottledGarbageCollector({
      minIntervalMs: 5000,
      now: () => nowMs,
      runner,
    });

    expect(gc.getMinIntervalMs()).toBe(5000);
    expect(gc.maybeRun()).toBe(true);
    expect(runner).toHaveBeenCalledTimes(1);

    nowMs = 4999;
    expect(gc.maybeRun()).toBe(false);
    expect(runner).toHaveBeenCalledTimes(1);

    nowMs = 6000;
    expect(gc.maybeRun()).toBe(true);
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it('supports force execution, interval updates, and reset', () => {
    let nowMs = 1000;
    const runner = vi.fn();
    const gc = new ThrottledGarbageCollector({
      now: () => nowMs,
      runner,
    });

    expect(gc.getMinIntervalMs()).toBe(DEFAULT_ROKU_GC_MIN_INTERVAL_MS);
    expect(gc.maybeRun()).toBe(true);

    nowMs = 2000;
    expect(gc.maybeRun(true)).toBe(true);
    expect(runner).toHaveBeenCalledTimes(2);

    gc.setMinIntervalMs(500);
    nowMs = 2500;
    expect(gc.maybeRun()).toBe(true);
    expect(runner).toHaveBeenCalledTimes(3);

    gc.reset();
    expect(gc.maybeRun()).toBe(true);
    expect(runner).toHaveBeenCalledTimes(4);
  });
});

describe('attachTaskMemoryPressureGcListener', () => {
  it('triggers throttled GC on critical events only and unsubscribes on stop', () => {
    let nowMs = 10_000;
    const runner = vi.fn();
    const manager = new HosannaMemoryPressureManager();

    const handle = attachTaskMemoryPressureGcListener(manager, {
      minIntervalMs: 5000,
      now: () => nowMs,
      runner,
    });

    manager.report({ level: 'normal', source: 'roku-app-memory', scope: 'application', usagePercent: 60 });
    manager.report({ level: 'low', source: 'roku-app-memory', scope: 'application', usagePercent: 85 });
    expect(runner).not.toHaveBeenCalled();

    manager.report({ level: 'critical', source: 'roku-app-memory', scope: 'application', usagePercent: 95 });
    expect(runner).toHaveBeenCalledTimes(1);

    // Throttled repeat within 5000ms
    nowMs += 2000;
    manager.report({ level: 'critical', source: 'roku-app-memory', scope: 'application', usagePercent: 97 });
    expect(runner).toHaveBeenCalledTimes(1);

    // Runs again after interval elapses
    nowMs += 3000;
    manager.report({ level: 'critical', source: 'roku-app-memory', scope: 'application', usagePercent: 98 });
    expect(runner).toHaveBeenCalledTimes(2);

    handle.dispose();
    nowMs += 10_000;
    manager.report({ level: 'critical', source: 'roku-app-memory', scope: 'application', usagePercent: 99 });
    expect(runner).toHaveBeenCalledTimes(2);
  });
});
