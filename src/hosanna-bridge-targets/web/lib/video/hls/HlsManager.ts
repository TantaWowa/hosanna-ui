
/* eslint-disable @typescript-eslint/no-explicit-any */
import Hls, { Events, KeySystems, type HlsConfig } from 'hls.js';
import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNContentNode, IVideoAudioTrackInfo, IVideoSubtitleTrackInfo, VideoDRMType } from '../../../../common/sg-api';
import { HlsEncryptionKind, detectHlsEncryption } from './hls-detect';
import { TileInfoDictionary, HlsParser } from './HlsParser';
import { parseTrackIndex } from '../track-utils';
import { base64ToArrayBuffer } from '@hs-src/hosanna-ui/lib/byte-utils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { LivePlaylistRegistry } from '@hs-src/hosanna-ui/lib/video/live-playlist';

type HlsDrmParams = {
  keySystem?: VideoDRMType;
  licenseServerURL?: string;
  serverCertificateB64?: string;
};

type ContentWithDrm = Omit<ISGNContentNode, 'drmParams' | 'drmHeaders'> & {
  drmParams?: HlsDrmParams;
  drmHeaders?: Record<string, string>;
};

export type HlsManagerConfig = {
  video: HTMLVideoElement;
  content?: ContentWithDrm;
  drmHttpAgent?: ISGIHttpAgent;
  enableVerboseLogs?: boolean;

  onReadyToPlay?: () => void;
  onDrmIssue?: (title: string, message: string) => void;
  onError?: (err: unknown) => void;
  onThumbnails?: (tiles: TileInfoDictionary) => void;
  onStreamingSegment?: (segment: Record<string, unknown>) => void;
  onDownloadedSegment?: (segment: Record<string, unknown>) => void;
  onLiveStatus?: (status: { isLive: boolean; playlistType: string }) => void;
  autoplayOnReady?: boolean;
};

export class HlsManager {
  private hls?: Hls;
  private readonly v: HTMLVideoElement;
  private readonly config: HlsManagerConfig;
  private loadToken = 0;
  private livePlaylistUnsubscribe?: () => void;
  private livePlaylistSelectedIndex = '';
  private livePlaylistVersion = '';

  constructor(deps: HlsManagerConfig) {
    this.config = deps;
    this.v = deps.video;
  }

  async destroy() {
    // Invalidate any in-flight load() so it can't attach a stale Hls instance
    // to the media element after teardown (load awaits network detection and
    // would otherwise resume against a video element a newer pipeline owns).
    this.loadToken++;
    this.livePlaylistUnsubscribe?.();
    this.livePlaylistUnsubscribe = undefined;
    this.livePlaylistSelectedIndex = '';
    this.livePlaylistVersion = '';
    const h = this.hls;
    this.hls = undefined;

    // Stop playback + flush decoders and MSE

    //
    try { this.v.pause(); } catch { console.warn('Cannot pause video element') }
    try { this.v.removeAttribute('src'); } catch { console.warn('Cannot remove src attribute') }
    try { this.v.load(); } catch { console.warn('Cannot load video') }

    // Tear down hls.js cleanly
    try { h?.stopLoad(); } catch { console.warn('Hls stop load') }
    try { h?.detachMedia(); } catch { console.warn('Hls cannot detach media') }
    try { h?.destroy(); } catch { console.warn('Hls cannot destroy') }
  }

