/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { VideoCaptionMode, VideoErrorCode, VideoState } from '../../common/sg-api';
import { WebVideoSlot } from './WebVideoSlot';
import { HlsManager } from '../lib/video/hls/HlsManager';

const { fetchAndParseManifest } = vi.hoisted(() => ({
  fetchAndParseManifest: vi.fn(),
}));

vi.mock('../lib/video/hls/HlsParser', () => ({
  HlsParser: vi.fn().mockImplementation(() => ({ fetchAndParseManifest })),
}));

vi.mock('@hs-src/hosanna-ui/lib/image-utils', () => ({
  normalizePkgUri: vi.fn((uri: string | undefined) => uri),
}));

vi.mock('../utils/url-utils', () => ({
  isHlsUrl: vi.fn((url: string) => url.includes('.m3u8')),
  isDashUrl: vi.fn((url: string) => url.includes('.mpd')),
}));

vi.mock('../lib/video/hls/HlsManager', () => ({
  HlsManager: vi.fn().mockImplementation((options: any) => ({
    options,
    load: vi.fn(),
    destroy: vi.fn(),
    getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
    getCurrentSubtitleTrack: vi.fn().mockReturnValue(''),
    getAvailableAudioTracks: vi.fn().mockReturnValue([]),
    getCurrentAudioTrack: vi.fn().mockReturnValue(''),
    setSubtitleDisplay: vi.fn(),
    selectSubtitleTrack: vi.fn().mockReturnValue(true),
    selectAudioTrack: vi.fn().mockReturnValue(true),
  })),
}));

vi.mock('../lib/video/dash/DashManager', () => ({
  DashManager: vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
    getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
    getCurrentSubtitleTrack: vi.fn().mockReturnValue(''),
    getAvailableAudioTracks: vi.fn().mockReturnValue([]),
    getCurrentAudioTrack: vi.fn().mockReturnValue(''),
  })),
}));

function makeOptions() {
  return {
    mute: false,
    loop: false,
    globalCaptionMode: VideoCaptionMode.Off,
    suppressCaptions: false,
    subtitleTrack: '',
    audioTrack: '',
    playbackSpeed: 1,
  };
}

