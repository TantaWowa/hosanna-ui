import { describe, expect, it, vi } from 'vitest';
import { WebSGSoundEffect } from './WebSGSoundEffect';
import { WebSoundEffectPlayer } from '../lib/audio/WebSoundEffectPlayer';

describe('WebSGSoundEffect', () => {
  it('plays ready system sounds when control is set to play', () => {
    const play = vi.spyOn(WebSoundEffectPlayer, 'play').mockReturnValue({
      stop: vi.fn(),
      isPlaying: () => true,
    });
    const sound = new WebSGSoundEffect();

    sound.uri = 'select';
    sound.control = 'play';

    expect(sound.loadStatus).toBe('ready');
    expect(sound.state).toBe('playing');
    expect(play).toHaveBeenCalledWith('select', 50, expect.any(Function));
    play.mockRestore();
  });

  it('sets notready when play is requested without a uri', () => {
    const sound = new WebSGSoundEffect();

    sound.control = 'play';

    expect(sound.loadStatus).toBe('none');
    expect(sound.state).toBe('notready');
  });
});
