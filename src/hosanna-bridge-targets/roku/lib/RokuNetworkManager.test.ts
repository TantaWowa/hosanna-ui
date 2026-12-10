import { afterEach, describe, expect, it, vi } from 'vitest';
import { RokuNetworkManager } from './RokuNetworkManager';

describe('RokuNetworkManager', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads the device link with no browser navigator', () => {
    vi.stubGlobal('navigator', undefined);
    const getLinkStatus = vi.fn(() => true);
    const createObject = vi.fn(() => ({ GetLinkStatus: getLinkStatus }));
    vi.stubGlobal('CreateObject', createObject);
    const manager = new RokuNetworkManager();
    expect(manager.getStatus()).toEqual({ ok: true, value: { connected: true, connectionType: 'unknown' } });
    getLinkStatus.mockReturnValue(false);
    expect(manager.getStatus()).toEqual({ ok: true, value: { connected: false, connectionType: 'none' } });
    expect(createObject).toHaveBeenCalledWith('roDeviceInfo');
  });

  it('reports link changes once and stops polling when unsubscribed', () => {
    vi.useFakeTimers();
    const getLinkStatus = vi.fn(() => true);
    vi.stubGlobal('CreateObject', () => ({ GetLinkStatus: getLinkStatus }));
    const listener = vi.fn();
    const subscription = new RokuNetworkManager().addStatusListener(listener);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(listener).toHaveBeenCalledTimes(1);
    getLinkStatus.mockReturnValue(false);
    vi.advanceTimersByTime(1000);
    expect(listener).toHaveBeenLastCalledWith({ connected: false, connectionType: 'none' });
    expect(listener).toHaveBeenCalledTimes(2);
    if (subscription.ok) subscription.value?.();
    getLinkStatus.mockReturnValue(true);
    vi.advanceTimersByTime(1000);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports an unavailable read without claiming the device is offline', () => {
    vi.stubGlobal('CreateObject', () => ({ GetLinkStatus: () => { throw new Error('unavailable'); } }));
    expect(new RokuNetworkManager().getStatus()).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});
