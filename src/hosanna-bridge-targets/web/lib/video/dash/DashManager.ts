// src/hosanna-bridge-targets/web/sg/managers/DashManager.ts
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as dashjs from 'dashjs';
import { IVideoAudioTrackInfo, IVideoSubtitleTrackInfo, VideoDRMType } from '../../../../common/sg-api';
import { base64ToArrayBuffer } from '@hs-src/hosanna-ui/lib/byte-utils';
import { detectDashProtection, DashEncryptionKind } from './dash-detect';
import { parseTrackIndex } from '../track-utils';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

export type DashManagerOptions = {
  logLevel?: number;
  lowLatency?: boolean;
  onError?: (err: unknown) => void;
};

type DrmParams = {
  keySystem?: VideoDRMType;
  licenseServerURL?: string;
  serverCertificateB64?: string;
  // Optional KS-specific URLs if your CMS provides separate endpoints
  licenseServerURLWidevine?: string;
  licenseServerURLPlayReady?: string;
};

export class DashManager {
  private video: HTMLVideoElement;
  private player?: dashjs.MediaPlayerClass;
  private opts: DashManagerOptions;
  private _initToken = 0;
  private _dialogShown = false; // de-dupe UI alerts per initialize()
  private _lastTextTrackIndex = -1;

  constructor(video: HTMLVideoElement, opts?: DashManagerOptions) {
    this.video = video;
    this.opts = { logLevel: 4, lowLatency: true, ...(opts || {}) };
  }

  async initialize(
    sourceUrl: string,
    drmParams?: DrmParams,
    drmHeaders?: Record<string, string>,
    onDrmIssue?: (title: string, message: string) => void
  ) {
    const myToken = ++this._initToken;
    this._dialogShown = false;

    this.destroy(/*clearSrc*/ true);

    // --- Detect DRM in MPD ---
    let det: Awaited<ReturnType<typeof detectDashProtection>> | null = null;
    try {
      det = await detectDashProtection(sourceUrl);
      console.info('[DASH][detect]', det.kind, det.drmSystems, det.reasons);
    } catch (e) {
      console.warn('[DASH][detect] failed:', (e as Error)?.message);
      if (isFatalManifestDetectionError(e)) {
        this.opts.onError?.(e);
        return;
      }
    }
    const hasWV = !!det?.drmSystems.includes('widevine');
    const hasPR = !!det?.drmSystems.includes('playready');
    const hasFP = !!det?.drmSystems.includes('fairplay');
    const isEncrypted =
      det?.kind === DashEncryptionKind.CENC ||
      det?.kind === DashEncryptionKind.ENCRYPTED_UNKNOWN;

    // --- Edge on macOS: prefer WV, block PR/FP ---
    if (isEdgeOnMac()) {
      if (hasWV) {
        drmParams = { ...(drmParams || {}), keySystem: VideoDRMType.Widevine };
        console.info('[DASH] Edge/macOS → forcing Widevine');
      } else if (hasFP && !hasWV && !hasPR) {
        this.alertOnce(onDrmIssue,
          'DRM NOT SUPPORTED ON WEB',
          'This browser/OS does not support FairPlay. On Edge for macOS, provide a Widevine stream or play in Safari (HLS/FairPlay).'
        );
        return;
      } else if (hasPR && !hasWV) {
        this.alertOnce(onDrmIssue,
          'DRM NOT SUPPORTED ON WEB',
          'PlayReady is not supported on Edge for macOS. Provide a Widevine stream or use Safari (HLS/FairPlay).'
        );
        return;
      }
    }

    // Encrypted but no license URL available at all (for either KS)
    if (
      isEncrypted &&
      !(
        drmParams?.licenseServerURL ||
        drmParams?.licenseServerURLWidevine ||
        drmParams?.licenseServerURLPlayReady
      )
    ) {
      this.alertOnce(onDrmIssue,
        'DRM CONFIG MISSING',
        'Encrypted DASH detected, but no license server URL was provided.'
      );
      // continue; dash.js will emit code 111 too
    }

    // Choose initial KS (prefer WV on web)
    let ks = drmParams?.keySystem ?? VideoDRMType.Auto;
    if (ks === VideoDRMType.Auto) {
      ks = hasWV ? VideoDRMType.Widevine : (hasPR ? VideoDRMType.PlayReady : VideoDRMType.Auto);
    }
    if (isEncrypted && ks === VideoDRMType.Auto) {
      this.alertOnce(onDrmIssue,
        'DRM NOT SUPPORTED ON WEB',
        'No supported key system found for this browser.'
      );
      return;
    }

    await this.attachWithKeySystem({
      token: myToken,
      sourceUrl,
      ks,
      hasWV,
      hasPR,
      drmParams,
      drmHeaders,
      onDrmIssue,
      allowPrToWvRetry: true, // one-shot auto retry PR→WV
    });
  }

