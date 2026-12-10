/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
// Critical: File-level platform mocks to avoid IDE resolution issues
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

// Pre-emptively mock async API used transitively
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { VideoPlayerView } from './VideoPlayer';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { VideoControl, VideoState, VideoCaptionMode, ISGNContentNode, ISGNVideo, IROSGNodeEvent, IVideoSubtitleTrackInfo, IVideoAudioTrackInfo, IVideoCaptionRenderArea } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { SharedVideoPlayerState } from '../lib/SharedVideoPlayerState';
import { ViewManager } from '../../lib/ViewManager';
import { NodePool } from '../../lib/NodePool';
import { prepareUITestEnv } from '../../lib/test-utils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ThumbnailManager, ThumbnailTiles, TileInfo } from '../../lib/video/ThumbnailManager';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

// Mock CreateObject for DRM agent creation
const mockDrmAgent = {
  SetHeaders: vi.fn(),
  SetCertificatesFile: vi.fn(),
  InitClientCertificates: vi.fn(),
};

const createObjectSpy = vi.fn().mockImplementation((type: string) => {
  if (type === 'roHttpAgent') {
    return mockDrmAgent;
  }
  return {};
});

// Make CreateObject available globally
(global as any).CreateObject = createObjectSpy;
// Also set on globalThis for compatibility
(globalThis as any).CreateObject = createObjectSpy;

function createContentNode(content: Partial<ISGNContentNode>): ISGNContentNode {
  return content as unknown as ISGNContentNode;
}

