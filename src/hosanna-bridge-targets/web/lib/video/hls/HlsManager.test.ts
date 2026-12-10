/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unsafe-function-type */

import { describe, it, beforeEach, afterEach, expect, vi, beforeAll } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';

vi.mock('hls.js', async () => {
  class FakeHls {
    static Events = {
      MEDIA_ATTACHED: 'MEDIA_ATTACHED',
      MANIFEST_LOADING: 'MANIFEST_LOADING',
      MANIFEST_PARSED: 'MANIFEST_PARSED',
      LEVEL_LOADING: 'LEVEL_LOADING',
      LEVEL_LOADED: 'LEVEL_LOADED',
      FRAG_CHANGED: 'FRAG_CHANGED',
      FRAG_LOADED: 'FRAG_LOADED',
      ERROR: 'ERROR',
    };
    static KeySystems = {
      WIDEVINE: 'com.widevine.alpha',
      PLAYREADY: 'com.microsoft.playready',
    };
    private handlers = new Map<string, Function[]>();
    public cfg: any;
    config = { debug: false }; // Add config with debug

    constructor(cfg?: any) { this.cfg = cfg; }
    on(evt: string, cb: (...args: any[]) => void) {
      const arr = this.handlers.get(evt) || [];
      arr.push(cb);
      this.handlers.set(evt, arr);
    }
    off(evt: string, cb: Function) {
      const arr = this.handlers.get(evt) || [];
      this.handlers.set(evt, arr.filter(f => f !== cb));
    }
    _emit(evt: string, ...args: any[]) {
      (this.handlers.get(evt) || []).forEach(fn => fn({ type: evt }, ...args));
    }

    attachMedia(_video: HTMLVideoElement) {
      // Emit MEDIA_ATTACHED in a tick to simulate hls.js
      queueMicrotask(() => this._emit(FakeHls.Events.MEDIA_ATTACHED, { media: _video }));
    }
    loadSource(_url: string) {
      // Simulate manifest load and parse
      queueMicrotask(() => {
        this._emit(FakeHls.Events.MANIFEST_LOADING, { url: _url });
        this._emit(FakeHls.Events.MANIFEST_PARSED, { levels: [{}, {}], firstLevel: 0 });
      });
    }
    stopLoad() {/* no-op */ }
    detachMedia() {/* no-op */ }
    destroy() {/* no-op */ }
  }

  return { default: FakeHls, Events: FakeHls.Events, KeySystems: FakeHls.KeySystems };
});

vi.mock('@hs-src/hosanna-bridge-lib/decorators', async (importOriginal) => {
  const actual = await importOriginal() as any;
  return {
    ...actual,  // Include all original exports like platformGlobal
    inject: () => () => { }  // Stub only inject
  };
});



// Minimal parser mock to exercise thumbnails callback path
vi.mock('./HlsParser', () => {
  return {
    HlsParser: class {
      async fetchAndParseManifest(url: string) {
        if (url.includes('thumbs')) {
          return { tilesetA: { cols: 10, rows: 10 } }; // will trigger onThumbnails
        }
        return {}; // no thumbnails
      }
    },
    // Type export shim
    TileInfoDictionary: {} as any,
  };
});

// Detector mock – tests can change this default with vi.mocked().mockResolvedValueOnce
vi.mock('./hls-detect', () => {
  return {
    HlsEncryptionKind: {
      CLEAR: 'CLEAR',
      AES_128: 'AES_128',
      SAMPLE_AES_TS: 'SAMPLE_AES_TS',
      CMAF_CENC: 'CMAF_CENC',
      ENCRYPTED_UNKNOWN: 'ENCRYPTED_UNKNOWN',
      UNDETERMINED: 'UNDETERMINED',
    },
    detectHlsEncryption: vi.fn(async (_url: string) => ({
      kind: 'CLEAR',
      drmSystems: [],
      reasons: [],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: false,
    })),
  };
});