  setSource(sourceUrl: string) {
    if (!this.player) return;
    try { this.player.attachSource(sourceUrl); }
    catch (e) { console.error('[DASH] attachSource failed', e); }
  }

  destroy(clearSrc = false) {
    try { this.player?.reset(); } catch { /* ignore */ }
    this.player = undefined;
    void safeClearMediaKeys(this.video, 1200, clearSrc);
  }

  // ---------------- Tracks (Audio/Subtitles) ----------------

  /**
   * Returns audio tracks as Roku-like associative entries.
   * Track identifiers match Roku's format: "dash/a~{codec}~{lang}~{role}~~{channels}~{name}"
   */
  getAvailableAudioTracks(): IVideoAudioTrackInfo[] {
    const p: any = this.player as any;
    if (!p?.getTracksFor) return [];
    const tracks: any[] = p.getTracksFor('audio') || [];
    const out: IVideoAudioTrackInfo[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const t: any = tracks[i] || {};

      // Extract language - dash.js stores it in various places, preserve full code (e.g., "zh-cmn", "zh-yue")
      const lang = extractDashLanguage(t);

      // Extract name - handle labels array properly
      const name = extractTrackName(t);

      // Extract codec from Representation or AdaptationSet
      const codec = extractDashCodec(t);

      // Extract format from codec information
      const format = extractAudioFormatFromCodec(codec);

      // Extract role - dash.js stores it in role property or roles array, need to extract string value
      const role = extractDashRole(t);

      // Extract channels from AudioChannelConfiguration
      const channels = extractDashChannels(t);

      // Build Roku-style Track identifier: "dash/a~{codec}~{lang}~{role}~~{channels}~{name}"
      const trackId = buildDashTrackId('a', codec, lang, role, channels, name);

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
    const p: any = this.player as any;
    if (!p?.getTracksFor || !p?.getCurrentTrackFor) return '';
    const cur: any = p.getCurrentTrackFor('audio');
    if (!cur) return '';

    // Build Track identifier for current track (same format as getAvailableAudioTracks)
    const lang = extractDashLanguage(cur);
    const name = extractTrackName(cur);
    const codec = extractDashCodec(cur);
    const role = extractDashRole(cur);
    const channels = extractDashChannels(cur);

    return buildDashTrackId('a', codec, lang, role, channels, name);
  }

  selectAudioTrack(trackId: string): boolean {
    const p: any = this.player as any;
    if (!p?.getTracksFor) return false;
    const tracks: any[] = p.getTracksFor('audio') || [];
    if (!tracks.length) return false;

    // Match by full track ID (codec, lang, role, channels, name) - same approach as selectSubtitleTrack
    if (trackId.includes('~')) {
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        const builtId = buildDashTrackId(
          'a',
          extractDashCodec(t),
          extractDashLanguage(t),
          extractDashRole(t),
          extractDashChannels(t),
          extractTrackName(t)
        );
        if (builtId === trackId) {
          try {
            if (typeof p.setCurrentTrack === 'function') {
              p.setCurrentTrack(t);
              return true;
            }
          } catch (e) {
            console.warn('[DashManager] selectAudioTrack failed', e);
          }
        }
      }
    }

    // Fallback: match by index or language
    const idx = parseTrackIndex(trackId, tracks, (t) => extractDashLanguage(t));
    if (idx < 0 || idx >= tracks.length) return false;
    const track = tracks[idx];
    try {
      if (typeof p.setCurrentTrack === 'function') {
        p.setCurrentTrack(track);
        return true;
      }
    } catch (e) {
      console.warn('[DashManager] selectAudioTrack failed', e);
    }
    return false;
  }

