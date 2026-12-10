/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { WebRoUtils } from './WebRoUtils';

describe('WebRoUtils', () => {
  let utils: WebRoUtils;
  let originalStructuredClone: any;

  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {},
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'timerService') {
            return {
              setTimeout: vi.fn(),
              clearTimeout: vi.fn(),
              setInterval: vi.fn(),
              clearInterval: vi.fn(),
            };
          }
          return undefined;
        })
      }
    });

    utils = new WebRoUtils();
    originalStructuredClone = (globalThis as any).structuredClone;
  });

  afterEach(() => {
    (globalThis as any).structuredClone = originalStructuredClone;
  });

  it('DeepCopy clones objects when structuredClone is not available (JSON fallback)', () => {
    (globalThis as any).structuredClone = undefined;
    const src = { a: 1, b: { c: 2 } } as const;
    const copy = utils.DeepCopy(src);
    expect(copy).not.toBe(src);
    expect(copy).toEqual(src);
    // mutate copy and ensure source unchanged
    (copy as any).b.c = 3;
    expect(src.b.c).toBe(2);
  });

  it('DeepCopy uses global structuredClone when available', () => {
    const sc = vi.fn((obj: any) => ({ ...obj, __sc__: true }));
    (globalThis as any).structuredClone = sc;
    const src = { x: 42 };
    const copy = utils.DeepCopy(src) as any;
    expect(sc).toHaveBeenCalledWith(src);
    expect(copy.__sc__).toBe(true);
  });

  it('IsSameObject returns strict reference equality', () => {
    const a = { v: 1 };
    const b = { v: 1 };
    expect(utils.IsSameObject(a, a)).toBe(true);
    expect(utils.IsSameObject(a, b)).toBe(false);
    expect(utils.IsSameObject(5, 5)).toBe(true);
  });
});


