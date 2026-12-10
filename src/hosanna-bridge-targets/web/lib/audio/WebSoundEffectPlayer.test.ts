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
    })));

    const handle = WebSoundEffectPlayer.play('pkg:/assets/audio/confirm.mp3');

    expect(Audio).toHaveBeenCalledWith('file:///opt/usr/apps/com.example.hosanna/assets/audio/confirm.mp3');
    handle?.stop();
    expect(pause).toHaveBeenCalled();
  });
});
