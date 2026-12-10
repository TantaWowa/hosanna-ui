import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveWebPlatformCapabilities } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { DEVICE_PRESETS } from '@hs-src/hosanna-ui/lib/device-presets';
import { setCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { WebDeviceEmulationState } from './WebDeviceEmulationState';

describe('WebDeviceEmulationState', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
  });

  it('aligns the no-device default with the legacy Roku web runtime', () => {
    setCurrentWebLaunchSearch('');

    expect(new WebDeviceEmulationState().getSnapshot()).toMatchObject({
      presetId: undefined,
      profileId: 'roku-tv',
      identity: { manufacturer: 'Roku', modelType: 'STB' },
      capabilities: { remote: { supported: true, available: true } },
    });
  });

  it('ignores an unknown device from the raw launch URL like the existing preset bootstrap', () => {
    setCurrentWebLaunchSearch('device=not-a-device');

    expect(() => new WebDeviceEmulationState()).not.toThrow();
    expect(new WebDeviceEmulationState().getSnapshot()).toMatchObject({
      presetId: undefined,
      profileId: 'roku-tv',
      identity: { manufacturer: 'Roku' },
    });
  });

  it('combines the selected preset identity with its device-class profile', () => {
    const state = new WebDeviceEmulationState(undefined, 'rokufhd');

    expect(state.getSnapshot()).toMatchObject({
      presetId: 'rokufhd',
      profileId: 'roku-tv',
      identity: {
        manufacturer: 'Roku',
        model: 'Roku FHD',
        displayName: 'Roku FHD',
        modelType: 'STB',
      },
      capabilities: {
        remote: { supported: true, available: true },
        hardwareKeyboard: { supported: false, available: false },
      },
    });
  });

  it('publishes immutable snapshots and precise patch paths even for identical patches', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const listener = vi.fn();
    state.addListener(listener);
    const initial = state.getSnapshot();

    state.patch({
      capabilities: { remote: { available: false } },
      runtime: { memory: { level: 'Low' } },
    });
    state.patch({ runtime: { memory: { level: 'Low' } } });

    expect(initial.capabilities.remote.available).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.calls[0][0].changedPaths).toEqual([
      'capabilities.remote',
      'runtime.memory.level',
    ]);
    expect(listener.mock.calls[1][0]).toMatchObject({
      reason: 'patch',
      changedPaths: ['runtime.memory.level'],
    });
    expect(state.getSnapshot()).toMatchObject({
      revision: 2,
      capabilities: { remote: { available: false } },
      runtime: { memory: { level: 'Low' } },
    });
  });

  it('resets overrides and emits repeated one-shot triggers without changing revision', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const triggerListener = vi.fn();
    const stateListener = vi.fn();
    state.addTriggerListener(triggerListener);
    state.addListener(stateListener);
    const trigger = { type: 'memoryPressure', level: 'Critical' } as const;

    state.patch({ runtime: { memory: { level: 'Critical' } } });
    state.trigger(trigger);
    state.trigger(trigger);
    const revisionBeforeReset = state.getSnapshot().revision;
    state.reset();

    expect(triggerListener).toHaveBeenCalledTimes(2);
    expect(triggerListener.mock.calls[0][0]).not.toBe(triggerListener.mock.calls[1][0]);
    expect(revisionBeforeReset).toBe(1);
    expect(state.getSnapshot()).toMatchObject({
      revision: 2,
      runtime: { memory: { level: 'Normal' } },
    });
    expect(stateListener).toHaveBeenLastCalledWith(expect.objectContaining({
      reason: 'reset',
      changedPaths: ['*'],
    }));
  });

  it('keeps a direct memory-pressure trigger coherent with the current-level getter', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const stateListener = vi.fn();
    const triggerListener = vi.fn();
    state.addListener(stateListener);
    state.addTriggerListener(triggerListener);

    state.trigger({ type: 'memoryPressure', level: 'Critical' });

    expect(state.getSnapshot().runtime.memory.level).toBe('Critical');
    expect(stateListener).toHaveBeenCalledOnce();
    expect(triggerListener).toHaveBeenCalledWith(
      { type: 'memoryPressure', level: 'Critical' },
      expect.objectContaining({ runtime: expect.objectContaining({ memory: expect.objectContaining({ level: 'Critical' }) }) }),
    );
  });

  it('keeps implementation capabilities separate from fake device availability', () => {
    const implementation = resolveWebPlatformCapabilities({ search: '' });
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');

    state.patch({ capabilities: { remote: false } });

    expect(implementation.input.remote).toBe(true);
    expect(implementation.input.touch).toBe(false);
    expect(state.getSnapshot().capabilities.remote.available).toBe(false);
  });

  it('never disables an input capability used by the selected preset adapters', () => {
    const capabilityForAdapter = {
      touch: 'touch',
      mouse: 'mouse',
      keyboard: 'keyboard',
      webkeyboard: 'keyboard',
      roku: 'remote',
    } as const;

    for (const preset of Object.values(DEVICE_PRESETS)) {
      const snapshot = new WebDeviceEmulationState(undefined, preset.id).getSnapshot();
      const adapters = preset.adapters.split(',').map((adapter) => adapter.trim());
      for (const adapter of adapters) {
        const capabilityId = capabilityForAdapter[adapter as keyof typeof capabilityForAdapter];
        if (!capabilityId) continue;
        expect(snapshot.capabilities[capabilityId].available, `${preset.id}:${adapter}`).toBe(true);
      }
      if (preset.touch) {
        expect(snapshot.capabilities.touch.available, `${preset.id}:touch`).toBe(true);
      }
    }


  });

  it('normalizes impossible network patches before any consumer observes them', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokuhd');
    const listener = vi.fn();
    state.addListener(listener);

    state.patch({
      capabilities: { wifi: false },
      runtime: {
        network: {
          connectionType: 'wifi',
          connected: true,
          linkStatus: true,
          internetReachable: true,
        },
      },
    });

    expect(state.getSnapshot().runtime.network).toMatchObject({
      connectionType: 'none',
      connected: false,
      linkStatus: false,
      internetReachable: false,
    });
    expect(listener.mock.calls[0][0].snapshot.runtime.network.connectionType).toBe('none');
  });

  it('clears the preset when applying a profile without one', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');

    state.applyProfile('roku-tv');

    expect(state.getSnapshot()).toMatchObject({
      presetId: undefined,
      profileId: 'roku-tv',
      identity: { manufacturer: 'Roku', model: 'Roku' },
    });
  });

  it('rejects an explicitly unknown preset instead of applying a generic profile', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const before = state.getSnapshot();

    expect(() => state.applyProfile('roku-tv', 'not-a-device')).toThrow('Unknown web device preset');
    expect(state.getSnapshot()).toEqual(before);
  });

  it('preserves canonical preset capabilities but honors a manual adapter mask', () => {
    setCurrentWebLaunchSearch('device=rokufhd&adapters=roku');
    expect(new WebDeviceEmulationState(undefined, 'rokufhd').getSnapshot().capabilities.remote.available).toBe(true);

    setCurrentWebLaunchSearch('adapters=mouse');
    const manual = new WebDeviceEmulationState().getSnapshot().capabilities;
    expect(manual.mouse.available).toBe(true);
    expect(manual.remote.available).toBe(false);
    expect(manual.keyboard.available).toBe(false);
    expect(manual.touch.available).toBe(false);
  });

  it('clones network ingress and reports derived runtime paths', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    const listener = vi.fn();
    state.addListener(listener);
    const ipAddrs = { pdp_ip0: '10.0.0.8' };

    listener.mockClear();
    state.patch({
      runtime: { network: { connectionType: 'ethernet', ipAddrs } },
      capabilities: { keyboard: false, screenReader: false, captions: false, hdr: false },
    });
    ipAddrs.pdp_ip0 = 'mutated';

    expect(state.getSnapshot()).toMatchObject({
      runtime: {
        network: { ipAddrs: { pdp_ip0: '10.0.0.8' } },
        accessibility: { screenReaderEnabled: false, captionsMode: 'Off' },
        output: { hdr: false },
      },
    });
    expect(listener.mock.calls[0][0].changedPaths).toEqual(expect.arrayContaining([
      'runtime.network.connectionType',
      'runtime.network.ipAddrs',
    ]));
  });
});
