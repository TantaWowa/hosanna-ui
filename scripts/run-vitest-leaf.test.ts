import { describe, expect, it } from 'vitest';
import { resolveVitestWorkerCount, vitestLeafArgs } from './run-vitest-leaf.mjs';

describe('full-suite leaf runner', () => {
  it('uses two workers on Linux and preserves the CI test selection', () => {
    expect(resolveVitestWorkerCount({}, 'linux')).toBe(2);
    expect(vitestLeafArgs({}, 'linux')).toEqual([
      '--run',
      "--testNamePattern=^(?!.*not-ci:)",
      '--fileParallelism',
      '--maxWorkers', '2',
      '--reporter=dot',
      '--silent',
    ]);
  });

  it('uses four workers on macOS', () => {
    expect(resolveVitestWorkerCount({}, 'darwin')).toBe(4);
    expect(vitestLeafArgs({}, 'darwin')).toContain('4');
  });

  it('accepts a bounded worker override and rejects invalid values', () => {
    expect(resolveVitestWorkerCount({ HOSANNA_TEST_WORKERS: '3' }, 'darwin')).toBe(3);
    expect(() => resolveVitestWorkerCount({ HOSANNA_TEST_WORKERS: '0' })).toThrow('between 1 and 16');
    expect(() => resolveVitestWorkerCount({ HOSANNA_TEST_WORKERS: 'many' })).toThrow('between 1 and 16');
  });
});
