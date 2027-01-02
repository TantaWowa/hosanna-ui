import { describe, expect, it, vi } from 'vitest';
import { WebSGSoundEffect } from './WebSGSoundEffect';
import { WebSoundEffectPlayer } from '../lib/audio/WebSoundEffectPlayer';
import type { IROSGNodeEvent } from '../../common/sg-api';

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

  it('keeps the initial state on empty play and reports a missing file only on play', () => {
    const sound = new WebSGSoundEffect();

    sound.control = 'play';

    expect(sound.loadStatus).toBe('none');
    expect(sound.state).toBe('none');
    sound.readPackage = () => undefined;
    sound.uri = 'pkg:/missing.wav';
    expect(sound.loadStatus).toBe('failed');
    expect(sound.state).toBe('none');
    sound.control = 'play';
    expect(sound.state).toBe('notready');
  });

  it('repeats muted play, ignores old completions, and clears status and state in order', () => {
    const stop = vi.fn();
    const play = vi.spyOn(WebSoundEffectPlayer, 'play').mockImplementation(() => ({ stop, isPlaying: () => true }));
    try {
      const sound = new WebSGSoundEffect();
      const events: string[] = [];
      for (const field of ['control', 'state', 'loadStatus'])
        sound.observeField(field, (event: IROSGNodeEvent<string>) => events.push(event.getData()));
      sound.volume = 0;
      sound.uri = 'pkg:/pulse.wav';
      sound.control = 'PLAY';
      sound.control = 'play';
      play.mock.calls[0][2]?.();
      sound.control = 'stop';
      play.mock.calls[1][2]?.();
      sound.uri = '';
      expect(events).toEqual(['ready', 'playing', 'play', 'playing', 'play', 'stop', 'none', 'none']);
      expect(stop).toHaveBeenCalledTimes(2);
    } finally {
      play.mockRestore();
    }
  });
});