  /**
   * Returns text/subtitle tracks as Roku-like associative entries.
   * Track identifiers match Roku's format: "dash/c~{codec}~{lang}~{role}~~"
   */
  getAvailableSubtitleTracks(): IVideoSubtitleTrackInfo[] {
    const p: any = this.player as any;
    if (!p?.getTracksFor) return [];
    const tracks: any[] = p.getTracksFor('text') || [];
    const out: IVideoSubtitleTrackInfo[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const t: any = tracks[i] || {};

      // Extract language - preserve full code
      const lang = extractDashLanguage(t);

      // Extract codec (WEBVTT, TTML, etc.)
      const codec = extractDashSubtitleCodec(t);

      // Extract role
      const role = extractDashRole(t);

      // Build Roku-style Track identifier: "dash/c~{codec}~{lang}~{role}~~"
      const trackName = buildDashSubtitleTrackId('c', codec, lang, role);

      // Description should be empty string (matching Roku behavior)
      const desc = extractTrackName(t) || '';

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
    const p: any = this.player as any;
    if (!p?.getTracksFor || !p?.getCurrentTrackFor) return '';
    const cur: any = p.getCurrentTrackFor('text');
    if (!cur) return '';

    // Build Track identifier for current track (same format as getAvailableSubtitleTracks)
    const lang = extractDashLanguage(cur);
    const codec = extractDashSubtitleCodec(cur);
    const role = extractDashRole(cur);

    return buildDashSubtitleTrackId('c', codec, lang, role);
  }

  /**
   * Selects the subtitle track. When show is false, the track is selected but not displayed
   * (dash.js has no separate display flag, so we call setTextTrack(-1) after selecting).
   */
  selectSubtitleTrack(trackId: string, show: boolean): boolean {
    const p: any = this.player as any;
    if (!p?.getTracksFor) return false;
    const tracks: any[] = p.getTracksFor('text') || [];

    const hideIfNotShow = (): void => {
      if (!show && typeof p.setTextTrack === 'function') {
        try {
          p.setTextTrack(-1);
        } catch { /* ignore */ }
      }
    };

    if (!trackId) {
      try {
        if (typeof p.setTextTrack === 'function') {
          p.setTextTrack(-1);
          this._lastTextTrackIndex = -1;
          return true;
        }
      } catch (e) {
        console.warn('[DashManager] disable text track failed', e);
      }
      return false;
    }

    if (!tracks.length) return false;

    // Match by full track ID (codec~lang~role), not just language
    if (trackId.includes('~')) {
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        const builtId = buildDashSubtitleTrackId('c', extractDashSubtitleCodec(t), extractDashLanguage(t), extractDashRole(t));
        if (builtId === trackId) {
          try {
            if (typeof p.setTextTrack === 'function') {
              p.setTextTrack(i);
              this._lastTextTrackIndex = i;
              hideIfNotShow();
              return true;
            }
            if (typeof p.setCurrentTrack === 'function') {
              p.setCurrentTrack(t);
              this._lastTextTrackIndex = i;
              hideIfNotShow();
              return true;
            }
          } catch (e) {
            console.warn('[DashManager] selectSubtitleTrack failed', e);
          }
        }
      }
    }

    const idx = parseTrackIndex(trackId, tracks, (t) => extractDashLanguage(t));
    if (idx < 0 || idx >= tracks.length) return false;
    const track = tracks[idx];

    try {
      if (typeof p.setTextTrack === 'function') {
        p.setTextTrack(idx);
        this._lastTextTrackIndex = idx;
        hideIfNotShow();
        return true;
      }
      if (typeof p.setCurrentTrack === 'function') {
        p.setCurrentTrack(track);
        this._lastTextTrackIndex = idx;
        hideIfNotShow();
        return true;
      }
    } catch (e) {
      console.warn('[DashManager] selectSubtitleTrack failed', e);
    }
    return false;
  }

  /**
   * Sets DASH text track display on/off without changing the selected track.
   * Call when global caption mode toggles (setTextTrack(-1) to hide, setTextTrack(index) to show).
   */
  setSubtitleDisplay(show: boolean): void {
    const p: any = this.player as any;
    if (!p || typeof p.setTextTrack !== 'function' || !p.getTracksFor) return;
    const tracks: any[] = p.getTracksFor('text') || [];
    if (!show) {
      const cur: any = p.getCurrentTrackFor?.('text');
      const idx = cur && tracks.length ? tracks.indexOf(cur) : -1;
      if (this._lastTextTrackIndex < 0 && idx >= 0) {
        this._lastTextTrackIndex = idx;
      }
      try {
        p.setTextTrack(-1);
      } catch { /* ignore */ }
      return;
    }
    if (this._lastTextTrackIndex >= 0 && this._lastTextTrackIndex < tracks.length) {
      try {
        p.setTextTrack(this._lastTextTrackIndex);
      } catch { /* ignore */ }
    }
  }

  // ---------------- internal wiring ----------------

