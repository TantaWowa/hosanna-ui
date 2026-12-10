/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGNContentNode, IVideoAudioTrackInfo, IVideoSubtitleTrackInfo, VideoCaptionMode, VideoErrorCode, VideoState } from '../../common/sg-api';
import { ThumbnailTiles } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { isDashUrl, isHlsUrl } from '../utils/url-utils';
import { HlsManager } from '../lib/video/hls/HlsManager';
import { HlsParser } from '../lib/video/hls/HlsParser';
import { DashManager } from '../lib/video/dash/DashManager';
import {
  PlaylistVideoSlot,
  PlaylistVideoSlotCallbacks,
  PlaylistVideoSlotError,
  PlaylistVideoSlotLoadOptions,
  PlaylistVideoSlotRole,
  PlaylistVideoSlotSnapshot,
} from '../../web/sg/PlaylistVideoController';

export type WebVideoSlotRole = PlaylistVideoSlotRole;

export type WebVideoSlotSnapshot = PlaylistVideoSlotSnapshot;

export type WebVideoSlotError = PlaylistVideoSlotError;

export type WebVideoSlotCallbacks = PlaylistVideoSlotCallbacks<WebVideoSlot>;

export type WebVideoSlotLoadOptions = PlaylistVideoSlotLoadOptions;

export class WebVideoSlot implements PlaylistVideoSlot {
  readonly video: HTMLVideoElement;
  role: WebVideoSlotRole = 'idle';
  contentIndex = -1;
  content?: ISGNContentNode;

