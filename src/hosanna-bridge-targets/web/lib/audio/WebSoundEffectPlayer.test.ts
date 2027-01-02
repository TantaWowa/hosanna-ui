import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveWebFileSystemUri } from '../../device/WebFileSystem';
import { WebSoundEffectPlayer } from './WebSoundEffectPlayer';

describe('WebSoundEffectPlayer package paths', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as { __hosannaResolveWebFileSystemUri?: unknown }).__hosannaResolveWebFileSystemUri;
    document.querySelector('base[data-hs-test-base]')?.remove();
  });

  it('resolves effects relative to the packaged file URL', () => {
    (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri = resolveWebFileSystemUri;
    const base = document.createElement('base');
    base.dataset.hsTestBase = 'true';
    base.href = 'file:///opt/usr/apps/com.example.hosanna/index.html';
    document.head.appendChild(base);
    const play = vi.fn().mockResolvedValue(undefined);
    const pause = vi.fn();
    vi.stubGlobal('Audio', vi.fn().mockImplementation((src: string) => ({
      src,
      volume: 1,
      currentTime: 0,
      play,
      pause,
      removeAttribute: vi.fn(),
      load: vi.fn(),
    })));

    const handle = WebSoundEffectPlayer.play('pkg:/assets/audio/confirm.mp3');

    expect(Audio).toHaveBeenCalledWith('file:///opt/usr/apps/com.example.hosanna/assets/audio/confirm.mp3');
    handle?.stop();
    expect(pause).toHaveBeenCalled();
  });

  it('matches five overlapping streams, recycles a slot and cancels pending completions', async () => {
    const voices: Array<{ muted: boolean; onended?: () => void }> = [];
    vi.stubGlobal('Audio', vi.fn().mockImplementation(() => {
      const audio = {
        muted: false, play: () => Promise.reject(new Error('cancelled')),
        pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn(),
      };
      voices.push(audio);
      return audio;
    }));
    const done = vi.fn();
    const play = () => WebSoundEffectPlayer.play('pkg:/pulse.wav', 0, done);
    const streams = Array.from({ length: 5 }, play);
    expect(streams.every(handle => handle?.isPlaying())).toBe(true);
    expect(voices.every(audio => audio.muted)).toBe(true);
    expect(play()).toBeUndefined();
    const lateEnd = voices[0].onended;
    streams[0]?.stop();
    const replacement = play();
    expect(replacement?.isPlaying()).toBe(true);
    lateEnd?.();
    expect(done).not.toHaveBeenCalled();
    for (const stream of streams) stream?.stop();
    await Promise.resolve();
    expect(done).toHaveBeenCalledExactlyOnceWith(true);
    expect(replacement?.isPlaying()).toBe(false);
  });
});