// Byte util
vi.mock('../../../../../hosanna-ui/lib/byte-utils', () => ({
  base64ToArrayBuffer: (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer,
}));

import Hls from 'hls.js';
import { VideoDRMType } from '../../../../common/sg-api';
import { detectHlsEncryption, HlsEncryptionKind } from './hls-detect';
import { HlsManager } from './HlsManager';

function makeFakeVideo(): HTMLVideoElement {
  // @ts-expect-error – create a very small fake video surface
  const v: HTMLVideoElement = {
    paused: true,
    set src(_s: string) { },
    removeAttribute: vi.fn(),
    load: vi.fn(),
    pause: vi.fn(),
    play: vi.fn().mockResolvedValue(undefined),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  // Needed by hls.js to attach media keys listeners safely in our code paths
  (v as any).setMediaKeys = vi.fn().mockResolvedValue(undefined);
  return v;
}

beforeAll(() => {
  prepareUITestEnv({
    __hs_container: { viewManager: new class { }() },
    __hs_ioc: {
      resolve: vi.fn().mockImplementation((key) => {
        if (key === 'focusManager') return { setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) } };
        if (key === 'developerUtils') return { getFlag: vi.fn().mockReturnValue(false) };
        return undefined;
      })
    }
  });
});

describe('HlsManager', () => {
  let video: HTMLVideoElement;
  let onDrmIssue: ReturnType<typeof vi.fn>;
  let onReadyToPlay: ReturnType<typeof vi.fn>;
  let onError: ReturnType<typeof vi.fn>;
  let onThumbnails: ReturnType<typeof vi.fn>;
  let onStreamingSegment: ReturnType<typeof vi.fn>;
  let onDownloadedSegment: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({
      getFlag: vi.fn().mockReturnValue(false)
    });
    video = makeFakeVideo();
    onDrmIssue = vi.fn();
    onReadyToPlay = vi.fn();
    onError = vi.fn();
    onThumbnails = vi.fn();
    onStreamingSegment = vi.fn();
    onDownloadedSegment = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('makeHlsEmeConfig', () => {
    function createManagerForEme(options?: {
      licenseServerURL?: string;
      setMediaKeys?: unknown;
      onDrmIssue?: (title: string, message: string) => void;
    }) {
      const video = {
        setMediaKeys: options?.setMediaKeys,
      } as HTMLVideoElement;

      return new HlsManager({
        video,
        content: {
          url: 'https://example.com/master.m3u8',
          drmParams: options?.licenseServerURL
            ? {
              keySystem: VideoDRMType.Widevine,
              licenseServerURL: options.licenseServerURL,
            }
            : undefined,
        },
        onDrmIssue: options?.onDrmIssue,
      } as any);
    }

    it('does not enable EME for HLS content without a DRM license URL', () => {
      const manager = createManagerForEme();

      const config = (manager as any)['makeHlsEmeConfig']();

      expect(config.emeEnabled).toBe(false);
      expect(config.drmSystems).toBeUndefined();
    });

    it('does not enable EME when the video element cannot use MediaKeys', () => {
      const onDrmIssue = vi.fn();
      const manager = createManagerForEme({
        licenseServerURL: 'https://license.example.com',
        onDrmIssue,
      });

      const config = (manager as any)['makeHlsEmeConfig']();

      expect(config.emeEnabled).toBe(false);
      expect(config.drmSystems).toBeUndefined();
      expect(onDrmIssue).toHaveBeenCalledWith(
        'DRM NOT SUPPORTED ON WEB',
        'Encrypted HLS requires browser MediaKeys support.'
      );
    });

    it('enables EME when DRM is configured and MediaKeys are available', () => {
      const manager = createManagerForEme({
        licenseServerURL: 'https://license.example.com',
        setMediaKeys: vi.fn(),
      });

      const config = (manager as any)['makeHlsEmeConfig']();

      expect(config.emeEnabled).toBe(true);
      expect(config.drmSystems).toMatchObject({
        'com.widevine.alpha': {
          licenseUrl: 'https://license.example.com',
        },
      });
    });
  });

  it('plays clear HLS and calls onReadyToPlay', async () => {
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.CLEAR,
      drmSystems: [],
      reasons: [],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: false,
    });

    const mgr = new HlsManager({
      video,
      content: {},
      onReadyToPlay,
      onDrmIssue,
    } as any);

    await mgr.load('https://cdn.example.com/master.m3u8');
    // Allow queued microtasks to run (MANIFEST_PARSED -> play)
    await Promise.resolve();
    expect(onReadyToPlay).toHaveBeenCalledTimes(1);
    expect((video.play as any)).toHaveBeenCalledTimes(1);

    // No license URL → EME off for clear HLS (MediaKeys not needed)
    const lastCfg = (Hls as any).mock?.calls?.[0]?.[0] || (mgr as any).hls?.cfg;
    expect(lastCfg?.emeEnabled).toBe(false);
  });

  it('can report readiness without autoplaying', async () => {
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.CLEAR,
      drmSystems: [],
      reasons: [],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: false,
    });

    const mgr = new HlsManager({
      video,
      content: {},
      onReadyToPlay,
      onDrmIssue,
      autoplayOnReady: false,
    } as any);

    await mgr.load('https://cdn.example.com/master.m3u8');
    await Promise.resolve();

    expect(onReadyToPlay).toHaveBeenCalledTimes(1);
    expect(video.play).not.toHaveBeenCalled();
  });

  it('warns for CMAF_CENC without license URL', async () => {
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.CMAF_CENC,
      drmSystems: ['widevine'],
      reasons: ['fMP4 probe + DRM tags'],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: true,
    });

    const mgr = new HlsManager({
      video,
      content: { drmParams: { /* no licenseServerURL */ } },
      onDrmIssue,
    } as any);

    await mgr.load('https://cdn.example.com/cenc.m3u8');
    await Promise.resolve();

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM NOT SUPPORTED ON WEB',
      'Encrypted HLS (CMAF/fMP4) detected, but no license server URL was provided.'
    );
  });

  it('fails fast for SAMPLE_AES TS', async () => {
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.SAMPLE_AES_TS,
      drmSystems: ['widevine'],
      reasons: ['SAMPLE-AES with TS segments'],
      inspected: [],
      segmentProbe: 'ts',
      manifestHadCmafHints: false,
    });

    const mgr = new HlsManager({
      video,
      content: { drmParams: { licenseServerURL: 'https://la.example.com' } },
      onDrmIssue,
    } as any);

    await mgr.load('https://cdn.example.com/ts-sample-aes.m3u8');
    await Promise.resolve();

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM NOT SUPPORTED ON WEB',
      'Transport Stream (TS) + SAMPLE-AES is unsupported with Widevine/PlayReady in browsers.'
    );
    // Should not attempt to play
    expect(onDrmIssue).toHaveBeenCalledTimes(1);
    expect(onReadyToPlay).not.toHaveBeenCalled();
  });

  it('FairPlay-only manifests surface unsupported on web', async () => {
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.CMAF_CENC,
      drmSystems: ['fairplay'],
      reasons: ['FP keyformat'],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: true,
    });

    const mgr = new HlsManager({
      video,
      content: {},
      onDrmIssue,
    } as any);

    await mgr.load('https://cdn.example.com/fp-only.m3u8');
    await Promise.resolve();

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM NOT SUPPORTED ON WEB',
      'This stream is FairPlay-only; the web build does not support FairPlay.'
    );
  });

  it('reports fatal manifest detection HTTP errors through onError', async () => {
    const error = new Error('HTTP 403 for https://cdn.example.com/master.m3u8');
    vi.mocked(detectHlsEncryption as any).mockRejectedValueOnce(error);

    const mgr = new HlsManager({
      video,
      content: {},
      onError,
      onReadyToPlay,
    } as any);

    await mgr.load('https://cdn.example.com/master.m3u8');
    await Promise.resolve();

    expect(onError).toHaveBeenCalledWith(error);
    expect(onReadyToPlay).not.toHaveBeenCalled();
    expect((mgr as any).hls).toBeUndefined();
  });

  it('multiple DRMs signaled: proceeds with WV/PR (no error)', async () => {
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.CMAF_CENC,
      drmSystems: ['widevine', 'fairplay'],
      reasons: [],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: true,
    });

    const mgr = new HlsManager({
      video,
      content: { drmParams: { licenseServerURL: 'https://la.example.com' } },
      onDrmIssue,
      onReadyToPlay,
    } as any);

    await mgr.load('https://cdn.example.com/multi-drm.m3u8');
    await Promise.resolve();

    // Should continue and call onReadyToPlay (WV path)
    expect(onDrmIssue).not.toHaveBeenCalled();
    expect(onReadyToPlay).toHaveBeenCalled();
  });

  it('surfaces license HTTP errors via onDrmIssue', async () => {
    // We’ll force hls.js ERROR event with a fake XHR having 403 + vendor header
    vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
      kind: HlsEncryptionKind.CMAF_CENC,
      drmSystems: ['widevine'],
      reasons: [],
      inspected: [],
      segmentProbe: 'fmp4',
      manifestHadCmafHints: true,
    });

    const mgr = new HlsManager({
      video,
      content: { drmParams: { licenseServerURL: 'https://la.example.com' } },
      onDrmIssue,
    } as any);

    await mgr.load('https://cdn.example.com/encrypted.m3u8');
    await Promise.resolve();

    // Grab the fake hls instance created by manager
    const hls: any = (mgr as any).hls;
    const fakeXhr = {
      status: 403,
      getResponseHeader: (k: string) => (k.toLowerCase() === 'x-dt-resp-code' ? '10101' : ''),
    } as unknown as XMLHttpRequest;

    hls._emit((Hls as any).Events.ERROR, {
      type: 'keySystemError',
      details: 'license-http',
      networkDetails: fakeXhr,
      response: { code: 403 },
      fatal: true,
    });

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM NOT SUPPORTED ON WEB',
      'HTTP 403 (vendor code 10101)'
    );
  });

  it('emits thumbnails when parser finds any', async () => {
    const mgr = new HlsManager({
      video,
      content: {},
      onThumbnails,
    } as any);

    await mgr.load('https://cdn.example.com/master.m3u8?thumbs=1');
    await Promise.resolve();

    expect(onThumbnails).toHaveBeenCalledWith(expect.objectContaining({ tilesetA: expect.any(Object) }));
  });

  it('reports the current and downloaded HLS fragments as Roku-like segment payloads', async () => {
    const mgr = new HlsManager({
      video,
      content: {},
      onStreamingSegment,
      onDownloadedSegment,
    } as any);

    await mgr.load('https://cdn.example.com/master.m3u8');
    await Promise.resolve();

    const hls: any = (mgr as any).hls;
    hls._emit((Hls as any).Events.FRAG_CHANGED, {
      frag: {
        url: 'https://cdn.example.com/a-1.ts',
        duration: 4,
        start: 8,
        sn: 12,
      },
    });
    hls._emit((Hls as any).Events.FRAG_LOADED, {
      frag: {
        url: 'https://cdn.example.com/a-2.ts',
        duration: 4,
        start: 12,
        sn: 13,
      },
    });

    expect(onStreamingSegment).toHaveBeenCalledWith({
      uri: 'https://cdn.example.com/a-1.ts',
      duration: 4,
      start: 8,
      sequence: 12,
    });
    expect(onDownloadedSegment).toHaveBeenCalledWith({
      uri: 'https://cdn.example.com/a-2.ts',
      duration: 4,
      start: 12,
      sequence: 13,
    });
  });

  it('reports live playlist status when a level loads', async () => {
    const onLiveStatus = vi.fn();
    const mgr = new HlsManager({
      video,
      content: {},
      onLiveStatus,
    } as any);

    await mgr.load('https://cdn.example.com/live.m3u8');
    await Promise.resolve();

    const hls: any = (mgr as any).hls;
    hls._emit((Hls as any).Events.LEVEL_LOADED, {
      details: {
        live: true,
        type: 'LIVE',
      },
    });

    expect(onLiveStatus).toHaveBeenCalledWith({
      isLive: true,
      playlistType: 'LIVE',
    });
  });

  it('second load cancels first load via loadToken race protection', async () => {
    const mgr = new HlsManager({
      video,
      content: {},
      onReadyToPlay,
    } as any);

    // Start a load but immediately start another load to bump token and invalidate the first
    const p1 = mgr.load('https://cdn.example.com/race.m3u8');
    const p2 = mgr.load('https://cdn.example.com/race2.m3u8'); // This increments loadToken, invalidating p1's token

    // Wait for both loads to complete
    await Promise.all([p1, p2]);

    // Allow queued microtasks to run so MANIFEST_PARSED events are emitted
    await Promise.resolve();

    // Only the second load should call onReadyToPlay (the first should be ignored due to token mismatch)
    expect(onReadyToPlay).toHaveBeenCalledTimes(1);
  });

  it('should enable verbose logging if flag is true', () => {
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({
      getFlag: vi.fn().mockReturnValue(true)
    });
    const mockHls = {
      config: { debug: false },
      on: vi.fn()
    } as unknown as Hls;
    const mockVideo = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    } as unknown as HTMLVideoElement;
    const hlsManager = new HlsManager({ video: mockVideo });
    hlsManager['enableVerboseLogging'](mockHls, mockVideo);
    expect(mockHls.on).toHaveBeenCalled();
    expect(mockVideo.addEventListener).toHaveBeenCalledWith('encrypted', expect.any(Function));
  });

  describe('destroy', () => {
    it('clears hls instance and tears down video and hls.js', async () => {
      vi.mocked(detectHlsEncryption as any).mockResolvedValueOnce({
        kind: HlsEncryptionKind.CLEAR,
        drmSystems: [],
        reasons: [],
        inspected: [],
        segmentProbe: 'fmp4',
        manifestHadCmafHints: false,
      });
      const stopLoad = vi.fn();
      const detachMedia = vi.fn();
      const destroy = vi.fn();
      const mgr = new HlsManager({ video, content: {} } as any);
      await mgr.load('https://cdn.example.com/master.m3u8');
      await Promise.resolve();
      const hls = (mgr as any).hls;
      hls.stopLoad = stopLoad;
      hls.detachMedia = detachMedia;
      hls.destroy = destroy;

      await mgr.destroy();

      expect((mgr as any).hls).toBeUndefined();
      expect(video.pause).toHaveBeenCalled();
      expect(video.removeAttribute).toHaveBeenCalledWith('src');
      expect(video.load).toHaveBeenCalled();
      expect(stopLoad).toHaveBeenCalled();
      expect(detachMedia).toHaveBeenCalled();
      expect(destroy).toHaveBeenCalled();
    });
  });

  describe('getAvailableAudioTracks', () => {
    it('returns empty array when no hls instance', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(mgr.getAvailableAudioTracks()).toEqual([]);
    });

    it('returns empty array when hls has no audioTracks', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = {};
      expect(mgr.getAvailableAudioTracks()).toEqual([]);
    });

    it('returns Roku-like audio track list with 1-based Track ids', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = {
        audioTracks: [
          { lang: 'en', name: 'English', codecs: 'mp4a.40.2' },
          { language: 'es', label: 'Spanish', codec: 'mp4a' },
        ],
      };
      const tracks = mgr.getAvailableAudioTracks();
      expect(tracks).toHaveLength(2);
      expect(tracks[0]).toMatchObject({
        Language: 'en',
        Name: 'English',
        Track: '1',
        Format: expect.any(String),
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
      expect(tracks[1]).toMatchObject({
        Language: 'es',
        Name: 'Spanish',
        Track: '2',
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
    });
  });

  describe('getCurrentAudioTrack', () => {
    it('returns empty string when no hls instance', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(mgr.getCurrentAudioTrack()).toBe('');
    });

    it('returns empty string when audioTrack is -1 or missing', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = { audioTrack: -1 };
      expect(mgr.getCurrentAudioTrack()).toBe('');
      (mgr as any).hls = {};
      expect(mgr.getCurrentAudioTrack()).toBe('');
    });

    it('returns 1-based track id string', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = { audioTrack: 0 };
      expect(mgr.getCurrentAudioTrack()).toBe('1');
      (mgr as any).hls = { audioTrack: 2 };
      expect(mgr.getCurrentAudioTrack()).toBe('3');
    });
  });

  describe('selectAudioTrack', () => {
    it('returns false when no hls instance', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(mgr.selectAudioTrack('1')).toBe(false);
    });

    it('returns false when no audio tracks', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = { audioTracks: [] };
      expect(mgr.selectAudioTrack('1')).toBe(false);
    });

    it('sets audioTrack by 1-based numeric id and returns true', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: { audioTracks: { lang: string }[]; _at?: number; audioTrack: number } = {
        audioTracks: [{ lang: 'en' }, { lang: 'es' }],
        get audioTrack(): number {
          return this._at ?? -1;
        },
        set audioTrack(v: number) {
          this._at = v;
        },
      };
      (mgr as any).hls = hls;
      expect(mgr.selectAudioTrack('2')).toBe(true);
      expect(hls._at).toBe(1);
    });

    it('falls back to language match when trackId is not numeric', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: { audioTracks: { lang: string }[]; _at?: number; audioTrack: number } = {
        audioTracks: [{ lang: 'en' }, { lang: 'es' }],
        get audioTrack(): number {
          return this._at ?? -1;
        },
        set audioTrack(v: number) {
          this._at = v;
        },
      };
      (mgr as any).hls = hls;
      expect(mgr.selectAudioTrack('es')).toBe(true);
      expect(hls._at).toBe(1);
    });

    it('returns false when 1-based track id is out of range', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = {
        audioTracks: [{ lang: 'en' }, { lang: 'es' }],
        get audioTrack(): number {
          return 0;
        },
        set audioTrack(_v: number) {},
      };
      expect(mgr.selectAudioTrack('3')).toBe(false);
      expect(mgr.selectAudioTrack('0')).toBe(false);
      expect(mgr.selectAudioTrack('99')).toBe(false);
    });
  });

  describe('getAvailableSubtitleTracks', () => {
    it('returns empty array when no hls instance', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(mgr.getAvailableSubtitleTracks()).toEqual([]);
    });

    it('returns empty array when hls has no subtitleTracks', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = {};
      expect(mgr.getAvailableSubtitleTracks()).toEqual([]);
    });

    it('returns Roku-like subtitle track list with webvtt/N format', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = {
        subtitleTracks: [
          { lang: 'en', name: 'English' },
          { language: 'de', label: 'German' },
        ],
      };
      const tracks = mgr.getAvailableSubtitleTracks();
      expect(tracks).toHaveLength(2);
      expect(tracks[0]).toMatchObject({
        Language: 'en',
        Description: 'English',
        TrackName: 'webvtt/1',
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: false,
        HasAccessibilitySign: false,
      });
      expect(tracks[1]).toMatchObject({
        Language: 'de',
        Description: 'German',
        TrackName: 'webvtt/2',
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: false,
        HasAccessibilitySign: false,
      });
    });
  });

  describe('getCurrentSubtitleTrack', () => {
    it('returns empty string when no hls or subtitleTrack invalid', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(mgr.getCurrentSubtitleTrack()).toBe('');
      (mgr as any).hls = { subtitleTrack: -1 };
      expect(mgr.getCurrentSubtitleTrack()).toBe('');
    });

    it('returns webvtt/{index} with 1-based index', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = { subtitleTrack: 0 };
      expect(mgr.getCurrentSubtitleTrack()).toBe('webvtt/1');
      (mgr as any).hls = { subtitleTrack: 2 };
      expect(mgr.getCurrentSubtitleTrack()).toBe('webvtt/3');
    });
  });

  describe('selectSubtitleTrack', () => {
    it('returns false when no hls instance', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(mgr.selectSubtitleTrack('webvtt/1', true)).toBe(false);
    });

    it('disables subtitles when trackId is empty and tracks exist', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: any = {
        subtitleTracks: [{ lang: 'en' }],
        _st: 0,
        _sd: true,
        get subtitleTrack() { return this._st; },
        set subtitleTrack(v) { this._st = v; },
        get subtitleDisplay() { return this._sd; },
        set subtitleDisplay(v) { this._sd = v; },
      };
      (mgr as any).hls = hls;
      expect(mgr.selectSubtitleTrack('', false)).toBe(true);
      expect(hls._st).toBe(-1);
      expect(hls._sd).toBe(false);
    });

    it('disables subtitles when trackId is empty and no tracks (API allows off)', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: any = {
        subtitleTracks: [],
        _st: 0,
        _sd: true,
        get subtitleTrack() { return this._st; },
        set subtitleTrack(v) { this._st = v; },
        get subtitleDisplay() { return this._sd; },
        set subtitleDisplay(v) { this._sd = v; },
      };
      (mgr as any).hls = hls;
      expect(mgr.selectSubtitleTrack('', false)).toBe(true);
      expect(hls._st).toBe(-1);
      expect(hls._sd).toBe(false);
    });

    it('sets subtitle by webvtt/N and show flag', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: any = {
        subtitleTracks: [{ lang: 'en' }, { lang: 'es' }],
        _st: -1,
        _sd: false,
        get subtitleDisplay(): boolean { return this._sd; },
        set subtitleDisplay(v: boolean) { this._sd = v; },
        set subtitleTrack(v: number) { this._st = v; },
      };
      (mgr as any).hls = hls;
      expect(mgr.selectSubtitleTrack('webvtt/2', true)).toBe(true);
      expect(hls._st).toBe(1);
      expect(hls._sd).toBe(true);
    });

    it('falls back to language match for subtitle trackId', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: any = {
        subtitleTracks: [{ lang: 'en' }, { lang: 'es' }],
        _st: -1,
        _sd: true,
        get subtitleDisplay(): boolean { return this._sd; },
        set subtitleDisplay(v: boolean) { this._sd = v; },
        set subtitleTrack(v: number) { this._st = v; },
      };
      (mgr as any).hls = hls;
      expect(mgr.selectSubtitleTrack('es', false)).toBe(true);
      expect(hls._st).toBe(1);
      expect(hls._sd).toBe(false);
    });

    it('returns false when webvtt index is out of range', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: any = {
        subtitleTracks: [{ lang: 'en' }, { lang: 'es' }],
        _st: -1,
        _sd: false,
        get subtitleDisplay(): boolean { return this._sd; },
        set subtitleDisplay(_v: boolean) {},
        set subtitleTrack(_v: number) {},
      };
      (mgr as any).hls = hls;
      expect(mgr.selectSubtitleTrack('webvtt/3', true)).toBe(false);
      expect(mgr.selectSubtitleTrack('webvtt/0', true)).toBe(false);
      expect(mgr.selectSubtitleTrack('webvtt/99', true)).toBe(false);
    });
  });

  describe('setSubtitleDisplay', () => {
    it('does nothing when no hls instance', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      expect(() => mgr.setSubtitleDisplay(true)).not.toThrow();
      expect(() => mgr.setSubtitleDisplay(false)).not.toThrow();
    });

    it('does nothing when hls has no subtitleDisplay property', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      (mgr as any).hls = { subtitleTracks: [] };
      expect(() => mgr.setSubtitleDisplay(true)).not.toThrow();
    });

    it('sets subtitleDisplay on hls when property exists', () => {
      const mgr = new HlsManager({ video, content: {} } as any);
      const hls: any = {
        _sd: false,
        get subtitleDisplay(): boolean { return this._sd; },
        set subtitleDisplay(v: boolean) { this._sd = v; },
      };
      (mgr as any).hls = hls;
      mgr.setSubtitleDisplay(true);
      expect(hls._sd).toBe(true);
      mgr.setSubtitleDisplay(false);
      expect(hls._sd).toBe(false);
    });
  });
});