describe('WebVideoSlot', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchAndParseManifest.mockReset().mockResolvedValue({});
    container = document.createElement('div');
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName === 'video') {
        Object.defineProperty(element, 'duration', { configurable: true, value: 100 });
        Object.defineProperty(element, 'buffered', { configurable: true, value: { length: 0, start: vi.fn(), end: vi.fn() } });
        const video = element as HTMLVideoElement;
        video.load = vi.fn();
        video.pause = vi.fn();
        video.play = vi.fn().mockResolvedValue(undefined);
      }
      return element;
    });
  });

  afterEach(() => {
    (document.createElement as any).mockRestore?.();
  });

  it('loads progressive content into its HTML video element and snapshots state', async () => {
    const onSnapshot = vi.fn();
    const slot = new WebVideoSlot(container, { onSnapshot });

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 4, 'active', makeOptions());

    expect(slot.video.src).toBe('https://example.com/movie.mp4');
    expect(slot.contentIndex).toBe(4);
    expect(slot.role).toBe('active');
    expect(slot.getSnapshot()).toMatchObject({
      state: VideoState.Stopped,
      errorCode: VideoErrorCode.NoError,
    });
    expect(onSnapshot).toHaveBeenCalled();
  });

  it('keeps warm slots muted and non-active', async () => {
    const slot = new WebVideoSlot(container);

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 1, 'warm', makeOptions());

    expect(slot.video.muted).toBe(true);
    expect(slot.video.style.zIndex).toBe('1');
  });

  it('stretches playlist slot video content to match ScaleToFill poster sizing', () => {
    const slot = new WebVideoSlot(container);

    expect(slot.video.style.objectFit).toBe('fill');
  });

  it('preserves requested mute when playback starts', async () => {
    const slot = new WebVideoSlot(container);

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 0, 'active', {
      ...makeOptions(),
      mute: true,
    });
    await slot.play();

    expect(slot.video.muted).toBe(true);
    expect(slot.video.play).toHaveBeenCalled();
  });

  it('resets position when a prepared slot is promoted to active playback', async () => {
    const slot = new WebVideoSlot(container);

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 1, 'warm', makeOptions());
    slot.video.currentTime = 7;

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 1, 'active', makeOptions());

    expect(slot.video.currentTime).toBe(0);
  });

  it('does not autoplay an active HLS slot when it becomes ready', async () => {
    const slot = new WebVideoSlot(container);

    await slot.load({ url: 'https://example.com/movie.m3u8' } as any, 0, 'active', makeOptions());
    const hlsManagerCalls = vi.mocked(HlsManager).mock.calls;
    const managerOptions = hlsManagerCalls[hlsManagerCalls.length - 1]?.[0] as any;

    managerOptions.onReadyToPlay();

    expect(slot.video.play).not.toHaveBeenCalled();
    expect(slot.getSnapshot().state).toBe(VideoState.Stopped);
  });

  it('retries requested active HLS playback when the stream becomes ready', async () => {
    const slot = new WebVideoSlot(container);

    await slot.load({ url: 'https://example.com/movie.m3u8' } as any, 0, 'active', {
      ...makeOptions(),
      mute: true,
    });
    await slot.play();
    const hlsManagerCalls = vi.mocked(HlsManager).mock.calls;
    const managerOptions = hlsManagerCalls[hlsManagerCalls.length - 1]?.[0] as any;

    managerOptions.onReadyToPlay();

    expect(slot.video.muted).toBe(true);
    expect(slot.video.play).toHaveBeenCalledTimes(2);
  });

  it('uses native HLS playback when the browser supports it', async () => {
    const slot = new WebVideoSlot(container);
    vi.spyOn(slot.video, 'canPlayType').mockReturnValue('probably');

    await slot.load({ url: 'https://example.com/movie.m3u8' } as any, 0, 'active', makeOptions());

    expect(slot.video.src).toBe('https://example.com/movie.m3u8');
    expect(slot.video.load).toHaveBeenCalled();
    expect(HlsManager).not.toHaveBeenCalled();
  });

  it('publishes image-stream thumbnail metadata during native HLS playback', async () => {
    const tiles = { local: [{ tiles: [['https://example.test/sheet.jpg', 0, '']] }] };
    fetchAndParseManifest.mockResolvedValueOnce(tiles);
    const onSnapshot = vi.fn();
    const slot = new WebVideoSlot(container, { onSnapshot });
    vi.spyOn(slot.video, 'canPlayType').mockReturnValue('probably');

    await slot.load({ url: 'https://example.test/master.m3u8' } as any, 0, 'active', makeOptions());
    await vi.waitFor(() => expect(slot.getSnapshot().thumbnailTiles).toEqual(tiles));

    expect(fetchAndParseManifest).toHaveBeenCalledWith('https://example.test/master.m3u8');
    expect(onSnapshot).toHaveBeenLastCalledWith(slot, expect.objectContaining({ thumbnailTiles: tiles }));
    expect(HlsManager).not.toHaveBeenCalled();
  });

  it.each(['reset', 'replace', 'fallback'] as const)(
    'discards late native HLS thumbnails after %s', async (action) => {
      const tiles = { stale: [{ tiles: [['https://example.test/stale.jpg', 0, '']] }] };
      let complete!: (value: typeof tiles) => void;
      fetchAndParseManifest.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
      const onSnapshot = vi.fn();
      const slot = new WebVideoSlot(container, { onSnapshot });
      vi.spyOn(slot.video, 'canPlayType').mockReturnValue('probably');
      await slot.load({ url: 'https://example.test/master.m3u8' } as any, 0, 'active', makeOptions());

      if (action === 'reset') await slot.reset();
      if (action === 'replace') {
        await slot.load({ url: 'https://example.test/movie.mp4' } as any, 1, 'active', makeOptions());
      }
      if (action === 'fallback') {
        Object.defineProperty(slot.video, 'error', { configurable: true, value: { code: 4 } });
        slot.video.dispatchEvent(new Event('error'));
        await vi.waitFor(() => expect(HlsManager).toHaveBeenCalledOnce());
      }
      const snapshotCount = onSnapshot.mock.calls.length;
      complete(tiles);
      await Promise.resolve();
      await Promise.resolve();

      expect(slot.getSnapshot().thumbnailTiles).toEqual({});
      expect(onSnapshot).toHaveBeenCalledTimes(snapshotCount);
    },
  );

  it('falls back to hls.js when native HLS fails to load', async () => {
    const onError = vi.fn();
    const slot = new WebVideoSlot(container, { onError });
    vi.spyOn(slot.video, 'canPlayType').mockReturnValue('probably');

    await slot.load({ url: 'https://example.com/live.m3u8' } as any, 0, 'active', makeOptions());
    await slot.play();
    Object.defineProperty(slot.video, 'error', {
      configurable: true,
      value: { code: 4, message: 'native HLS request failed' } as MediaError,
    });

    slot.video.dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(HlsManager).toHaveBeenCalledOnce());

    expect(onError).not.toHaveBeenCalled();
    expect(slot.getSnapshot().state).toBe(VideoState.Buffering);
    const managerOptions = vi.mocked(HlsManager).mock.calls[0]?.[0] as any;
    const manager = vi.mocked(HlsManager).mock.results[0]?.value as any;
    expect(manager.load).toHaveBeenCalledWith('https://example.com/live.m3u8');

    managerOptions.onReadyToPlay();
    expect(slot.video.play).toHaveBeenCalledTimes(2);
  });

  it('loads HLS content through HlsManager with DRM options instead of native video src', async () => {
    const slot = new WebVideoSlot(container);
    const drmHttpAgent = { SetHeaders: vi.fn() };

    await slot.load({ url: 'https://example.com/protected.m3u8' } as any, 0, 'active', {
      ...makeOptions(),
      drmHttpAgent: drmHttpAgent as any,
    });

    const hlsManagerCalls = vi.mocked(HlsManager).mock.calls;
    const managerOptions = hlsManagerCalls[hlsManagerCalls.length - 1]?.[0] as any;
    const hlsManagerResults = vi.mocked(HlsManager).mock.results;
    const manager = hlsManagerResults[hlsManagerResults.length - 1]?.value as any;

    expect(managerOptions.drmHttpAgent).toBe(drmHttpAgent);
    expect(manager.load).toHaveBeenCalledWith('https://example.com/protected.m3u8');
    expect(slot.video.src).toBe('');
  });

  it('reapplies node-wide options without unmuting warm slots', async () => {
    const slot = new WebVideoSlot(container);

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 1, 'warm', {
      ...makeOptions(),
      mute: true,
    });

    slot.applyOptions({
      ...makeOptions(),
      mute: false,
      loop: true,
    });

    expect(slot.video.muted).toBe(true);
    expect(slot.video.loop).toBe(true);

    slot.setRole('active');
    slot.applyOptions({
      ...makeOptions(),
      mute: false,
      loop: true,
    });

    expect(slot.video.muted).toBe(false);
  });

  it('emits Roku-like error diagnostics', () => {
    const onError = vi.fn();
    const slot = new WebVideoSlot(container, { onError });
    slot.contentIndex = 7;

    slot['emitError'](VideoErrorCode.NetworkError, 'network failed', true);

    const [calledSlot, error] = onError.mock.calls[0];
    expect(calledSlot).toBe(slot);
    expect(error).toMatchObject({
      code: VideoErrorCode.NetworkError,
      fatal: true,
      errorInfo: {
        clipId: 7,
        ignored: 0,
        errcode: VideoErrorCode.NetworkError,
        source: 'web',
        category: 'playback',
        dbgmsg: 'network failed',
      },
    });
    expect(slot.getSnapshot().state).toBe(VideoState.Error);
  });

  it('clears stale errors and resets the active timeline when reloading the same URI', async () => {
    const slot = new WebVideoSlot(container);
    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 0, 'active', makeOptions());
    slot.video.currentTime = 42;
    slot['emitError'](VideoErrorCode.NetworkError, 'previous failure', true);

    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 0, 'active', makeOptions());

    expect(slot.video.currentTime).toBe(0);
    expect(slot.getSnapshot()).toMatchObject({
      state: VideoState.Stopped,
      errorCode: VideoErrorCode.NoError,
    });
  });

  it('keeps stopped state when a pause event fires after stop', async () => {
    const slot = new WebVideoSlot(container);
    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 0, 'active', makeOptions());

    slot.stop();
    slot.video.dispatchEvent(new Event('pause'));

    expect(slot.getSnapshot().state).toBe(VideoState.Stopped);
  });

  it('keeps stopped state when a pause event fires after reset', async () => {
    const slot = new WebVideoSlot(container);
    await slot.load({ url: 'https://example.com/movie.mp4' } as any, 0, 'active', makeOptions());

    await slot.reset();
    slot.video.dispatchEvent(new Event('pause'));

    expect(slot.getSnapshot().state).toBe(VideoState.Stopped);
  });

  it('destroys managers and removes its video element', async () => {
    const slot = new WebVideoSlot(container);
    const removeSpy = vi.spyOn(slot.video, 'remove');

    await slot.load({ url: 'https://example.com/movie.m3u8' } as any, 0, 'active', makeOptions());
    await slot.destroy();

    expect(removeSpy).toHaveBeenCalled();
  });
});