describe('VideoPlayerView', () => {
  let videoPlayer: VideoPlayerView;
  let mockRenderer: ISGNVideo;
  let mockVideoPlayerState: SharedVideoPlayerState;
  let mockThumbnailManager: ThumbnailManager;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        developerUtils: { getFlag: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'focusManager') {
            return {
              setFocus: vi.fn(),
              focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
            };
          }
          if (key === 'thumbnailManager') {
            return mockThumbnailManager;
          }
          return undefined;
        })
      }
    });

    // Provide instancePool
    AppUtils.register('instancePool', { get: vi.fn(), release: vi.fn() } as any);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    createObjectSpy.mockClear();
    global.confirm = vi.fn().mockReturnValue(true);

    mockThumbnailManager = {
      getThumbnails: vi.fn(),
    } as any;

    mockVideoPlayerState = new SharedVideoPlayerState();
    mockVideoPlayerState.control = VideoControl.None;
    mockVideoPlayerState.state = VideoState.None;
    // Spy on updatePlayerState
    vi.spyOn(mockVideoPlayerState, 'updatePlayerState');

    // Ensure CreateObject is available
    (global as any).CreateObject = createObjectSpy;
    (globalThis as any).CreateObject = createObjectSpy;

    // Create mock renderer
    mockRenderer = {
      observeFieldScoped: vi.fn(),
      unobserveFieldScoped: vi.fn(),
      enableUI: false,
      enableTrickPlay: false,
      notificationInterval: 1,
      focusable: false,
      seekMode: 'accurate',
      control: VideoControl.None,
      seek: undefined,
      subtitleTrack: undefined,
      audioTrack: undefined,
      contentIsPlaylist: false,
      contentIndex: undefined,
      nextContentIndex: undefined,
      globalCaptionMode: undefined,
      drmHttpAgent: undefined,
      mount: vi.fn(), // Required for BaseView renderer setter
      unmount: vi.fn(), // Required for BaseView renderer setter
      update: vi.fn(), // Required for BaseView render
      div: {}, // Required for BaseView renderer setter
      getParent: vi.fn(),
      hasField: vi.fn().mockReturnValue(true),
      isSameNode: (node: ISGNVideo) => node === mockRenderer,
      getField: (field: keyof ISGNVideo) => mockRenderer[field],
    } as any;

    videoPlayer = new VideoPlayerView();
    (videoPlayer as any).viewManager = new ViewManager();
    (videoPlayer as any).nodePool = new NodePool();
    (videoPlayer as any).focusManager = {
      setFocus: vi.fn(),
      focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
    };
    (videoPlayer as any).thumbnailManager = mockThumbnailManager;
    videoPlayer.videoPlayerState = mockVideoPlayerState;

    // Mock reserveRenderer to return our mock renderer
    vi.spyOn(videoPlayer as any, 'reserveRenderer').mockReturnValue(mockRenderer);
  });

  it('keeps the manual Left preview when native position arrives before pause settles', () => {
    videoPlayer.renderer = (videoPlayer as any).createRenderer();
    const observers = new Map((mockRenderer.observeFieldScoped as any).mock.calls);
    const emitPosition = (position: number) =>
      (observers.get('position') as any)({ getData: () => position });
    mockVideoPlayerState.duration = 180;
    mockVideoPlayerState.state = VideoState.Playing;
    emitPosition(34.815834);
    expect(mockVideoPlayerState.position).toBe(34.815834);

    expect(mockVideoPlayerState.handleVideoStateKey(Key.Left)).toBe(true);
    expect(mockVideoPlayerState.isSeeking).toBe(true);
    expect(mockVideoPlayerState.position).toBeCloseTo(19.815834, 6);
    expect(mockVideoPlayerState.control).toBe(VideoControl.Pause);
    expect(mockVideoPlayerState.seek).toBeUndefined();

    emitPosition(35.009928);
    expect(mockVideoPlayerState.isSeeking).toBe(true);
    expect(mockVideoPlayerState.position).toBeCloseTo(19.815834, 6);

    mockVideoPlayerState.handleVideoStateKey(Key.Ok);
    expect(mockVideoPlayerState.isSeeking).toBe(false);
    expect(mockVideoPlayerState.seek).toBeCloseTo(19.815834, 6);
    expect(mockRenderer.seek).toBeCloseTo(19.815834, 6);
    emitPosition(20);
    expect(mockVideoPlayerState.position).toBe(20);
  });

  it('cancels a manual preview without a native seek and accepts later native positions', () => {
    videoPlayer.renderer = (videoPlayer as any).createRenderer();
    const observers = new Map((mockRenderer.observeFieldScoped as any).mock.calls);
    const emitPosition = (position: number) =>
      (observers.get('position') as any)({ getData: () => position });
    mockVideoPlayerState.duration = 180;
    mockVideoPlayerState.state = VideoState.Playing;
    emitPosition(35);
    mockVideoPlayerState.handleVideoStateKey(Key.Left);
    emitPosition(35.25);
    expect(mockVideoPlayerState.position).toBe(20);

    mockVideoPlayerState.cancel();
    expect(mockVideoPlayerState.isSeeking).toBe(false);
    expect(mockVideoPlayerState.seek).toBeUndefined();
    expect(mockRenderer.seek).toBeUndefined();
    expect(mockVideoPlayerState.control).toBe(VideoControl.Resume);
    emitPosition(35.5);
    expect(mockVideoPlayerState.position).toBe(35.5);
  });

  it('commits an immediate seek and resumes native position updates', () => {
    videoPlayer.renderer = (videoPlayer as any).createRenderer();
    const observers = new Map((mockRenderer.observeFieldScoped as any).mock.calls);
    const emitPosition = (position: number) =>
      (observers.get('position') as any)({ getData: () => position });
    mockVideoPlayerState.duration = 180;
    mockVideoPlayerState.state = VideoState.Playing;
    emitPosition(35);

    mockVideoPlayerState.seekTo(90);
    mockVideoPlayerState.endSeek(true);
    expect(mockVideoPlayerState.isSeeking).toBe(false);
    expect(mockVideoPlayerState.seek).toBe(90);
    expect(mockRenderer.seek).toBe(90);
    expect(mockVideoPlayerState.control).toBe(VideoControl.Resume);
    emitPosition(90.5);
    expect(mockVideoPlayerState.position).toBe(90.5);
  });

  it('commits live-edge seeking so native playback position cannot remain frozen', () => {
    videoPlayer.renderer = (videoPlayer as any).createRenderer();
    const observers = new Map((mockRenderer.observeFieldScoped as any).mock.calls);
    const emitPosition = (position: number) =>
      (observers.get('position') as any)({ getData: () => position });
    mockVideoPlayerState.duration = 180;
    mockVideoPlayerState.isLive = true;
    mockVideoPlayerState.state = VideoState.Playing;
    const content = createContentNode({ playStart: 0 });
    mockVideoPlayerState.rokuContentNode = content;
    emitPosition(35);

    mockVideoPlayerState.goToLiveEdge();
    expect(content.playStart).toBe(99999);
    expect(mockVideoPlayerState.isSeeking).toBe(false);
    expect(mockVideoPlayerState.seek).toBe(180);
    expect(mockRenderer.seek).toBe(180);
    expect(mockVideoPlayerState.control).toBe(VideoControl.Resume);
    emitPosition(179.5);
    expect(mockVideoPlayerState.position).toBe(179.5);
  });

  describe('external playback ownership', () => {
    it('discards blocked view state so captions and playback intents cannot replay after unlock', () => {
      const initialContent = createContentNode({ url: 'https://example.test/content.mp4' });
      videoPlayer.content = initialContent;
      videoPlayer.globalCaptionMode = VideoCaptionMode.Off;
      videoPlayer.control = VideoControl.Pause;
      videoPlayer.seek = 20;
      videoPlayer.playbackSpeed = 1;
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      mockVideoPlayerState.beginExternalPlayback('session-1:ad-1');

      videoPlayer.globalCaptionMode = VideoCaptionMode.On;
      videoPlayer.content = createContentNode({ url: 'https://example.test/blocked.mp4' });
      videoPlayer.control = VideoControl.Play;
      videoPlayer.seek = 90;
      videoPlayer.mute = true;
      videoPlayer.playbackSpeed = 2;
      videoPlayer.width = 640;

      expect(videoPlayer.globalCaptionMode).toBe(VideoCaptionMode.Off);
      expect(videoPlayer.content).toBe(initialContent);
      expect(videoPlayer.control).toBe(VideoControl.Pause);
      expect(videoPlayer.seek).toBe(20);
      expect(videoPlayer.mute).toBe(false);
      expect(videoPlayer.playbackSpeed).toBe(1);
      expect(videoPlayer.width).toBe(640);

      mockVideoPlayerState.endExternalPlayback('session-1:ad-1');
      videoPlayer.render({ width: 640 });
      expect(mockRenderer.globalCaptionMode).toBe(VideoCaptionMode.Off);
      expect(mockRenderer.content?.url).not.toBe('https://example.test/blocked.mp4');
    });

    it('blocks render and immediate observer writes while retaining layout updates', () => {
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      mockVideoPlayerState.beginExternalPlayback('session-1:ad-1');
      mockRenderer.control = VideoControl.Stop;
      mockRenderer.seek = 12;
      mockRenderer.playbackSpeed = 1;
      const content = createContentNode({ url: 'https://example.test/replacement.mp4', drmHeaders: { token: 'new' } });
      mockVideoPlayerState.control = VideoControl.Play;
      mockVideoPlayerState.seek = 90;
      mockVideoPlayerState.audioTrack = 'ad-audio';
      videoPlayer.render({ content, control: VideoControl.Play, seek: 90, playbackSpeed: 2, mute: true, globalCaptionMode: VideoCaptionMode.On } as any);
      expect(mockRenderer.control).toBe(VideoControl.Stop);
      expect(mockRenderer.seek).toBe(12);
      expect(mockRenderer.playbackSpeed).toBe(1);
      expect(mockRenderer.update).toHaveBeenLastCalledWith({ id: videoPlayer._hid });
      expect(mockRenderer.drmHttpAgent).toBeUndefined();
      mockVideoPlayerState.endExternalPlayback('session-1:ad-1');
      expect(mockRenderer.control).toBe(VideoControl.Stop);
      mockVideoPlayerState.play();
      expect(mockRenderer.control).toBe(VideoControl.Play);
    });

    it('does not start a renderer created during external ownership', () => {
      mockVideoPlayerState.control = VideoControl.Play;
      mockVideoPlayerState.contentIsPlaylist = true;
      mockVideoPlayerState.playbackSpeed = 2;
      mockVideoPlayerState.beginExternalPlayback('session-1:ad-1');
      (videoPlayer as any).createRenderer();
      expect(mockRenderer.control).toBe(VideoControl.None);
      expect(mockRenderer.contentIsPlaylist).toBe(false);
      expect(mockRenderer.playbackSpeed).not.toBe(2);
    });

    it('ignores native ad time and state, then accepts content events after release', () => {
      const onStateChange = vi.fn();
      videoPlayer.onStateChange = onStateChange;
      (videoPlayer as any).createRenderer();
      const observers = new Map((mockRenderer.observeFieldScoped as any).mock.calls);
      const emit = (field: string, value: unknown) => (observers.get(field) as any)({ getData: () => value });
      mockVideoPlayerState.position = 60;
      mockVideoPlayerState.duration = 300;
      mockVideoPlayerState.state = VideoState.Playing;
      mockVideoPlayerState.beginExternalPlayback('session-1:ad-1');
      emit('position', 5);
      emit('duration', 30);
      emit('state', VideoState.Stopped);
      emit('state', VideoState.Finished);
      expect(mockVideoPlayerState.position).toBe(60);
      expect(mockVideoPlayerState.duration).toBe(300);
      expect(mockVideoPlayerState.state).toBe(VideoState.Playing);
      expect(onStateChange).not.toHaveBeenCalled();
      mockVideoPlayerState.endExternalPlayback('session-1:ad-1');
      emit('position', 61);
      expect(mockVideoPlayerState.position).toBe(61);
      mockVideoPlayerState.deferPlaybackCompletion = true;
      emit('state', VideoState.Stopped);
      emit('state', VideoState.Finished);
      expect(onStateChange).not.toHaveBeenCalled();
      mockVideoPlayerState.deferPlaybackCompletion = false;
      emit('state', VideoState.Finished);
      expect(onStateChange).toHaveBeenCalledWith(VideoState.Finished);
    });
  });

  describe('captionRenderArea', () => {
    const initialArea: IVideoCaptionRenderArea = {
      mode: 'override', x: 120, y: 80, width: 1280, height: 720,
      overridePlacement: true, scaleFonts: 'off', keepSafeMargins: false,
    };
    const updatedArea: IVideoCaptionRenderArea = {
      mode: 'auto', scaleFonts: 'by-height', keepSafeMargins: true,
    };
    const fullscreenDefaults: IVideoCaptionRenderArea = {
      mode: 'fullscreen', overridePlacement: false, scaleFonts: 'by-width', keepSafeMargins: true,
    };

    beforeEach(() => {
      vi.stubGlobal('__ROKU__', true);
      vi.mocked(mockRenderer.update).mockImplementation((fields) => {
        if (Object.prototype.hasOwnProperty.call(fields, 'captionRenderArea')) {
          throw new Error('captionRenderArea bypassed its guarded assignment');
        }
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each([false, true])('applies declarative changes and removal without deleting full view state (locked: %s)', (locked) => {
      videoPlayer.applyInitialState({ captionRenderArea: initialArea });
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      expect(mockRenderer.captionRenderArea).toEqual(initialArea);
      if (locked) mockVideoPlayerState.beginExternalPlayback('captions:external-owner');

      videoPlayer.applyStateChanges();
      expect(videoPlayer.captionRenderArea).toEqual(initialArea);
      expect(mockRenderer.captionRenderArea).toEqual(initialArea);

      videoPlayer.captionRenderArea = updatedArea;
      videoPlayer.applyStateChanges();
      expect(videoPlayer.captionRenderArea).toEqual(updatedArea);
      expect(mockRenderer.captionRenderArea).toEqual(updatedArea);

      videoPlayer.render({ width: 640 });
      expect(mockRenderer.captionRenderArea).toEqual(updatedArea);

      videoPlayer.captionRenderArea = undefined;
      videoPlayer.applyStateChanges();
      expect(videoPlayer.captionRenderArea).toBeUndefined();
      expect(mockRenderer.captionRenderArea).toEqual(fullscreenDefaults);
      expect(mockRenderer.hasField).toHaveBeenCalledWith('captionRenderArea');
      expect(mockRenderer.update).toHaveBeenCalled();
    });

    it.each([false, true])('skips unsupported native nodes on create, update, removal, and release (locked: %s)', (locked) => {
      vi.mocked(mockRenderer.hasField).mockReturnValue(false);
      const writeUnsupportedField = vi.fn(() => {
        throw new Error('captionRenderArea is not supported by this Roku');
      });
      Object.defineProperty(mockRenderer, 'captionRenderArea', {
        configurable: true,
        get: () => undefined,
        set: writeUnsupportedField,
      });
      const release = vi.spyOn((videoPlayer as any).nodePool, 'release').mockImplementation(() => {});
      videoPlayer.applyInitialState({ captionRenderArea: initialArea });
      if (locked) mockVideoPlayerState.beginExternalPlayback('captions:unsupported-owner');

      expect(() => {
        videoPlayer.renderer = (videoPlayer as any).createRenderer();
        videoPlayer.applyStateChanges();
        videoPlayer.captionRenderArea = updatedArea;
        videoPlayer.applyStateChanges();
      }).not.toThrow();
      expect(videoPlayer.captionRenderArea).toEqual(updatedArea);

      expect(() => {
        videoPlayer.captionRenderArea = undefined;
        videoPlayer.applyStateChanges();
        (videoPlayer as any).releaseRenderer();
      }).not.toThrow();
      expect(writeUnsupportedField).not.toHaveBeenCalled();
      expect(mockRenderer.update).toHaveBeenCalled();
      expect(release).toHaveBeenCalledExactlyOnceWith(mockRenderer);
    });

    it('stores browser configuration without requiring native field discovery', () => {
      vi.stubGlobal('__ROKU__', false);
      vi.mocked(mockRenderer.hasField).mockImplementation(() => {
        throw new Error('An unset browser compatibility field is not registered yet');
      });
      videoPlayer.applyInitialState({ captionRenderArea: initialArea });
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      videoPlayer.applyStateChanges();

      expect(videoPlayer.captionRenderArea).toEqual(initialArea);
      expect(mockRenderer.captionRenderArea).toEqual(initialArea);
      expect(mockRenderer.hasField).not.toHaveBeenCalled();
    });

    it.each([false, true])('resets caption placement before pooling and reuses the node without an override (retained: %s)', (retained) => {
      videoPlayer.applyInitialState({ captionRenderArea: initialArea });
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      videoPlayer.applyStateChanges();
      const release = vi.spyOn((videoPlayer as any).nodePool, 'release').mockImplementation(() => {
        expect(mockRenderer.captionRenderArea).toEqual(fullscreenDefaults);
      });
      const completion = new HsPromise<void>();
      if (retained) videoPlayer.retainRendererUntil(completion);

      (videoPlayer as any).releaseRenderer();

      expect(mockRenderer.captionRenderArea).toEqual(fullscreenDefaults);
      if (retained) {
        expect(release).not.toHaveBeenCalled();
        completion.resolve();
      }
      expect(release).toHaveBeenCalledExactlyOnceWith(mockRenderer);

      videoPlayer.onWillReuse();
      videoPlayer.applyInitialState({ videoPlayerState: mockVideoPlayerState });
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      videoPlayer.applyStateChanges();

      expect(videoPlayer.captionRenderArea).toBeUndefined();
      expect(mockRenderer.captionRenderArea).toEqual(fullscreenDefaults);
    });
  });

  describe('refreshPlaybackMetadata', () => {
    it.each([false, true])('preserves caption selection when the native snapshot is unavailable (pending: %s)', (pending) => {
      videoPlayer.applyInitialState({ globalCaptionMode: VideoCaptionMode.Off });
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      if (pending) videoPlayer.globalCaptionMode = VideoCaptionMode.On;
      const expected = pending ? VideoCaptionMode.On : VideoCaptionMode.Off;
      const writeCaptionMode = vi.fn();
      Object.defineProperty(mockRenderer, 'globalCaptionMode', {
        configurable: true, get: () => undefined, set: writeCaptionMode,
      });
      videoPlayer.onGlobalCaptionMode = vi.fn();

      videoPlayer.refreshPlaybackMetadata();

      expect(videoPlayer.globalCaptionMode).toBe(expected);
      expect(videoPlayer.onGlobalCaptionMode).not.toHaveBeenCalled();
      expect(writeCaptionMode).not.toHaveBeenCalled();
      videoPlayer.render({ width: 640 });
      expect(writeCaptionMode).toHaveBeenCalledExactlyOnceWith(expected);
    });

    it('does not report a missing renderer during ownership or metadata refresh', () => {
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

      mockVideoPlayerState.beginExternalPlayback('session:preroll');
      mockVideoPlayerState.audioTrack = 'fra';
      mockVideoPlayerState.endExternalPlayback('session:preroll');
      mockRenderer.audioTrack = 'eng';
      videoPlayer.refreshPlaybackMetadata();

      expect(mockVideoPlayerState.audioTrack).toBe('eng');
      expect(warning).not.toHaveBeenCalled();
      warning.mockRestore();
    });

    it('restores events missed during ownership without native playback writes or terminal callbacks', () => {
      const callbacks = {
        onAvailableSubtitleTracksChange: vi.fn(),
        onCurrentSubtitleTrackChange: vi.fn(),
        onSubtitleTrackChange: vi.fn(),
        onAvailableAudioTracksChange: vi.fn(),
        onCurrentAudioTrackChange: vi.fn(),
        onAudioTrackChange: vi.fn(),
        onGlobalCaptionMode: vi.fn(),
      };
      Object.assign(videoPlayer, callbacks);
      videoPlayer.onStateChange = vi.fn();
      videoPlayer.globalCaptionMode = VideoCaptionMode.Off;
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const observers = new Map((mockRenderer.observeFieldScoped as any).mock.calls);
      const metadata = {
        availableSubtitleTracks: [{ Description: 'English', Language: 'en', TrackName: 'eng', HasAccessibilityDescription: false, HasAccessibilityCaption: false, HasAccessibilitySign: false }],
        currentSubtitleTrack: 'eng',
        subtitleTrack: 'eng',
        availableAudioTracks: [{ Language: 'en', Name: 'English', Track: 'eng', HasAccessibilityDescription: false, HasAccessibilityEAI: false }],
        currentAudioTrack: 'eng',
        audioTrack: 'eng',
        globalCaptionMode: VideoCaptionMode.On,
        playStartInfo: { measuredBitrate: 1200 },
        thumbnailTiles: { frame: [{ duration: 10, tiles: [] }] },
      };
      mockVideoPlayerState.position = 45;
      mockVideoPlayerState.duration = 300;
      mockVideoPlayerState.state = VideoState.Playing;
      mockVideoPlayerState.beginExternalPlayback('session:preroll');
      Object.assign(mockRenderer, metadata, { state: VideoState.Finished, position: 9, duration: 30 });
      for (const [field, value] of Object.entries(metadata)) {
        (observers.get(field) as any)({ getData: () => value });
      }
      const nativeWrites = new Map<string, ReturnType<typeof vi.fn>>();
      for (const field of ['control', 'seek', 'content', 'subtitleTrack', 'audioTrack', 'globalCaptionMode', 'playbackSpeed', 'contentIsPlaylist', 'contentIndex', 'nextContentIndex', 'mute']) {
        const value = (mockRenderer as any)[field];
        const write = vi.fn();
        Object.defineProperty(mockRenderer, field, { configurable: true, get: () => value, set: write });
        nativeWrites.set(field, write);
      }
      const dirty = vi.spyOn(videoPlayer as any, 'makeDirty');
      vi.mocked(mockRenderer.update).mockClear();

      videoPlayer.refreshPlaybackMetadata();
      expect(mockVideoPlayerState.availableSubtitleTracks).toEqual([]);
      expect(mockVideoPlayerState.availableAudioTracks).toEqual([]);
      expect(mockVideoPlayerState.playStartInfo).toEqual({});
      for (const callback of Object.values(callbacks)) expect(callback).not.toHaveBeenCalled();

      mockVideoPlayerState.endExternalPlayback('session:preroll');
      videoPlayer.refreshPlaybackMetadata();

      expect(mockVideoPlayerState).toMatchObject({
        availableSubtitleTracks: metadata.availableSubtitleTracks,
        currentSubtitleTrack: 'eng', subtitleTrack: 'eng',
        availableAudioTracks: metadata.availableAudioTracks,
        currentAudioTrack: 'eng', audioTrack: 'eng',
        playStartInfo: metadata.playStartInfo,
        thumbnailTiles: metadata.thumbnailTiles,
        position: 45, duration: 300, state: VideoState.Playing,
        control: VideoControl.None, seek: undefined,
      });
      expect(videoPlayer.globalCaptionMode).toBe(VideoCaptionMode.On);
      expect(callbacks.onAvailableSubtitleTracksChange).toHaveBeenCalledExactlyOnceWith(metadata.availableSubtitleTracks);
      expect(callbacks.onCurrentSubtitleTrackChange).toHaveBeenCalledExactlyOnceWith('eng');
      expect(callbacks.onSubtitleTrackChange).toHaveBeenCalledExactlyOnceWith('eng');
      expect(callbacks.onAvailableAudioTracksChange).toHaveBeenCalledExactlyOnceWith(metadata.availableAudioTracks);
      expect(callbacks.onCurrentAudioTrackChange).toHaveBeenCalledExactlyOnceWith('eng');
      expect(callbacks.onAudioTrackChange).toHaveBeenCalledExactlyOnceWith('eng');
      expect(callbacks.onGlobalCaptionMode).toHaveBeenCalledExactlyOnceWith(VideoCaptionMode.On);
      expect(videoPlayer.onStateChange).not.toHaveBeenCalled();
      expect(mockVideoPlayerState.updatePlayerState).not.toHaveBeenCalled();
      expect(dirty).not.toHaveBeenCalled();
      expect(mockRenderer.update).not.toHaveBeenCalled();
      for (const write of nativeWrites.values()) expect(write).not.toHaveBeenCalled();

      mockVideoPlayerState.audioTrack = 'fra';
      expect(nativeWrites.get('audioTrack')).toHaveBeenCalledExactlyOnceWith('fra');
    });

    it('does nothing after the renderer is absent', () => {
      videoPlayer.onAvailableAudioTracksChange = vi.fn();
      mockVideoPlayerState.audioTrack = 'eng';
      videoPlayer.refreshPlaybackMetadata();
      expect(mockVideoPlayerState.audioTrack).toBe('eng');
      expect(videoPlayer.onAvailableAudioTracksChange).not.toHaveBeenCalled();
    });

    it('restores native command handling when a metadata subscriber throws', () => {
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const writeAudioTrack = vi.fn();
      Object.defineProperty(mockRenderer, 'audioTrack', { configurable: true, get: () => 'eng', set: writeAudioTrack });
      mockVideoPlayerState.addObserver('availableAudioTracks', videoPlayer, () => {
        throw new Error('Track menu failed');
      });
      expect(() => videoPlayer.refreshPlaybackMetadata()).toThrow('Track menu failed');
      expect(writeAudioTrack).not.toHaveBeenCalled();
      mockVideoPlayerState.removeObserver('availableAudioTracks', videoPlayer);
      mockVideoPlayerState.audioTrack = 'fra';
      expect(writeAudioTrack).toHaveBeenCalledExactlyOnceWith('fra');
    });

    it('clears stale metadata when the renderer has no tracks or start information', () => {
      mockVideoPlayerState.currentAudioTrack = 'old-audio';
      mockVideoPlayerState.currentSubtitleTrack = 'old-subtitle';
      mockVideoPlayerState.playStartInfo = { oldContent: true };
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      videoPlayer.refreshPlaybackMetadata();
      expect(mockVideoPlayerState).toMatchObject({
        availableAudioTracks: [], currentAudioTrack: '', audioTrack: '',
        availableSubtitleTracks: [], currentSubtitleTrack: '', subtitleTrack: '',
        playStartInfo: {}, thumbnailTiles: {},
      });
    });
  });

  describe('Initialization', () => {
    it('should initialize with default values', () => {
      expect(videoPlayer.width).toBe(1920);
      expect(videoPlayer.height).toBe(1080);
      expect(videoPlayer.control).toBe(VideoControl.None);
      expect(videoPlayer.mute).toBe(false);
      expect(videoPlayer.canReceiveFocus).toBe(true);
      expect(videoPlayer.compositeView).toBe(false);
      expect(videoPlayer.canReceiveNativeFocus).toBe(true);
    });

    it('should require videoPlayerState', () => {
      const player = new VideoPlayerView();
      (player as any).viewManager = new ViewManager();
      (player as any).nodePool = new NodePool();
      (player as any).focusManager = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
      };
      vi.spyOn(player as any, 'reserveRenderer').mockReturnValue(mockRenderer);

      // Should throw or fail when videoPlayerState is undefined
      (player as any).videoPlayerState = undefined;
      expect(() => {
        (player as any).createRenderer();
      }).toThrow();
    });
  });

  describe('createRenderer', () => {
    it('should create renderer and set up observers', () => {
      const renderer = (videoPlayer as any).createRenderer();

      expect(renderer).toBe(mockRenderer);
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('state', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('position', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('duration', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('bufferingStatus', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('playStartInfo', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('decoderStats', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('streamingSegment', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('downloadedSegment', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('contentIndex', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('nextContentIndex', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('contentIsPlaylist', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('thumbnailTiles', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('globalCaptionMode', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('availableSubtitleTracks', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('currentSubtitleTrack', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('subtitleTrack', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('availableAudioTracks', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('currentAudioTrack', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('audioTrack', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('castAvailable', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('castActive', expect.any(Function));
      expect(mockRenderer.observeFieldScoped).toHaveBeenCalledWith('castKind', expect.any(Function));
    });

    it('should configure renderer properties', () => {
      (videoPlayer as any).createRenderer();

      expect(mockRenderer.enableUI).toBe(false);
      expect(mockRenderer.enableTrickPlay).toBe(false);
      expect(mockRenderer.notificationInterval).toBe(1);
      expect(mockRenderer.focusable).toBe(false);
      expect(mockRenderer.seekMode).toBe('accurate');
    });

    it('should apply an existing play control when the renderer is created', () => {
      mockVideoPlayerState.contentIsPlaylist = true;
      mockVideoPlayerState.nextContentIndex = 0;
      mockVideoPlayerState.control = VideoControl.Play;

      (videoPlayer as any).createRenderer();

      expect(mockRenderer.contentIsPlaylist).toBe(true);
      expect(mockRenderer.nextContentIndex).toBe(0);
      expect(mockRenderer.control).toBe(VideoControl.Play);
    });

    it('should update state when renderer state changes', () => {
      const onStateChangeSpy = vi.fn();
      videoPlayer.onStateChange = onStateChangeSpy;

      (videoPlayer as any).createRenderer();

      // Get the state observer callback
      const stateObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'state'
      )?.[1] as (event: IROSGNodeEvent<VideoState>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue(VideoState.Playing)
      } as any;

      stateObserver(mockEvent);

      expect(mockVideoPlayerState.updatePlayerState).toHaveBeenCalledWith(VideoState.Playing);
      expect(onStateChangeSpy).toHaveBeenCalledWith(VideoState.Playing);
    });

    it('should not call onStateChange if state has not changed', () => {
      const onStateChangeSpy = vi.fn();
      videoPlayer.onStateChange = onStateChangeSpy;
      mockVideoPlayerState.state = VideoState.Playing;

      (videoPlayer as any).createRenderer();

      const stateObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'state'
      )?.[1] as (event: IROSGNodeEvent<VideoState>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue(VideoState.Playing)
      } as any;

      stateObserver(mockEvent);

      expect(onStateChangeSpy).not.toHaveBeenCalled();
    });

    it('should update position when renderer position changes', () => {
      (videoPlayer as any).createRenderer();

      const positionObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'position'
      )?.[1] as (event: IROSGNodeEvent<number>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue(42.5)
      } as any;

      positionObserver(mockEvent);

      expect(mockVideoPlayerState.position).toBe(42.5);
    });

    it('should call onContentIndexChange when renderer contentIndex changes', () => {
      const onContentIndexChangeSpy = vi.fn();
      videoPlayer.onContentIndexChange = onContentIndexChangeSpy;

      (videoPlayer as any).createRenderer();

      const contentIndexObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'contentIndex'
      )?.[1] as (event: IROSGNodeEvent<number>) => void;

      contentIndexObserver({
        getData: vi.fn().mockReturnValue(3)
      } as any);

      expect(mockVideoPlayerState.contentIndex).toBe(3);
      expect(onContentIndexChangeSpy).toHaveBeenCalledWith(3);
    });

    it('should update shared playlist state when renderer playlist fields change', () => {
      (videoPlayer as any).createRenderer();

      const nextContentIndexObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'nextContentIndex'
      )?.[1] as (event: IROSGNodeEvent<number>) => void;
      const contentIsPlaylistObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'contentIsPlaylist'
      )?.[1] as (event: IROSGNodeEvent<boolean>) => void;

      nextContentIndexObserver({
        getData: vi.fn().mockReturnValue(4)
      } as any);
      contentIsPlaylistObserver({
        getData: vi.fn().mockReturnValue(true)
      } as any);

      expect(mockVideoPlayerState.nextContentIndex).toBe(4);
      expect(mockVideoPlayerState.contentIsPlaylist).toBe(true);
    });

    it('should update duration when renderer duration changes', () => {
      (videoPlayer as any).createRenderer();

      const durationObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'duration'
      )?.[1] as (event: IROSGNodeEvent<number>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue(120.0)
      } as any;

      durationObserver(mockEvent);

      expect(mockVideoPlayerState.duration).toBe(120.0);
    });

    it('should update bufferingStatus when renderer bufferingStatus changes', () => {
      (videoPlayer as any).createRenderer();

      const bufferingStatusObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'bufferingStatus'
      )?.[1] as (event: IROSGNodeEvent<Record<string, unknown>>) => void;

      const status = { bufferedAhead: 5, ranges: [{ start: 0, end: 5 }] };
      const mockEvent = {
        getData: vi.fn().mockReturnValue(status)
      } as any;

      bufferingStatusObserver(mockEvent);

      expect(mockVideoPlayerState.bufferingStatus).toEqual(status);
    });

    it('should update streamingSegment when renderer streamingSegment changes', () => {
      (videoPlayer as any).createRenderer();

      const streamingSegmentObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'streamingSegment'
      )?.[1] as (event: IROSGNodeEvent<Record<string, unknown>>) => void;

      const segment = { sequence: 12, uri: 'seg-12.ts' };
      const mockEvent = {
        getData: vi.fn().mockReturnValue(segment)
      } as any;

      streamingSegmentObserver(mockEvent);

      expect(mockVideoPlayerState.streamingSegment).toEqual(segment);
    });

    it('should update downloadedSegment when renderer downloadedSegment changes', () => {
      (videoPlayer as any).createRenderer();

      const downloadedSegmentObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'downloadedSegment'
      )?.[1] as (event: IROSGNodeEvent<Record<string, unknown>>) => void;

      const segment = { sequence: 13, uri: 'seg-13.ts' };
      const mockEvent = {
        getData: vi.fn().mockReturnValue(segment)
      } as any;

      downloadedSegmentObserver(mockEvent);

      expect(mockVideoPlayerState.downloadedSegment).toEqual(segment);
    });

    it('should update thumbnailTiles when renderer thumbnailTiles changes', () => {
      (videoPlayer as any).createRenderer();

      const thumbnailObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'thumbnailTiles'
      )?.[1] as (event: IROSGNodeEvent<ThumbnailTiles>) => void;

      const mockTileInfo: TileInfo = { tiles: [['thumb1.jpg', 0, '']] };
      const mockTiles: ThumbnailTiles = { '0': [mockTileInfo] };
      const mockEvent = {
        getData: vi.fn().mockReturnValue(mockTiles)
      } as any;

      thumbnailObserver(mockEvent);

      expect(mockVideoPlayerState.thumbnailTiles).toEqual(mockTiles);
    });

    it('should call onGlobalCaptionMode callback when caption mode changes', () => {
      const onGlobalCaptionModeSpy = vi.fn();
      videoPlayer.onGlobalCaptionMode = onGlobalCaptionModeSpy;

      (videoPlayer as any).createRenderer();

      const captionObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'globalCaptionMode'
      )?.[1] as (event: IROSGNodeEvent<VideoCaptionMode>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue(VideoCaptionMode.On)
      } as any;

      captionObserver(mockEvent);

      expect(videoPlayer.globalCaptionMode).toBe(VideoCaptionMode.On);
      expect(onGlobalCaptionModeSpy).toHaveBeenCalledWith(VideoCaptionMode.On);
    });

    it('should update availableSubtitleTracks when renderer availableSubtitleTracks changes', () => {
      (videoPlayer as any).createRenderer();

      const availableSubtitleTracksObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'availableSubtitleTracks'
      )?.[1] as (event: IROSGNodeEvent<IVideoSubtitleTrackInfo[]>) => void;

      const mockTracks: IVideoSubtitleTrackInfo[] = [
        { Description: 'English', Language: 'en', TrackName: 'eng', HasAccessibilityDescription: false, HasAccessibilityCaption: false, HasAccessibilitySign: false }
      ];
      const mockEvent = {
        getData: vi.fn().mockReturnValue(mockTracks)
      } as any;

      availableSubtitleTracksObserver(mockEvent);

      expect(mockVideoPlayerState.availableSubtitleTracks).toEqual(mockTracks);
    });

    it('should call onAvailableSubtitleTracksChange when renderer availableSubtitleTracks changes', () => {
      const onAvailableSubtitleTracksChangeSpy = vi.fn();
      videoPlayer.onAvailableSubtitleTracksChange = onAvailableSubtitleTracksChangeSpy;

      (videoPlayer as any).createRenderer();

      const availableSubtitleTracksObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'availableSubtitleTracks'
      )?.[1] as (event: IROSGNodeEvent<IVideoSubtitleTrackInfo[]>) => void;

      const mockTracks: IVideoSubtitleTrackInfo[] = [
        { Description: 'English', Language: 'en', TrackName: 'eng', HasAccessibilityDescription: false, HasAccessibilityCaption: false, HasAccessibilitySign: false }
      ];
      const mockEvent = { getData: vi.fn().mockReturnValue(mockTracks) } as any;

      availableSubtitleTracksObserver(mockEvent);

      expect(onAvailableSubtitleTracksChangeSpy).toHaveBeenCalledWith(mockTracks);
    });

    it('should update currentSubtitleTrack when renderer currentSubtitleTrack changes', () => {
      (videoPlayer as any).createRenderer();

      const currentSubtitleTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'currentSubtitleTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue('eng')
      } as any;

      currentSubtitleTrackObserver(mockEvent);

      expect(mockVideoPlayerState.currentSubtitleTrack).toBe('eng');
    });

    it('should call onCurrentSubtitleTrackChange when renderer currentSubtitleTrack changes', () => {
      const onCurrentSubtitleTrackChangeSpy = vi.fn();
      videoPlayer.onCurrentSubtitleTrackChange = onCurrentSubtitleTrackChangeSpy;

      (videoPlayer as any).createRenderer();

      const currentSubtitleTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'currentSubtitleTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = { getData: vi.fn().mockReturnValue('eng') } as any;
      currentSubtitleTrackObserver(mockEvent);

      expect(onCurrentSubtitleTrackChangeSpy).toHaveBeenCalledWith('eng');
    });

    it('should update subtitleTrack when renderer subtitleTrack changes', () => {
      (videoPlayer as any).createRenderer();

      const subtitleTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'subtitleTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue('eng')
      } as any;

      subtitleTrackObserver(mockEvent);

      expect(mockVideoPlayerState.subtitleTrack).toBe('eng');
    });

    it('should call onSubtitleTrackChange when renderer subtitleTrack changes', () => {
      const onSubtitleTrackChangeSpy = vi.fn();
      videoPlayer.onSubtitleTrackChange = onSubtitleTrackChangeSpy;

      (videoPlayer as any).createRenderer();

      const subtitleTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'subtitleTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = { getData: vi.fn().mockReturnValue('eng') } as any;
      subtitleTrackObserver(mockEvent);

      expect(onSubtitleTrackChangeSpy).toHaveBeenCalledWith('eng');
    });

    it('should update availableAudioTracks when renderer availableAudioTracks changes', () => {
      (videoPlayer as any).createRenderer();

      const availableAudioTracksObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'availableAudioTracks'
      )?.[1] as (event: IROSGNodeEvent<IVideoAudioTrackInfo[]>) => void;

      const mockTracks: IVideoAudioTrackInfo[] = [
        { Language: 'en', Name: 'English', Track: 'eng', HasAccessibilityDescription: false, HasAccessibilityEAI: false }
      ];
      const mockEvent = {
        getData: vi.fn().mockReturnValue(mockTracks)
      } as any;

      availableAudioTracksObserver(mockEvent);

      expect(mockVideoPlayerState.availableAudioTracks).toEqual(mockTracks);
    });

    it('should call onAvailableAudioTracksChange when renderer availableAudioTracks changes', () => {
      const onAvailableAudioTracksChangeSpy = vi.fn();
      videoPlayer.onAvailableAudioTracksChange = onAvailableAudioTracksChangeSpy;

      (videoPlayer as any).createRenderer();

      const availableAudioTracksObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'availableAudioTracks'
      )?.[1] as (event: IROSGNodeEvent<IVideoAudioTrackInfo[]>) => void;

      const mockTracks: IVideoAudioTrackInfo[] = [
        { Language: 'en', Name: 'English', Track: 'eng', HasAccessibilityDescription: false, HasAccessibilityEAI: false }
      ];
      const mockEvent = { getData: vi.fn().mockReturnValue(mockTracks) } as any;

      availableAudioTracksObserver(mockEvent);

      expect(onAvailableAudioTracksChangeSpy).toHaveBeenCalledWith(mockTracks);
    });

    it('should update currentAudioTrack when renderer currentAudioTrack changes', () => {
      (videoPlayer as any).createRenderer();

      const currentAudioTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'currentAudioTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue('eng')
      } as any;

      currentAudioTrackObserver(mockEvent);

      expect(mockVideoPlayerState.currentAudioTrack).toBe('eng');
    });

    it('should call onCurrentAudioTrackChange when renderer currentAudioTrack changes', () => {
      const onCurrentAudioTrackChangeSpy = vi.fn();
      videoPlayer.onCurrentAudioTrackChange = onCurrentAudioTrackChangeSpy;

      (videoPlayer as any).createRenderer();

      const currentAudioTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'currentAudioTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = { getData: vi.fn().mockReturnValue('eng') } as any;
      currentAudioTrackObserver(mockEvent);

      expect(onCurrentAudioTrackChangeSpy).toHaveBeenCalledWith('eng');
    });

    it('should update audioTrack when renderer audioTrack changes', () => {
      (videoPlayer as any).createRenderer();

      const audioTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'audioTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = {
        getData: vi.fn().mockReturnValue('eng')
      } as any;

      audioTrackObserver(mockEvent);

      expect(mockVideoPlayerState.audioTrack).toBe('eng');
    });

    it('should call onAudioTrackChange when renderer audioTrack changes', () => {
      const onAudioTrackChangeSpy = vi.fn();
      videoPlayer.onAudioTrackChange = onAudioTrackChangeSpy;

      (videoPlayer as any).createRenderer();

      const audioTrackObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'audioTrack'
      )?.[1] as (event: IROSGNodeEvent<string>) => void;

      const mockEvent = { getData: vi.fn().mockReturnValue('eng') } as any;
      audioTrackObserver(mockEvent);

      expect(onAudioTrackChangeSpy).toHaveBeenCalledWith('eng');
    });

    it('should update playbackSpeed and call onPlaybackSpeedChange when renderer playbackSpeed changes', () => {
      const onPlaybackSpeedChangeSpy = vi.fn();
      videoPlayer.onPlaybackSpeedChange = onPlaybackSpeedChangeSpy;

      (videoPlayer as any).createRenderer();

      const playbackSpeedObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'playbackSpeed'
      )?.[1] as (event: IROSGNodeEvent<number>) => void;

      playbackSpeedObserver({ getData: vi.fn().mockReturnValue(1.5) } as any);

      expect(mockVideoPlayerState.playbackSpeed).toBe(1.5);
      expect(onPlaybackSpeedChangeSpy).toHaveBeenCalledWith(1.5);
    });

    it('should ignore invalid renderer playbackSpeed values', () => {
      const onPlaybackSpeedChangeSpy = vi.fn();
      videoPlayer.onPlaybackSpeedChange = onPlaybackSpeedChangeSpy;

      (videoPlayer as any).createRenderer();

      const playbackSpeedObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'playbackSpeed'
      )?.[1] as (event: IROSGNodeEvent<number>) => void;

      playbackSpeedObserver({ getData: vi.fn().mockReturnValue(0) } as any);
      playbackSpeedObserver({ getData: vi.fn().mockReturnValue(undefined) } as any);

      expect(mockVideoPlayerState.playbackSpeed).toBe(1);
      expect(onPlaybackSpeedChangeSpy).not.toHaveBeenCalled();
    });

    it('should apply shared playbackSpeed to the renderer when it is created', () => {
      mockVideoPlayerState.playbackSpeed = 2;

      (videoPlayer as any).createRenderer();

      expect(mockRenderer.playbackSpeed).toBe(2);
    });

    it('should update cast state when renderer cast fields change', () => {
      (videoPlayer as any).createRenderer();

      const castAvailableObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'castAvailable'
      )?.[1] as (event: IROSGNodeEvent<boolean>) => void;
      const castActiveObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'castActive'
      )?.[1] as (event: IROSGNodeEvent<boolean>) => void;
      const castKindObserver = (mockRenderer.observeFieldScoped as any).mock.calls.find(
        (call: any[]) => call[0] === 'castKind'
      )?.[1] as (event: IROSGNodeEvent<'airplay' | 'chromecast' | 'none'>) => void;

      castAvailableObserver({ getData: vi.fn().mockReturnValue(true) } as any);
      castActiveObserver({ getData: vi.fn().mockReturnValue(true) } as any);
      castKindObserver({ getData: vi.fn().mockReturnValue('airplay') } as any);

      expect(mockVideoPlayerState.castAvailable).toBe(true);
      expect(mockVideoPlayerState.castActive).toBe(true);
      expect(mockVideoPlayerState.castKind).toBe('airplay');
    });

    it('should expose renderer showCastPicker through SharedVideoPlayerState', async () => {
      const showCastPicker = vi.fn().mockResolvedValue(undefined);
      mockRenderer.showCastPicker = showCastPicker;

      (videoPlayer as any).createRenderer();
      await mockVideoPlayerState.openCastPicker();

      expect(showCastPicker).toHaveBeenCalled();
    });

    it('should configure DRM if content has drmHeaders', () => {
      const content: ISGNContentNode = {
        url: 'http://example.com/video.mpd',
        drmHeaders: { 'X-Custom': 'value' }
      } as any;
      videoPlayer.content = content;
      createObjectSpy.mockClear();

      (videoPlayer as any).createRenderer();

      expect(createObjectSpy).toHaveBeenCalledWith('roHttpAgent');
      expect(mockDrmAgent.SetHeaders).toHaveBeenCalledWith(content.drmHeaders);
      expect(mockDrmAgent.SetCertificatesFile).toHaveBeenCalledWith('common:/certs/ca-bundle.crt');
      expect(mockDrmAgent.InitClientCertificates).not.toHaveBeenCalled();
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('preserves a reused renderer DRM agent when content has no drmHeaders', () => {
      mockRenderer.drmHttpAgent = mockDrmAgent;
      const content: ISGNContentNode = {
        url: 'http://example.com/video.mpd'
      } as any;
      videoPlayer.content = content;
      createObjectSpy.mockClear();

      (videoPlayer as any).createRenderer();

      const roHttpAgentCalls = createObjectSpy.mock.calls.filter(call => call[0] === 'roHttpAgent');
      expect(roHttpAgentCalls.length).toBe(0);
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('should toggle video player state observer on create', () => {
      const toggleSpy = vi.spyOn(videoPlayer as any, 'toggleVideoPlayerStateObserver');
      (videoPlayer as any).createRenderer();
      expect(toggleSpy).toHaveBeenCalledWith(true);
    });
  });

  describe('releaseRenderer', () => {
    it.each(['resolve', 'reject'] as const)('retains a removed native Video until the owning task %ss', (settlement) => {
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const parent = { removeChild: vi.fn() };
      vi.mocked(mockRenderer.getParent).mockReturnValue(parent as any);
      const release = vi.spyOn((videoPlayer as any).nodePool, 'release').mockImplementation(() => {});
      const toggle = vi.spyOn(videoPlayer as any, 'toggleVideoPlayerStateObserver');
      const completion = new HsPromise<void>();
      videoPlayer.retainRendererUntil(completion);

      (videoPlayer as any).releaseRenderer();

      expect(videoPlayer.renderer).toBeUndefined();
      expect(mockRenderer.boundView).toBeUndefined();
      expect(parent.removeChild).toHaveBeenCalledExactlyOnceWith(mockRenderer);
      expect(toggle).toHaveBeenCalledWith(false);
      expect(mockRenderer.unobserveFieldScoped).toHaveBeenCalledWith('state');
      expect(mockRenderer.unobserveFieldScoped).toHaveBeenCalledWith('position');
      expect(release).not.toHaveBeenCalled();
      expect(mockRenderer.unmount).not.toHaveBeenCalled();

      // Playback locks and ordinary view teardown cannot release a blocked Task's node.
      mockVideoPlayerState.reset();
      (videoPlayer as any).releaseRenderer();
      expect(release).not.toHaveBeenCalled();

      completion[settlement]();
      completion[settlement]();

      expect(release).toHaveBeenCalledExactlyOnceWith(mockRenderer);
      expect(mockRenderer.unmount).toHaveBeenCalledTimes(1);
    });

    it('releases only the retained renderer after the view has been reused', () => {
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const originalPool = (videoPlayer as any).nodePool;
      const originalRelease = vi.spyOn(originalPool, 'release').mockImplementation(() => {});
      const oldCompletion = new HsPromise<void>();
      videoPlayer.retainRendererUntil(oldCompletion);
      (videoPlayer as any).releaseRenderer();

      const replacement = {
        ...mockRenderer,
        unmount: vi.fn(),
        isSameNode: (node: ISGNVideo) => node === replacement,
      } as ISGNVideo;
      const replacementPool = new NodePool();
      const replacementRelease = vi.spyOn(replacementPool, 'release').mockImplementation(() => {});
      (videoPlayer as any).nodePool = replacementPool;
      videoPlayer.renderer = replacement;
      const newCompletion = new HsPromise<void>();
      videoPlayer.retainRendererUntil(newCompletion);

      oldCompletion.resolve();

      expect(originalRelease).toHaveBeenCalledExactlyOnceWith(mockRenderer);
      expect(videoPlayer.renderer).toBe(replacement);
      expect(replacement.boundView).toBe(videoPlayer);
      expect(replacementRelease).not.toHaveBeenCalled();
      expect(replacement.unmount).not.toHaveBeenCalled();

      (videoPlayer as any).releaseRenderer();
      newCompletion.resolve();
      expect(replacementRelease).toHaveBeenCalledExactlyOnceWith(replacement);
      expect(replacement.unmount).toHaveBeenCalledTimes(1);
    });

    it('uses normal renderer release when the task has already exited', () => {
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const release = vi.spyOn((videoPlayer as any).nodePool, 'release').mockImplementation(() => {});
      const completion = new HsPromise<void>();
      videoPlayer.retainRendererUntil(completion);
      completion.resolve();
      expect(release).not.toHaveBeenCalled();
      expect(videoPlayer.renderer).toBe(mockRenderer);

      (videoPlayer as any).releaseRenderer();

      expect(release).toHaveBeenCalledExactlyOnceWith(mockRenderer);
      expect(mockRenderer.unmount).toHaveBeenCalledTimes(1);
    });

    it('rejects retention before mount and overlapping ownership of one renderer', () => {
      expect(() => videoPlayer.retainRendererUntil(new HsPromise<void>())).toThrow('before it is mounted');
      videoPlayer.renderer = (videoPlayer as any).createRenderer();
      const completion = new HsPromise<void>();
      videoPlayer.retainRendererUntil(completion);
      expect(() => videoPlayer.retainRendererUntil(new HsPromise<void>())).toThrow('active external owner');
      completion.resolve();
      expect(() => videoPlayer.retainRendererUntil(new HsPromise<void>())).not.toThrow();
    });

    it('should remove observers and toggle state observer off before nodePool.release', () => {
      (videoPlayer as any).createRenderer();
      (videoPlayer as any).renderer = mockRenderer;

      const order: string[] = [];
      const toggleSpy = vi.spyOn(videoPlayer as any, 'toggleVideoPlayerStateObserver').mockImplementation((active: unknown) => {
        order.push(`toggle:${active}`);
      });
      const unobserveSpy = mockRenderer.unobserveFieldScoped as any;
      unobserveSpy.mockImplementation((field: string) => order.push(`unobserve:${field}`));
      const releaseSpy = vi.spyOn((videoPlayer as any).nodePool, 'release').mockImplementation(() => order.push('pool:release'));

      (videoPlayer as any).releaseRenderer();

      expect(toggleSpy).toHaveBeenCalledWith(false);
      expect(unobserveSpy).toHaveBeenCalledWith('state');
      expect(unobserveSpy).toHaveBeenCalledWith('position');
      expect(unobserveSpy).toHaveBeenCalledWith('duration');
      expect(unobserveSpy).toHaveBeenCalledWith('bufferingStatus');
      expect(unobserveSpy).toHaveBeenCalledWith('playStartInfo');
      expect(unobserveSpy).toHaveBeenCalledWith('decoderStats');
      expect(unobserveSpy).toHaveBeenCalledWith('streamingSegment');
      expect(unobserveSpy).toHaveBeenCalledWith('downloadedSegment');
      expect(unobserveSpy).toHaveBeenCalledWith('contentIndex');
      expect(unobserveSpy).toHaveBeenCalledWith('nextContentIndex');
      expect(unobserveSpy).toHaveBeenCalledWith('contentIsPlaylist');
      expect(unobserveSpy).toHaveBeenCalledWith('thumbnailTiles');
      expect(unobserveSpy).toHaveBeenCalledWith('globalCaptionMode');
      expect(unobserveSpy).toHaveBeenCalledWith('availableSubtitleTracks');
      expect(unobserveSpy).toHaveBeenCalledWith('availableAudioTracks');
      expect(unobserveSpy).toHaveBeenCalledWith('currentSubtitleTrack');
      expect(unobserveSpy).toHaveBeenCalledWith('subtitleTrack');
      expect(unobserveSpy).toHaveBeenCalledWith('currentAudioTrack');
      expect(unobserveSpy).toHaveBeenCalledWith('audioTrack');
      expect(unobserveSpy).toHaveBeenCalledWith('playbackSpeed');
      expect(releaseSpy).toHaveBeenCalledWith(mockRenderer);
      const poolIdx = order.indexOf('pool:release');
      expect(poolIdx).toBeGreaterThan(0);
      expect(order.slice(0, poolIdx).every((s) => s.startsWith('toggle:') || s.startsWith('unobserve:'))).toBe(true);
    });

    it('should no-op when renderer is undefined', () => {
      (videoPlayer as any).renderer = undefined;
      const toggleSpy = vi.spyOn(videoPlayer as any, 'toggleVideoPlayerStateObserver');

      expect(() => {
        (videoPlayer as any).releaseRenderer();
      }).not.toThrow();

      expect(toggleSpy).not.toHaveBeenCalled();
    });
  });

  describe('toggleVideoPlayerStateObserver', () => {
    it('should add observer when active is true', () => {
      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      const removeObserverSpy = vi.spyOn(mockVideoPlayerState, 'removeObserver');

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      expect(removeObserverSpy).toHaveBeenCalledWith('__internalState', videoPlayer);
      expect(addObserverSpy).toHaveBeenCalledWith('__internalState', videoPlayer, expect.any(Function));
    });

    it('should remove observer when active is false', () => {
      const removeObserverSpy = vi.spyOn(mockVideoPlayerState, 'removeObserver');

      (videoPlayer as any).toggleVideoPlayerStateObserver(false);

      expect(removeObserverSpy).toHaveBeenCalledWith('__internalState', videoPlayer);
    });

    it('should update renderer control when control field changes', () => {
      (videoPlayer as any).renderer = mockRenderer;
      mockVideoPlayerState.control = VideoControl.Play;

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      // Get the observer callback
      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('control');

      expect(mockRenderer.control).toBe(VideoControl.Play);
    });

    it('should forward repeated shared skipcontent commands to the renderer', () => {
      (videoPlayer as any).renderer = mockRenderer;
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      mockVideoPlayerState.skipcontent(1);
      mockVideoPlayerState.skipcontent(2);

      expect(mockRenderer.nextContentIndex).toBe(2);
      expect(mockRenderer.control).toBe(VideoControl.SkipContent);
    });

    it('should update renderer seek when seek field changes', () => {
      (videoPlayer as any).renderer = mockRenderer;
      mockVideoPlayerState.seek = 42.5;

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('seek');

      expect(mockRenderer.seek).toBe(42.5);
    });

    it('should update renderer subtitleTrack when subtitleTrack field changes', () => {
      (videoPlayer as any).renderer = mockRenderer;
      mockVideoPlayerState.subtitleTrack = 'eng';

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('subtitleTrack');

      expect(mockRenderer.subtitleTrack).toBe('eng');
    });

    it('should update renderer audioTrack when audioTrack field changes', () => {
      (videoPlayer as any).renderer = mockRenderer;
      mockVideoPlayerState.audioTrack = 'eng';

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('audioTrack');

      expect(mockRenderer.audioTrack).toBe('eng');
    });

    it('should update renderer playbackSpeed when playbackSpeed field changes', () => {
      (videoPlayer as any).renderer = mockRenderer;
      mockVideoPlayerState.playbackSpeed = 1.5;

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('playbackSpeed');

      expect(mockRenderer.playbackSpeed).toBe(1.5);
    });

    it('should update renderer playlist fields when shared playlist fields change', () => {
      (videoPlayer as any).renderer = mockRenderer;
      mockVideoPlayerState.contentIsPlaylist = true;
      mockVideoPlayerState.contentIndex = 1;
      mockVideoPlayerState.nextContentIndex = 2;

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('contentIsPlaylist');

      expect(mockRenderer.contentIsPlaylist).toBe(true);
      expect(mockRenderer.contentIndex).toBe(1);
      expect(mockRenderer.nextContentIndex).toBe(2);
    });

    it('should warn when renderer is not available', () => {
      (videoPlayer as any).renderer = undefined;
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      (videoPlayer as any).toggleVideoPlayerStateObserver(true);

      const addObserverSpy = vi.spyOn(mockVideoPlayerState, 'addObserver');
      (videoPlayer as any).toggleVideoPlayerStateObserver(true);
      const observerCallback = addObserverSpy.mock.calls[0][2] as (field: string) => void;

      observerCallback('control');

      expect(consoleWarnSpy).toHaveBeenCalledWith('>>>> PLAYER STATE CHANGE: No renderer available');
      consoleWarnSpy.mockRestore();
    });
  });

  describe('render', () => {
    beforeEach(() => {
      (videoPlayer as any).renderer = mockRenderer;
    });

    it('should remove control and seek from changes', () => {
      const changes: any = {
        control: VideoControl.Play,
        seek: 42.5,
        width: 1920
      };

      videoPlayer.render(changes);

      expect(changes.control).toBeUndefined();
      expect(changes.seek).toBeUndefined();
      expect(changes.width).toBe(1920);
    });

    it('should route playbackSpeed changes through shared state to the renderer', () => {
      const changes: any = {
        playbackSpeed: 1.5,
      };

      videoPlayer.render(changes);

      expect(changes.playbackSpeed).toBeUndefined();
      expect(mockVideoPlayerState.playbackSpeed).toBe(1.5);
      expect(mockRenderer.playbackSpeed).toBe(1.5);
    });

    it('should sync shared playbackSpeed to the renderer in render', () => {
      mockVideoPlayerState.playbackSpeed = 2;

      videoPlayer.render({});

      expect(mockRenderer.playbackSpeed).toBe(2);
    });

    it('should build and set DRM agent when content changes', () => {
      const content: ISGNContentNode = {
        url: 'http://example.com/video.mpd',
        drmHeaders: { 'X-Custom': 'value' }
      } as any;

      const changes: any = {
        content
      };

      videoPlayer.render(changes);

      expect(createObjectSpy).toHaveBeenCalledWith('roHttpAgent');
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('replaces client credentials with supplied headers and preserves them when headers are absent', () => {
      const firstHeaders = { Authorization: 'Bearer first-backend-credential' };
      const secondHeaders = { 'X-Playback-Token': 'second-backend-credential' };
      const firstAgent = { SetHeaders: vi.fn(), SetCertificatesFile: vi.fn() };
      const secondAgent = { SetHeaders: vi.fn(), SetCertificatesFile: vi.fn() };
      createObjectSpy.mockReturnValueOnce(firstAgent).mockReturnValueOnce(secondAgent);

      videoPlayer.render({ content: createContentNode({ url: 'https://example.com/one.mpd', drmHeaders: firstHeaders }) } as any);
      expect(mockRenderer.drmHttpAgent).toBe(firstAgent);
      expect(firstAgent.SetHeaders).toHaveBeenCalledWith(firstHeaders);

      videoPlayer.render({ content: createContentNode({ url: 'https://example.com/two.mpd', drmHeaders: secondHeaders }) } as any);
      expect(mockRenderer.drmHttpAgent).toBe(secondAgent);
      expect(secondAgent.SetHeaders).toHaveBeenCalledWith(secondHeaders);
      expect(secondAgent.SetCertificatesFile).toHaveBeenCalledWith('common:/certs/ca-bundle.crt');

      videoPlayer.render({ content: createContentNode({ url: 'https://example.com/three.mpd' }) } as any);
      expect(mockRenderer.drmHttpAgent).toBe(secondAgent);
    });

    it('preserves client credentials when content is removed', () => {
      mockRenderer.drmHttpAgent = mockDrmAgent;

      videoPlayer.render({ content: undefined } as any);

      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('does not mutate caller-owned content live semantics', () => {
      mockVideoPlayerState.isLive = true;
      const content = createContentNode({
        url: 'https://example.com/vod.m3u8',
        live: false,
      });

      videoPlayer.render({ content } as any);

      expect(content.live).toBe(false);
      expect(mockRenderer.update).toHaveBeenCalledWith(expect.objectContaining({
        content: expect.objectContaining({ live: false }),
      }));
    });

    it('should apply pending control command when renderer becomes available', () => {
      mockVideoPlayerState.control = VideoControl.Play;
      (videoPlayer as any).renderer = undefined;

      const changes: any = {};
      videoPlayer.render(changes);

      // Renderer should be created
      (videoPlayer as any).renderer = mockRenderer;
      videoPlayer.render({});

      expect(mockRenderer.control).toBe(VideoControl.Play);
    });

    it('should apply pending seek command when renderer becomes available', () => {
      mockVideoPlayerState.seek = 42.5;
      (videoPlayer as any).renderer = undefined;

      const changes: any = {};
      videoPlayer.render(changes);

      // Renderer should be created
      (videoPlayer as any).renderer = mockRenderer;
      videoPlayer.render({});

      expect(mockRenderer.seek).toBe(42.5);
    });

    it('should apply pending subtitleTrack command when renderer becomes available', () => {
      mockVideoPlayerState.subtitleTrack = 'eng';
      (mockRenderer as any).subtitleTrack = undefined;

      videoPlayer.render({});

      expect(mockRenderer.subtitleTrack).toBe('eng');
    });

    it('should apply pending audioTrack command when renderer becomes available', () => {
      mockVideoPlayerState.audioTrack = 'eng';
      (mockRenderer as any).audioTrack = undefined;

      videoPlayer.render({});

      expect(mockRenderer.audioTrack).toBe('eng');
    });

    it('should not apply control if already set', () => {
      mockVideoPlayerState.control = VideoControl.Play;
      mockRenderer.control = VideoControl.Play;

      videoPlayer.render({});

      // Should not call setter again
      expect(mockRenderer.control).toBe(VideoControl.Play);
    });

    it('should re-apply pending control when content url changes', () => {
      const controlWrites: VideoControl[] = [];
      let controlValue = VideoControl.Play;
      Object.defineProperty(mockRenderer, 'control', {
        configurable: true,
        get: () => controlValue,
        set: (value: VideoControl) => {
          controlWrites.push(value);
          controlValue = value;
        },
      });
      mockVideoPlayerState.control = VideoControl.Play;

      videoPlayer.render({
        content: createContentNode({
          url: 'https://example.com/video.m3u8',
        }),
      } as any);

      expect(controlWrites).toEqual([VideoControl.None, VideoControl.Play]);
      expect(mockRenderer.control).toBe(VideoControl.Play);
    });

    it('should not re-apply pending control when the content url is unchanged', () => {
      const controlWrites: VideoControl[] = [];
      let controlValue = VideoControl.Play;
      Object.defineProperty(mockRenderer, 'control', {
        configurable: true,
        get: () => controlValue,
        set: (value: VideoControl) => {
          controlWrites.push(value);
          controlValue = value;
        },
      });
      mockVideoPlayerState.control = VideoControl.Play;
      const content = createContentNode({
        url: 'https://example.com/video.m3u8',
      });

      videoPlayer.render({ content } as any);
      controlWrites.length = 0;
      const unchangedContentRender: any = { content: createContentNode({ url: content.url }) };
      videoPlayer.render(unchangedContentRender);

      expect(controlWrites).toEqual([]);
      expect(mockRenderer.control).toBe(VideoControl.Play);
      expect(unchangedContentRender.content).toBeDefined();
    });

    it('should keep same-url content updates when metadata changes', () => {
      const content = createContentNode({
        url: 'https://example.com/video.mpd',
      });
      const updatedContent = createContentNode({
        url: content.url,
        drmHeaders: { 'X-Custom': 'updated' },
      });
      const unchangedContentRender: any = { content: updatedContent };

      videoPlayer.render({ content } as any);
      mockRenderer.drmHttpAgent = undefined;
      videoPlayer.render(unchangedContentRender);

      expect(unchangedContentRender.content).toBe(updatedContent);
      expect(createObjectSpy).toHaveBeenCalledWith('roHttpAgent');
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('should not apply seek if already set', () => {
      mockVideoPlayerState.seek = 42.5;
      mockRenderer.seek = 42.5;

      videoPlayer.render({});

      // Should not call setter again
      expect(mockRenderer.seek).toBe(42.5);
    });

    it('should not apply control if control is None', () => {
      mockVideoPlayerState.control = VideoControl.None;
      mockRenderer.control = VideoControl.Pause;

      videoPlayer.render({});

      // Should not change renderer control
      expect(mockRenderer.control).toBe(VideoControl.Pause);
    });

    it('should not apply subtitleTrack if already set', () => {
      mockVideoPlayerState.subtitleTrack = 'eng';
      mockRenderer.subtitleTrack = 'eng';

      videoPlayer.render({});

      // Should not call setter again
      expect(mockRenderer.subtitleTrack).toBe('eng');
    });

    it('should not apply audioTrack if already set', () => {
      mockVideoPlayerState.audioTrack = 'eng';
      mockRenderer.audioTrack = 'eng';

      videoPlayer.render({});

      // Should not call setter again
      expect(mockRenderer.audioTrack).toBe('eng');
    });

    it('should apply globalCaptionMode when set and differs from renderer', () => {
      videoPlayer.globalCaptionMode = VideoCaptionMode.On;
      (mockRenderer as any).globalCaptionMode = undefined;

      videoPlayer.render({});

      expect(mockRenderer.globalCaptionMode).toBe(VideoCaptionMode.On);
    });

    it('should not apply globalCaptionMode when already set on renderer', () => {
      videoPlayer.globalCaptionMode = VideoCaptionMode.On;
      (mockRenderer as any).globalCaptionMode = VideoCaptionMode.On;

      videoPlayer.render({});

      expect(mockRenderer.globalCaptionMode).toBe(VideoCaptionMode.On);
    });

    it('should not apply globalCaptionMode when view globalCaptionMode is undefined', () => {
      videoPlayer.globalCaptionMode = undefined;
      (mockRenderer as any).globalCaptionMode = VideoCaptionMode.Off;

      videoPlayer.render({});

      expect(mockRenderer.globalCaptionMode).toBe(VideoCaptionMode.Off);
    });
  });

  describe('buildDrmAgent', () => {
    it('should create DRM agent with headers', () => {
      const drmHeaders = { 'X-Custom': 'value', 'Authorization': 'Bearer token' };
      const agent = (videoPlayer as any).buildDrmAgent(drmHeaders);

      expect(createObjectSpy).toHaveBeenCalledWith('roHttpAgent');
      expect(mockDrmAgent.SetHeaders).toHaveBeenCalledWith(drmHeaders);
      expect(mockDrmAgent.SetCertificatesFile).toHaveBeenCalledWith('common:/certs/ca-bundle.crt');
      expect(mockDrmAgent.InitClientCertificates).not.toHaveBeenCalled();
      expect(agent).toBe(mockDrmAgent);
    });

    it('should return undefined when no headers provided', () => {
      createObjectSpy.mockClear();
      const agent = (videoPlayer as any).buildDrmAgent(undefined);

      const roHttpAgentCalls = createObjectSpy.mock.calls.filter(call => call[0] === 'roHttpAgent');
      expect(roHttpAgentCalls.length).toBe(0);
      expect(agent).toBeUndefined();
    });

    it('should return undefined when headers is null', () => {
      createObjectSpy.mockClear();
      const agent = (videoPlayer as any).buildDrmAgent(null);

      const roHttpAgentCalls = createObjectSpy.mock.calls.filter(call => call[0] === 'roHttpAgent');
      expect(roHttpAgentCalls.length).toBe(0);
      expect(agent).toBeUndefined();
    });
  });

  describe('configurePlayerDRM', () => {
    it('should configure DRM when content has drmHeaders', () => {
      const content: ISGNContentNode = {
        url: 'http://example.com/video.mpd',
        drmHeaders: { 'X-Custom': 'value' }
      } as any;
      videoPlayer.content = content;
      createObjectSpy.mockClear();

      (videoPlayer as any).configurePlayerDRM(mockRenderer);

      expect(createObjectSpy).toHaveBeenCalledWith('roHttpAgent');
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('should not configure DRM when content has no drmHeaders', () => {
      mockRenderer.drmHttpAgent = mockDrmAgent;
      const content: ISGNContentNode = {
        url: 'http://example.com/video.mpd'
      } as any;
      videoPlayer.content = content;
      createObjectSpy.mockClear();

      (videoPlayer as any).configurePlayerDRM(mockRenderer);

      const roHttpAgentCalls = createObjectSpy.mock.calls.filter(call => call[0] === 'roHttpAgent');
      expect(roHttpAgentCalls.length).toBe(0);
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });

    it('should not configure DRM when content is undefined', () => {
      mockRenderer.drmHttpAgent = mockDrmAgent;
      videoPlayer.content = undefined;
      createObjectSpy.mockClear();

      (videoPlayer as any).configurePlayerDRM(mockRenderer);

      const roHttpAgentCalls = createObjectSpy.mock.calls.filter(call => call[0] === 'roHttpAgent');
      expect(roHttpAgentCalls.length).toBe(0);
      expect(mockRenderer.drmHttpAgent).toBe(mockDrmAgent);
    });
  });
});
