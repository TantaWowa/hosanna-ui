export type Hs2dFpsSetting = 30 | 60;

export interface Hs2dSettingsData {
  musicVolume: number;
  sfxVolume: number;
  fps: Hs2dFpsSetting;
  [key: string]: unknown;
}

export const HS2D_DEFAULT_SETTINGS: Hs2dSettingsData = {
  musicVolume: 0.7,
  sfxVolume: 1,
  fps: 60,
};

export function hs2dClampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function hs2dNormalizeFps(value: unknown, fallback: Hs2dFpsSetting): Hs2dFpsSetting {
  return value === 30 || value === 60 ? value : fallback;
}

export function hs2dNormalizeSettings(settings: Record<string, unknown>): Hs2dSettingsData {
  return {
    ...settings,
    musicVolume: hs2dClampVolume(settings.musicVolume, HS2D_DEFAULT_SETTINGS.musicVolume),
    sfxVolume: hs2dClampVolume(settings.sfxVolume, HS2D_DEFAULT_SETTINGS.sfxVolume),
    fps: hs2dNormalizeFps(settings.fps, HS2D_DEFAULT_SETTINGS.fps),
  };
}
