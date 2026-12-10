import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInputAdapterDebugLoggingEnabled } from './input-debug-log';

describe('input-debug-log', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as { __HS_INPUT_ADAPTER_DEBUG?: boolean }).__HS_INPUT_ADAPTER_DEBUG;
  });

  it('does not require URLSearchParams in native JS runtimes', () => {
    vi.stubGlobal('URLSearchParams', undefined);

    expect(() => isInputAdapterDebugLoggingEnabled()).not.toThrow();
    expect(isInputAdapterDebugLoggingEnabled()).toBe(false);
  });

  it('uses the global override before query parsing', () => {
    vi.stubGlobal('URLSearchParams', undefined);
    (globalThis as { __HS_INPUT_ADAPTER_DEBUG?: boolean }).__HS_INPUT_ADAPTER_DEBUG = true;

    expect(isInputAdapterDebugLoggingEnabled()).toBe(true);
  });
});