  private hlsMgr?: HlsManager;
  private dashMgr?: DashManager;
  private currentUri = '';
  private state = VideoState.Stopped;
  private thumbnailTiles: ThumbnailTiles = {};
  private streamingSegment: Record<string, unknown> = {};
  private downloadedSegment: Record<string, unknown> = {};
  private lastError: WebVideoSlotError | undefined;
  private requestedMute = false;
  private playbackRequested = false;
  private loadOptions?: WebVideoSlotLoadOptions;
  private nativeHlsActive = false;
  private nativeHlsFallbackAttempted = false;
  private nativeHlsFallbackInProgress = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: WebVideoSlotCallbacks = {},
  ) {
    this.video = document.createElement('video');
    this.video.preload = 'auto';
    this.video.autoplay = true;
    this.video.controls = false;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    this.video.setAttribute('webkit-playsinline', '');
    this.video.setAttribute('x-webkit-airplay', 'allow');
    this.video.style.position = 'absolute';
    this.video.style.left = '0px';
    this.video.style.top = '0px';
    this.video.style.width = '100%';
    this.video.style.height = '100%';
    this.video.style.objectFit = 'fill';
    this.video.style.backgroundColor = 'black';
    this.container.appendChild(this.video);
    this.attachEvents();
  }

  async load(content: ISGNContentNode, contentIndex: number, role: WebVideoSlotRole, options: WebVideoSlotLoadOptions): Promise<void> {
    this.content = content;
    this.contentIndex = contentIndex;
    this.setRole(role);
    this.applyOptions(options);
    this.loadOptions = options;

    const rawUri = content.url;
    const normalized = normalizePkgUri(rawUri);
    const uri = typeof normalized === 'string' ? normalized : '';
    const loadUri = this.isFileSystemHlsUrl(rawUri) ? rawUri! : uri;
    if (!loadUri) {
      await this.reset();
      return;
    }
    if (this.currentUri === loadUri) {
      this.lastError = undefined;
      this.thumbnailTiles = {};
      this.streamingSegment = {};
      this.downloadedSegment = {};
      if (role === 'active') {
        this.resetPositionToStart();
        this.setState(VideoState.Stopped);
        return;
      }
      this.emitSnapshot();
      return;
    }

    await this.resetManagers();
    this.currentUri = loadUri;
    this.lastError = undefined;
    this.nativeHlsActive = false;
    this.nativeHlsFallbackAttempted = false;
    this.nativeHlsFallbackInProgress = false;
    this.thumbnailTiles = {};
    this.streamingSegment = {};
    this.downloadedSegment = {};
    this.setState(VideoState.Stopped);

    if (!this.isFileSystemHlsUrl(rawUri) && isHlsUrl(uri) && this.canUseNativeHls()) {
      this.nativeHlsActive = true;
      this.video.src = uri;
      this.video.load();
      // Native media playback does not expose EXT-X-IMAGE-STREAM-INF metadata.
      void new HlsParser().fetchAndParseManifest(uri).then((tiles) => {
        if (this.content !== content || this.currentUri !== uri || !this.nativeHlsActive) return;
        if (Object.keys(tiles).length === 0) return;
        this.thumbnailTiles = tiles;
        this.emitSnapshot();
      });
      return;
    }

    if (this.isFileSystemHlsUrl(rawUri) || isHlsUrl(uri)) {
      this.loadHls(loadUri, options);
      return;
    }
    if (isDashUrl(uri)) {
      await this.loadDash(uri, options);
      return;
    }

    this.video.src = uri;
    this.video.load();
  }

  setRole(role: WebVideoSlotRole): void {
    this.role = role;
    this.video.style.visibility = role === 'idle' ? 'hidden' : 'visible';
    this.video.style.zIndex = role === 'active' ? '2' : '1';
    if (role !== 'active') {
      this.playbackRequested = false;
      try { this.video.pause(); } catch { /* ignore */ }
    }
  }

  applyOptions(options: WebVideoSlotLoadOptions): void {
    this.requestedMute = options.mute;
    // Node-wide mute is re-applied to every playlist slot; warm/idle slots keep
    // their role-based mute override so background playback never leaks audio.
    this.video.muted = options.mute || this.role !== 'active';
    this.video.loop = options.loop;
    const playbackSpeed = options.playbackSpeed > 0 ? options.playbackSpeed : 1;
    // defaultPlaybackRate too: loading a new resource resets playbackRate to it
    this.video.defaultPlaybackRate = playbackSpeed;
    this.video.playbackRate = playbackSpeed;
    this.applyCaptionVisibility(options);
    if (options.subtitleTrack) this.selectSubtitleTrack(options.subtitleTrack, options);
    if (options.audioTrack) this.selectAudioTrack(options.audioTrack);
  }

  async play(): Promise<void> {
    this.playbackRequested = true;
    this.video.muted = this.requestedMute;
    try {
      await this.video.play();
    } catch (error: any) {
      if (error?.name !== 'AbortError' && error?.name !== 'NotAllowedError') {
        this.emitError(VideoErrorCode.UnknownError, String(error?.message || error), true);
      }
    }
  }

  pause(): void {
    this.playbackRequested = false;
    try { this.video.pause(); } catch { /* ignore */ }
    this.emitSnapshot();
  }

  stop(): void {
    this.playbackRequested = false;
    try { this.video.pause(); } catch { /* ignore */ }
    this.video.currentTime = 0;
    this.setState(VideoState.Stopped);
  }

  seek(position: number): void {
    this.video.currentTime = position;
    this.emitSnapshot();
  }

  async reset(): Promise<void> {
    await this.resetManagers();
    this.currentUri = '';
    this.content = undefined;
    this.contentIndex = -1;
    this.thumbnailTiles = {};
    this.streamingSegment = {};
    this.downloadedSegment = {};
    this.lastError = undefined;
    this.playbackRequested = false;
    this.loadOptions = undefined;
    this.nativeHlsActive = false;
    this.nativeHlsFallbackAttempted = false;
    this.nativeHlsFallbackInProgress = false;
    try { this.video.pause(); } catch { /* ignore */ }
    try { this.video.removeAttribute('src'); } catch { /* ignore */ }
    try { this.video.load(); } catch { /* ignore */ }
    this.setState(VideoState.Stopped);
  }

  async destroy(): Promise<void> {
    this.detachEvents();
    await this.reset();
    this.video.remove();
  }

  getSnapshot(): WebVideoSlotSnapshot {
    return {
      state: this.state,
      position: this.video.currentTime || 0,
      duration: Number.isFinite(this.video.duration) ? this.video.duration : 0,
      bufferingStatus: this.getBufferingStatus(false),
      decoderStats: {},
      thumbnailTiles: this.thumbnailTiles,
      streamingSegment: this.streamingSegment,
      downloadedSegment: this.downloadedSegment,
      availableSubtitleTracks: this.getAvailableSubtitleTracks(),
      currentSubtitleTrack: this.getCurrentSubtitleTrack(),
      availableAudioTracks: this.getAvailableAudioTracks(),
      currentAudioTrack: this.getCurrentAudioTrack(),
      errorCode: this.lastError?.code ?? VideoErrorCode.NoError,
      errorMsg: this.lastError?.message,
      errorStr: this.lastError?.errorStr,
      errorInfo: this.lastError?.errorInfo,
    };
  }

  private loadHls(uri: string, options: WebVideoSlotLoadOptions): void {
    this.hlsMgr = new HlsManager({
      video: this.video,
      content: this.content as any,
      drmHttpAgent: options.drmHttpAgent,
      enableVerboseLogs: true,
      autoplayOnReady: false,
      onReadyToPlay: () => {
        this.nativeHlsFallbackInProgress = false;
        this.lastError = undefined;
        if (this.role !== 'active') {
          this.pause();
        } else if (this.playbackRequested) {
          void this.play();
        }
        this.emitSnapshot();
      },
      onError: (error) => {
        this.nativeHlsFallbackInProgress = false;
        this.emitError(VideoErrorCode.NetworkError, String(error), this.role === 'active');
      },
      onThumbnails: (tiles) => {
        this.thumbnailTiles = tiles;
        this.emitSnapshot();
      },
      onStreamingSegment: (segment) => {
        this.streamingSegment = segment;
        this.emitSnapshot();
      },
      onDownloadedSegment: (segment) => {
        this.downloadedSegment = segment;
        this.emitSnapshot();
        if (this.role !== 'active') this.pause();
      },
      onLiveStatus: (status) => {
        this.streamingSegment = {
          ...this.streamingSegment,
          isLive: status.isLive,
          playlistType: status.playlistType,
        };
        this.emitSnapshot();
      },
    });
    void this.hlsMgr.load(uri);
  }

  private async loadDash(uri: string, options: WebVideoSlotLoadOptions): Promise<void> {
    this.dashMgr = new DashManager(this.video, { logLevel: 4, lowLatency: true });
    await this.dashMgr.initialize(uri, (this.content as any)?.drmParams, (this.content as any)?.drmHeaders, (_title, message) => {
      this.emitError(VideoErrorCode.DRMError, message, this.role === 'active');
    });
    if (this.role !== 'active') this.pause();
  }

  private async resetManagers(): Promise<void> {
    try { await this.hlsMgr?.destroy(); } catch { console.warn('Cannot destroy playlist hls manager') }
    try { await this.dashMgr?.destroy(); } catch { console.warn('Cannot destroy playlist dash manager') }
    this.hlsMgr = undefined;
    this.dashMgr = undefined;
  }

  private resetPositionToStart(): void {
    try { this.video.currentTime = 0; } catch { /* ignore */ }
  }

  private attachEvents(): void {
    this.video.addEventListener('playing', this.handlePlaying);
    this.video.addEventListener('pause', this.handlePause);
    this.video.addEventListener('ended', this.handleEnded);
    this.video.addEventListener('waiting', this.handleWaiting);
    this.video.addEventListener('canplay', this.handleCanPlay);
    this.video.addEventListener('loadedmetadata', this.handleMetadata);
    this.video.addEventListener('timeupdate', this.handleTimeUpdate);
    this.video.addEventListener('progress', this.handleProgress);
    this.video.addEventListener('error', this.handleError);
  }

  private detachEvents(): void {
    this.video.removeEventListener('playing', this.handlePlaying);
    this.video.removeEventListener('pause', this.handlePause);
    this.video.removeEventListener('ended', this.handleEnded);
    this.video.removeEventListener('waiting', this.handleWaiting);
    this.video.removeEventListener('canplay', this.handleCanPlay);
    this.video.removeEventListener('loadedmetadata', this.handleMetadata);
    this.video.removeEventListener('timeupdate', this.handleTimeUpdate);
    this.video.removeEventListener('progress', this.handleProgress);
    this.video.removeEventListener('error', this.handleError);
  }

  private handlePlaying = () => this.setState(VideoState.Playing);
  private handlePause = () => {
    if (this.state !== VideoState.Finished && this.state !== VideoState.Stopped) {
      this.setState(VideoState.Paused);
    }
  };
  private handleEnded = () => {
    this.setState(VideoState.Finished);
    this.callbacks.onEnded?.(this);
  };
  private handleWaiting = () => {
    this.setState(VideoState.Buffering);
    this.emitSnapshot();
  };
  private handleCanPlay = () => {
    if (!this.video.paused) this.setState(VideoState.Playing);
    this.emitSnapshot();
  };
  private handleMetadata = () => this.emitSnapshot();
  private handleTimeUpdate = () => this.emitSnapshot();
  private handleProgress = () => this.emitSnapshot();
  private handleError = () => {
    const htmlCode = this.video.error?.code;
    if (this.shouldFallbackFromNativeHls(htmlCode)) {
      void this.fallbackFromNativeHls();
      return;
    }
    if (this.nativeHlsFallbackInProgress) return;
    this.emitError(
      mapHtmlVideoErrorCode(htmlCode),
      `HTML video error ${htmlCode ?? 'unknown'}`,
      this.role === 'active',
    );
  };

  private shouldFallbackFromNativeHls(htmlCode: number | undefined): boolean {
    return this.nativeHlsActive
      && !this.nativeHlsFallbackAttempted
      && (htmlCode === 2 || htmlCode === 4)
      && isHlsUrl(this.currentUri)
      && !!this.content
      && !!this.loadOptions;
  }

  private async fallbackFromNativeHls(): Promise<void> {
    const content = this.content;
    const uri = this.currentUri;
    const options = this.loadOptions;
    if (!content || !uri || !options) return;

    this.nativeHlsActive = false;
    this.nativeHlsFallbackAttempted = true;
    this.nativeHlsFallbackInProgress = true;
    this.lastError = undefined;
    this.setState(VideoState.Buffering);
    try { this.video.pause(); } catch { /* ignore */ }
    try { this.video.removeAttribute('src'); } catch { /* ignore */ }
    try { this.video.load(); } catch { /* ignore */ }
    await this.resetManagers();
    if (this.content !== content || this.currentUri !== uri) {
      this.nativeHlsFallbackInProgress = false;
      return;
    }
    this.loadHls(uri, options);
  }

  private setState(state: VideoState): void {
    this.state = state;
    this.emitSnapshot();
  }

  private emitSnapshot(): void {
    this.callbacks.onSnapshot?.(this, this.getSnapshot());
  }

  private emitError(code: VideoErrorCode, message: string, fatal: boolean): void {
    this.state = VideoState.Error;
    this.lastError = {
      code,
      message,
      fatal,
      errorInfo: {
        clipId: this.contentIndex,
        ignored: fatal ? 0 : 1,
        source: 'web',
        category: 'playback',
        errcode: code,
        dbgmsg: message,
      },
    };
    this.callbacks.onError?.(this, this.lastError);
    this.emitSnapshot();
  }

  private getBufferingStatus(isUnderrun: boolean): Record<string, unknown> {
    const ranges: Array<{ start: number; end: number; duration: number }> = [];
    const currentTime = this.video.currentTime || 0;
    let currentBufferedEnd = currentTime;
    const buffered = this.video.buffered;
    if (buffered) {
      try {
        for (let i = 0; i < buffered.length; i++) {
          const start = buffered.start(i);
          const end = buffered.end(i);
          ranges.push({ start, end, duration: Math.max(0, end - start) });
          if (currentTime >= start && currentTime <= end) currentBufferedEnd = end;
        }
      } catch { /* ignore */ }
    }
    const duration = Number.isFinite(this.video.duration) ? this.video.duration : 0;
    return {
      percentage: duration > 0 ? Math.min(100, (currentBufferedEnd / duration) * 100) : 0,
      isUnderrun,
      prebufferDone: Math.max(0, currentBufferedEnd - currentTime) > 0,
      actualStart: currentTime,
      currentBufferedEnd,
      bufferedAhead: Math.max(0, currentBufferedEnd - currentTime),
      ranges,
    };
  }

  private applyCaptionVisibility(options: WebVideoSlotLoadOptions): void {
    const show = !options.suppressCaptions &&
      (options.globalCaptionMode === VideoCaptionMode.On ||
        (options.globalCaptionMode === VideoCaptionMode.WhenMuted && options.mute));
    if ((this.hlsMgr as any)?.setSubtitleDisplay) (this.hlsMgr as any).setSubtitleDisplay(show);
    if ((this.dashMgr as any)?.setSubtitleDisplay) (this.dashMgr as any).setSubtitleDisplay(show);
  }

  private selectSubtitleTrack(track: string, options: WebVideoSlotLoadOptions): void {
    const show = !options.suppressCaptions && options.globalCaptionMode !== VideoCaptionMode.Off;
    if ((this.hlsMgr as any)?.selectSubtitleTrack?.(track, show)) return;
    if ((this.dashMgr as any)?.selectSubtitleTrack?.(track, show)) return;
  }

  private selectAudioTrack(track: string): void {
    if ((this.hlsMgr as any)?.selectAudioTrack?.(track)) return;
    if ((this.dashMgr as any)?.selectAudioTrack?.(track)) return;
  }

  private getAvailableSubtitleTracks(): IVideoSubtitleTrackInfo[] {
    return (this.hlsMgr as any)?.getAvailableSubtitleTracks?.() ??
      (this.dashMgr as any)?.getAvailableSubtitleTracks?.() ??
      [];
  }

  private getCurrentSubtitleTrack(): string {
    return String((this.hlsMgr as any)?.getCurrentSubtitleTrack?.() ??
      (this.dashMgr as any)?.getCurrentSubtitleTrack?.() ??
      '');
  }

  private getAvailableAudioTracks(): IVideoAudioTrackInfo[] {
    return (this.hlsMgr as any)?.getAvailableAudioTracks?.() ??
      (this.dashMgr as any)?.getAvailableAudioTracks?.() ??
      [];
  }

  private getCurrentAudioTrack(): string {
    return String((this.hlsMgr as any)?.getCurrentAudioTrack?.() ??
      (this.dashMgr as any)?.getCurrentAudioTrack?.() ??
      '');
  }

  private isFileSystemHlsUrl(uri?: string): boolean {
    if (!uri) return false;
    return (/^(tmp|cachefs|common):\//.test(uri) || uri.startsWith('/tmp/')) && isHlsUrl(uri);
  }

  private canUseNativeHls(): boolean {
    if (typeof this.video.canPlayType !== 'function') return false;
    return this.video.canPlayType('application/vnd.apple.mpegurl') !== '';
  }
}

export { WebVideoSlot as PlatformVideoSlot };

function mapHtmlVideoErrorCode(htmlCode: number | undefined): VideoErrorCode {
  switch (htmlCode) {
    case 2:
      return VideoErrorCode.NetworkError;
    case 3:
    case 4:
      return VideoErrorCode.MediaError;
    case 1:
    default:
      return VideoErrorCode.UnknownError;
  }
}