  private async attachWithKeySystem(args: {
    token: number;
    sourceUrl: string;
    ks: VideoDRMType;
    hasWV: boolean;
    hasPR: boolean;
    drmParams?: DrmParams;
    drmHeaders?: Record<string, string>;
    onDrmIssue?: (t: string, m: string) => void;
    allowPrToWvRetry: boolean;
  }) {
    const {
      token, sourceUrl, ks, hasWV, hasPR,
      drmParams, drmHeaders, onDrmIssue, allowPrToWvRetry,
    } = args;

    // Quick teardown: only clear MediaKeys (keep src for faster retry)
    await safeClearMediaKeys(this.video, 800, /*clearSrc*/ false);

    this.player = dashjs.MediaPlayer().create();
    try {
      (this.player as any).updateSettings({
        debug: { logLevel: (dashjs as any).Debug?.LOG_LEVEL_DEBUG ?? this.opts.logLevel },
        streaming: { lowLatencyEnabled: !!this.opts.lowLatency },
      });
    } catch { /* ignore */ }

    const licenseUrl = this.selectLicenseUrl(ks, drmParams);
    const serverCert = drmParams?.serverCertificateB64
      ? base64ToArrayBuffer(drmParams.serverCertificateB64)
      : undefined;

    console.info('[DASH] init', {
      url: sourceUrl,
      keySystem: ks,
      licenseUrl: licenseUrl || '(none)',
      drmHeaders: this.maskHeadersForLog(drmHeaders || {}),
    });

    this.enableVerboseLogging(this.player, this.video);

    // ProtectionData for chosen KS only
    const protData: dashjs.ProtectionDataSet = {};
    if (ks === VideoDRMType.Widevine && licenseUrl) {
      protData['com.widevine.alpha'] = {
        serverURL: licenseUrl,
        httpRequestHeaders: drmHeaders,
        serverCertificate: serverCert,
      } as dashjs.ProtectionData;
    } else if (ks === VideoDRMType.PlayReady && licenseUrl) {
      protData['com.microsoft.playready'] = {
        serverURL: licenseUrl,
        httpRequestHeaders: drmHeaders,
        serverCertificate: serverCert,
      } as dashjs.ProtectionData;
    }

    if (Object.keys(protData).length) {
      try {
        this.player.setProtectionData(protData);
        console.info('[DASH][DRM] setProtectionData', Object.keys(protData));
      } catch (e) {
        console.error('[DASH][DRM] setProtectionData failed', e);
      }
    } else {
      console.info('[DASH][DRM] no usable protData for chosen KS:', ks);
    }

    const E = (dashjs as any).MediaPlayer?.events || {};
    const onError = async (evt: any) => {
      if (token !== this._initToken) return;
      const code = evt?.error?.code;

      if (code === 111) {
        this.alertOnce(onDrmIssue, 'DRM CONFIG MISSING', 'No license server URL specified for this encrypted stream.');
      }

      if (code === 112) {
        if (ks === VideoDRMType.Widevine) {
          console.warn('[DASH] DRM 112 on Widevine – suppressing dialog by request.');
          return; // <- no dialog for Widevine
        }
        // PR→WV immediate retry (once) if WV signaled in MPD
        if (ks === VideoDRMType.PlayReady && hasWV && allowPrToWvRetry) {
          console.warn('[DASH] PlayReady failed (112); retrying immediately with Widevine');
          try { this.player?.off(E.ERROR, onError); } catch { /* ignore */ }
          try { this.player?.reset(); } catch { /* ignore */ }
          this.player = undefined;

          await safeClearMediaKeys(this.video, 800, /*clearSrc*/ false);

          if (token === this._initToken) {
            await this.attachWithKeySystem({
              token,
              sourceUrl,
              ks: VideoDRMType.Widevine,
              hasWV,
              hasPR,
              drmParams: { ...(drmParams || {}), keySystem: VideoDRMType.Widevine },
              drmHeaders,
              onDrmIssue,
              allowPrToWvRetry: false,
            });
          }
          return;
        }

        this.alertOnce(onDrmIssue, 'DRM ERROR', 'KeySystem access denied for this browser/OS configuration.');
      }

      if (code === 114) {
        this.alertOnce(onDrmIssue, 'DRM LICENSE ERROR', 'The license server returned an error for this request.');
      }

      if (code === 24) {
        this.alertOnce(onDrmIssue, 'DRM NOT SUPPORTED ON WEB', evt?.error?.message || 'Encrypted playback requires MediaKeys support in this browser.');
      }

      console.error('[DASH][ERROR]', evt?.error || evt?.event?.id || evt?.message, evt);
      if (!isHandledDrmErrorCode(code)) {
        this.opts.onError?.(new Error(buildDashPlaybackErrorMessage(evt)));
      }
    };

    try { this.player.on(E.ERROR, onError); } catch { /* ignore */ }

    try { this.player.initialize(this.video, sourceUrl, true); }
    catch (e) {
      console.error('[DASH] initialize failed', e);
      // Don't leave a half-initialized player attached (handlers/MediaKeys state);
      // reset it so a subsequent load starts clean.
      try { this.player?.off(E.ERROR, onError); } catch { /* ignore */ }
      this.destroy();
      this.opts.onError?.(e);
    }
  }

