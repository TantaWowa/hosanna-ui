import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoAudioResource } from './WebRoAudioResource';
import { resolveWebFileSystemUri } from '../device/WebFileSystem';

describe('WebRoAudioResource', () => {
  let audioInstances: Array<{
    currentTime: number;
    volume: number;
    paused: boolean;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    loop: boolean;
    onended?: () => void;
    onerror?: () => void;
  }>;

  beforeEach(() => {
    (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri = resolveWebFileSystemUri;
    audioInstances = [];
    vi.stubGlobal('Audio', vi.fn().mockImplementation(() => {
      const audio = {
        currentTime: 0,
        volume: 1,
        paused: true,
        loop: false,
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        onended: undefined,
        onerror: undefined,
      };
      audioInstances.push(audio);
      return audio;
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as { __hosannaResolveWebFileSystemUri?: unknown }).__hosannaResolveWebFileSystemUri;
  });

  it('limits simultaneous streams and tracks playing state', () => {
    const resource = new WebRoAudioResource('pkg:/assets/ok.wav', 1);

    expect(resource.MaxSimulStreams()).toBe(1);
    expect(resource.GetMaxStreams()).toBe(1);
    expect(resource.Trigger(0.5, 0)).toBe(true);
    expect(Audio).toHaveBeenCalledWith('assets/ok.wav');
    expect(resource.Trigger(0.5, 1)).toBe(false);
    expect(resource.IsPlaying()).toBe(true);

    resource.Stop();

    expect(resource.IsPlaying()).toBe(false);
  });

  it('releases stream slots when playback finishes', () => {
    const resource = new WebRoAudioResource('pkg:/assets/ok.wav', 1);

    expect(resource.Trigger(0.5, 0)).toBe(true);
    expect(resource.Trigger(0.5, 0)).toBe(true);

    audioInstances[0].onended?.();

    expect(resource.IsPlaying()).toBe(false);
    expect(resource.Trigger(0.5, 0)).toBe(true);
  });

  it('plays looped music and stops it', () => {
    const resource = new WebRoAudioResource('pkg:/assets/audio/music.wav', 1);

    expect(resource.PlayLoop(0.25)).toBe(true);
    const audio = audioInstances[0];
    expect(audio.loop).toBe(true);
    expect(audio.volume).toBe(0.25);
    expect(audio.play).toHaveBeenCalled();

    resource.Stop();

    expect(audio.pause).toHaveBeenCalled();
    expect(audio.loop).toBe(false);
    expect(audio.currentTime).toBe(0);
  });

  it('pauses and resumes active streams', () => {
    const resource = new WebRoAudioResource('pkg:/assets/audio/music.wav', 1);

    expect(resource.PlayLoop(0.25)).toBe(true);
    const audio = audioInstances[0];
    expect(resource.Pause()).toBe(true);
    expect(audio.pause).toHaveBeenCalledTimes(1);

    expect(resource.Resume()).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(2);
  });

  it('resolves cachefs audio resources before playback', () => {
    (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri = (path?: string) => (
      path === 'cachefs:/hosanna-assets/hosanario/audio/music.mp3' ? 'blob:music' : path ?? ''
    );
    const resource = new WebRoAudioResource('cachefs:/hosanna-assets/hosanario/audio/music.mp3', 1);

    expect(resource.Trigger()).toBe(true);

    expect(Audio).toHaveBeenCalledWith('blob:music');
  });

  it('resolves package audio relative to a packaged file URL', () => {
    const base = document.createElement('base');
    base.href = 'file:///opt/usr/apps/com.example.hosanna/index.html';
    document.head.appendChild(base);
    const resource = new WebRoAudioResource('pkg:/assets/audio/click.wav', 1);

    expect(resource.Trigger()).toBe(true);
    expect(Audio).toHaveBeenCalledWith('file:///opt/usr/apps/com.example.hosanna/assets/audio/click.wav');
    base.remove();
  });
});