  async load(masterUrl: string) {
    console.info('[HlsManager] load:', masterUrl);
    await this.destroy();
    // Claim the token after destroy() (which bumps it to cancel prior loads).
    const myToken = ++this.loadToken;
    const isLivePlaylistUrl = LivePlaylistRegistry.has(masterUrl);
    const initialLivePlaylistText = isLivePlaylistUrl ? LivePlaylistRegistry.get(masterUrl) ?? '' : '';
    this.livePlaylistSelectedIndex = isLivePlaylistUrl ? getLivePlaylistSelectedIndex(initialLivePlaylistText) : '';
    this.livePlaylistVersion = isLivePlaylistUrl ? getLivePlaylistVersion(initialLivePlaylistText) : '';

    // Quick detect for UX (no EME touching here)
    try {
      if (!isLivePlaylistUrl) {
        const det = await detectHlsEncryption(masterUrl, { maxVariants: 2, rangeBytes: 2048 });
        console.info('[HlsManager] detected:', det.kind, det.drmSystems, det.segmentProbe);

        // If a manifest is FP-only and we’re not Safari/FP-capable → fail early
        const hasWV = det.drmSystems.includes('widevine');
        const hasPR = det.drmSystems.includes('playready');
        const hasFP = det.drmSystems.includes('fairplay');
        if (hasFP && !hasWV && !hasPR) {
          this.config.onDrmIssue?.('DRM NOT SUPPORTED ON WEB', 'This stream is FairPlay-only; the web build does not support FairPlay.');
          return;
        }

        // TS+SAMPLE-AES is not playable via WV/PR in browsers
        if (det.kind === HlsEncryptionKind.SAMPLE_AES_TS) {
          this.config.onDrmIssue?.('DRM NOT SUPPORTED ON WEB', 'Transport Stream (TS) + SAMPLE-AES is unsupported with Widevine/PlayReady in browsers.');
          return;
        }

        // If it’s encrypted CMAF and missing license URL, warn
        const licenseUrl = this.config.content?.drmParams?.licenseServerURL;
        if (det.kind === HlsEncryptionKind.CMAF_CENC && !licenseUrl) {
          this.config.onDrmIssue?.('DRM NOT SUPPORTED ON WEB', 'Encrypted HLS (CMAF/fMP4) detected, but no license server URL was provided.');
        }
      }
    } catch (e) {
      if (!isLivePlaylistUrl) {
        console.warn('[HlsManager] detectStream failed:', (e as Error)?.message);
        if (isFatalManifestDetectionError(e)) {
          this.config.onError?.(e);
          return;
        }
      }
    }

    // Destroyed (or superseded by a newer load) while awaiting detection —
    // bail before attaching anything to the media element.
    if (myToken !== this.loadToken) return;

    // hls.js EME-only path
    const cfg: Partial<HlsConfig> = this.makeHlsEmeConfig();
    if (isLivePlaylistUrl) {
      (cfg as any).loader = createLivePlaylistLoader();
      (cfg as any).startPosition = 0;
      (cfg as any).autoStartLoad = true;
      (cfg as any).liveSyncDurationCount = 5;
      (cfg as any).liveMaxLatencyDurationCount = 10;
    }
    const hls = new Hls(cfg);
    this.hls = hls;
    const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils');
    hls.config.debug = developerUtils.getFlag<boolean>('video.enableHlsVerboseLogging', false);
    if (hls.config.debug) this.enableVerboseLogging(hls, this.v);
    const isLivePlaylistLoggingEnabled = hls.config.debug
      || developerUtils.getFlag<boolean>('livePlaylist.enableHlsLogging', false) === true
      || developerUtils.getFlag<boolean>('livePlaylist.verboseLogging', false) === true;
    if (isLivePlaylistUrl && isLivePlaylistLoggingEnabled) this.enableLivePlaylistLogging(hls);

    hls.on(Events.MANIFEST_PARSED, () => {
      if (myToken !== this.loadToken) return;
      if (isLivePlaylistUrl) {
        if (isLivePlaylistLoggingEnabled) console.info('[HlsManager][live] startLoad(0)');
        hls.startLoad(0);
      }
      this.config.onReadyToPlay?.();
      if (this.shouldAutoplayOnReady()) {
        this.v.play().catch((err: any) => {
          // Autoplay interlock or “interrupted by new load” — not fatal
          if (err?.name !== 'AbortError') {
            console.info('[HlsManager] play() suppressed:', err?.name || err);
          }
        });
      }
    });

    hls.on(Events.ERROR, (_e, data: any) => {
      if (myToken !== this.loadToken) return;
      console.warn('[HlsManager] error', {
        type: data?.type,
        details: data?.details,
        fatal: data?.fatal,
        reason: data?.reason,
        error: data?.error?.message,
        url: data?.context?.url,
      });
      if (data?.type === 'keySystemError') {
        const xhr = data?.networkDetails as XMLHttpRequest | undefined;
        const vendor = xhr?.getResponseHeader?.('x-dt-resp-code') ?? '';
        const status = data?.response?.code ?? xhr?.status ?? '';
        console.warn('[HlsManager] keySystemError', data.details, 'HTTP', status, 'vendor', vendor);
        this.config.onDrmIssue?.('DRM NOT SUPPORTED ON WEB', `HTTP ${status} (vendor code ${vendor})`);
        return;
      }
      if (data?.fatal === true) {
        this.config.onError?.(new Error(buildFatalHlsErrorMessage(data)));
        // Fatal means hls.js has given up on recovery. Tear the pipeline down so it
        // doesn't keep retrying in the background or hold MSE/decoder resources after
        // the app has moved to an error state. Deferred so we don't destroy the Hls
        // instance from inside its own event dispatch.
        setTimeout(() => { void this.destroy(); }, 0);
      }
    });
    hls.on(Events.FRAG_CHANGED, (_e, data: any) => {
      if (myToken !== this.loadToken) return;
      this.config.onStreamingSegment?.(toSegmentPayload(data?.frag));
    });
    hls.on(Events.FRAG_LOADED, (_e, data: any) => {
      if (myToken !== this.loadToken) return;
      this.config.onDownloadedSegment?.(toSegmentPayload(data?.frag));
    });
    hls.on(Events.LEVEL_LOADED, (_e, data: any) => {
      if (myToken !== this.loadToken) return;
      this.config.onLiveStatus?.({
        isLive: data?.details?.live === true,
        playlistType: String(data?.details?.type || ''),
      });
    });

    hls.attachMedia(this.v);
    hls.loadSource(masterUrl);
    if (isLivePlaylistUrl) {
      this.livePlaylistUnsubscribe = LivePlaylistRegistry.subscribe((url, playlistText) => {
        if (myToken !== this.loadToken) return;
        if (LivePlaylistRegistry.get(masterUrl) !== LivePlaylistRegistry.get(url)) return;
        const selectedIndex = getLivePlaylistSelectedIndex(playlistText);
        const playlistVersion = getLivePlaylistVersion(playlistText);
        if (selectedIndex === '') return;
        const didSelectedIndexChange = selectedIndex !== this.livePlaylistSelectedIndex;
        const didPlaylistVersionChange = playlistVersion !== '' && playlistVersion !== this.livePlaylistVersion;
        if (!didSelectedIndexChange && !didPlaylistVersionChange) return;
        this.livePlaylistSelectedIndex = selectedIndex;
        this.livePlaylistVersion = playlistVersion;
        if (isLivePlaylistLoggingEnabled) {
          console.info('[HlsManager][live] virtual playlist changed', {
            selectedIndex,
            playlistVersion,
            didSelectedIndexChange,
          });
        }
        if (!didSelectedIndexChange) {
          this.refreshLivePlaylist(hls, isLivePlaylistLoggingEnabled);
          return;
        }
        if (didSelectedIndexChange) {
          try {
            this.v.currentTime = 0;
          } catch {
            console.warn('[HlsManager][live] Could not reset currentTime for selected index change');
          }
        }
        hls.stopLoad();
        hls.loadSource(masterUrl);
        hls.startLoad(0);
        if (this.shouldAutoplayOnReady()) {
          this.v.play().catch(() => undefined);
        }
      });
    }
    if (!isLivePlaylistUrl) {
      void this.loadThumbnails(masterUrl);
    }
  }

