import { describe, expect, it, vi } from 'vitest';
import { WebAppLifecycleManager } from '../device/WebAppLifecycleManager';
import { WebDeviceEmulationState } from './WebDeviceEmulationState';
import { WebEmulatedNetworkManager } from './WebEmulatedNetworkManager';

describe('web emulated system managers', () => {
  it('keeps typed network status and listeners coherent with emulator state', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const manager = new WebEmulatedNetworkManager(state);
    const listener = vi.fn();
    const subscription = manager.addStatusListener(listener);

    expect(manager.getStatus()).toEqual({ ok: true, value: { connected: true, connectionType: 'unknown' } });
    state.patch({ runtime: { network: { internetReachable: false } } });
    expect(manager.getStatus()).toEqual({ ok: true, value: { connected: false, connectionType: 'none' } });
    state.patch({ runtime: { network: { connectionType: 'ethernet', connected: true, linkStatus: true, internetReachable: true } } });
    expect(manager.getStatus()).toEqual({ ok: true, value: { connected: true, connectionType: 'unknown' } });
    expect(listener).toHaveBeenCalledTimes(3);

    if (subscription.ok && subscription.value) subscription.value();
    state.patch({ runtime: { network: { internetReachable: false } } });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('feeds the normal lifecycle contract rather than document visibility', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const manager = new WebAppLifecycleManager(state);
    const listener = vi.fn();
    manager.addStateListener(listener);

    state.patch({ runtime: { lifecycle: { state: 'inactive' } } });
    state.patch({ runtime: { lifecycle: { state: 'background' } } });

    expect(manager.getState()).toEqual({ ok: true, value: 'background' });
    expect(listener.mock.calls.map(([value]) => value)).toEqual(['active', 'inactive', 'background']);
  });
});
