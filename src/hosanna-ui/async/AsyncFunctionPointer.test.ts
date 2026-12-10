/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll } from 'vitest';
import type { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import type { HsFetchOptions } from '@hs-src/hosanna-bridge-http/HosannaFetch';

function postProcessHandler(response: IHsFetchResponse): void {
  void response.ok;
}

describe('AsyncFunctionPointer', () => {
  beforeAll(() => {
    // Minimal runtime match to web/Roku resolve behavior (tests typing + call path)
    globalThis.hs_resolveAsyncFunctionPointer = function <T extends (...args: any[]) => any>(
      ptr: AsyncFunctionPointer<T>
    ): T {
      if (typeof ptr === 'function') {
        return ptr as T;
      }
      return (() => {}) as T;
    };
  });

  it('resolves a pointer to a callable with the same IHsFetchResponse signature', () => {
    const ptr: AsyncFunctionPointer<typeof postProcessHandler> = postProcessHandler;
    const resolved = globalThis.hs_resolveAsyncFunctionPointer(ptr);
    const mockResponse: IHsFetchResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: {},
      ipAddress: '127.0.0.1',
    };
    expect(() => resolved(mockResponse)).not.toThrow();
  });

  it('bare AsyncFunctionPointer (default generic) still resolves and runs', () => {
    const ptr: AsyncFunctionPointer = (a: number) => a * 2;
    const resolved = globalThis.hs_resolveAsyncFunctionPointer(ptr);
    expect(resolved(5)).toBe(10);
  });

  it('HsFetchOptions accepts postProcessFunction without a widening cast', () => {
    const options: HsFetchOptions = {
      postProcessFunction: postProcessHandler,
    };
    expect(options.postProcessFunction).toBe(postProcessHandler);
  });

  /*
   * Compile-time: assigning (x: number) => string to AsyncFunctionPointer<(r: IHsFetchResponse) => void>
   * is a type error — do not uncomment:
   * const _bad: AsyncFunctionPointer<(response: IHsFetchResponse) => void> = (x: number) => String(x);
   */
});
