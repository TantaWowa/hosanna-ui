/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unsafe-function-type */

import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest';

// ---------- Mocks ----------

// dash.js mock
vi.mock('dashjs', async () => {
  class FakeMediaPlayer {
    static events = {
      MANIFEST_LOADED: 'MANIFEST_LOADED',
      STREAM_INITIALIZED: 'STREAM_INITIALIZED',
      PLAYBACK_STARTED: 'PLAYBACK_STARTED',
      PLAYBACK_PAUSED: 'PLAYBACK_PAUSED',
      PLAYBACK_ENDED: 'PLAYBACK_ENDED',
      ERROR: 'ERROR',
    };
    static ProtectionEvents = FakeMediaPlayer.events;
    // @typescript-eslint/no-unsafe-function-type
    private handlers = new Map<string, Function[]>();

    updateSettings = vi.fn();
    setProtectionData = vi.fn();
    initialize = vi.fn();
    attachSource = vi.fn();
    reset = vi.fn();

    on(evt: string, cb: (...args: any[]) => void) {
      const arr = this.handlers.get(evt) || [];
      arr.push(cb);
      this.handlers.set(evt, arr);
    }
    off(evt: string, cb: Function) {
      const arr = this.handlers.get(evt) || [];
      this.handlers.set(evt, arr.filter(f => f !== cb));
    }
    _emit(evt: string, payload?: any) {
      (this.handlers.get(evt) || []).forEach(fn => fn(payload ?? { type: evt }));
    }
  }

  // Real dash.js exposes events as a static on the MediaPlayer factory function
  // (dashjs.MediaPlayer.events) - DashManager resolves E from there, so the mock
  // must too or handlers get registered under `undefined` and never fire.
  const mediaPlayerFactory = () => ({
    create: () => new FakeMediaPlayer(),
    events: FakeMediaPlayer.events,
  });
  (mediaPlayerFactory as any).events = FakeMediaPlayer.events;

  const api = {
    MediaPlayer: mediaPlayerFactory,
    Debug: { LOG_LEVEL_DEBUG: 4 },
    ProtectionEvents: FakeMediaPlayer.ProtectionEvents,
    // Expose class for tests (so we can instanceof if needed)
    __FakeMediaPlayer: FakeMediaPlayer,
  };

  return api as any;
});

// detector mock for DASH
vi.mock('./dash-detect', () => {
  enum DashEncryptionKind {
    CLEAR = 'CLEAR',
    CENC = 'CENC',
    ENCRYPTED_UNKNOWN = 'ENCRYPTED_UNKNOWN',
    UNDETERMINED = 'UNDETERMINED',
  }
  return {
    DashEncryptionKind,
    detectDashProtection: vi.fn(async (_url: string) => ({
      kind: DashEncryptionKind.CLEAR,
      drmSystems: [] as string[],
      reasons: [] as string[],
      inspected: [] as string[],
      hasCencPssh: false,
      hasDefaultKid: false,
    })),
  };
});

// byte util used for server cert
vi.mock('../../../../../hosanna-ui/lib/byte-utils', () => ({
  base64ToArrayBuffer: (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer,
}));

vi.mock('@hs-src/hosanna-bridge-lib/decorators', async (importOriginal) => {
  const actual = await importOriginal() as any;
  return {
    ...actual,  // Include all original exports like platformGlobal
    inject: () => () => { }  // Stub only inject
  };
});
import * as dashjs from 'dashjs';
import { detectDashProtection, DashEncryptionKind } from './dash-detect';
import { DashManager } from './DashManager';
import { VideoDRMType } from '../../../../common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

function makeFakeVideo(): HTMLVideoElement {
  // @ts-expect-error – minimal fake
  const v: HTMLVideoElement = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    pause: vi.fn(),
    load: vi.fn(),
    setMediaKeys: vi.fn().mockResolvedValue(undefined),
  };
  return v;
}

