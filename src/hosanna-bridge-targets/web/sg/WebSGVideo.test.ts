/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest';
import { WebSGVideo } from './WebSGVideo';
import { VideoControl, VideoErrorCode, VideoState, VideoCaptionMode } from '../../common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { addWebGlobals } from './sg-global-functions-web';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';
import { createWebVideoCastController } from '../lib/video/cast/createWebVideoCastController';

const castControllerFactoryMock = vi.hoisted(() => vi.fn((): any => ({
  kind: 'none' as const,
  isSupported: vi.fn().mockReturnValue(false),
  isAvailable: vi.fn().mockReturnValue(false),
  showPicker: vi.fn().mockResolvedValue(undefined),
  loadMedia: vi.fn().mockResolvedValue(undefined),
  play: vi.fn().mockResolvedValue(undefined),
  pause: vi.fn().mockResolvedValue(undefined),
  seek: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn().mockResolvedValue(undefined),
  onAvailabilityChanged: vi.fn(),
  onRouteChanged: vi.fn(),
  destroy: vi.fn(),
})));

let mockApp: BaseApp;

// Mock platform modules before other imports
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-bridge-lib/decorators', () => ({
  inject: () => () => { },  // Stub inject decorator
  injectFlag: () => () => { },  // Stub injectFlag decorator
  injectObservable: () => () => { },  // Stub injectObservable decorator
  injectState: () => () => { },  // Stub injectState decorator
  sgField: (target: any, propertyKey: string) => { },  // Stub sgField decorator
  sgFieldReadOnly: (target: any, propertyKey: string) => { },  // Stub sgFieldReadOnly decorator
  platformGlobal: vi.fn(),  // Stub platformGlobal if needed
}));

// Mock hls.js
vi.mock('hls.js', async () => {
  class FakeHls {
    static Events = {
      MEDIA_ATTACHED: 'MEDIA_ATTACHED',
      MANIFEST_LOADING: 'MANIFEST_LOADING',
      MANIFEST_PARSED: 'MANIFEST_PARSED',
      ERROR: 'ERROR',
    };
    private handlers = new Map<string, ((...args: any[]) => void)[]>();
    public cfg: any;
    config = { debug: false };

    constructor(cfg?: any) { this.cfg = cfg; }
    on(evt: string, cb: (...args: any[]) => void) {
      const arr = this.handlers.get(evt) || [];
      arr.push(cb);
      this.handlers.set(evt, arr);
    }
    off(evt: string, cb: (...args: any[]) => void) {
      const arr = this.handlers.get(evt) || [];
      this.handlers.set(evt, arr.filter(f => f !== cb));
    }
    attachMedia() { /* no-op */ }
    loadSource() { /* no-op */ }
    stopLoad() { /* no-op */ }
    detachMedia() { /* no-op */ }
    destroy() { /* no-op */ }
  }
  return { default: FakeHls, Events: FakeHls.Events };
});

// Mock dashjs
vi.mock('dashjs', async () => {
  class FakeMediaPlayer {
    static events = {
      MANIFEST_LOADED: 'MANIFEST_LOADED',
      ERROR: 'ERROR',
    };
    updateSettings = vi.fn();
    setProtectionData = vi.fn();
    initialize = vi.fn();
    attachSource = vi.fn();
    reset = vi.fn();
    destroy = vi.fn();
  }
  return {
    default: {
      MediaPlayer: () => ({
        create: () => new FakeMediaPlayer(),
        events: FakeMediaPlayer.events,
      }),
    },
  };
});

// Mock HlsManager (includes track APIs for subtitle/audio)
vi.mock('../lib/video/hls/HlsManager', () => ({
  HlsManager: vi.fn().mockImplementation((options: any) => {
    const mockManager = {
      load: vi.fn(),
      destroy: vi.fn(),
      options,
      getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
      getCurrentSubtitleTrack: vi.fn().mockReturnValue(''),
      selectSubtitleTrack: vi.fn().mockReturnValue(true),
      setSubtitleDisplay: vi.fn(),
      getAvailableAudioTracks: vi.fn().mockReturnValue([]),
      getCurrentAudioTrack: vi.fn().mockReturnValue(''),
      selectAudioTrack: vi.fn().mockReturnValue(true),
    };
    return mockManager;
  }),
}));

// Mock DashManager (includes track APIs for subtitle/audio)
vi.mock('../lib/video/dash/DashManager', () => ({
  DashManager: vi.fn().mockImplementation((_video: HTMLVideoElement, opts: any) => {
    const mockManager = {
      initialize: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn().mockResolvedValue(undefined),
      opts,
      getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
      getCurrentSubtitleTrack: vi.fn().mockReturnValue(''),
      selectSubtitleTrack: vi.fn().mockReturnValue(true),
      setSubtitleDisplay: vi.fn(),
      getAvailableAudioTracks: vi.fn().mockReturnValue([]),
      getCurrentAudioTrack: vi.fn().mockReturnValue(''),
      selectAudioTrack: vi.fn().mockReturnValue(true),
    };
    return mockManager;
  }),
}));

// Mock DRMDialog
vi.mock('../lib/video/DRMDialog', () => ({
  DRMDialog: vi.fn((options: any) => options),
}));

// Mock url utils
vi.mock('../utils/url-utils', () => ({
  isHlsUrl: vi.fn((url: string) => url.includes('.m3u8') || url.includes('hls')),
  isDashUrl: vi.fn((url: string) => url.includes('.mpd') || url.includes('dash')),
}));

// Mock image utils
vi.mock('@hs-src/hosanna-ui/lib/image-utils', () => ({
  normalizePkgUri: vi.fn((uri: string | undefined) => uri),
}));

vi.mock('../lib/video/cast/createWebVideoCastController', () => ({
  createWebVideoCastController: castControllerFactoryMock,
}));

// Mock window.confirm
global.confirm = vi.fn().mockReturnValue(true);

function makeFakeVideoElement(): HTMLVideoElement {
  let _src = ''; // Use closure variable to track src
  const video: any = {
    paused: true,
    currentTime: 0,
    duration: 100,
    muted: false,
    loop: false,
    autoplay: false,
    controls: false,
    get src() { return _src; },
    set src(value: string) { _src = value; },
    style: {} as CSSStyleDeclaration,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setAttribute: vi.fn(),
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(),
    load: vi.fn(),
    removeAttribute: vi.fn(),
    error: null,
    tagName: 'VIDEO',
  } as unknown as HTMLVideoElement;
  return video;
}

function setTimeRanges(video: HTMLVideoElement, key: 'seekable' | 'buffered', ranges: Array<[number, number]>): void {
  Object.defineProperty(video, key, {
    configurable: true,
    value: {
      length: ranges.length,
      start: (index: number) => ranges[index][0],
      end: (index: number) => ranges[index][1],
    },
  });
}

function makePlaylistContent(urls: string[]): any {
  const children = urls.map((url, index) => ({
    id: `playlist-item-${index}`,
    url,
    title: `Playlist item ${index + 1}`,
  }));
  return {
    id: 'playlist',
    children,
    getChildren: vi.fn((_count: number, start: number) => children.slice(start)),
    getChildCount: vi.fn(() => children.length),
  };
}

function getActiveSlotVideo(video: WebSGVideo): HTMLVideoElement {
  const active = video['activePlaylistSlot']?.video;
  if (!active) throw new Error('Expected an active Browser video slot');
  return active;
}

beforeAll(() => {
  // Mock window.location for isLocalUri and setTimeout
  global.window = {
    location: {
      href: 'http://localhost:3000',
      origin: 'http://localhost:3000',
    },
    navigator: {
      userAgent: '',
    },
    setTimeout: vi.fn((fn: () => void, delay: number) => {
      return setTimeout(fn, delay);
    }),
    clearTimeout: vi.fn((id: number) => {
      clearTimeout(id);
    }),
  } as any;

  // Define a mock document with a cookie property
  global.document = {
    cookie: 'example.com/path1=cookie1; example.com/path2=cookie2; another.com/path1=cookie3',
    body: {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    },
  } as unknown as Document;

  (AppUtils.instance as any).__hs_global = {
    __hs_container: {},
  };
  addWebGlobals();

  global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
    if (tagName === 'video') {
      return makeFakeVideoElement();
    }
    return {
      tagName,
      style: {} as CSSStyleDeclaration,
      appendChild: vi.fn(),
      remove: vi.fn(),
      removeChild: vi.fn(),
      setAttribute: vi.fn(),
      children: [] as any[],
      querySelector: vi.fn(),
      parentElement: null,
    };
  });

  mockApp = {
    showDialog: vi.fn(),
  } as unknown as BaseApp;

  prepareUITestEnv({
    __hs_container: { viewManager: new class { }(), app: mockApp },
    __hs_ioc: {
      resolve: vi.fn().mockImplementation((key: string) => {
        if (key === 'focusManager') {
          return {
            setFocus: vi.fn(),
            focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) }
          };
        }
        if (key === 'app') {
          return mockApp;
        }
        return undefined;
      })
    }
  });
});