  // Pick the correct LA URL for the chosen KS
  private selectLicenseUrl(ks: VideoDRMType, drmParams?: DrmParams) {
    if (!drmParams) return undefined;
    if (ks === VideoDRMType.Widevine) {
      return (
        drmParams.licenseServerURLWidevine ||
        drmParams.licenseServerURL // fallback if only one provided
      );
    }
    if (ks === VideoDRMType.PlayReady) {
      return (
        drmParams.licenseServerURLPlayReady ||
        drmParams.licenseServerURL
      );
    }
    return drmParams.licenseServerURL;
  }

  private enableVerboseLogging(player: dashjs.MediaPlayerClass, video: HTMLVideoElement) {
    const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils');
    if (!developerUtils.getFlag<boolean>('video.enableDashVerboseLogging', false)) {
      return;
    }

    const E = (dashjs as any).MediaPlayer?.events || {};
    const P = (dashjs as any).ProtectionEvents || (dashjs as any).MediaPlayer?.events || {};
    const on = (evt: string, fn: (e: any) => void) => { try { player.on(evt as any, fn); } catch { /* ignore */ } };

    on(E.MANIFEST_LOADED, (e: any) => {
      console.info('[DASH] MANIFEST_LOADED', { url: e?.data.url });
      try {
        const cps = e?.data?.Period?.flatMap((p: any) =>
          (p?.AdaptationSet || []).flatMap((a: any) => a?.ContentProtection || [])
        ) || [];
        const brief = cps.map((cp: any) => ({
          schemeIdUri: cp?.schemeIdUri,
          value: cp?.value,
          kid: cp?.cenc?.default_KID || cp?.kid,
          psshLen: cp?.cenc?.pssh?.[0]?.__text ? cp.cenc.pssh[0].__text.length : undefined,
        }));
        if (brief.length) console.info('[DASH] ContentProtection', brief);
      } catch { /* ignore */ }
    });

    // We don’t add a second E.ERROR handler here to avoid duplicate logs/dialogs

    const bindProt = (name: string, evtKey: string) =>
      on((P as any)[evtKey], (e: any) => console.info(`[DASH][EME] ${name}`, e));

    bindProt('PROTECTION_CREATED', 'PROTECTION_CREATED');
    bindProt('KEY_SYSTEM_SELECTED', 'KEY_SYSTEM_SELECTED');
    bindProt('KEY_SESSION_CREATED', 'KEY_SESSION_CREATED');
    bindProt('KEY_SESSION_UPDATED', 'KEY_SESSION_UPDATED');

    video.addEventListener('encrypted', (ev: MediaEncryptedEvent) =>
      console.warn('[EME]<video> encrypted', ev.initDataType, ev.initData?.byteLength ?? 0)
    );
    video.addEventListener('waitingforkey', () => console.warn('[EME]<video> waitingforkey'));
    video.addEventListener('error', () => {
      const err = (video.error && { code: video.error.code, message: (video.error as any)?.message }) || null;
      console.error('[VIDEO] error', err);
    });
  }

  private alertOnce(
    onDrmIssue: ((t: string, m: string) => void) | undefined,
    title: string,
    msg: string
  ) {
    if (this._dialogShown) return;
    this._dialogShown = true;
    onDrmIssue?.(title, msg);
  }

  private maskHeadersForLog(h: Record<string, string>) {
    const out: Record<string, string> = {};
    Object.entries(h || {}).forEach(([k, v]) => {
      if (!v) { out[k] = v; return; }
      out[k] = v.length > 12 ? `${v.slice(0, 10)}…${v.slice(-6)}` : v;
    });
    return out;
  }
}

// -------- helpers --------

