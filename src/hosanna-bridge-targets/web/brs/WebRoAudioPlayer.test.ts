import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoAudioPlayer } from './WebRoAudioPlayer';
import { resolveWebFileSystemUri } from '../device/WebFileSystem';

describe('WebRoAudioPlayer', () => {
  let audioInstances: Array<{
    loop: boolean;
    src: string;
    paused: boolean;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
  }>;

  beforeEach(() => {
    (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri = resolveWebFileSystemUri;
    audioInstances = [];
    vi.stubGlobal('Audio', vi.fn().mockImplementation(() => {
      const audio = {
        loop: false,
        src: '',
        paused: true,
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
      audioInstances.push(audio);
      return audio;
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as { __hosannaResolveWebFileSystemUri?: unknown }).__hosannaResolveWebFileSystemUri;
  });

  it('stores playlist and controls playback state', () => {
    const player = new WebRoAudioPlayer();
    player.SetContentList([{ url: 'pkg:/assets/theme.mp3' }]);
    player.SetLoop(true);

    expect(player.Play()).toBe(true);
    expect(player.IsPlaying()).toBe(true);
    expect(audioInstances[0].src).toBe('assets/theme.mp3');

    player.Pause();
    expect(player.IsPaused()).toBe(true);

    player.Resume();
    expect(player.IsPlaying()).toBe(true);

    player.Stop();
    expect(player.IsPlaying()).toBe(false);
  });

  it('resolves cachefs playlist entries before playback', () => {
    (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri = (path?: string) => (
      path === 'cachefs:/hosanna-assets/hosanario/audio/music.mp3' ? 'blob:music' : path ?? ''
    );
    const player = new WebRoAudioPlayer();
    player.SetContentList([{ url: 'cachefs:/hosanna-assets/hosanario/audio/music.mp3' }]);

    expect(player.Play()).toBe(true);

    expect(audioInstances[0].src).toBe('blob:music');
  });

  it('resolves package playlist entries relative to a packaged file URL', () => {
    const base = document.createElement('base');
    base.href = 'file:///media/developer/apps/usr/palm/applications/com.example.hosanna/index.html';
    document.head.appendChild(base);
    const player = new WebRoAudioPlayer();
    player.SetContentList([{ url: 'pkg:/assets/audio/theme.mp3' }]);

    expect(player.Play()).toBe(true);
    expect(audioInstances[0].src).toBe('file:///media/developer/apps/usr/palm/applications/com.example.hosanna/assets/audio/theme.mp3');
    base.remove();
  });
});