describe('WebSGVideo', () => {
  let video: WebSGVideo;
  let mockVideoElement: HTMLVideoElement;

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({});
    (globalThis as any).GetGlobalAA().__hs_container = { app: mockApp };
    _resetCachedDpiScale();
    vi.clearAllMocks();
    castControllerFactoryMock.mockReturnValue({
      kind: 'none',
      isSupported: vi.fn().mockReturnValue(false),
      isAvailable: vi.fn().mockReturnValue(false),
      showPicker: vi.fn().mockResolvedValue(undefined),
      loadMedia: vi.fn().mockResolvedValue(undefined),
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn().mockResolvedValue(undefined),
      seek: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      onAvailabilityChanged: vi.fn(),
      onRouteChanged: vi.fn(),
      destroy: vi.fn(),
    });

    // Re-setup document.createElement mock after clearing
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      if (tagName === 'video') {
        return makeFakeVideoElement();
      }
      return {
        tagName,
        style: {} as CSSStyleDeclaration,
        appendChild: vi.fn(),
        remove: vi.fn(),
        removeChild: vi.fn(),
        setAttribute: vi.fn(),
        children: [] as any[],
        querySelector: vi.fn(),
        parentElement: null,
      };
    });

    video = new WebSGVideo();
    video.boundView = {
      registerControlWithKnownError: vi.fn(),
      clearErrorByErrorField: vi.fn(),
    } as any;
    video.mount();
    video.render();
    mockVideoElement = video['videoElement']!;
  });

  afterEach(() => {
    vi.clearAllTimers();
  });

  describe('handleVideoError empty-src guard', () => {
    const setError = (code: number, message = 'err') => {
      (mockVideoElement as any).error = { code, message };
    };

    it('ignores the phantom empty-src error while a source reconfigure is in progress', () => {
      setError(4, 'MEDIA_ELEMENT_ERROR: Empty src attribute');
      (mockVideoElement as any).currentSrc = '';
      video['reconfigureInProgress'] = true;

      video['handleVideoError']();

      expect(video.state).not.toBe(VideoState.Error);
    });

    it('ignores the phantom empty-src error when no source is attached yet', () => {
      setError(4, 'MEDIA_ELEMENT_ERROR: Empty src attribute');
      (mockVideoElement as any).currentSrc = '';
      video['reconfigureInProgress'] = false;

      video['handleVideoError']();

      expect(video.state).not.toBe(VideoState.Error);
    });

    it('still reports a genuine src-not-supported error once a source is attached', () => {
      setError(4, 'MEDIA_ELEMENT_ERROR: Format error');
      (mockVideoElement as any).currentSrc = 'https://example.com/bad.mp4';
      video['reconfigureInProgress'] = false;

      video['handleVideoError']();

      expect(video.state).toBe(VideoState.Error);
    });

    it('still reports non-src errors (e.g. decode) regardless of source state', () => {
      setError(3, 'MEDIA_ERR_DECODE');
      (mockVideoElement as any).currentSrc = '';
      video['reconfigureInProgress'] = false;

      video['handleVideoError']();

      expect(video.state).toBe(VideoState.Error);
    });
  });

  describe('Initialization', () => {
    it('should initialize with default values', () => {
      expect(video.state).toBe(VideoState.Stopped);
      expect(video.loop).toBe(false);
      expect(video.mute).toBe(false);
      expect(video.width).toBe(1920);
      expect(video.height).toBe(1080);
      expect(video.errorCode).toBe(VideoErrorCode.NoError);
      expect(video.thumbnailTiles).toEqual({});
      // VideoCaptionMode.Off might be a string enum value
      expect([0, 'Off']).toContain(video.globalCaptionMode);
      expect(video.suppressCaptions).toBe(false);
    });

    it('should initialize with empty audio and subtitle track state', () => {
      expect(video.availableSubtitleTracks).toEqual([]);
      expect(video.availableAudioTracks).toEqual([]);
      expect(video.currentSubtitleTrack).toBe('');
      expect(video.currentAudioTrack).toBe('');
      expect(video.subtitleTrack).toBe('');
      expect(video.audioTrack).toBe('');
    });

    it('should create video element on render', () => {
      expect(video['videoElement']).toBeDefined();
      expect(mockVideoElement).toBeDefined();
    });

    it('should setup video properties correctly', () => {
      expect(mockVideoElement.controls).toBe(false);
      expect(mockVideoElement.muted).toBe(false);
    });

    it('stretches video content to match ScaleToFill poster sizing', () => {
      expect(mockVideoElement.style.objectFit).toBe('fill');
    });

    it('does not set HTML autoplay when Hosanna state is playing', () => {
      mockVideoElement.autoplay = false;

      video.state = VideoState.Playing;
      video.render();

      expect(mockVideoElement.autoplay).toBe(false);
    });

    it('should allow AirPlay on the underlying video element', () => {
      expect(mockVideoElement.setAttribute).toHaveBeenCalledWith('x-webkit-airplay', 'allow');
    });

    it('should keep mobile Safari playback inline', () => {
      expect(mockVideoElement.playsInline).toBe(true);
      expect(mockVideoElement.setAttribute).toHaveBeenCalledWith('playsinline', '');
      expect(mockVideoElement.setAttribute).toHaveBeenCalledWith('webkit-playsinline', '');
    });

    it('should initialize unsupported cast state defensively', () => {
      expect(video.castKind).toBe('none');
      expect(video.castAvailable).toBe(false);
      expect(video.castActive).toBe(false);
    });

    it('should default playbackSpeed to normal speed', () => {
      expect(video.playbackSpeed).toBe(1);
    });

    it('should apply playbackSpeed to the video element', () => {
      video.playbackSpeed = 1.5;

      expect(video.playbackSpeed).toBe(1.5);
      expect(mockVideoElement.playbackRate).toBe(1.5);
      expect(mockVideoElement.defaultPlaybackRate).toBe(1.5);
    });

    it('should ignore invalid playbackSpeed values', () => {
      video.playbackSpeed = 1.5;
      video.playbackSpeed = 0;

      expect(video.playbackSpeed).toBe(1);
      expect(mockVideoElement.playbackRate).toBe(1);

      video.playbackSpeed = NaN as any;
      expect(video.playbackSpeed).toBe(1);
    });

    it('should re-apply playbackSpeed when video properties are updated', () => {
      video.playbackSpeed = 2;
      mockVideoElement.playbackRate = 1; // simulate a reset on the element

      video.render();

      expect(mockVideoElement.playbackRate).toBe(2);
    });

    it('scales inner video element dimensions when DPI is scaled', () => {
      (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
      _resetCachedDpiScale();

      video.width = 320;
      video.height = 180;
      video.render();

      expect(video.div!.style.width).toBe('640px');
      expect(mockVideoElement.style.width).toBe('640px');
      expect(mockVideoElement.style.height).toBe('360px');
    });
  });

  describe('Content Change Detection', () => {
    it('should detect content URL changes', () => {
      // Reset currentContentUri to ensure clean state
      video['currentContentUri'] = undefined;

      video.content = { url: 'http://example.com/video1.m3u8' } as any;
      const hasChanged1 = video['hasContentChanged']();
      expect(hasChanged1).toBe(true);

      video.content = { url: 'http://example.com/video2.m3u8' } as any;
      const hasChanged2 = video['hasContentChanged']();
      expect(hasChanged2).toBe(true);

      const hasChanged3 = video['hasContentChanged']();
      expect(hasChanged3).toBe(false); // Same URL
    });

    it('reconfigures a same-URL slot when its sidecar caption metadata changes', async () => {
      const firstTrack = {
        Description: 'English', Language: 'eng', TrackName: 'https://example.com/first.vtt',
        HasAccessibilityDescription: false, HasAccessibilityCaption: true, HasAccessibilitySign: false,
      };
      const secondTrack = { ...firstTrack, TrackName: 'https://example.com/replacement.vtt' };
      video.content = { url: 'https://example.com/movie.mp4', subtitleTracks: [firstTrack] } as any;
      await video['setSourceForMedia']();
      const activeSlot = video['activePlaylistSlot']!;
      const load = vi.spyOn(activeSlot, 'load');

      const replacement = { url: 'https://example.com/movie.mp4', subtitleTracks: [secondTrack] } as any;
      video.content = replacement;
      video.render();

      await vi.waitFor(() => expect(load).toHaveBeenCalledWith(replacement, 0, 'active', expect.any(Object)));
      await video['playlistSlotAssignmentQueue'];
      expect(video.availableSubtitleTracks).toEqual([secondTrack]);
    });

    it('should prevent reconfiguration during in-progress reconfiguration', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');
      vi.clearAllMocks();
      const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => { });

      video['reconfigureInProgress'] = true;
      video.content = { url: 'http://example.com/video.m3u8' } as any;

      await video['setSourceForMedia']();

      // Should return early when reconfigureInProgress is true
      expect(consoleInfoSpy).toHaveBeenCalledWith('setSourceForMedia suppressed: reconfiguration in progress');
      expect(HlsManager).not.toHaveBeenCalled();
      consoleInfoSpy.mockRestore();
    });

    it('routes content assigned during slot teardown back through playlist slots', async () => {
      const content = { url: 'http://example.com/video.m3u8' } as any;
      video.content = undefined;
      video['reconfigureInProgress'] = false;
      vi.spyOn(video as any, 'destroyPlaylistSlots').mockImplementation(async () => {
        video.content = content;
      });
      const configurePlaylistSlots = vi.spyOn(video as any, 'configurePlaylistSlots').mockResolvedValue(undefined);
      const handleHls = vi.spyOn(video as any, 'handleHls').mockResolvedValue(undefined);

      await video['setSourceForMedia']();

      expect(configurePlaylistSlots).toHaveBeenCalledOnce();
      expect(handleHls).not.toHaveBeenCalled();
      expect(video['currentContentUri']).toBe(video['getContentSignature']());
    });

    it('does not configure late content after slot teardown outlives unmount', async () => {
      await vi.waitFor(() => expect(video['reconfigureInProgress']).toBe(false));
      let finishTeardown: () => void = () => { };
      const teardown = new Promise<void>((resolve) => {
        finishTeardown = resolve;
      });
      vi.spyOn(video as any, 'destroyPlaylistSlots').mockReturnValue(teardown);
      const configurePlaylistSlots = vi.spyOn(video as any, 'configurePlaylistSlots').mockResolvedValue(undefined);
      const mount = vi.spyOn(video, 'mount');

      video.content = undefined;
      const sourceConfiguration = video['setSourceForMedia']();
      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video.unmount();
      finishTeardown();
      await sourceConfiguration;

      expect(configurePlaylistSlots).not.toHaveBeenCalled();
      expect(mount).not.toHaveBeenCalled();
      expect(video.div).toBeUndefined();
      expect(video['reconfigureInProgress']).toBe(false);
    });

    it('keeps remounted source work in progress when stale playlist setup completes', async () => {
      await vi.waitFor(() => expect(video['reconfigureInProgress']).toBe(false));
      let finishStaleConfiguration: () => void = () => { };
      let finishCurrentConfiguration: () => void = () => { };
      const staleConfiguration = new Promise<void>((resolve) => {
        finishStaleConfiguration = resolve;
      });
      const currentConfiguration = new Promise<void>((resolve) => {
        finishCurrentConfiguration = resolve;
      });
      const configurePlaylistSlots = vi.spyOn(video as any, 'configurePlaylistSlots')
        .mockReturnValueOnce(staleConfiguration)
        .mockReturnValueOnce(currentConfiguration);

      video.content = { url: 'http://example.com/stale.m3u8' } as any;
      const staleSourceWork = video['setSourceForMedia']();
      video.unmount();
      video.mount();
      video.content = { url: 'http://example.com/current.m3u8' } as any;
      const currentSourceWork = video['setSourceForMedia']();
      expect(video['reconfigureInProgress']).toBe(true);

      finishStaleConfiguration();
      await staleSourceWork;

      expect(configurePlaylistSlots).toHaveBeenCalledTimes(2);
      expect(video['reconfigureInProgress']).toBe(true);

      finishCurrentConfiguration();
      await currentSourceWork;
      expect(video['reconfigureInProgress']).toBe(false);
    });

    it('should clear content and reset state when content URL is empty', async () => {
      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      video.availableSubtitleTracks = [{ TrackName: 'en', Description: 'English', Language: 'eng' }] as any;
      video.availableAudioTracks = [{ Track: 'a1', Name: 'English', Language: 'en' }] as any;
      video.currentSubtitleTrack = 'en';
      video.currentAudioTrack = 'a1';

      video.content = { url: '' } as any;
      await video['setSourceForMedia']();

      expect(video.availableSubtitleTracks).toEqual([]);
      expect(video.availableAudioTracks).toEqual([]);
      expect(video.currentSubtitleTrack).toBe('');
      expect(video.currentAudioTrack).toBe('');
      expect(mockVideoElement.removeAttribute).toHaveBeenCalledWith('src');
      expect(mockVideoElement.load).toHaveBeenCalled();
    });

    it('should reset content state when loading new content', async () => {
      video.availableSubtitleTracks = [{ TrackName: 'old', Description: 'Old', Language: 'eng' }] as any;
      video.availableAudioTracks = [{ Track: 'old', Name: 'Old', Language: 'en' }] as any;
      video['reconfigureInProgress'] = false;

      video.content = { url: 'http://example.com/video2.m3u8' } as any;
      await video['setSourceForMedia']();

      // resetContentState is called at start of setSourceForMedia for new content
      expect(video.availableSubtitleTracks).toEqual([]);
      expect(video.availableAudioTracks).toEqual([]);
    });
  });

  describe('HLS Content Handling', () => {
    it('should handle HLS URLs with HlsManager', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');
      vi.clearAllMocks();

      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();

      expect(HlsManager).toHaveBeenCalled();
      const managerInstance = (HlsManager as any).mock.results[0].value;
      expect(managerInstance.load).toHaveBeenCalledWith('http://example.com/video.m3u8');
    });

    it('should keep tmp HLS playlist URLs on the HLS path even when web filesystem resolution returns a blob URL', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');
      const { normalizePkgUri } = await import('@hs-src/hosanna-ui/lib/image-utils');
      vi.clearAllMocks();
      vi.mocked(normalizePkgUri).mockReturnValueOnce('blob:resolved-playlist');

      video.content = { url: 'tmp:/live-playlist/session.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();

      expect(HlsManager).toHaveBeenCalled();
      const managerInstance = (HlsManager as any).mock.results[0].value;
      expect(managerInstance.load).toHaveBeenCalledWith('tmp:/live-playlist/session.m3u8');
      expect(getActiveSlotVideo(video).src).not.toBe('blob:resolved-playlist');
    });

    it('should destroy existing HlsManager before creating new one', async () => {
      const mockDestroy = vi.fn();
      video['hlsMgr'] = { destroy: mockDestroy } as any;

      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleHls']('http://example.com/video.m3u8');

      expect(mockDestroy).toHaveBeenCalled();
    });

    it('should report DRM issues via video error state', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');

      let hlsManagerInstance: any;
      (HlsManager as any).mockImplementation((options: any) => {
        const mockManager = {
          load: vi.fn().mockImplementation(async () => {
            // Simulate DRM issue callback during load
            await Promise.resolve();
            if (options.onDrmIssue) {
              options.onDrmIssue('DRM Error', 'DRM license failed');
            }
          }),
          destroy: vi.fn(),
          options,
        };
        hlsManagerInstance = mockManager;
        return mockManager;
      });

      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleHls']('http://example.com/video.m3u8');

      // Manually trigger load since handleHls calls it with void
      await hlsManagerInstance.load();
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(video.state).toBe(VideoState.Error);
      expect(video.errorStr).toBe('DRM Error');
      expect(video.errorMsg).toBe('DRM license failed');
    });

    it('should report HLS manager load errors via video error state', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');

      let hlsManagerInstance: any;
      (HlsManager as any).mockImplementation((options: any) => {
        const mockManager = {
          load: vi.fn().mockImplementation(async () => {
            await Promise.resolve();
            options.onError?.(new Error('HTTP 403 for http://example.com/video.m3u8'));
          }),
          destroy: vi.fn(),
          options,
        };
        hlsManagerInstance = mockManager;
        return mockManager;
      });

      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleHls']('http://example.com/video.m3u8');

      // handleHls() already invokes load() (intentionally not awaited); just flush
      // the microtask that fires onError instead of triggering the error path twice.
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(hlsManagerInstance.load).toHaveBeenCalledTimes(1);
      expect(video.state).toBe(VideoState.Error);
      expect(video.errorCode).toBe(VideoErrorCode.NetworkError);
      expect(video.errorStr).toBe('HTTP 403 for http://example.com/video.m3u8');
      expect(video.errorMsg).toBe('HTTP 403 for http://example.com/video.m3u8');
    });

    it('should update thumbnailTiles on thumbnail callback', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');
      const mockTiles = { cols: 10, rows: 10 };

      (HlsManager as any).mockImplementation((options: any) => {
        const mockManager = {
          load: vi.fn(),
          destroy: vi.fn(),
          options,
        };
        setTimeout(() => options.onThumbnails(mockTiles), 0);
        return mockManager;
      });

      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleHls']('http://example.com/video.m3u8');

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(video.thumbnailTiles).toEqual(mockTiles);
    });
  });

  describe('DASH Content Handling', () => {
    it('should handle DASH URLs with DashManager', async () => {
      const { DashManager } = await import('../lib/video/dash/DashManager');
      vi.clearAllMocks();

      video.content = { url: 'http://example.com/video.mpd' } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();

      expect(DashManager).toHaveBeenCalled();
      const managerInstance = (DashManager as any).mock.results[0].value;
      expect(managerInstance.initialize).toHaveBeenCalled();
    });

    it('should destroy existing DashManager before creating new one', async () => {
      const mockDestroy = vi.fn().mockResolvedValue(undefined);
      video['dashMgr'] = { destroy: mockDestroy } as any;

      video.content = { url: 'http://example.com/video.mpd' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleDash']('http://example.com/video.mpd');

      expect(mockDestroy).toHaveBeenCalled();
    });

    it('should extract DRM params and headers from content', async () => {
      const { DashManager } = await import('../lib/video/dash/DashManager');
      vi.clearAllMocks();

      const drmParams = { widevine: { serverURL: 'http://license.com' } };
      const drmHeaders = { 'X-Custom': 'value' };
      video.content = {
        url: 'http://example.com/video.mpd',
        drmParams,
        drmHeaders,
      } as any;

      video['reconfigureInProgress'] = false;
      await video['handleDash']('http://example.com/video.mpd');

      const managerInstance = (DashManager as any).mock.results[0].value;
      expect(managerInstance.initialize).toHaveBeenCalledWith(
        'http://example.com/video.mpd',
        drmParams,
        drmHeaders,
        expect.any(Function)
      );
    });

    it('should report DRM issues via video error state for DASH', async () => {
      const { DashManager } = await import('../lib/video/dash/DashManager');
      const mockDashManager = {
        initialize: vi.fn().mockImplementation(async (_url, _params, _headers, onDrmIssue) => {
          // Call the DRM issue callback synchronously during initialization
          if (onDrmIssue) {
            onDrmIssue('DRM Error', 'DRM license failed');
          }
          await Promise.resolve(); // Simulate async completion
        }),
        destroy: vi.fn().mockResolvedValue(undefined),
      };
      // One-shot so the factory implementation (which records opts) resumes for later tests
      (DashManager as any).mockImplementationOnce(() => mockDashManager);

      video.content = { url: 'http://example.com/video.mpd' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleDash']('http://example.com/video.mpd');

      await new Promise(resolve => setTimeout(resolve, 10));

      expect(video.state).toBe(VideoState.Error);
      expect(video.errorStr).toBe('DRM Error');
      expect(video.errorMsg).toBe('DRM license failed');
    });

    it('should report DASH manager errors via video error state', async () => {
      const { DashManager } = await import('../lib/video/dash/DashManager');
      vi.clearAllMocks();

      video.content = { url: 'http://example.com/video.mpd' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleDash']('http://example.com/video.mpd');

      const managerInstance = (DashManager as any).mock.results[0].value;
      managerInstance.opts.onError(new Error('HTTP 403 for http://example.com/video.mpd'));

      expect(video.state).toBe(VideoState.Error);
      expect(video.errorCode).toBe(VideoErrorCode.NetworkError);
      expect(video.errorStr).toBe('HTTP 403 for http://example.com/video.mpd');
      expect(video.errorMsg).toBe('HTTP 403 for http://example.com/video.mpd');
    });
  });

  describe('Audio and Subtitle Tracks', () => {
    it('should delegate subtitle track selection to HlsManager when present', async () => {
      const selectSubtitleTrack = vi.fn().mockReturnValue(true);
      const getCurrentSubtitleTrack = vi.fn().mockReturnValue('webvtt/en');
      video['hlsMgr'] = {
        load: vi.fn(),
        destroy: vi.fn(),
        selectSubtitleTrack,
        getCurrentSubtitleTrack,
        getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
        setSubtitleDisplay: vi.fn(),
        getAvailableAudioTracks: vi.fn().mockReturnValue([]),
        getCurrentAudioTrack: vi.fn().mockReturnValue(''),
        selectAudioTrack: vi.fn().mockReturnValue(true),
      } as any;

      video.subtitleTrack = 'webvtt/en';
      video['applySubtitleTrackSelection']();

      expect(selectSubtitleTrack).toHaveBeenCalledWith('webvtt/en', expect.any(Boolean));
      expect(video.currentSubtitleTrack).toBe('webvtt/en');
    });

    it('should delegate audio track selection to HlsManager when present', async () => {
      const selectAudioTrack = vi.fn().mockReturnValue(true);
      const getCurrentAudioTrack = vi.fn().mockReturnValue('audio-en');
      video['hlsMgr'] = {
        load: vi.fn(),
        destroy: vi.fn(),
        selectSubtitleTrack: vi.fn().mockReturnValue(true),
        getCurrentSubtitleTrack: vi.fn().mockReturnValue(''),
        getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
        setSubtitleDisplay: vi.fn(),
        getAvailableAudioTracks: vi.fn().mockReturnValue([]),
        getCurrentAudioTrack,
        selectAudioTrack,
      } as any;

      video.audioTrack = 'audio-en';
      video['applyAudioTrackSelection']();

      expect(selectAudioTrack).toHaveBeenCalledWith('audio-en');
      expect(video.currentAudioTrack).toBe('audio-en');
    });

    it('should delegate subtitle track selection to DashManager when present', async () => {
      const selectSubtitleTrack = vi.fn().mockReturnValue(true);
      const getCurrentSubtitleTrack = vi.fn().mockReturnValue('dash/0');
      video['dashMgr'] = {
        initialize: vi.fn().mockResolvedValue(undefined),
        destroy: vi.fn().mockResolvedValue(undefined),
        selectSubtitleTrack,
        getCurrentSubtitleTrack,
        getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
        setSubtitleDisplay: vi.fn(),
        getAvailableAudioTracks: vi.fn().mockReturnValue([]),
        getCurrentAudioTrack: vi.fn().mockReturnValue(''),
        selectAudioTrack: vi.fn().mockReturnValue(true),
      } as any;

      video.subtitleTrack = 'dash/0';
      video['applySubtitleTrackSelection']();

      expect(selectSubtitleTrack).toHaveBeenCalledWith('dash/0', expect.any(Boolean));
      expect(video.currentSubtitleTrack).toBe('dash/0');
    });

    it('should call setSubtitleDisplay on HlsManager when caption visibility changes', () => {
      const setSubtitleDisplay = vi.fn();
      video['hlsMgr'] = {
        load: vi.fn(),
        destroy: vi.fn(),
        selectSubtitleTrack: vi.fn().mockReturnValue(true),
        getCurrentSubtitleTrack: vi.fn().mockReturnValue(''),
        getAvailableSubtitleTracks: vi.fn().mockReturnValue([]),
        setSubtitleDisplay,
        getAvailableAudioTracks: vi.fn().mockReturnValue([]),
        getCurrentAudioTrack: vi.fn().mockReturnValue(''),
        selectAudioTrack: vi.fn().mockReturnValue(true),
      } as any;

      video.globalCaptionMode = VideoCaptionMode.On;

      expect(setSubtitleDisplay).toHaveBeenCalledWith(true);
    });

    it('getSubtitleTracksSnapshot should prefer HlsManager when present', async () => {
      const tracks = [{ TrackName: 'webvtt/en', Description: 'English', Language: 'eng' }];
      video['hlsMgr'] = {
        load: vi.fn(),
        destroy: vi.fn(),
        getAvailableSubtitleTracks: vi.fn().mockReturnValue(tracks),
        getCurrentSubtitleTrack: vi.fn().mockReturnValue('webvtt/en'),
      } as any;

      const snapshot = video['getSubtitleTracksSnapshot']();
      expect(snapshot.available).toEqual(tracks);
      expect(snapshot.current).toBe('webvtt/en');
    });

    it('getAudioTracksSnapshot should prefer HlsManager when present', async () => {
      const tracks = [{ Track: 'a1', Name: 'English', Language: 'en' }];
      video['hlsMgr'] = {
        load: vi.fn(),
        destroy: vi.fn(),
        getAvailableAudioTracks: vi.fn().mockReturnValue(tracks),
        getCurrentAudioTrack: vi.fn().mockReturnValue('a1'),
      } as any;

      const snapshot = video['getAudioTracksSnapshot']();
      expect(snapshot.available).toEqual(tracks);
      expect(snapshot.current).toBe('a1');
    });

    it('resetContentState clears content-derived tracks while preserving requested selections', () => {
      video.thumbnailTiles = { cols: 5, rows: 5 } as any;
      video.availableSubtitleTracks = [{ TrackName: 'en' }] as any;
      video.availableAudioTracks = [{ Track: 'a1' }] as any;
      video.currentSubtitleTrack = 'en';
      video.currentAudioTrack = 'a1';
      video['_subtitleTrack'] = 'en';
      video['_audioTrack'] = 'a1';

      video['resetContentState']();

      expect(video.thumbnailTiles).toEqual({});
      expect(video.availableSubtitleTracks).toEqual([]);
      expect(video.availableAudioTracks).toEqual([]);
      expect(video.currentSubtitleTrack).toBe('');
      expect(video.currentAudioTrack).toBe('');
      expect(video['_subtitleTrack']).toBe('en');
      expect(video['_audioTrack']).toBe('a1');
    });

    it('routes a real-node-shaped single item through the shared slot and preserves its sidecar selection', async () => {
      const sidecarTrack = {
        Description: 'English captions',
        Language: 'en',
        TrackName: 'https://example.com/captions.vtt',
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: true,
        HasAccessibilitySign: false,
      };
      const content = {
        url: 'https://example.com/movie.mp4',
        subtitleTracks: [sidecarTrack],
        getChildren: vi.fn().mockReturnValue([]),
      } as any;
      video.content = content;
      video.subtitleTrack = sidecarTrack.TrackName;

      await video['setSourceForMedia']();

      expect(video['getPlaylistItems']()).toEqual([content]);
      expect(video['playlistSlots']).toHaveLength(1);
      expect(video.subtitleTrack).toBe(sidecarTrack.TrackName);
      expect(video.availableSubtitleTracks).toEqual([sidecarTrack]);
      expect(video.currentSubtitleTrack).toBe(sidecarTrack.TrackName);
    });
  });

  describe('Caption visibility', () => {
    it('shouldShowCaptions should return false when suppressCaptions is true', () => {
      video.suppressCaptions = true;
      video.globalCaptionMode = VideoCaptionMode.On;
      expect(video['shouldShowCaptions']()).toBe(false);
    });

    it('shouldShowCaptions should return true when globalCaptionMode is On', () => {
      video.suppressCaptions = false;
      video.globalCaptionMode = VideoCaptionMode.On;
      expect(video['shouldShowCaptions']()).toBe(true);
    });

    it('shouldShowCaptions should return true when WhenMuted and mute is true', () => {
      video.suppressCaptions = false;
      video.globalCaptionMode = VideoCaptionMode.WhenMuted;
      video.mute = true;
      expect(video['shouldShowCaptions']()).toBe(true);
    });

    it('shouldShowCaptions should return false when WhenMuted and mute is false', () => {
      video.suppressCaptions = false;
      video.globalCaptionMode = VideoCaptionMode.WhenMuted;
      video.mute = false;
      expect(video['shouldShowCaptions']()).toBe(false);
    });
  });

  describe('Progressive Video Fallback', () => {
    it('should handle progressive video URLs', async () => {
      video.content = { url: 'http://example.com/video.mp4' } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();

      expect(video['videoElement']).toBeUndefined();
      expect(video['playlistSlots']).toHaveLength(1);
      expect(getActiveSlotVideo(video).src).toBe('http://example.com/video.mp4');
    });
  });

  describe('Web casting', () => {
    it('should delegate showCastPicker to the selected controller', async () => {
      const showPicker = vi.fn().mockResolvedValue(undefined);
      video['castController'] = {
        kind: 'airplay',
        isSupported: vi.fn().mockReturnValue(true),
        isAvailable: vi.fn().mockReturnValue(true),
        showPicker,
      } as any;

      await video.showCastPicker();

      expect(showPicker).toHaveBeenCalled();
      expect(video.castKind).toBe('airplay');
      expect(video.castAvailable).toBe(true);
    });

    it('should not throw when showCastPicker is called on unsupported browsers', async () => {
      await expect(video.showCastPicker()).resolves.toBeUndefined();
      expect(video.castKind).toBe('none');
      expect(video.castAvailable).toBe(false);
    });

    it('should update cast fields from controller callbacks', () => {
      const availabilityCallbacks: Array<(value: boolean) => void> = [];
      const routeCallbacks: Array<(value: boolean) => void> = [];
      video['destroyCastController']();
      video['videoElement'] = mockVideoElement;
      video['castController'] = {
        kind: 'chromecast',
        isSupported: vi.fn().mockReturnValue(true),
        isAvailable: vi.fn().mockReturnValue(false),
        showPicker: vi.fn(),
        onAvailabilityChanged: (callback: (value: boolean) => void) => {
          availabilityCallbacks.push(callback);
          return () => { };
        },
        onRouteChanged: (callback: (value: boolean) => void) => {
          routeCallbacks.push(callback);
          return () => { };
        },
      } as any;

      video['castController'] = undefined;
      vi.spyOn(video as any, 'setupCastController').mockImplementation(function (this: WebSGVideo) {
        this['castController'] = {
          kind: 'chromecast',
          isSupported: vi.fn().mockReturnValue(true),
          isAvailable: vi.fn().mockReturnValue(false),
          showPicker: vi.fn(),
          onAvailabilityChanged: (callback: (value: boolean) => void) => {
            availabilityCallbacks.push(callback);
            return () => { };
          },
          onRouteChanged: (callback: (value: boolean) => void) => {
            routeCallbacks.push(callback);
            return () => { };
          },
        } as any;
        this.castKind = 'chromecast';
        this.castAvailable = false;
        this.castActive = false;
        this['castDisposers'] = [];
        const ad = this['castController']!.onAvailabilityChanged?.((available) => {
          this.castAvailable = available;
          this.castKind = this['castController']?.kind ?? 'none';
        });
        const rd = this['castController']!.onRouteChanged?.((active) => {
          this.castActive = active;
          this.castKind = this['castController']?.kind ?? 'none';
        });
        if (ad) this['castDisposers'].push(ad);
        if (rd) this['castDisposers'].push(rd);
      });

      video.getCastController();
      availabilityCallbacks[0](true);
      routeCallbacks[0](true);

      expect(video.castKind).toBe('chromecast');
      expect(video.castAvailable).toBe(true);
      expect(video.castActive).toBe(true);
    });

    it('should initialize casting from the active playlist slot video element', async () => {
      castControllerFactoryMock.mockReturnValue({
        kind: 'chromecast',
        isSupported: vi.fn().mockReturnValue(true),
        isAvailable: vi.fn().mockReturnValue(true),
        showPicker: vi.fn().mockResolvedValue(undefined),
        loadMedia: vi.fn().mockResolvedValue(undefined),
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn().mockResolvedValue(undefined),
        seek: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        onAvailabilityChanged: vi.fn(),
        onRouteChanged: vi.fn(),
        destroy: vi.fn(),
      });
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      await video.showCastPicker();

      expect(video['videoElement']).toBeUndefined();
      expect(video['castVideoElement']).toBe(video['activePlaylistSlot']?.video);
      expect(video.castKind).toBe('chromecast');
    });
  });

  describe('Safe Reset Pipeline', () => {
    it('should reset HlsManager and DashManager', async () => {
      const mockHlsDestroy = vi.fn();
      const mockDashDestroy = vi.fn().mockResolvedValue(undefined);
      const mockDashReset = vi.fn();
      video['hlsMgr'] = { destroy: mockHlsDestroy } as any;
      video['dashMgr'] = { destroy: mockDashDestroy } as any;
      video['dash'] = { reset: mockDashReset } as any;

      await video['safeResetPlaybackPipeline']();

      expect(mockHlsDestroy).toHaveBeenCalled();
      expect(mockDashDestroy).toHaveBeenCalled();
      expect(mockDashReset).toHaveBeenCalled();
    });

    it('should handle errors during manager destruction gracefully', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      video['hlsMgr'] = {
        destroy: vi.fn().mockImplementation(() => {
          throw new Error('Destroy failed');
        })
      } as any;

      await video['resetVideoPlaylistMangers']();

      expect(consoleWarnSpy).toHaveBeenCalled();
      consoleWarnSpy.mockRestore();
    });

    it('should wait for MSE teardown before reconfiguring', async () => {
      const setTimeoutSpy = vi.spyOn(global, 'setTimeout');
      await video['safeResetPlaybackPipeline']();
      expect(setTimeoutSpy).toHaveBeenCalled();
    });
  });

  describe('Safe Play Retry Logic', () => {
    it('should retry play on AbortError', async () => {
      vi.useFakeTimers();
      const playSpy = vi.spyOn(mockVideoElement, 'play')
        .mockRejectedValueOnce({ name: 'AbortError' })
        .mockResolvedValueOnce(undefined);

      video['safePlay']();
      await vi.runAllTimersAsync();

      expect(playSpy).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    it('should retry play on NotAllowedError', async () => {
      vi.useFakeTimers();
      const playSpy = vi.spyOn(mockVideoElement, 'play')
        .mockRejectedValueOnce({ name: 'NotAllowedError' })
        .mockResolvedValueOnce(undefined);

      video['safePlay']();
      await vi.runAllTimersAsync();

      expect(playSpy).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    it('should not retry if playIntent is false', async () => {
      vi.useFakeTimers();
      video['playRetryTimer'] = 0; // Clear any existing timer
      const playSpy = vi.spyOn(mockVideoElement, 'play')
        .mockRejectedValueOnce({ name: 'AbortError' });

      video['safePlay']();
      // Set playIntent to false after safePlay sets it to true, but before timer fires
      video['playIntent'] = false;
      await vi.runAllTimersAsync();

      // Should be called once initially, but not retried because playIntent is false
      expect(playSpy).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    });

    it('should clear existing retry timer before setting new one', async () => {
      vi.useFakeTimers();
      // Spy on clearTimeout before setting up the test scenario
      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout').mockImplementation(() => { });
      video['playRetryTimer'] = 123 as any;

      // Mock play to throw an error so clearTimeout code path is executed
      const playSpy = vi.spyOn(mockVideoElement, 'play')
        .mockRejectedValueOnce({ name: 'AbortError' })
        .mockResolvedValueOnce(undefined);

      await video['safePlay']();
      // Don't need to run timers - we just want to verify clearTimeout was called
      await Promise.resolve();

      expect(clearTimeoutSpy).toHaveBeenCalledWith(123);
      expect(playSpy).toHaveBeenCalled();
      clearTimeoutSpy.mockRestore();
      vi.useRealTimers();
    });
  });

  describe('Video Controls', () => {
    it('should handle Play control', async () => {
      video.content = { url: 'http://example.com/video.mp4' } as any;
      video.control = VideoControl.Play;

      await video['playlistSlotAssignmentQueue'];
      await vi.waitFor(() => expect(getActiveSlotVideo(video).play).toHaveBeenCalled());
    });

    it('should handle Pause control', () => {
      video.control = VideoControl.Pause;
      expect(mockVideoElement.pause).toHaveBeenCalled();
    });

    it('should handle Stop control', () => {
      const captions = video['sidecarCaptions']!;
      captions['setText']('Visible cue');
      const clear = vi.spyOn(captions, 'clear');

      video.control = VideoControl.Stop;

      expect(mockVideoElement.pause).toHaveBeenCalled();
      expect(mockVideoElement.currentTime).toBe(0);
      expect(video.state).toBe(VideoState.Stopped);
      expect(clear).toHaveBeenCalled();
      expect(captions.currentText).toBe('');
      expect(video.currentSidecarCaptionText).toBe('');
    });

    it('does not reselect captions from the final stopped slot snapshot', async () => {
      const sidecarTrack = {
        Description: 'English', Language: 'eng', TrackName: 'https://example.com/shared.vtt',
        HasAccessibilityDescription: false, HasAccessibilityCaption: true, HasAccessibilitySign: false,
      };
      const captions = video['sidecarCaptions']!;
      const selectTrack = vi.spyOn(captions, 'selectTrack').mockImplementation(() => undefined);
      video.content = { url: 'https://example.com/movie.mp4', subtitleTracks: [sidecarTrack] } as any;
      video.subtitleTrack = sidecarTrack.TrackName;
      await video['setSourceForMedia']();
      selectTrack.mockClear();
      captions['setText']('Visible cue');

      video.control = VideoControl.Stop;

      expect(video.state).toBe(VideoState.Stopped);
      expect(selectTrack).not.toHaveBeenCalled();
      expect(captions.currentText).toBe('');
      expect(video.currentSidecarCaptionText).toBe('');
    });

    it('should handle Resume control', async () => {
      video.content = { url: 'http://example.com/video.mp4' } as any;
      video.control = VideoControl.Resume;
      await video['playlistSlotAssignmentQueue'];
      await vi.waitFor(() => expect(getActiveSlotVideo(video).play).toHaveBeenCalled());
    });

    it('should handle Replay control', async () => {
      video.content = { url: 'http://example.com/video.mp4' } as any;

      video.control = VideoControl.Replay;
      await video['playlistSlotAssignmentQueue'];
      const activeVideo = getActiveSlotVideo(video);

      await vi.waitFor(() => expect(activeVideo.play).toHaveBeenCalled());
      expect(activeVideo.currentTime).toBe(0);
    });

    it('should not change control if value is same', () => {
      video.control = VideoControl.Play;
      const handleControlChangeSpy = vi.spyOn(video as any, 'handleControlChange');
      vi.clearAllMocks(); // Clear calls from first assignment
      video.control = VideoControl.Play; // Same value
      expect(handleControlChangeSpy).not.toHaveBeenCalled(); // Should not be called for same value
    });

    it('creates three internal slots for playlist content', async () => {
      vi.clearAllMocks();
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
        'http://example.com/four.m3u8',
      ]);

      await video['setSourceForMedia']();

      expect(video['playlistSlots']).toHaveLength(3);
      expect(video['contentIndex']).toBe(0);
      expect(video['nextContentIndex']).toBe(-1);
    });

    it('renders playlist content without creating a single fallback video element', async () => {
      const playlistVideo = new WebSGVideo();
      playlistVideo.boundView = video.boundView;
      playlistVideo.contentIsPlaylist = true;
      playlistVideo.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);

      playlistVideo.mount();
      playlistVideo.render();
      await Promise.resolve();
      await Promise.resolve();

      expect(playlistVideo['videoElement']).toBeUndefined();
      expect(playlistVideo['playlistSlots']).toHaveLength(3);
    });

    it('creates the cast controller from the active playlist slot video element', async () => {
      castControllerFactoryMock.mockReturnValue({
        kind: 'chromecast',
        isSupported: vi.fn().mockReturnValue(true),
        isAvailable: vi.fn().mockReturnValue(true),
        showPicker: vi.fn().mockResolvedValue(undefined),
        loadMedia: vi.fn().mockResolvedValue(undefined),
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn().mockResolvedValue(undefined),
        seek: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        onAvailabilityChanged: vi.fn(),
        onRouteChanged: vi.fn(),
        destroy: vi.fn(),
      });
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);

      await video['setSourceForMedia']();

      const expectedVideo = video['activePlaylistSlot']?.video;
      video.getCastController();

      expect(createWebVideoCastController).toHaveBeenLastCalledWith(expectedVideo, video);
    });

    it('starts playback after async playlist slot configuration when play was already requested', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      video.control = VideoControl.Play;

      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(video['activePlaylistSlot']?.video.play).toHaveBeenCalled();
    });

    it('starts playlist playback when content changes while control is already play', async () => {
      video.contentIsPlaylist = true;
      video.control = VideoControl.Play;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
      ]);

      await video['setSourceForMedia']();

      expect(video['activePlaylistSlot']?.video.play).toHaveBeenCalled();
      expect(video['playlistPlaybackRequested']).toBe(true);
    });

    it('does not start playback after async playlist slot configuration when pause was requested', async () => {
      const play = vi.fn().mockResolvedValue(undefined);
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      vi.spyOn(video as any, 'setSourceForMedia').mockImplementation(async function (this: WebSGVideo) {
        this['activePlaylistSlot'] = { play, pause: vi.fn() } as any;
      });

      const playPromise = video['playPlaylistSlot']();
      video['pause']();
      await playPromise;

      expect(play).not.toHaveBeenCalled();
    });

    it('syncs playlist play and pause commands to the cast controller', async () => {
      const play = vi.fn().mockResolvedValue(undefined);
      const pause = vi.fn().mockResolvedValue(undefined);
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
      ]);
      video['activePlaylistSlot'] = {
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
      } as any;
      video['castController'] = { play, pause } as any;

      await video['playPlaylistSlot']();
      video['pause']();

      expect(play).toHaveBeenCalled();
      expect(pause).toHaveBeenCalled();
    });

    it('does not resume cast playback when playlist pause happens during slot play', async () => {
      let resolveSlotPlay!: () => void;
      const slotPlayPromise = new Promise<void>((resolve) => {
        resolveSlotPlay = resolve;
      });
      const castPlay = vi.fn().mockResolvedValue(undefined);
      const castPause = vi.fn().mockResolvedValue(undefined);
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
      ]);
      video['activePlaylistSlot'] = {
        play: vi.fn().mockReturnValue(slotPlayPromise),
        pause: vi.fn(),
      } as any;
      video['castController'] = { play: castPlay, pause: castPause } as any;

      const playPromise = video['playPlaylistSlot']();
      await Promise.resolve();
      video['pause']();
      resolveSlotPlay();
      await playPromise;

      expect(castPause).toHaveBeenCalled();
      expect(castPlay).not.toHaveBeenCalled();
    });

    it('loads updated cast media before resuming cast playback when skipping while casting', async () => {
      const events: string[] = [];
      const loadMedia = vi.fn().mockImplementation(async () => {
        events.push('loadMedia');
      });
      const play = vi.fn().mockImplementation(async () => {
        events.push('castPlay');
      });
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();
      video['castController'] = {
        kind: 'chromecast',
        isAvailable: vi.fn().mockReturnValue(true),
        loadMedia,
        play,
        destroy: vi.fn(),
      } as any;
      video['castVideoElement'] = video['activePlaylistSlot']?.video;
      video.castActive = true;
      video['playlistPlaybackRequested'] = true;

      video.nextContentIndex = 1;
      video.control = VideoControl.SkipContent;
      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(loadMedia).toHaveBeenCalled();
      expect(play).toHaveBeenCalled();
      expect(events).toEqual(['loadMedia', 'castPlay']);
    });

    it('skipcontent promotes nextContentIndex and resets nextContentIndex to -1', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      video.nextContentIndex = 2;
      video.control = VideoControl.SkipContent;
      await Promise.resolve();
      await Promise.resolve();

      expect(video.contentIndex).toBe(2);
      expect(video.nextContentIndex).toBe(-1);
      expect(video['activePlaylistSlot']?.contentIndex).toBe(2);
    });

    it('skipcontent advances by one when nextContentIndex is -1', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      video.nextContentIndex = -1;
      video.control = VideoControl.SkipContent;

      expect(video.contentIndex).toBe(1);
      expect(video.nextContentIndex).toBe(-1);
    });

    it('clears captions before promoting content that reuses the same sidecar URI', async () => {
      const sharedTrack = {
        Description: 'English', Language: 'eng', TrackName: 'https://example.com/shared.vtt',
        HasAccessibilityDescription: false, HasAccessibilityCaption: true, HasAccessibilitySign: false,
      };
      const children = [
        { id: 'first', url: 'http://example.com/one.m3u8', subtitleTracks: [sharedTrack] },
        { id: 'second', url: 'http://example.com/two.m3u8', subtitleTracks: [sharedTrack] },
      ];
      video.contentIsPlaylist = true;
      video.content = {
        id: 'playlist',
        children,
        getChildren: vi.fn((_count: number, start: number) => children.slice(start)),
        getChildCount: vi.fn(() => children.length),
      } as any;
      video.subtitleTrack = sharedTrack.TrackName;
      await video['setSourceForMedia']();
      const captions = video['sidecarCaptions']!;
      captions['setText']('Cue from the first item');
      const clear = vi.spyOn(captions, 'clear');

      video.nextContentIndex = 1;
      video.control = VideoControl.SkipContent;
      await video['playlistSlotAssignmentQueue'];

      expect(video.contentIndex).toBe(1);
      expect(clear).toHaveBeenCalled();
      expect(captions.currentTrack).toBe('');
      expect(captions.currentText).toBe('');
      expect(video.currentSidecarCaptionText).toBe('');
    });

    it('repeats skipcontent when the control value is already skipcontent', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      video.nextContentIndex = 1;
      video.control = VideoControl.SkipContent;
      video.nextContentIndex = 2;
      video.control = VideoControl.SkipContent;

      expect(video.contentIndex).toBe(2);
      expect(video.nextContentIndex).toBe(-1);
    });

    it('skipcontent resumes playback on the promoted slot when playback was requested', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      video.control = VideoControl.Play;
      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      video['playlistSlots'].forEach((slot) => vi.mocked(slot.video.play).mockClear());

      video.nextContentIndex = 1;
      video.control = VideoControl.None;
      video.control = VideoControl.SkipContent;
      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(video.contentIndex).toBe(1);
      expect(video['activePlaylistSlot']?.video.play).toHaveBeenCalled();
    });

    it('skipcontent does not resume playback when playlist is paused', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      video.control = VideoControl.Play;
      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      video['playlistSlots'].forEach((slot) => vi.mocked(slot.video.play).mockClear());

      video.state = VideoState.Playing;
      video.control = VideoControl.Pause;
      video.nextContentIndex = 2;
      video.control = VideoControl.None;
      video.control = VideoControl.SkipContent;
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(video.contentIndex).toBe(2);
      expect(video['playlistSlots'].some((slot) => vi.mocked(slot.video.play).mock.calls.length > 0)).toBe(false);
    });

    it('updates mute across every playlist slot while preserving warm-slot mute override', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      expect(video['playlistSlots'][0].video.muted).toBe(false);
      expect(video['playlistSlots'][1].video.muted).toBe(true);

      video.mute = true;

      expect(video['playlistSlots'].every((slot) => slot.video.muted)).toBe(true);

      video.mute = false;

      expect(video['playlistSlots'][0].video.muted).toBe(false);
      expect(video['playlistSlots'].slice(1).every((slot) => slot.video.muted)).toBe(true);
    });

    it('keeps HTML media loop disabled for playlist slots while still warming wrapped items', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      video.loop = true;

      expect(video['playlistSlots'].every((slot) => slot.video.loop)).toBe(false);
      expect(video['getWarmPlaylistIndexes'](2, 3, 3)).toEqual([2, 0, 1]);
    });

    it('reapplies caption and track options to every playlist slot', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();
      const applySpies = video['playlistSlots'].map((slot) => vi.spyOn(slot, 'applyOptions'));

      video.globalCaptionMode = VideoCaptionMode.On;
      video.subtitleTrack = 'sub-1';
      video.audioTrack = 'audio-1';

      applySpies.forEach((spy) => {
        expect(spy).toHaveBeenCalled();
        expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({
          globalCaptionMode: VideoCaptionMode.On,
          subtitleTrack: 'sub-1',
          audioTrack: 'audio-1',
        }));
      });
    });

    it('keeps seek active-slot only for playlist slots', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();
      const seekSpies = video['playlistSlots'].map((slot) => vi.spyOn(slot, 'seek'));

      video.seek = 42;

      expect(seekSpies[0]).toHaveBeenCalledWith(42);
      expect(seekSpies[1]).not.toHaveBeenCalled();
      expect(seekSpies[2]).not.toHaveBeenCalled();
    });

    it('does not let warm slot errors update public error fields', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();

      video['handlePlaylistSlotError'](video['playlistSlots'][1], {
        code: VideoErrorCode.NetworkError,
        message: 'warm failed',
        fatal: false,
      });

      expect(video.errorCode).toBe(VideoErrorCode.NoError);
      expect(video.errorMsg).toBeUndefined();
      expect(video.state).toBe(VideoState.Stopped);
    });

    it('clears captions without reselecting them after a fatal active-slot error', async () => {
      video.content = { url: 'https://example.com/movie.mp4' } as any;
      await video['setSourceForMedia']();
      const captions = video['sidecarCaptions']!;
      const selectTrack = vi.spyOn(captions, 'selectTrack');
      captions['setText']('Visible cue');

      video['activePlaylistSlot']!['emitError'](VideoErrorCode.NetworkError, 'network failed', true);

      expect(video.state).toBe(VideoState.Error);
      expect(video.errorCode).toBe(VideoErrorCode.NetworkError);
      expect(selectTrack).not.toHaveBeenCalled();
      expect(captions.currentText).toBe('');
      expect(video.currentSidecarCaptionText).toBe('');
    });

    it('does not let a stale active-role slot error update public fields', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();
      video['playlistSlots'][1].role = 'active';

      video['handlePlaylistSlotError'](video['playlistSlots'][1], {
        code: VideoErrorCode.NetworkError,
        message: 'stale failed',
        fatal: false,
      });

      expect(video.errorCode).toBe(VideoErrorCode.NoError);
      expect(video.errorMsg).toBeUndefined();
      expect(video.state).toBe(VideoState.Stopped);
    });

    it('does not let stale active slot snapshots update public fields during skip', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();
      const staleActiveSlot = video['activePlaylistSlot']!;
      video.contentIndex = 1;
      video.position = 0;

      video['handlePlaylistSlotSnapshot'](staleActiveSlot, {
        state: VideoState.Playing,
        position: 99,
        duration: 100,
        bufferingStatus: {},
        decoderStats: {},
        thumbnailTiles: {},
        streamingSegment: {},
        downloadedSegment: {},
        availableSubtitleTracks: [],
        currentSubtitleTrack: '',
        availableAudioTracks: [],
        currentAudioTrack: '',
        errorCode: VideoErrorCode.NoError,
      });

      expect(video.position).toBe(0);
      expect(video.state).toBe(VideoState.Stopped);
    });

    it('clears public playlist error fields when the active slot reports no error', async () => {
      video.errorCode = VideoErrorCode.NetworkError;
      video.errorMsg = 'previous error';
      video.errorStr = 'previous error string';
      video.errorInfo = { clipId: 1 };

      video['applyPlaylistSnapshot']({
        state: VideoState.Playing,
        position: 4,
        duration: 10,
        bufferingStatus: {},
        decoderStats: {},
        thumbnailTiles: {},
        streamingSegment: {},
        downloadedSegment: {},
        availableSubtitleTracks: [],
        currentSubtitleTrack: '',
        availableAudioTracks: [],
        currentAudioTrack: '',
        errorCode: VideoErrorCode.NoError,
      });

      expect(video.errorCode).toBe(VideoErrorCode.NoError);
      expect(video.errorMsg).toBeUndefined();
      expect(video.errorStr).toBeUndefined();
      expect(video.errorInfo).toBeUndefined();
    });

    it('ignores stale playlist slot assignment after slots are destroyed during async load', async () => {
      const items = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
      ]).children;
      video['playlistSlotGeneration'] = 1;
      video['playlistSlots'] = [{
        contentIndex: 0,
        role: 'active',
        load: vi.fn().mockImplementation(() => {
          video['playlistSlotGeneration']++;
          video['playlistSlots'] = [];
          video['activePlaylistSlot'] = undefined;
          return Promise.resolve();
        }),
        getSnapshot: vi.fn(),
      } as any];

      await expect(video['assignPlaylistSlots'](items, 1)).resolves.toBe(false);
      expect(video['playlistSlots']).toHaveLength(0);
      expect(video['activePlaylistSlot']).toBeUndefined();
    });

    it('does not resume playback from a stale skipped assignment after pause', async () => {
      const play = vi.fn().mockResolvedValue(undefined);
      const pause = vi.fn();
      let resolveAssign: (didAssign: boolean) => void = () => { };
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      video['playlistSlots'] = [{
        contentIndex: 0,
        role: 'active',
        play,
        pause,
      } as any];
      video['activePlaylistSlot'] = video['playlistSlots'][0];
      video['playlistPlaybackRequested'] = true;
      vi.spyOn(video as any, 'assignPlaylistSlots').mockReturnValue(new Promise<boolean>((resolve) => {
        resolveAssign = resolve;
      }));

      video['promotePlaylistIndex'](1);
      video.control = VideoControl.Pause;
      resolveAssign(true);
      await Promise.resolve();

      expect(play).not.toHaveBeenCalled();
    });

    it('does not resume playback when a skipped assignment is superseded', async () => {
      const play = vi.fn().mockResolvedValue(undefined);
      let resolveAssign: (didAssign: boolean) => void = () => { };
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
      ]);
      video['playlistSlots'] = [{
        contentIndex: 0,
        role: 'active',
        play,
        pause: vi.fn(),
      } as any];
      video['activePlaylistSlot'] = video['playlistSlots'][0];
      video['playlistPlaybackRequested'] = true;
      vi.spyOn(video as any, 'assignPlaylistSlots').mockReturnValue(new Promise<boolean>((resolve) => {
        resolveAssign = resolve;
      }));

      video['promotePlaylistIndex'](1);
      video['playlistSlotGeneration']++;
      resolveAssign(true);
      await Promise.resolve();

      expect(play).not.toHaveBeenCalled();
    });

    it('ignores stale active-slot snapshots after contentIndex advances', async () => {
      video.contentIsPlaylist = true;
      video.content = makePlaylistContent([
        'http://example.com/one.m3u8',
        'http://example.com/two.m3u8',
        'http://example.com/three.m3u8',
      ]);
      await video['setSourceForMedia']();
      const staleSlot = video['activePlaylistSlot']!;

      video.contentIndex = 1;
      expect(staleSlot.contentIndex).toBe(0);
      video['handlePlaylistSlotSnapshot'](staleSlot, {
        state: VideoState.Playing,
        position: 55,
        duration: 99,
        bufferingStatus: { emptyBuffering: false },
        decoderStats: {},
        thumbnailTiles: {},
        streamingSegment: {},
        downloadedSegment: {},
        availableSubtitleTracks: [],
        currentSubtitleTrack: '',
        availableAudioTracks: [],
        currentAudioTrack: '',
        errorCode: VideoErrorCode.NoError,
      });

      expect(video.position).toBe(0);
      expect(video.state).toBe(VideoState.Stopped);
    });
  });

  describe('State Management', () => {
    it('should update state on playing event', () => {
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'playing'
      )?.[1] as () => void;
      handler?.();
      expect(video.state).toBe(VideoState.Playing);
    });

    it('should update state on pause event', () => {
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'pause'
      )?.[1] as () => void;
      handler?.();
      expect(video.state).toBe(VideoState.Paused);
    });

    it('should update state on ended event', () => {
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'ended'
      )?.[1] as () => void;
      handler?.();
      expect(video.state).toBe(VideoState.Finished);
    });

    it('should not override Finished state when pause event fires after ended event', () => {
      // Simulate video ending
      const endedHandler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'ended'
      )?.[1] as () => void;
      endedHandler?.();
      expect(video.state).toBe(VideoState.Finished);

      // Simulate pause event firing after ended (common HTML5 video behavior)
      const pauseHandler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'pause'
      )?.[1] as () => void;
      pauseHandler?.();

      // State should remain Finished, not change to Paused or Stopped
      expect(video.state).toBe(VideoState.Finished);
    });

    it('should not override Finished state even when control is Stop and pause event fires', () => {
      // Simulate video ending
      const endedHandler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'ended'
      )?.[1] as () => void;
      endedHandler?.();
      expect(video.state).toBe(VideoState.Finished);

      // Set control to Stop without triggering stop() by directly setting the internal control
      // This simulates the scenario where control is Stop but state is still Finished
      // (e.g., if control was set before the video ended)
      video['_control'] = VideoControl.Stop;

      // Directly call handleVideoPaused to simulate pause event firing after ended
      // This tests that handleVideoPaused preserves Finished state even when control is Stop
      video['handleVideoPaused']();

      // State should remain Finished, not change to Stopped despite Stop control
      expect(video.state).toBe(VideoState.Finished);
    });

    it('should toggle position observers based on playing state', () => {
      vi.clearAllMocks(); // Clear initial setup calls
      const addEventListenerSpy = vi.spyOn(mockVideoElement, 'addEventListener');
      const removeEventListenerSpy = vi.spyOn(mockVideoElement, 'removeEventListener');

      video['setPlayerState'](VideoState.Playing);
      expect(addEventListenerSpy).toHaveBeenCalledWith('timeupdate', expect.any(Function));

      addEventListenerSpy.mockClear();
      video['setPlayerState'](VideoState.Paused);
      expect(removeEventListenerSpy).toHaveBeenCalledWith('timeupdate', expect.any(Function));
    });

    it('should handle buffering state transitions', () => {
      const waitingHandler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'waiting'
      )?.[1] as () => void;
      waitingHandler?.();
      expect(video.state).toBe(VideoState.Buffering);
      expect(video.bufferingStatus?.isUnderrun).toBe(true);

      // Set video element to playing state (not paused) so canplay transitions to Playing
      Object.defineProperty(mockVideoElement, 'paused', {
        writable: true,
        value: false,
      });

      const canplayHandler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'canplay'
      )?.[1] as () => void;
      canplayHandler?.();
      expect(video.state).toBe(VideoState.Playing);
      expect(video.bufferingStatus?.isUnderrun).toBe(false);
    });

    it('should expose html video buffered ranges in bufferingStatus', () => {
      mockVideoElement.currentTime = 5;
      Object.defineProperty(mockVideoElement, 'buffered', {
        configurable: true,
        value: {
          length: 2,
          start: (index: number) => index === 0 ? 0 : 12,
          end: (index: number) => index === 0 ? 9 : 18,
        },
      });
      const progressHandler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'progress'
      )?.[1] as () => void;
      progressHandler?.();

      expect(video.bufferingStatus?.bufferedAhead).toBe(4);
      expect(video.bufferingStatus?.currentBufferedEnd).toBe(9);
      expect(video.bufferingStatus?.ranges).toEqual([
        { start: 0, end: 9, duration: 9 },
        { start: 12, end: 18, duration: 6 },
      ]);
    });

    it('should update duration on loadedmetadata event', () => {
      Object.defineProperty(mockVideoElement, 'duration', {
        writable: true,
        value: 120,
      });
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'loadedmetadata'
      )?.[1] as () => void;
      handler?.();
      expect(video.duration).toBe(120);
    });
  });

  describe('Error Handling', () => {
    it('clears the rendered sidecar cue on a fatal media error', () => {
      const captions = video['sidecarCaptions']!;
      captions['setText']('Visible cue');
      const clear = vi.spyOn(captions, 'clear');
      Object.defineProperty(mockVideoElement, 'error', {
        configurable: true,
        value: { code: 3, message: 'decode failed' } as MediaError,
      });
      Object.defineProperty(mockVideoElement, 'currentSrc', {
        configurable: true,
        value: 'https://example.com/bad.mp4',
      });

      video['handleVideoError']();

      expect(video.state).toBe(VideoState.Error);
      expect(clear).toHaveBeenCalled();
      expect(captions.currentText).toBe('');
      expect(video.currentSidecarCaptionText).toBe('');
    });

    it('should map HTML5 error codes to VideoErrorCode', () => {
      Object.defineProperty(mockVideoElement, 'error', {
        writable: true,
        value: { code: 1 } as MediaError,
      });
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'error'
      )?.[1] as () => void;
      handler?.();
      expect(video.errorCode).toBe(VideoErrorCode.UnknownError);
      expect(video.state).toBe(VideoState.Error);
    });

    it('should handle network errors', () => {
      Object.defineProperty(mockVideoElement, 'error', {
        writable: true,
        value: { code: 2 } as MediaError,
      });
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'error'
      )?.[1] as () => void;
      handler?.();
      expect(video.errorCode).toBe(VideoErrorCode.NetworkError);
    });

    it('should handle decode errors', () => {
      Object.defineProperty(mockVideoElement, 'error', {
        writable: true,
        value: { code: 3 } as MediaError,
      });
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'error'
      )?.[1] as () => void;
      handler?.();
      expect(video.errorCode).toBe(VideoErrorCode.MediaError);
    });

    it('should set error state on DRM issue callback', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');

      let hlsManagerInstance: any;
      (HlsManager as any).mockImplementation((options: any) => {
        const mockManager = {
          load: vi.fn().mockImplementation(async () => {
            await Promise.resolve();
            if (options.onDrmIssue) {
              options.onDrmIssue('Error', 'Message');
            }
          }),
          destroy: vi.fn(),
          options,
        };
        hlsManagerInstance = mockManager;
        return mockManager;
      });

      video.content = { url: 'http://example.com/video.m3u8' } as any;
      video['reconfigureInProgress'] = false;
      await video['handleHls']('http://example.com/video.m3u8');

      // Manually trigger load to fire DRM callback
      await hlsManagerInstance.load();
      await Promise.resolve();

      expect(video.state).toBe(VideoState.Error);
      expect(video.errorStr).toBe('Error');
      expect(video.errorMsg).toBe('Message');
    }, 10000); // Increase timeout to 10 seconds for async operations
  });

  describe('Seek Functionality', () => {
    it('should set seek position on video element', () => {
      video.seek = 50;
      expect(mockVideoElement.currentTime).toBe(50);
      expect(video.position).toBe(50);
    });

    it('should not set seek if video element is not available', () => {
      video['videoElement'] = undefined;
      video.seek = 50;
      // Should not throw
      expect(video.position).toBeUndefined();
    });
  });

  describe('Unmount', () => {
    it('destroys captions and clears the rendered cue on unmount', () => {
      const captions = video['sidecarCaptions']!;
      captions['setText']('Visible cue');
      const destroy = vi.spyOn(captions, 'destroy');

      video.unmount();

      expect(destroy).toHaveBeenCalled();
      expect(captions.currentTrack).toBe('');
      expect(captions.currentText).toBe('');
      expect(video.currentSidecarCaptionText).toBe('');
      expect(video['sidecarCaptions']).toBeUndefined();
    });

    it('should destroy HlsManager and reset Dash on unmount', () => {
      const mockHlsDestroy = vi.fn();
      const mockDashReset = vi.fn();
      video['hlsMgr'] = { destroy: mockHlsDestroy } as any;
      video['dash'] = { reset: mockDashReset } as any;

      video.unmount();

      expect(mockHlsDestroy).toHaveBeenCalled();
      expect(mockDashReset).toHaveBeenCalled();
    });

    it('should handle unmount gracefully when managers are not initialized', () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      video['hlsMgr'] = undefined;
      video['dash'] = undefined;

      expect(() => video.unmount()).not.toThrow();
      consoleWarnSpy.mockRestore();
    });

    it('should reset track hash state and detach track observers on unmount', () => {
      video['lastSubtitleTracksHash'] = 'abc';
      video['lastAudioTracksHash'] = 'def';
      video['trackObserversAttached'] = true;

      video.unmount();

      expect(video['lastSubtitleTracksHash']).toBe('');
      expect(video['lastAudioTracksHash']).toBe('');
      expect(video['trackObserversAttached']).toBe(false);
    });
  });

  describe('Loop Functionality', () => {
    it('should restart playback on ended when loop is enabled', () => {
      video.loop = true;
      const playSpy = vi.spyOn(mockVideoElement, 'play');
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'ended'
      )?.[1] as () => void;
      handler?.();
      expect(playSpy).toHaveBeenCalled();
    });

    it('should not restart playback on ended when loop is disabled', () => {
      video.loop = false;
      const playSpy = vi.spyOn(mockVideoElement, 'play');
      const handler = vi.mocked(mockVideoElement.addEventListener).mock.calls.find(
        call => call[0] === 'ended'
      )?.[1] as () => void;
      handler?.();
      expect(playSpy).not.toHaveBeenCalled();
    });
  });

  describe('Play Start Position', () => {
    it('should set playStart position when content has playStart', async () => {
      video.content = {
        url: 'http://example.com/video.mp4',
        playStart: 30,
      } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();

      expect(getActiveSlotVideo(video).currentTime).toBe(30);
      expect(video.position).toBe(30);
    });

    it('resolves current Hosanna live-edge sentinel for live HLS instead of seeking to 99999', async () => {
      video.content = {
        url: 'http://example.com/live.m3u8',
        live: true,
        playStart: 99999,
      } as any;
      video['reconfigureInProgress'] = false;

      await video['setSourceForMedia']();
      const activeVideo = getActiveSlotVideo(video);
      setTimeRanges(activeVideo, 'seekable', [[0, 100]]);
      Object.defineProperty(activeVideo, 'duration', {
        configurable: true,
        value: Infinity,
      });
      const handler = vi.mocked(activeVideo.addEventListener).mock.calls.find(
        call => call[0] === 'loadedmetadata'
      )?.[1] as () => void;
      handler?.();

      expect(activeVideo.currentTime).toBe(70);
      expect(video.position).toBe(70);
      expect(video.playStartInfo).toMatchObject({
        requestedPlayStart: 99999,
        resolvedPlayStart: 70,
        reason: 'live-edge',
        seekableStart: 0,
        seekableEnd: 100,
      });
    });

    it('resolves pending live-edge playStart when HLS manifest reports live', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');
      video.content = {
        url: 'http://example.com/live.m3u8',
        playStart: 99999,
      } as any;
      video['reconfigureInProgress'] = false;

      await video['setSourceForMedia']();
      const activeVideo = getActiveSlotVideo(video);
      setTimeRanges(activeVideo, 'seekable', [[0, 100]]);
      expect(activeVideo.currentTime).toBe(0);

      const hlsManagerResults = (HlsManager as any).mock.results;
      const managerInstance = hlsManagerResults[hlsManagerResults.length - 1].value;
      managerInstance.options.onLiveStatus({ isLive: true, playlistType: '' });

      expect(activeVideo.currentTime).toBe(70);
      expect(video.isLive).toBe(true);
      expect(video.playStartInfo).toMatchObject({
        requestedPlayStart: 99999,
        resolvedPlayStart: 70,
        reason: 'live-edge',
      });
    });

    it('treats HLS EVENT playlists as live when resolving pending live-edge playStart', async () => {
      const { HlsManager } = await import('../lib/video/hls/HlsManager');
      video.content = {
        url: 'http://example.com/live-event.m3u8',
        playStart: 99999,
      } as any;
      video['reconfigureInProgress'] = false;

      await video['setSourceForMedia']();
      const activeVideo = getActiveSlotVideo(video);
      setTimeRanges(activeVideo, 'seekable', [[0, 100]]);
      expect(activeVideo.currentTime).toBe(0);

      const hlsManagerResults = (HlsManager as any).mock.results;
      const managerInstance = hlsManagerResults[hlsManagerResults.length - 1].value;
      managerInstance.options.onLiveStatus({ isLive: true, playlistType: 'EVENT' });

      expect(activeVideo.currentTime).toBe(70);
      expect(video.isLive).toBe(true);
      expect(video.playStartInfo).toMatchObject({
        requestedPlayStart: 99999,
        resolvedPlayStart: 70,
        reason: 'live-edge',
      });
    });

    it('resolves Roku documented live-edge sentinel for live HLS instead of seeking to 999999', async () => {
      video.content = {
        url: 'http://example.com/live.m3u8',
        live: true,
        playStart: 999999,
      } as any;
      video['reconfigureInProgress'] = false;

      await video['setSourceForMedia']();
      const activeVideo = getActiveSlotVideo(video);
      setTimeRanges(activeVideo, 'seekable', [[20, 140]]);
      const handler = vi.mocked(activeVideo.addEventListener).mock.calls.find(
        call => call[0] === 'loadedmetadata'
      )?.[1] as () => void;
      handler?.();

      expect(activeVideo.currentTime).toBe(110);
      expect(video.position).toBe(110);
      expect(video.playStartInfo).toMatchObject({
        requestedPlayStart: 999999,
        resolvedPlayStart: 110,
        reason: 'live-edge',
      });
    });

    it('resolves negative live playStart as offset from live edge and clamps to availability window', async () => {
      video.content = {
        url: 'http://example.com/live.m3u8',
        live: true,
        playStart: -60,
      } as any;
      video['reconfigureInProgress'] = false;

      await video['setSourceForMedia']();
      const activeVideo = getActiveSlotVideo(video);
      setTimeRanges(activeVideo, 'seekable', [[50, 100]]);
      const handler = vi.mocked(activeVideo.addEventListener).mock.calls.find(
        call => call[0] === 'loadedmetadata'
      )?.[1] as () => void;
      handler?.();

      expect(activeVideo.currentTime).toBe(50);
      expect(video.position).toBe(50);
      expect(video.playStartInfo).toMatchObject({
        requestedPlayStart: -60,
        resolvedPlayStart: 50,
        reason: 'live-offset',
        seekableStart: 50,
        seekableEnd: 100,
      });
    });

    it('does not apply a playStart seek when playStart is undefined or zero', async () => {
      video.content = {
        url: 'http://example.com/video.mp4',
      } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();
      expect(getActiveSlotVideo(video).currentTime).toBe(0);

      video.content = {
        url: 'http://example.com/video2.mp4',
        playStart: 0,
      } as any;
      video['reconfigureInProgress'] = false;
      await video['setSourceForMedia']();
      expect(getActiveSlotVideo(video).currentTime).toBe(0);
    });
  });
});