function isEdgeOnMac() {
  const ua = navigator.userAgent || '';
  return /Edg\//.test(ua) && /(Mac OS X|Macintosh)/.test(ua);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Best-effort CDM teardown across loads.
 * If clearSrc=true, also blank src & call load() for full reset; keep false for fast KS retries.
 */
async function safeClearMediaKeys(video: HTMLVideoElement, timeoutMs = 1200, clearSrc = false) {
  try { video.pause(); } catch { /* noop */ }
  if (clearSrc) {
    try { (video as any).src = ''; } catch { /* noop */ }
    try { video.load?.(); } catch { /* noop */ }
  }

  const start = performance.now();
  while (true) {
    try {
      await video.setMediaKeys?.(null as any);
      return true;
    } catch (e) {
      if (performance.now() - start > timeoutMs) {
        console.warn('[EME] setMediaKeys(null) timed out', e);
        return false;
      }
      await sleep(50);
    }
  }
}

function extractTrackName(t: any): string {
  // Try labels array first
  const labels = t?.labels;
  if (Array.isArray(labels) && labels.length > 0) {
    const first = labels[0];
    if (typeof first === 'string') return first;
    if (first && typeof first === 'object') {
      // Handle object with text property or similar
      return String(first.text || first.label || first.name || '');
    }
  }

  // Try direct label property
  if (t?.label) {
    if (typeof t.label === 'string') return t.label;
    if (typeof t.label === 'object') {
      return String(t.label.text || t.label.label || t.label.name || '');
    }
  }

  // Try name property
  if (t?.name && typeof t.name === 'string') return t.name;

  // Try id as fallback
  if (t?.id && typeof t.id === 'string') return t.id;

  return '';
}


function extractDashLanguage(t: any): string {
  // dash.js stores language in various places
  // Try lang property first (most common)
  if (t?.lang && typeof t.lang === 'string') {
    return t.lang.trim();
  }

  // Try language property
  if (t?.language && typeof t.language === 'string') {
    return t.language.trim();
  }

  // Try from AdaptationSet if available
  if (t?.adaptationSet?.lang) {
    return String(t.adaptationSet.lang).trim();
  }

  // Try from Representation
  if (t?.representation?.adaptation?.lang) {
    return String(t.representation.adaptation.lang).trim();
  }

  return '';
}

function isFatalManifestDetectionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /HTTP (error )?\d+/i.test(message) || /Failed to fetch/i.test(message);
}

function isHandledDrmErrorCode(code: unknown): boolean {
  return code === 24 || code === 111 || code === 112 || code === 114;
}

function buildDashPlaybackErrorMessage(evt: any): string {
  const code = evt?.error?.code ?? evt?.event?.id;
  const message = evt?.error?.message || evt?.message || evt?.event?.message || '';
  const url = evt?.event?.url || evt?.url || '';
  const codeText = code !== undefined ? ` code ${code}` : '';
  const messageText = message ? `: ${message}` : '';
  const urlText = url ? ` (${url})` : '';
  return `DASH playback error${codeText}${messageText}${urlText}`;
}

function extractDashCodec(t: any): string {
  // dash.js stores codec in Representation
  // Try codec property from Representation
  if (t?.codec && typeof t.codec === 'string') {
    // Extract codec from full codec string (e.g., "mp4a.40.2")
    const match = t.codec.match(/(mp4a\.\d+\.\d+|ac-3|ec-3|opus|vorbis)/i);
    if (match) {
      const codec = match[1].toLowerCase();
      // Map to Roku format
      if (codec.startsWith('mp4a')) return 'AAC';
      if (codec === 'ac-3') return 'AC3';
      if (codec === 'ec-3') return 'EC3';
      return codec.toUpperCase();
    }
    // If it's already a simple codec name
    if (t.codec.toUpperCase() === 'AAC' || t.codec.toUpperCase() === 'AC3' || t.codec.toUpperCase() === 'EC3') {
      return t.codec.toUpperCase();
    }
  }

  // Try from Representation object
  if (t?.representation?.codec) {
    const repCodec = String(t.representation.codec);
    const match = repCodec.match(/(mp4a\.\d+\.\d+|ac-3|ec-3|opus|vorbis)/i);
    if (match) {
      const codec = match[1].toLowerCase();
      if (codec.startsWith('mp4a')) return 'AAC';
      if (codec === 'ac-3') return 'AC3';
      if (codec === 'ec-3') return 'EC3';
      return codec.toUpperCase();
    }
  }

  // Try from mimeType
  if (t?.mimeType) {
    const mimeStr = String(t.mimeType);
    if (mimeStr.includes('mp4a') || mimeStr.includes('aac')) {
      return 'AAC';
    }
    if (mimeStr.includes('ac-3')) return 'AC3';
    if (mimeStr.includes('ec-3')) return 'EC3';
    if (mimeStr.includes('opus')) return 'OPUS';
    if (mimeStr.includes('vorbis')) return 'VORBIS';
  }

  // Try from Representation mimeType
  if (t?.representation?.mimeType) {
    const mimeStr = String(t.representation.mimeType);
    if (mimeStr.includes('mp4a') || mimeStr.includes('aac')) {
      return 'AAC';
    }
  }

  // Default to AAC for DASH audio
  return 'AAC';
}

