import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hs2dSettingsStore } from './Hs2dSettingsStore';

function stubRegistry(initial: Record<string, string> = {}) {
  const values = { ...initial };
  const section = {
    Exists: vi.fn((key: string) => Object.keys(values).includes(key)),
    Read: vi.fn((key: string) => values[key] ?? ''),
    Write: vi.fn((key: string, value: string) => {
      values[key] = value;
      return true;
    }),
    Flush: vi.fn(() => true),
    GetKeyList: vi.fn(() => Object.keys(values)),
  };
  vi.stubGlobal('CreateObject', vi.fn((type: string, sectionName?: string) => {
    expect(type).toBe('roRegistrySection');
    expect(sectionName).toBe('hsGameSettings');
    return section;
  }));
  return { section, values };
}

describe('Hs2dSettingsStore', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads defaults when registry values are missing', () => {
    stubRegistry();
    const store = new Hs2dSettingsStore();

    expect(store.load()).toEqual({
      musicVolume: 0.7,
      sfxVolume: 1,
      fps: 60,
    });
  });

  it('loads valid registry values and preserves custom keys', () => {
    stubRegistry({
      musicVolume: '0.25',
      sfxVolume: '0.5',
      fps: '30',
      difficulty: '"hard"',
    });
    const store = new Hs2dSettingsStore();

    expect(store.load()).toEqual({
      musicVolume: 0.25,
      sfxVolume: 0.5,
      fps: 30,
      difficulty: 'hard',
    });
  });

  it('normalizes invalid known values while keeping unknown values', () => {
    stubRegistry({
      musicVolume: '8',
      sfxVolume: '"loud"',
      fps: '120',
      custom: '{"enabled":true}',
    });
    const store = new Hs2dSettingsStore();

    expect(store.load()).toEqual({
      musicVolume: 1,
      sfxVolume: 1,
      fps: 60,
      custom: { enabled: true },
    });
  });

  it('saves settings keys individually under hsGameSettings', () => {
    const { section, values } = stubRegistry();
    const store = new Hs2dSettingsStore();

    store.save({
      musicVolume: 0.4,
      sfxVolume: 0.8,
      fps: 30,
      custom: 'arcade',
    });

    expect(values).toEqual({
      musicVolume: '0.4',
      sfxVolume: '0.8',
      fps: '30',
      custom: '"arcade"',
    });
    expect(section.Flush).toHaveBeenCalled();
  });
});