describe('DashManager', () => {
  let video: HTMLVideoElement;
  let onDrmIssue: ReturnType<typeof vi.fn>;
  let onError: ReturnType<typeof vi.fn>;
  let mockVideo: HTMLVideoElement;
  let mockPlayer: any;
  let dashManager: DashManager;

  const setUA = (ua: string) => {
    global.navigator = { userAgent: ua } as any;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({
      getFlag: vi.fn().mockReturnValue(false)
    });
    video = makeFakeVideo();
    onDrmIssue = vi.fn();
    onError = vi.fn();
    setUA('Mozilla/5.0'); // default
    mockVideo = document.createElement('video');
    mockPlayer = dashjs.MediaPlayer().create();
    dashManager = new DashManager(mockVideo);
    vi.spyOn(mockPlayer, 'on');
  });

  afterEach(() => {
    // nothing special
  });

  it('clear DASH: wires player, does NOT set protection data, no warnings', async () => {
    // detector returns CLEAR by default
    const mgr = new DashManager(video);

    await mgr.initialize(
      'https://cdn.example.com/clear.mpd',
      undefined,
      undefined,
      onDrmIssue
    );

    const player = (mgr as any).player;
    expect(player).toBeTruthy();
    expect(player.initialize).toHaveBeenCalledWith(video, 'https://cdn.example.com/clear.mpd', true);
    expect(player.setProtectionData).not.toHaveBeenCalled(); // clear → no protData
    expect(onDrmIssue).not.toHaveBeenCalled();
  });

  it('FairPlay-only MPD: surfaces unsupported message (no player created)', async () => {
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['fairplay'],
      reasons: ['FP only'],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: false,
    });

    const mgr = new DashManager(video);
    await mgr.initialize('https://cdn.example.com/fp-only.mpd', {}, {}, onDrmIssue);

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM CONFIG MISSING',
      'Encrypted DASH detected, but no license server URL was provided.'
    );
    expect((mgr as any).player).toBeUndefined();
  });

  it('encrypted WV but license URL missing: warns and still initializes (no protData)', async () => {
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['widevine'],
      reasons: ['WV present'],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: false,
    });

    const mgr = new DashManager(video);
    await mgr.initialize(
      'https://cdn.example.com/encrypted.mpd',
      { keySystem: VideoDRMType.Widevine /* no licenseServerURL */ },
      {},
      onDrmIssue
    );

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM CONFIG MISSING',
      'Encrypted DASH detected, but no license server URL was provided.'
    );

    const player = (mgr as any).player;
    expect(player).toBeTruthy();
    expect(player.setProtectionData).not.toHaveBeenCalled(); // no URL → no protData
    expect(player.initialize).toHaveBeenCalledWith(video, 'https://cdn.example.com/encrypted.mpd', true);
  });

  it('multi-DRM (WV + FP), Auto + generic URL: chooses WV and sets WV protData', async () => {
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['widevine', 'fairplay'],
      reasons: ['multi'],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: false,
    });

    const certB64 = btoa('dummy-cert-binary');
    const mgr = new DashManager(video);
    await mgr.initialize(
      'https://cdn.example.com/multi.mpd',
      {
        keySystem: VideoDRMType.Auto,
        licenseServerURL: 'https://la.example.com/wv-or-pr',
        serverCertificateB64: certB64,
      },
      { 'x-dt-auth-token': 'abc' },
      onDrmIssue
    );

    const player = (mgr as any).player;
    expect(player).toBeTruthy();
    expect(player.setProtectionData).toHaveBeenCalledTimes(1);

    const prot = player.setProtectionData.mock.calls[0][0];
    expect(Object.keys(prot)).toEqual(['com.widevine.alpha']);
    expect(prot['com.widevine.alpha'].serverURL).toBe('https://la.example.com/wv-or-pr');
    expect(prot['com.widevine.alpha'].httpRequestHeaders).toEqual({ 'x-dt-auth-token': 'abc' });
    expect(prot['com.widevine.alpha'].serverCertificate).toBeInstanceOf(ArrayBuffer);

    expect(onDrmIssue).not.toHaveBeenCalled();
    expect(player.initialize).toHaveBeenCalledWith(video, 'https://cdn.example.com/multi.mpd', true);
  });

  it('PlayReady requested: sets PR protData with URL and headers', async () => {
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['playready'],
      reasons: ['PR present'],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: false,
    });

    const mgr = new DashManager(video);
    await mgr.initialize(
      'https://cdn.example.com/pr.mpd',
      {
        keySystem: VideoDRMType.PlayReady,
        licenseServerURL: 'https://la.example.com/pr',
      },
      { 'x-auth': 't' },
      onDrmIssue
    );

    const player = (mgr as any).player;
    const prot = player.setProtectionData.mock.calls[0][0];
    expect(Object.keys(prot)).toEqual(['com.microsoft.playready']);
    expect(prot['com.microsoft.playready'].serverURL).toBe('https://la.example.com/pr');
    expect(prot['com.microsoft.playready'].httpRequestHeaders).toEqual({ 'x-auth': 't' });
  });

  it('detector failure is non-fatal (still wires player)', async () => {
    vi.mocked(detectDashProtection as any).mockRejectedValueOnce(new Error('fetch fail'));
    const mgr = new DashManager(video);

    await mgr.initialize(
      'https://cdn.example.com/any.mpd',
      { keySystem: VideoDRMType.Auto },
      {},
      onDrmIssue
    );

    const player = (mgr as any).player;
    expect(player).toBeTruthy();
    expect(player.initialize).toHaveBeenCalled();
  });

  it('reports fatal manifest detection HTTP errors through onError', async () => {
    const error = new Error('HTTP 403 for https://cdn.example.com/video.mpd');
    vi.mocked(detectDashProtection as any).mockRejectedValueOnce(error);
    const mgr = new DashManager(video, { onError });

    await mgr.initialize(
      'https://cdn.example.com/video.mpd',
      { keySystem: VideoDRMType.Auto },
      {},
      onDrmIssue
    );

    expect(onError).toHaveBeenCalledWith(error);
    expect((mgr as any).player).toBeUndefined();
  });

  it('reports generic dash.js playback errors through onError', async () => {
    const mgr = new DashManager(video, { onError });
    await mgr.initialize('https://cdn.example.com/video.mpd', undefined, undefined, onDrmIssue);

    const player = (mgr as any).player;
    const E = (dashjs as any).MediaPlayer().events;
    (player as any)._emit(E.ERROR, { error: { code: 27, message: 'Manifest request failed' } });

    expect(onError).toHaveBeenCalledWith(expect.any(Error));
    expect(onError.mock.calls[0][0].message).toBe('DASH playback error code 27: Manifest request failed');
  });

  it('destroy() resets player and calls setMediaKeys(null) best-effort', async () => {
    const mgr = new DashManager(video);
    await mgr.initialize('https://cdn.example.com/clear.mpd', undefined, undefined, onDrmIssue);

    const player = (mgr as any).player;
    expect(player).toBeTruthy();

    mgr.destroy();
    expect(player.reset).toHaveBeenCalled();
    expect(video.setMediaKeys).toHaveBeenCalled(); // cleared CDM
    expect((mgr as any).player).toBeUndefined();
  });

  it('Edge on macOS: PR-only MPD → shows unsupported and bails', async () => {
    setUA('Some Edg/126 Macintosh'); // Edge + macOS
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['playready'],
      reasons: ['PR only'],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: false,
    });

    const mgr = new DashManager(video);
    await mgr.initialize('https://cdn.example.com/pr-only.mpd', {}, {}, onDrmIssue);

    expect(onDrmIssue).toHaveBeenCalledWith(
      'DRM NOT SUPPORTED ON WEB',
      'PlayReady is not supported on Edge for macOS. Provide a Widevine stream or use Safari (HLS/FairPlay).'
    );
    expect((mgr as any).player).toBeUndefined();
  });

  it('PR→WV immediate retry on error 112 when WV is present in MPD and license URLs differ', async () => {
    // MPD signals both WV and PR
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['playready', 'widevine'],
      reasons: ['multi'],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: true,
    });

    const mgr = new DashManager(video);
    await mgr.initialize(
      'https://cdn.example.com/multi.mpd',
      {
        keySystem: VideoDRMType.PlayReady,
        licenseServerURLPlayReady: 'https://la.example.com/pr',
        licenseServerURLWidevine: 'https://la.example.com/wv',
      } as any,
      {},
      onDrmIssue
    );

    // First player (PR)
    const firstPlayer = (mgr as any).player;
    expect(firstPlayer).toBeTruthy();

    // PR protData configured
    expect(firstPlayer.setProtectionData).toHaveBeenCalledTimes(1);
    const firstProt = firstPlayer.setProtectionData.mock.calls[0][0];
    expect(Object.keys(firstProt)).toEqual(['com.microsoft.playready']);
    expect(firstProt['com.microsoft.playready'].serverURL).toBe('https://la.example.com/pr');

    // Emit error 112 → manager should retry with WV
    const E = (dashjs as any).MediaPlayer().events;
    (firstPlayer as any)._emit(E.ERROR, { error: { code: 112 } });

    // Allow async fallback to happen
    const flush = () => new Promise(r => setTimeout(r, 0));
    await flush();
    await flush();

    // New player selected
    const secondPlayer = (mgr as any).player;
    expect(secondPlayer).toBeTruthy();
    expect(secondPlayer).not.toBe(firstPlayer);

    // WV protData configured on retry with WV URL
    expect(secondPlayer.setProtectionData).toHaveBeenCalledTimes(1);
    const secondProt = secondPlayer.setProtectionData.mock.calls[0][0];
    expect(Object.keys(secondProt)).toEqual(['com.widevine.alpha']);
    expect(secondProt['com.widevine.alpha'].serverURL).toBe('https://la.example.com/wv');

    // No dialog during auto-retry path
    expect(onDrmIssue).not.toHaveBeenCalled();
  });
  it('dialog de-dup: only one UI alert even if multiple dash.js errors are emitted', async () => {
    vi.mocked(detectDashProtection as any).mockResolvedValueOnce({
      kind: DashEncryptionKind.CENC,
      drmSystems: ['widevine'],
      reasons: [],
      inspected: [],
      hasCencPssh: true,
      hasDefaultKid: true,
    });

    const mgr = new DashManager(video);
    await mgr.initialize(
      'https://cdn.example.com/encrypted.mpd',
      { keySystem: VideoDRMType.Widevine /* missing license to trigger 111 */ },
      {},
      onDrmIssue
    );

    const player = (mgr as any).player;
    const E = (dashjs as any).MediaPlayer().events;

    // Emit two errors that would normally cause two dialogs
    (player as any)._emit(E.ERROR, { error: { code: 111 } });
    (player as any)._emit(E.ERROR, { error: { code: 114 } });

    expect(onDrmIssue).toHaveBeenCalledTimes(1);
    expect(onDrmIssue.mock.calls[0][0]).toMatch(/DRM CONFIG MISSING|DRM LICENSE ERROR/);
  });

  it('should enable verbose logging if flag is true', () => {
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({
      getFlag: vi.fn().mockReturnValue(true)
    });
    dashManager['enableVerboseLogging'](mockPlayer, mockVideo);
    expect(mockPlayer.on).toHaveBeenCalled();
  });

  describe('Audio Tracks', () => {
    let mockPlayerWithTracks: any;

    beforeEach(() => {
      // Create a mock player with getTracksFor and getCurrentTrackFor methods
      mockPlayerWithTracks = {
        getTracksFor: vi.fn(),
        getCurrentTrackFor: vi.fn(),
        setCurrentTrack: vi.fn(),
      };
      (dashManager as any).player = mockPlayerWithTracks;
    });

    it('should extract audio tracks matching Roku format - Mandarin track', () => {
      // Mock dash.js track structure based on real data
      const mockTracks = [
        {
          lang: 'zh-cmn',
          labels: ['Mandarin (Stereo)'],
          codec: 'mp4a.40.2',
          mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
          representation: {
            codec: 'mp4a.40.2',
            mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks).toHaveLength(1);
      expect(tracks[0]).toEqual({
        Language: 'zh-cmn',
        Name: 'Mandarin (Stereo)',
        Track: 'dash/a~AAC~zh-cmn~main~~2~Mandarin (Stereo)',
        Format: 'ISO/IEC 14496-3, Advanced Audio Coding, ASC header',
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
    });

    it('should extract audio tracks matching Roku format - Cantonese Stereo track', () => {
      const mockTracks = [
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Stereo)'],
          codec: 'mp4a.40.2',
          mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks).toHaveLength(1);
      expect(tracks[0]).toEqual({
        Language: 'zh-yue',
        Name: 'Cantonese (Stereo)',
        Track: 'dash/a~AAC~zh-yue~main~~2~Cantonese (Stereo)',
        Format: 'ISO/IEC 14496-3, Advanced Audio Coding, ASC header',
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
    });

    it('should extract audio tracks matching Roku format - Cantonese Surround track', () => {
      const mockTracks = [
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Surround)'],
          codec: 'mp4a.40.2',
          mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          role: 'main',
          audioChannelConfiguration: { value: 6 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks).toHaveLength(1);
      expect(tracks[0]).toEqual({
        Language: 'zh-yue',
        Name: 'Cantonese (Surround)',
        Track: 'dash/a~AAC~zh-yue~main~~6~Cantonese (Surround)',
        Format: 'ISO/IEC 14496-3, Advanced Audio Coding, ASC header',
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
    });

    it('should extract multiple audio tracks correctly', () => {
      const mockTracks = [
        {
          lang: 'zh-cmn',
          labels: ['Mandarin (Stereo)'],
          codec: 'mp4a.40.2',
          mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Stereo)'],
          codec: 'mp4a.40.2',
          mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Surround)'],
          codec: 'mp4a.40.2',
          mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          role: 'main',
          audioChannelConfiguration: { value: 6 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks).toHaveLength(3);
      expect(tracks[0].Track).toBe('dash/a~AAC~zh-cmn~main~~2~Mandarin (Stereo)');
      expect(tracks[1].Track).toBe('dash/a~AAC~zh-yue~main~~2~Cantonese (Stereo)');
      expect(tracks[2].Track).toBe('dash/a~AAC~zh-yue~main~~6~Cantonese (Surround)');
    });

    it('should handle tracks with language from adaptationSet', () => {
      const mockTracks = [
        {
          adaptationSet: { lang: 'zh-cmn' },
          labels: ['Mandarin'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Language).toBe('zh-cmn');
    });

    it('should handle tracks with role as object', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'mp4a.40.2',
          role: { value: 'main', schemeIdUri: 'urn:mpeg:dash:role:2011' },
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~main~');
    });

    it('should handle tracks with role from roles array', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'mp4a.40.2',
          roles: [{ value: 'main' }],
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~main~');
    });

    it('should handle tracks without channels (empty string)', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'mp4a.40.2',
          role: 'main',
          // No audioChannelConfiguration
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~~~English');
    });

    it('should extract codec from representation if not in track', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          representation: {
            codec: 'mp4a.40.2',
            mimeType: 'audio/mp4;codecs="mp4a.40.2"',
          },
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~AAC~');
      expect(tracks[0].Format).toBe('ISO/IEC 14496-3, Advanced Audio Coding, ASC header');
    });

    it('should handle AC-3 codec', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'ac-3',
          mimeType: 'audio/mp4;codecs="ac-3"',
          role: 'main',
          audioChannelConfiguration: { value: 6 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~AC3~');
      expect(tracks[0].Format).toBe('Dolby Digital');
    });

    it('should handle EC-3 codec', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'ec-3',
          mimeType: 'audio/mp4;codecs="ec-3"',
          role: 'main',
          audioChannelConfiguration: { value: 6 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~EC3~');
      expect(tracks[0].Format).toBe('Dolby Digital Plus');
    });

    it('should return empty array when getTracksFor is not available', () => {
      (dashManager as any).player = {};

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks).toEqual([]);
    });

    it('should get current audio track correctly', () => {
      const mockTracks = [
        {
          lang: 'zh-cmn',
          labels: ['Mandarin (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.getCurrentTrackFor.mockReturnValue(mockTracks[1]); // Current is Cantonese

      const currentTrack = dashManager.getCurrentAudioTrack();

      expect(currentTrack).toBe('dash/a~AAC~zh-yue~main~~2~Cantonese (Stereo)');
    });

    it('should return empty string when no current track', () => {
      mockPlayerWithTracks.getTracksFor.mockReturnValue([]);
      mockPlayerWithTracks.getCurrentTrackFor.mockReturnValue(null);

      const currentTrack = dashManager.getCurrentAudioTrack();

      expect(currentTrack).toBe('');
    });

    it('should select audio track by Track identifier', () => {
      const mockTracks = [
        {
          lang: 'zh-cmn',
          labels: ['Mandarin (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.setCurrentTrack.mockReturnValue(undefined);

      const trackId = 'dash/a~AAC~zh-yue~main~~2~Cantonese (Stereo)';
      const result = dashManager.selectAudioTrack(trackId);

      expect(result).toBe(true);
      expect(mockPlayerWithTracks.setCurrentTrack).toHaveBeenCalledWith(mockTracks[1]);
    });

    it('should select audio track by index fallback', () => {
      const mockTracks = [
        {
          lang: 'zh-cmn',
          labels: ['Mandarin (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
        {
          lang: 'zh-yue',
          labels: ['Cantonese (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.setCurrentTrack.mockReturnValue(undefined);

      const result = dashManager.selectAudioTrack('1');

      expect(result).toBe(true);
      expect(mockPlayerWithTracks.setCurrentTrack).toHaveBeenCalledWith(mockTracks[1]);
    });

    it('should return false when track selection fails', () => {
      const mockTracks = [
        {
          lang: 'zh-cmn',
          labels: ['Mandarin (Stereo)'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.setCurrentTrack.mockImplementation(() => {
        throw new Error('Selection failed');
      });

      const result = dashManager.selectAudioTrack('dash/a~AAC~zh-cmn~main~~2~Mandarin (Stereo)');

      expect(result).toBe(false);
    });

    it('should handle label as object with text property', () => {
      const mockTracks = [
        {
          lang: 'en',
          label: { text: 'English (Stereo)' },
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Name).toBe('English (Stereo)');
    });

    it('should handle labels array with objects', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: [{ text: 'English (Stereo)' }],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Name).toBe('English (Stereo)');
    });

    it('should default to AAC when codec cannot be determined', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          // No codec info
          role: 'main',
          audioChannelConfiguration: { value: 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~AAC~');
    });

    it('should handle channels from different locations', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'mp4a.40.2',
          role: 'main',
          channels: 6, // Direct channels property
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~~6~');
    });

    it('should infer channels from language code - stereo', () => {
      // Some DASH streams encode channel info in language field
      const mockTracks = [
        {
          lang: 'en_stereo',
          labels: [],
          codec: 'mp4a.40.2',
          role: 'main',
          // No audioChannelConfiguration
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Language).toBe('en_stereo');
      expect(tracks[0].Track).toBe('dash/a~AAC~en_stereo~main~~2~');
    });

    it('should infer channels from language code - surround', () => {
      const mockTracks = [
        {
          lang: 'en_surround',
          labels: [],
          codec: 'mp4a.40.2',
          role: 'main',
          // No audioChannelConfiguration
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Language).toBe('en_surround');
      expect(tracks[0].Track).toBe('dash/a~AAC~en_surround~main~~6~');
    });

    it('should infer channels from language code - no-voices_stereo', () => {
      const mockTracks = [
        {
          lang: 'no-voices_stereo',
          labels: [],
          codec: 'mp4a.40.2',
          role: 'main',
          // No audioChannelConfiguration
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Language).toBe('no-voices_stereo');
      expect(tracks[0].Track).toBe('dash/a~AAC~no-voices_stereo~main~~2~');
    });

    it('should handle 7.1 surround (8 channels)', () => {
      const mockTracks = [
        {
          lang: 'en_7.1',
          labels: [],
          codec: 'mp4a.40.2',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toBe('dash/a~AAC~en_7.1~main~~8~');
    });

    it('should extract channels from representation.adaptation.audioChannelConfiguration', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'mp4a.40.2',
          role: 'main',
          representation: {
            adaptation: {
              audioChannelConfiguration: { value: 6 },
            },
          },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~~6~');
    });

    it('should extract channels from audioChannelConfiguration @value attribute', () => {
      const mockTracks = [
        {
          lang: 'en',
          labels: ['English'],
          codec: 'mp4a.40.2',
          role: 'main',
          audioChannelConfiguration: { '@value': 2 },
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableAudioTracks();

      expect(tracks[0].Track).toContain('~~2~');
    });
  });

  describe('Subtitle Tracks', () => {
    let mockPlayerWithTracks: any;

    beforeEach(() => {
      mockPlayerWithTracks = {
        getTracksFor: vi.fn(),
        getCurrentTrackFor: vi.fn(),
        setTextTrack: vi.fn(),
        setCurrentTrack: vi.fn(),
      };
      (dashManager as any).player = mockPlayerWithTracks;
    });

    it('should extract subtitle tracks matching Roku format - German track', () => {
      const mockTracks = [
        {
          lang: 'de',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks).toHaveLength(1);
      expect(tracks[0]).toEqual({
        Description: '',
        Language: 'de',
        TrackName: 'dash/c~WEBVTT~de~main~~',
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: false,
        HasAccessibilitySign: false,
      });
    });

    it('should extract subtitle tracks matching Roku format - English track', () => {
      const mockTracks = [
        {
          lang: 'en',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks[0]).toEqual({
        Description: '',
        Language: 'en',
        TrackName: 'dash/c~WEBVTT~en~main~~',
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: false,
        HasAccessibilitySign: false,
      });
    });

    it('should extract multiple subtitle tracks correctly', () => {
      const mockTracks = [
        {
          lang: 'de',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
        {
          lang: 'en',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
        {
          lang: 'es',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
        {
          lang: 'fr',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks).toHaveLength(4);
      expect(tracks[0].TrackName).toBe('dash/c~WEBVTT~de~main~~');
      expect(tracks[1].TrackName).toBe('dash/c~WEBVTT~en~main~~');
      expect(tracks[2].TrackName).toBe('dash/c~WEBVTT~es~main~~');
      expect(tracks[3].TrackName).toBe('dash/c~WEBVTT~fr~main~~');
    });

    it('should have empty Description matching Roku behavior', () => {
      const mockTracks = [
        {
          lang: 'en',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks[0].Description).toBe('');
    });

    it('should extract codec from mimeType', () => {
      const mockTracks = [
        {
          lang: 'en',
          mimeType: 'application/ttml+xml',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks[0].TrackName).toContain('~TTML~');
    });

    it('should extract codec from representation', () => {
      const mockTracks = [
        {
          lang: 'en',
          representation: {
            codec: 'webvtt',
            mimeType: 'text/vtt',
          },
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks[0].TrackName).toContain('~WEBVTT~');
    });

    it('should default to WEBVTT when codec cannot be determined', () => {
      const mockTracks = [
        {
          lang: 'en',
          role: 'main',
          // No codec info
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);

      const tracks = dashManager.getAvailableSubtitleTracks();

      expect(tracks[0].TrackName).toContain('~WEBVTT~');
    });

    it('should get current subtitle track correctly', () => {
      const mockTracks = [
        {
          lang: 'de',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
        {
          lang: 'en',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.getCurrentTrackFor.mockReturnValue(mockTracks[1]); // Current is English

      const currentTrack = dashManager.getCurrentSubtitleTrack();

      expect(currentTrack).toBe('dash/c~WEBVTT~en~main~~');
    });

    it('should return empty string when no current subtitle track', () => {
      mockPlayerWithTracks.getTracksFor.mockReturnValue([]);
      mockPlayerWithTracks.getCurrentTrackFor.mockReturnValue(null);

      const currentTrack = dashManager.getCurrentSubtitleTrack();

      expect(currentTrack).toBe('');
    });

    it('should select subtitle track by Track identifier', () => {
      const mockTracks = [
        {
          lang: 'de',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
        {
          lang: 'en',
          mimeType: 'text/vtt',
          codec: 'webvtt',
          role: 'main',
        },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.setTextTrack.mockReturnValue(undefined);

      const trackId = 'dash/c~WEBVTT~en~main~~';
      const result = dashManager.selectSubtitleTrack(trackId, true);

      expect(result).toBe(true);
      expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(1);
      expect(mockPlayerWithTracks.setTextTrack).not.toHaveBeenCalledWith(-1);
    });

    it('should select subtitle track but hide when show is false', () => {
      const mockTracks = [
        { lang: 'de', mimeType: 'text/vtt', codec: 'webvtt', role: 'main' },
        { lang: 'en', mimeType: 'text/vtt', codec: 'webvtt', role: 'main' },
      ];

      mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
      mockPlayerWithTracks.setTextTrack.mockReturnValue(undefined);

      const result = dashManager.selectSubtitleTrack('dash/c~WEBVTT~en~main~~', false);

      expect(result).toBe(true);
      expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(1);
      expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(-1);
    });

    it('should disable subtitle track when trackId is empty', () => {
      mockPlayerWithTracks.getTracksFor.mockReturnValue([]);
      mockPlayerWithTracks.setTextTrack.mockReturnValue(undefined);

      const result = dashManager.selectSubtitleTrack('', false);

      expect(result).toBe(true);
      expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(-1);
    });

    describe('setSubtitleDisplay', () => {
      it('should hide text track when show is false and remember current index', () => {
        const mockTracks = [
          { lang: 'de', mimeType: 'text/vtt', codec: 'webvtt', role: 'main' },
          { lang: 'en', mimeType: 'text/vtt', codec: 'webvtt', role: 'main' },
        ];

        mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
        mockPlayerWithTracks.getCurrentTrackFor.mockReturnValue(mockTracks[1]);

        dashManager.setSubtitleDisplay(false);

        expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(-1);
      });

      it('should show previously selected text track when show is true', () => {
        const mockTracks = [
          { lang: 'de', mimeType: 'text/vtt', codec: 'webvtt', role: 'main' },
          { lang: 'en', mimeType: 'text/vtt', codec: 'webvtt', role: 'main' },
        ];

        mockPlayerWithTracks.getTracksFor.mockReturnValue(mockTracks);
        // Simulate that we had selected index 1 (English) before hiding
        dashManager.selectSubtitleTrack('dash/c~WEBVTT~en~main~~', true);
        mockPlayerWithTracks.setTextTrack.mockClear();

        dashManager.setSubtitleDisplay(false);
        expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(-1);
        mockPlayerWithTracks.setTextTrack.mockClear();

        dashManager.setSubtitleDisplay(true);
        expect(mockPlayerWithTracks.setTextTrack).toHaveBeenCalledWith(1);
      });

      it('should no-op when player has no getTracksFor or setTextTrack', () => {
        (dashManager as any).player = { getTracksFor: vi.fn() };

        dashManager.setSubtitleDisplay(false);

        expect((dashManager as any).player.setTextTrack).toBeUndefined();
      });

      it('should no-op when player is undefined', () => {
        (dashManager as any).player = undefined;

        expect(() => dashManager.setSubtitleDisplay(false)).not.toThrow();
        expect(() => dashManager.setSubtitleDisplay(true)).not.toThrow();
      });
    });
  });
});