function extractDashRole(t: any): string {
  // dash.js stores role in role property or roles array
  // Try role property first
  if (t?.role) {
    if (typeof t.role === 'string') {
      return t.role.trim();
    }
    // If it's an object, try to extract value
    if (typeof t.role === 'object' && t.role.value) {
      return String(t.role.value).trim();
    }
    // If it's an object with schemeIdUri, try to get value
    if (typeof t.role === 'object' && t.role.schemeIdUri) {
      // Common role schemes
      const roleMap: Record<string, string> = {
        'urn:mpeg:dash:role:2011': 'main',
        'urn:dolby:dash:audio_channel_configuration:2011': 'main',
      };
      return roleMap[t.role.schemeIdUri] || 'main';
    }
  }

  // Try roles array
  if (Array.isArray(t?.roles) && t.roles.length > 0) {
    const firstRole = t.roles[0];
    if (typeof firstRole === 'string') {
      return firstRole.trim();
    }
    if (typeof firstRole === 'object' && firstRole.value) {
      return String(firstRole.value).trim();
    }
  }

  // Try from AdaptationSet
  if (t?.adaptationSet?.role) {
    const role = t.adaptationSet.role;
    if (typeof role === 'string') return role.trim();
    if (typeof role === 'object' && role.value) return String(role.value).trim();
  }

  // Default to 'main'
  return 'main';
}

function extractDashChannels(t: any): string {
  // dash.js stores channels in AudioChannelConfiguration
  // Try audioChannelConfiguration property
  if (t?.audioChannelConfiguration) {
    const acc = t.audioChannelConfiguration;
    if (typeof acc === 'object') {
      // Try value property
      if (acc.value !== undefined && acc.value !== null) {
        return String(acc.value).trim();
      }
      // Try schemeIdUri to determine channels
      if (acc.schemeIdUri === 'urn:mpeg:dash:23003:3:audio_channel_configuration:2011' && acc.value !== undefined) {
        return String(acc.value).trim();
      }
      // Try @value attribute
      if (acc['@value'] !== undefined && acc['@value'] !== null) {
        return String(acc['@value']).trim();
      }
    }
    if (typeof acc === 'string' || typeof acc === 'number') {
      return String(acc).trim();
    }
  }

  // Try channels property directly
  if (t?.channels !== undefined && t?.channels !== null) {
    return String(t.channels).trim();
  }

  // Try from Representation
  if (t?.representation?.audioChannelConfiguration) {
    const acc = t.representation.audioChannelConfiguration;
    if (acc?.value !== undefined && acc?.value !== null) {
      return String(acc.value).trim();
    }
    if (acc?.['@value'] !== undefined && acc?.['@value'] !== null) {
      return String(acc['@value']).trim();
    }
  }

  // Try from AdaptationSet
  if (t?.adaptationSet?.audioChannelConfiguration) {
    const acc = t.adaptationSet.audioChannelConfiguration;
    if (acc?.value !== undefined && acc?.value !== null) {
      return String(acc.value).trim();
    }
    if (acc?.['@value'] !== undefined && acc?.['@value'] !== null) {
      return String(acc['@value']).trim();
    }
  }

  // Try from Representation's AdaptationSet
  if (t?.representation?.adaptation?.audioChannelConfiguration) {
    const acc = t.representation.adaptation.audioChannelConfiguration;
    if (acc?.value !== undefined && acc?.value !== null) {
      return String(acc.value).trim();
    }
    if (acc?.['@value'] !== undefined && acc?.['@value'] !== null) {
      return String(acc['@value']).trim();
    }
  }

  // Try to infer from language code if it contains channel hints
  // Some DASH streams encode channel info in the language field (e.g., "en_stereo", "en_surround")
  const lang = extractDashLanguage(t);
  if (lang) {
    const langLower = lang.toLowerCase();
    // Check for common channel indicators in language code
    if (langLower.includes('surround') || langLower.includes('5.1') || langLower.includes('7.1')) {
      // Surround typically means 6 channels (5.1) or 8 channels (7.1)
      if (langLower.includes('7.1')) {
        return '8';
      }
      return '6'; // Default to 5.1 (6 channels)
    }
    if (langLower.includes('stereo') || langLower.includes('2.0')) {
      return '2';
    }
    if (langLower.includes('mono') || langLower.includes('1.0')) {
      return '1';
    }
  }

  // Try to get from mimeType or codec string if it contains channel info
  const mimeType = t?.mimeType || t?.representation?.mimeType || '';
  if (mimeType) {
    const mimeStr = String(mimeType).toLowerCase();
    // Some mimeTypes include channel info like "channels=2"
    const channelsMatch = mimeStr.match(/channels[=:](\d+)/);
    if (channelsMatch) {
      return channelsMatch[1];
    }
  }

  return '';
}

