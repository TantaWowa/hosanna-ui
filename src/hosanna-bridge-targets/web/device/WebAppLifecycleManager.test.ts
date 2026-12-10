import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAppLifecycleManager } from './WebAppLifecycleManager';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

const originalVisibilityStateDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
let visibilityState: DocumentVisibilityState;

describe('WebAppLifecycleManager', () => {
  beforeEach(() => {
    visibilityState = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    });
  });

  afterEach(() => {
    if (originalVisibilityStateDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityStateDescriptor);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
    delete (globalThis as Record<string, unknown>).__HS_APP_RESTORED_STATE;
    vi.restoreAllMocks();
  });

  it('maps document visibility to lifecycle state', () => {
    const manager = new WebAppLifecycleManager();

    expect(manager.getState()).toEqual({ ok: true, value: 'active' });
    visibilityState = 'hidden';
    expect(manager.getState()).toEqual({ ok: true, value: 'background' });
  });

  it('emits visibility changes and removes its listener on unsubscribe', () => {
    const listener = vi.fn();
    const result = new WebAppLifecycleManager().addStateListener(listener);

    expect(result.ok).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith('active');

    visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith('background');

    if (result.ok && result.value) result.value();
    visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('returns the real browser launch URL and restored state', () => {
    (globalThis as Record<string, unknown>).__HS_APP_RESTORED_STATE = { route: 'home' };

    expect(new WebAppLifecycleManager().getLaunchInfo()).toEqual({
      ok: true,
      value: {
        url: window.location.href,
        restoredState: { route: 'home' },
      },
    });
  });

  it('does not log when the dev-only emulation service is absent', () => {
    prepareUITestEnv({ __hs_container: {} });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const manager = new WebAppLifecycleManager();

    expect(manager.getState()).toMatchObject({ ok: true });
    expect(error).not.toHaveBeenCalled();
  });
});
