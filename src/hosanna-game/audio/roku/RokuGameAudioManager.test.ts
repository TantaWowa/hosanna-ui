import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRokuGameAudioManager } from './RokuGameAudioManager';

describe('Roku bundle audio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays ready effects on the available streams and sends looping music to the player', () => {
    const player = {
      SetContentList: vi.fn(), SetLoop: vi.fn(), Play: vi.fn(), Stop: vi.fn(),
      Pause: vi.fn(), Resume: vi.fn(),
    };
    const effect = { MaxSimulStreams: () => 2, Trigger: vi.fn() };
    const create = vi.fn((type: string) => {
      if (type === 'roAudioPlayer') return player;
      if (type === 'roAudioResource') return effect;
      if (type === 'roTimespan') return { TotalMilliseconds: () => 0 };
      throw new Error(type);
    });
    vi.stubGlobal('CreateObject', create);
    const audio = createRokuGameAudioManager([{
      bundleId: 'test',
      manifestUrl: '',
      state: 'ready',
      manifest: {
        readyKeys: ['jump', 'menu.music', 'cover'],
        assets: {
          jump: { path: 'tmp:/jump.wav' },
          'menu.music': { path: 'tmp:/menu.mp3' },
          cover: { path: 'tmp:/menu.png' },
          pending: { path: 'tmp:/pending.wav' },
        },
      },
    }]);

    expect(audio.getResource('cover')).toBeUndefined();
    expect(audio.getResource('pending')).toBeUndefined();
    expect(create).toHaveBeenCalledWith('roAudioResource', 'tmp:/jump.wav');
    expect(audio.playSfx('jump', 0.25, 3)).toBe(true);
    expect(effect.Trigger).toHaveBeenCalledWith(50, 1);
    expect(audio.playMusic('menu.music')).toBe(true);
    expect(player.SetContentList).toHaveBeenCalledWith([{ url: 'tmp:/menu.mp3' }]);
    expect(player.SetLoop).toHaveBeenCalledWith(true);
    expect(player.Play).toHaveBeenCalledOnce();
    audio.stopMusic();
    expect(player.Stop).toHaveBeenCalledOnce();
  });
});
