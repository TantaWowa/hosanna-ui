import { afterEach, describe, expect, it, vi } from 'vitest';
import { runConstraintLayoutBenchmark } from './FragmentConstraintBenchmark';

describe('FragmentConstraintBenchmark clock', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the high-resolution performance clock when available', () => {
    const now = vi.fn()
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(102);
    vi.stubGlobal('performance', { now });

    const result = runConstraintLayoutBenchmark('uncached_single', {
      warmupIterations: 0,
      timedIterations: 1,
      uncachedInnerIterations: 0,
    });

    expect(result.samples).toEqual([2]);
    expect(now).toHaveBeenCalledTimes(2);
  });

  it('falls back to Date on runtimes without performance', () => {
    vi.stubGlobal('performance', undefined);
    const now = vi.spyOn(Date, 'now')
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(105);

    const result = runConstraintLayoutBenchmark('uncached_single', {
      warmupIterations: 0,
      timedIterations: 1,
      uncachedInnerIterations: 0,
    });

    expect(result.samples).toEqual([5]);
    expect(now).toHaveBeenCalledTimes(2);
  });
});