function extractAudioFormatFromCodec(codec: string): string {
  // Map codec to Roku format string
  const codecLower = codec.toLowerCase();
  if (codecLower === 'aac' || codecLower.includes('mp4a')) {
    return 'ISO/IEC 14496-3, Advanced Audio Coding, ASC header';
  }
  if (codecLower === 'ac3' || codecLower === 'ac-3') {
    return 'Dolby Digital';
  }
  if (codecLower === 'ec3' || codecLower === 'ec-3') {
    return 'Dolby Digital Plus';
  }
  if (codecLower === 'opus') {
    return 'Opus';
  }
  if (codecLower === 'vorbis') {
    return 'Ogg Vorbis';
  }
  return '';
}

function extractDashSubtitleCodec(t: any): string {
  // dash.js stores subtitle codec in various places
  // Try codec property first
  if (t?.codec && typeof t.codec === 'string') {
    const codecLower = t.codec.toLowerCase();
    if (codecLower.includes('webvtt') || codecLower.includes('vtt')) {
      return 'WEBVTT';
    }
    if (codecLower.includes('ttml')) {
      return 'TTML';
    }
    if (codecLower.includes('srt')) {
      return 'SRT';
    }
    return t.codec.toUpperCase();
  }

  // Try from mimeType
  const mimeType = t?.mimeType || t?.representation?.mimeType || '';
  if (mimeType) {
    const mimeStr = String(mimeType).toLowerCase();
    if (mimeStr.includes('webvtt') || mimeStr.includes('vtt')) {
      return 'WEBVTT';
    }
    if (mimeStr.includes('ttml')) {
      return 'TTML';
    }
    if (mimeStr.includes('srt')) {
      return 'SRT';
    }
    // Check codecs parameter
    const codecsMatch = mimeStr.match(/codecs="([^"]+)"/);
    if (codecsMatch) {
      const codecPart = codecsMatch[1].toLowerCase();
      if (codecPart.includes('webvtt') || codecPart.includes('vtt')) {
        return 'WEBVTT';
      }
      if (codecPart.includes('ttml')) {
        return 'TTML';
      }
    }
  }

  // Try from Representation
  if (t?.representation?.codec) {
    const repCodec = String(t.representation.codec).toLowerCase();
    if (repCodec.includes('webvtt') || repCodec.includes('vtt')) {
      return 'WEBVTT';
    }
    if (repCodec.includes('ttml')) {
      return 'TTML';
    }
  }

  // Default to WEBVTT (most common for DASH)
  return 'WEBVTT';
}

function buildDashTrackId(
  mediaType: string,
  codec: string,
  lang: string,
  role: string,
  channels: string,
  name: string
): string {
  // Roku format: "dash/a~AAC~zh-cmn~main~~2~Mandarin (Stereo)"
  // Format: "dash/{mediaType}~{codec}~{lang}~{role}~~{channels}~{name}"
  const parts = [
    `dash/${mediaType}`,
    codec || '',
    lang || '',
    role || 'main',
    '', // empty field
    channels || '',
    name || '',
  ];
  return parts.join('~');
}

function buildDashSubtitleTrackId(
  mediaType: string,
  codec: string,
  lang: string,
  role: string
): string {
  // Roku format: "dash/c~WEBVTT~de~main~~"
  // Format: "dash/{mediaType}~{codec}~{lang}~{role}~~"
  const parts = [
    `dash/${mediaType}`,
    codec || 'WEBVTT',
    lang || '',
    role || 'main',
    '', // empty field
    '', // empty field (no channels for subtitles)
  ];
  return parts.join('~');
}
