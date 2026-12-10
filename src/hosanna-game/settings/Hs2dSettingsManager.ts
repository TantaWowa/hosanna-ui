import type { AudioManager } from '../audio/AudioManager';
import {
  HS2D_DEFAULT_SETTINGS,
  hs2dNormalizeFps,
  hs2dNormalizeSettings,
  type Hs2dFpsSetting,
  type Hs2dSettingsData,
} from './Hs2dSettingsTypes';
import { Hs2dSettingsStore } from './Hs2dSettingsStore';

interface Hs2dSettingsManagerOptions {
  store?: Hs2dSettingsStore;
  initialSettings?: Hs2dSettingsData;
  audioManager?: AudioManager;
  onFpsChanged?: (fps: Hs2dFpsSetting) => void;
  onRestartRequested?: () => void;
  save?: (settings: Hs2dSettingsData) => void;
}

export class Hs2dSettingsManager {
  readonly settings: Hs2dSettingsData;
  private readonly store?: Hs2dSettingsStore;
  private readonly saveOverride?: (settings: Hs2dSettingsData) => void;
  private audioManager?: AudioManager;
  private onFpsChanged?: (fps: Hs2dFpsSetting) => void;
  private onRestartRequested?: () => void;

  constructor(options: Hs2dSettingsManagerOptions = {}) {
    this.store = options.store;
    this.saveOverride = options.save;
    this.audioManager = options.audioManager;
    this.onFpsChanged = options.onFpsChanged;
    this.onRestartRequested = options.onRestartRequested;
    const loaded = options.initialSettings ?? options.store?.load() ?? HS2D_DEFAULT_SETTINGS;
    this.settings = hs2dNormalizeSettings(loaded);
    this.attachGlobalSettings();
    this.applyAudioSettings();
    if (this.onFpsChanged) {
      this.onFpsChanged(this.settings.fps);
    }
  }

  setAudioManager(audioManager: AudioManager): void {
    this.audioManager = audioManager;
    this.applyAudioSettings();
  }

  setCallbacks(options: { onFpsChanged?: (fps: Hs2dFpsSetting) => void; onRestartRequested?: () => void }): void {
    if (options.onFpsChanged) {
      this.onFpsChanged = options.onFpsChanged;
    }
    if (options.onRestartRequested) {
      this.onRestartRequested = options.onRestartRequested;
    }
  }

  set<K extends keyof Hs2dSettingsData>(key: K, value: Hs2dSettingsData[K]): void {
    const previousFps = this.settings.fps;
    const settingKey = String(key);
    if (settingKey === 'musicVolume') {
      this.settings.musicVolume = value as number;
    } else if (settingKey === 'sfxVolume') {
      this.settings.sfxVolume = value as number;
    } else if (settingKey === 'fps') {
      this.settings.fps = value as Hs2dFpsSetting;
    } else {
      this.settings[settingKey] = value;
    }
    this.normalizeKnownKey(settingKey);
    this.attachGlobalSettings();
    this.save();
    if (settingKey === 'musicVolume' || settingKey === 'sfxVolume') {
      this.applyAudioSettings();
    }
    if (settingKey === 'fps' && this.settings.fps !== previousFps) {
      if (this.onFpsChanged) {
        this.onFpsChanged(this.settings.fps);
      }
      if (this.onRestartRequested) {
        this.onRestartRequested();
      }
    }
  }

  adjustVolume(key: 'musicVolume' | 'sfxVolume', delta: number): void {
    const currentVolume = key === 'musicVolume' ? this.settings.musicVolume : this.settings.sfxVolume;
    const nextVolume = Math.max(0, Math.min(1, Math.round((currentVolume + delta) * 10) / 10));
    if (key === 'musicVolume') {
      this.set('musicVolume', nextVolume);
    } else {
      this.set('sfxVolume', nextVolume);
    }
  }

  toggleFps(): void {
    this.set('fps', this.settings.fps === 60 ? 30 : 60);
  }

  private normalizeKnownKey(key: string): void {
    if (key === 'musicVolume' || key === 'sfxVolume' || key === 'fps') {
      const normalized = hs2dNormalizeSettings(this.settings);
      this.settings.musicVolume = normalized.musicVolume;
      this.settings.sfxVolume = normalized.sfxVolume;
      this.settings.fps = hs2dNormalizeFps(normalized.fps, 60);
    }
  }

  private save(): void {
    if (this.saveOverride) {
      this.saveOverride(this.settings);
      return;
    }
    if (this.store) {
      this.store.save(this.settings);
    }
  }

  private applyAudioSettings(): void {
    if (!this.audioManager) {
      return;
    }
    this.audioManager.setMusicVolumeMultiplier(this.settings.musicVolume);
    this.audioManager.setSfxVolumeMultiplier(this.settings.sfxVolume);
  }

  private attachGlobalSettings(): void {
    try {
      const globalAA = GetGlobalAA() as Record<string, unknown>;
      globalAA.settings = this.settings;
    } catch {
      return;
    }
  }
}
