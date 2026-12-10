import type { AudioManager } from '../audio/AudioManager';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hs2dSettingsManager } from './Hs2dSettingsManager';

function stubGlobalSettings(): Record<string, unknown> {
  const globalAA: Record<string, unknown> = {};
  vi.stubGlobal('GetGlobalAA', vi.fn(() => globalAA));
  return globalAA;
}

function stubAudioManager(): AudioManager {
  return {
    setMusicVolumeMultiplier: vi.fn(),
    setSfxVolumeMultiplier: vi.fn(),
  } as unknown as AudioManager;
}

describe('Hs2dSettingsManager', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes known settings, saves updates, and preserves custom settings', () => {
    const globalAA = stubGlobalSettings();
    const save = vi.fn();
    const manager = new Hs2dSettingsManager({
      initialSettings: {
        musicVolume: 0.4,
        sfxVolume: 0.8,
        fps: 60,
      },
      save,
    });

    manager.set('musicVolume', 2);
    manager.set('sfxVolume', -1);
    manager.set('difficulty', 'hard');

    expect(manager.settings).toEqual({
      musicVolume: 1,
      sfxVolume: 0,
      fps: 60,
      difficulty: 'hard',
    });
    expect(globalAA.settings).toBe(manager.settings);
    expect(save).toHaveBeenLastCalledWith(manager.settings);
  });

  it('adjusts each audio channel and reapplies both volume multipliers', () => {
    stubGlobalSettings();
    const audioManager = stubAudioManager();
    const manager = new Hs2dSettingsManager({
      initialSettings: {
        musicVolume: 0.4,
        sfxVolume: 0.8,
        fps: 60,
      },
      audioManager,
    });

    manager.adjustVolume('musicVolume', 0.15);
    manager.adjustVolume('sfxVolume', -0.25);

    expect(manager.settings.musicVolume).toBe(0.6);
    expect(manager.settings.sfxVolume).toBe(0.6);
    expect(audioManager.setMusicVolumeMultiplier).toHaveBeenLastCalledWith(0.6);
    expect(audioManager.setSfxVolumeMultiplier).toHaveBeenLastCalledWith(0.6);
  });

  it('notifies and requests a restart only when fps changes', () => {
    stubGlobalSettings();
    const onFpsChanged = vi.fn();
    const onRestartRequested = vi.fn();
    const manager = new Hs2dSettingsManager({
      initialSettings: {
        musicVolume: 0.7,
        sfxVolume: 1,
        fps: 60,
      },
      onFpsChanged,
      onRestartRequested,
    });

    manager.set('fps', 60);
    manager.toggleFps();

    expect(manager.settings.fps).toBe(30);
    expect(onFpsChanged).toHaveBeenCalledTimes(2);
    expect(onFpsChanged).toHaveBeenLastCalledWith(30);
    expect(onRestartRequested).toHaveBeenCalledTimes(1);
  });
});