  private shouldAutoplayOnReady(): boolean {
    return this.config.autoplayOnReady !== false;
  }

  // ---------------- Tracks (Audio/Subtitles) ----------------

  /**
   * Returns audio tracks as Roku-like associative entries.
   * Track identifiers use simple 1-based numeric format: "1", "2", "3", etc.
   */
  getAvailableAudioTracks(): IVideoAudioTrackInfo[] {
    const h: any = this.hls as any;
    const tracks: any[] = (h && Array.isArray(h.audioTracks)) ? h.audioTracks : [];
    const out: IVideoAudioTrackInfo[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const t: any = tracks[i] || {};

      // Preserve language code as-is (e.g., "en", "dubbing") - don't convert
      const lang = String(t.lang || t.language || '').trim();

      // Extract name properly
      const name = extractHlsTrackName(t);

      // Extract format from codec - HLS AAC uses ADTS container
      const format = extractHlsAudioFormat(t);

      // Roku uses 1-based numeric Track identifiers for HLS: "1", "2", "3", etc.
      const trackId = String(i + 1);

      out.push({
        Language: lang || '',
        Name: name,
        Track: trackId,
        Format: format,
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
    }
    return out;
  }

  getCurrentAudioTrack(): string {
    const h: any = this.hls as any;
    const idx = typeof h?.audioTrack === 'number' ? h.audioTrack : -1;
    if (idx < 0) return '';

    // Roku uses 1-based numeric Track identifiers for HLS
    return String(idx + 1);
  }

  selectAudioTrack(trackId: string): boolean {
    const h: any = this.hls as any;
    if (!h) return false;
    const tracks: any[] = Array.isArray(h.audioTracks) ? h.audioTracks : [];
    if (!tracks.length) return false;

    // Roku uses 1-based numeric Track identifiers for HLS: "1", "2", "3", etc.
    // Convert to 0-based index for hls.js
    const trackNum = parseInt(trackId, 10);
    if (!Number.isNaN(trackNum) && trackNum >= 1 && trackNum <= tracks.length) {
      try {
        h.audioTrack = trackNum - 1; // Convert to 0-based index
        return true;
      } catch (e) {
        console.warn('[HlsManager] selectAudioTrack failed', e);
        return false;
      }
    }
    // Numeric but out of 1-based range (e.g. "0", "99") — do not fall back to language match
    if (!Number.isNaN(trackNum)) return false;

    // Fallback: match by language
    const idx = parseTrackIndex(trackId, tracks, (t) => String(t?.lang || t?.language || ''));
    if (idx < 0 || idx >= tracks.length) return false;
    try {
      h.audioTrack = idx;
      return true;
    } catch (e) {
      console.warn('[HlsManager] selectAudioTrack failed', e);
      return false;
    }
  }

  /**
   * Returns subtitle tracks as Roku-like associative entries.
   * Track identifiers match Roku's format: "webvtt/{index}" where index is 1-based.
   */
  getAvailableSubtitleTracks(): IVideoSubtitleTrackInfo[] {
    const h: any = this.hls as any;
    const tracks: any[] = (h && Array.isArray(h.subtitleTracks)) ? h.subtitleTracks : [];
    const out: IVideoSubtitleTrackInfo[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const t: any = tracks[i] || {};

      // Preserve language code as-is (e.g., "en", "de", "es", "fr") - don't convert to ISO-639-2
      const lang = String(t.lang || t.language || '').trim();

      // Extract description (name/label)
      const desc = extractHlsTrackName(t) || '';

      // Roku uses format: "webvtt/1", "webvtt/2", etc. (1-based index)
      const trackName = `webvtt/${i + 1}`;

      out.push({
        Description: desc,
        Language: lang || '',
        TrackName: trackName,
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: false,
        HasAccessibilitySign: false,
      });
    }
    return out;
  }

  getCurrentSubtitleTrack(): string {
    const h: any = this.hls as any;
    const idx = typeof h?.subtitleTrack === 'number' ? h.subtitleTrack : -1;
    if (idx < 0) return '';

    // Roku uses format: "webvtt/{index}" where index is 1-based
    return `webvtt/${idx + 1}`;
  }

  selectSubtitleTrack(trackId: string, show: boolean): boolean {
    const h: any = this.hls as any;
    if (!h) return false;

    const tracks: any[] = Array.isArray(h.subtitleTracks) ? h.subtitleTracks : [];
    if (!tracks.length) {
      // Still allow disabling subtitles if the API exists
      if (!trackId) {
        try {
          if (typeof h.subtitleTrack === 'number') h.subtitleTrack = -1;
          if (typeof h.subtitleDisplay === 'boolean') h.subtitleDisplay = false;
          return true;
        } catch { /* ignore */ }
      }
      return false;
    }

    if (!trackId) {
      try {
        h.subtitleTrack = -1;
        if (typeof h.subtitleDisplay === 'boolean') h.subtitleDisplay = false;
        return true;
      } catch (e) {
        console.warn('[HlsManager] disable subtitles failed', e);
        return false;
      }
    }

    // Roku uses format: "webvtt/{index}" where index is 1-based
    // Convert to 0-based index for hls.js
    if (trackId.startsWith('webvtt/')) {
      const trackNum = parseInt(trackId.replace('webvtt/', ''), 10);
      if (!Number.isNaN(trackNum) && trackNum >= 1 && trackNum <= tracks.length) {
        try {
          h.subtitleTrack = trackNum - 1; // Convert to 0-based index
          if (typeof h.subtitleDisplay === 'boolean') h.subtitleDisplay = !!show;
          return true;
        } catch (e) {
          console.warn('[HlsManager] selectSubtitleTrack failed', e);
          return false;
        }
      }
    }

    // Fallback: match by language
    const idx = parseTrackIndex(trackId, tracks, (t) => String(t?.lang || t?.language || ''));
    if (idx < 0 || idx >= tracks.length) return false;

    try {
      h.subtitleTrack = idx;
      if (typeof h.subtitleDisplay === 'boolean') h.subtitleDisplay = !!show;
      return true;
    } catch (e) {
      console.warn('[HlsManager] selectSubtitleTrack failed', e);
      return false;
    }
  }

  /**
   * Sets HLS subtitle display on/off without changing the selected track.
   * Call this when global caption mode toggles so HLS.js respects visibility.
   */
  setSubtitleDisplay(show: boolean): void {
    const h: any = this.hls as any;
    if (!h || typeof h.subtitleDisplay !== 'boolean') return;
    try {
      h.subtitleDisplay = show;
    } catch { /* ignore */ }
  }

  // --- thumbnails ---
  private async loadThumbnails(masterUrl: string) {
    try {
      const parser = new HlsParser();
      const tiles = await parser.fetchAndParseManifest(masterUrl);
      if (tiles && Object.keys(tiles).length > 0) {
        this.config.onThumbnails?.(tiles);
        if (this.config.enableVerboseLogs) console.info('[HlsManager] thumbnails parsed:', Object.keys(tiles));
      } else if (this.config.enableVerboseLogs) {
        console.info('[HlsManager] no thumbnails found');
      }
    } catch (e) {
      if (this.config.enableVerboseLogs) console.info('[HlsManager] thumbnails unavailable:', (e as Error)?.message);
    }
  }

  // --- EME via hls.js only (no manual MediaKeys) ---
  private makeHlsEmeConfig(): Partial<HlsConfig> {
    const drmParams = this.config.content?.drmParams;
    const ks = drmParams?.keySystem ?? VideoDRMType.Auto;
    const licenseUrl = drmParams?.licenseServerURL || '';
    const certB64 = drmParams?.serverCertificateB64;
    const canUseEme = typeof this.v.setMediaKeys === 'function';

    if (!licenseUrl) {
      return {
        debug: !!this.config.enableVerboseLogs,
        emeEnabled: false,
      };
    }

    if (!canUseEme) {
      this.config.onDrmIssue?.('DRM NOT SUPPORTED ON WEB', 'Encrypted HLS requires browser MediaKeys support.');
      return {
        debug: !!this.config.enableVerboseLogs,
        emeEnabled: false,
      };
    }

    const wantWV = ks === VideoDRMType.Widevine || ks === VideoDRMType.Auto;
    const wantPR = ks === VideoDRMType.PlayReady || ks === VideoDRMType.Auto;

    const drmSystems: Record<string, any> = {};
    if (wantWV) {
      drmSystems[KeySystems.WIDEVINE] = { licenseUrl };
      if (certB64) drmSystems[KeySystems.WIDEVINE].serverCertificate = base64ToArrayBuffer(certB64);
    }
    if (wantPR) {
      drmSystems[KeySystems.PLAYREADY] = { licenseUrl };
      if (certB64) drmSystems[KeySystems.PLAYREADY].serverCertificate = base64ToArrayBuffer(certB64);
    }

    const cfg: Partial<HlsConfig> = {
      debug: !!this.config.enableVerboseLogs,
      emeEnabled: true,
      drmSystems,
      // Let the CDM negotiate CBCS vs CENC — no scheme forcing
      licenseXhrSetup: (xhr /*, url, keyContext, challenge */) => {
        try { xhr.responseType = 'arraybuffer'; } catch { console.warn('wrong response type') }
        const auth = this.config.content?.drmHeaders || {};
        for (const [k, v] of Object.entries(auth)) xhr.setRequestHeader(k, String(v));
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        xhr.addEventListener('loadend', () => {
          const status = (xhr as any).status;
          const bytes = (xhr.response?.byteLength ?? 0);
          if (status >= 400) {
            const vendor = xhr.getResponseHeader?.('x-dt-resp-code') || '';
            console.warn('[HlsManager][LA] HTTP', status, 'bytes', bytes, 'vendor', vendor);
            this.config.onDrmIssue?.('DRM NOT SUPPORTED ON WEB', `HTTP ${status} (vendor code ${vendor})`);
          } else {
            console.info('[HlsManager][LA] HTTP', status, 'bytes', bytes);
          }
        });
      },
      // Unwrap JSON-wrapped licenses (e.g., DRMtoday)
      licenseResponseCallback: (xhr) => {
        const u8 = new Uint8Array((xhr.response ?? new ArrayBuffer(0)) as ArrayBuffer);
        if (!u8.length || u8[0] !== 0x7b) return u8.buffer; // not JSON → pass through

        try {
          const txt = new TextDecoder().decode(u8);
          const obj = JSON.parse(txt);
          if (obj?.status === 'OK' && typeof obj.license === 'string') {
            // base64 → ArrayBuffer
            const b = atob(obj.license);
            const out = new Uint8Array(b.length);
            for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
            return out.buffer;
          }
        } catch { console.warn('Cannot decode u8 string', u8) }
        return u8.buffer;
      },
    };

    return cfg;
  }

  private enableVerboseLogging(hls: Hls, video: HTMLVideoElement) {
    const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils');
    if (!developerUtils.getFlag<boolean>('video.enableHlsVerboseLogging', false)) {
      return;
    }

    hls.on(Events.MEDIA_ATTACHED, (_e, d) => console.info('[HLS] MEDIA_ATTACHED', d?.media));
    hls.on(Events.MANIFEST_LOADING, (_e, d) => console.info('[HLS] MANIFEST_LOADING', d?.url));
    hls.on(Events.MANIFEST_PARSED, (_e, d) =>
      console.info('[HLS] MANIFEST_PARSED', { levels: d?.levels?.length, firstLevel: d?.firstLevel })
    );
    hls.on(Events.LEVEL_LOADING, (_e, d) => console.info('[HLS] LEVEL_LOADING', d?.url, d?.level));
    hls.on(Events.LEVEL_LOADED, (_e, d) =>
      console.info('[HLS] LEVEL_LOADED', { level: d?.level, td: d?.details?.targetduration })
    );
    hls.on(Events.ERROR, (_e, data) => {
      const { type, details, fatal } = data as any;
      console.warn('[HLS WARN]', type, details, { fatal });
    });

    video.addEventListener('encrypted', (ev: MediaEncryptedEvent) =>
      console.info('[EME] <video> encrypted', ev.initDataType, ev.initData?.byteLength ?? 0)
    );
    video.addEventListener('waitingforkey', () => console.info('[EME] <video> waitingforkey'));
  }

  private enableLivePlaylistLogging(hls: Hls) {
    hls.on(Events.MANIFEST_LOADED, (_e, data: any) => {
      console.info('[HlsManager][live] MANIFEST_LOADED', {
        levels: data?.levels?.length,
        url: data?.url,
      });
    });
    hls.on(Events.MANIFEST_PARSED, (_e, data: any) => {
      console.info('[HlsManager][live] MANIFEST_PARSED', {
        levels: data?.levels?.length,
        firstLevel: data?.firstLevel,
      });
    });
    hls.on(Events.LEVEL_LOADING, (_e, data: any) => {
      console.info('[HlsManager][live] LEVEL_LOADING', data?.url);
    });
    hls.on(Events.LEVEL_LOADED, (_e, data: any) => {
      console.info('[HlsManager][live] LEVEL_LOADED', {
        fragments: data?.details?.fragments?.length,
        live: data?.details?.live,
        startSN: data?.details?.startSN,
        endSN: data?.details?.endSN,
        totalduration: data?.details?.totalduration,
      });
    });
    hls.on(Events.FRAG_LOADING, (_e, data: any) => {
      console.info('[HlsManager][live] FRAG_LOADING', data?.frag?.url);
    });
    hls.on(Events.FRAG_LOADED, (_e, data: any) => {
      console.info('[HlsManager][live] FRAG_LOADED', data?.frag?.url);
    });
    hls.on(Events.FRAG_BUFFERED, (_e, data: any) => {
      console.info('[HlsManager][live] FRAG_BUFFERED', data?.frag?.url);
    });
  }

  private refreshLivePlaylist(hls: Hls, isLoggingEnabled: boolean): void {
    const hlsInternals = hls as any;
    try {
      if (typeof hlsInternals.levelController?.startLoad === 'function') {
        hlsInternals.levelController.startLoad();
        if (isLoggingEnabled) console.info('[HlsManager][live] requested level playlist refresh');
        return;
      }
    } catch (error) {
      console.warn('[HlsManager][live] level playlist refresh failed', error);
    }
    try {
      hls.startLoad(-1);
      if (isLoggingEnabled) console.info('[HlsManager][live] requested fallback startLoad refresh');
    } catch (error) {
      console.warn('[HlsManager][live] fallback startLoad refresh failed', error);
    }
  }
}

function extractHlsTrackName(t: any): string {
  // Try name property first
  if (t?.name && typeof t.name === 'string') return t.name;

  // Try label property
  if (t?.label && typeof t.label === 'string') return t.label;

  // Try language as fallback
  if (t?.lang || t?.language) {
    return String(t.lang || t.language);
  }

  return '';
}

function extractHlsAudioFormat(t: any): string {
  const codec = extractHlsCodec(t);
  if (!codec) return '';

  // Normalize to lowercase for comparison (extractHlsCodec returns uppercase)
  const codecLower = codec.toLowerCase();

  // Map common HLS codecs to Roku format strings
  // HLS AAC typically uses ADTS container, not ASC header
  if (codecLower.includes('mp4a') || codecLower.includes('aac')) {
    // Check if it's explicitly ADTS or if it's HLS (which typically uses ADTS)
    const mimeType = String(t?.mimeType || '').toLowerCase();
    if (mimeType.includes('adts') || codecLower.includes('adts')) {
      return 'ISO/IEC 14496-3, Advanced Audio Coding, ADTS container';
    }
    // Default to ADTS for HLS (most common)
    return 'ISO/IEC 14496-3, Advanced Audio Coding, ADTS container';
  }
  if (codecLower.includes('ac-3')) {
    return 'Dolby Digital';
  }
  if (codecLower.includes('ec-3')) {
    return 'Dolby Digital Plus';
  }

  return '';
}

function createLivePlaylistLoader(): any {
  const DefaultLoader = (Hls.DefaultConfig as any).loader;
  return class LivePlaylistHlsLoader {
    private fallback: any;
    public stats: any;

    constructor(config: any) {
      this.fallback = new DefaultLoader(config);
      this.stats = this.fallback.stats;
    }

    load(context: any, config: any, callbacks: any): void {
      const text = LivePlaylistRegistry.get(context.url);
      if (text !== undefined) {
        console.debug('[HlsManager] Serving live playlist from memory:', context.url);
        const now = performance.now();
        this.stats = {
          aborted: false,
          loaded: text.length,
          retry: 0,
          total: text.length,
          chunkCount: 1,
          bwEstimate: 0,
          loading: { start: now, first: now, end: now },
          parsing: { start: now, end: now },
          buffering: { start: 0, first: 0, end: 0 },
        };
        setTimeout(() => {
          callbacks.onSuccess({ url: context.url, data: text, code: 200 }, this.stats, context, null);
        }, 0);
        return;
      }
      if (String(context.url || '').includes('live-playlist')) {
        console.warn('[HlsManager] Live playlist URL missed memory registry, falling back:', context.url);
      }
      this.stats = this.fallback.stats;
      this.fallback.load(context, config, callbacks);
    }

    abort(): void {
      this.fallback?.abort?.();
    }

    destroy(): void {
      this.fallback?.destroy?.();
    }
  };
}

function isFatalManifestDetectionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /HTTP (error )?\d+/i.test(message) || /Failed to fetch/i.test(message);
}

function buildFatalHlsErrorMessage(data: any): string {
  const status = data?.response?.code ?? data?.networkDetails?.status;
  const details = data?.details || data?.type || 'unknown';
  const reason = data?.reason || data?.error?.message || '';
  const url = data?.context?.url || data?.url || '';
  const statusText = status ? ` HTTP ${status}` : '';
  const reasonText = reason ? `: ${reason}` : '';
  const urlText = url ? ` (${url})` : '';
  return `HLS playback error${statusText} ${details}${reasonText}${urlText}`;
}

function getLivePlaylistSelectedIndex(playlistText: string): string {
  const match = playlistText.match(/^#EXT-X-HS-SELECTED-INDEX:(\d+)/m);
  return match?.[1] ?? '';
}

function getLivePlaylistVersion(playlistText: string): string {
  const match = playlistText.match(/^#EXT-X-HS-PLAYLIST-VERSION:(.+)$/m);
  return match?.[1]?.trim() ?? '';
}

function toSegmentPayload(frag: any): Record<string, unknown> {
  return {
    uri: String(frag?.url ?? ''),
    duration: Number(frag?.duration ?? 0),
    start: Number(frag?.start ?? 0),
    sequence: Number(frag?.sn ?? 0),
  };
}

function extractHlsCodec(t: any): string {
  // Try codecs property from HLS track
  if (t?.codecs && typeof t.codecs === 'string') {
    const match = t.codecs.match(/([a-z0-9]+(?:\.[0-9]+)*)/i);
    if (match) return match[1].toUpperCase();
    return t.codecs.toUpperCase();
  }

  // Try codec property
  if (t?.codec && typeof t.codec === 'string') {
    const match = t.codec.match(/([a-z0-9]+(?:\.[0-9]+)*)/i);
    if (match) return match[1].toUpperCase();
    return t.codec.toUpperCase();
  }

  // Default to AAC for HLS audio
  return 'AAC';
}
