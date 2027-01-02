/* eslint-disable @typescript-eslint/no-explicit-any */
import { IColor, ISGROFont, ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNVideo, VideoControl, VideoErrorCode, VideoState, VideoCodec, ISGNContentNode, VideoCaptionMode, IVideoSubtitleTrackInfo, IVideoAudioTrackInfo } from '../../common/sg-api';
import type {
  ISGNBifDisplay,
  ISGNGroup,
  IVideoAudioSelectionPreferences,
  IVideoCaptionRenderArea,
  IVideoCdnSwitch,
  IVideoCompletedStreamInfo,
  IVideoPositionInfo,
  IVideoStreamInfo,
  IVideoSubtitleSelectionPreferences,
  IVideoTimedMetaData2,
} from '../../common/sg-api';
import { WebSGVideoSurface } from './WebSGVideoSurface';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ThumbnailTiles } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { DashManager, HlsManager, isDashUrl, isHlsUrl } from '@hs-platform/PlatformWebVideoRuntime';
import { createWebVideoCastController } from '../lib/video/cast/createWebVideoCastController';
import { WebVideoSidecarCaptions } from '../lib/video/captions/WebVideoSidecarCaptions';
import {
  IWebVideoCastController,
  IWebVideoCastMediaState,
  WebVideoCastKind,
  WebVideoCastSourceProvider,
} from '../lib/video/cast/WebVideoCastTypes';
import { PlatformVideoSlot } from '@hs-platform/PlatformVideoSlot';
import {
  createPlaylistVideoItemsSignature,
  PlaylistVideoController,
  type PlaylistVideoSlot,
  type PlaylistVideoSlotCallbacks,
  type PlaylistVideoSlotError,
  type PlaylistVideoSlotSnapshot,
} from '../../web/sg/PlaylistVideoController';

const LIVE_EDGE_PLAYSTART_SENTINEL = 99999;
const LIVE_EDGE_LATENCY_SECONDS = 30;
export const DEFAULT_WEB_PLAYLIST_SLOT_COUNT = 3;
type ActiveVideoSlot = InstanceType<typeof PlatformVideoSlot> & PlaylistVideoSlot & { video?: HTMLVideoElement };

export class WebSGVideo extends WebSGVideoSurface implements ISGNVideo, WebVideoCastSourceProvider {

  // Roku compatibility declarations. These fields provide observable storage;
  // the browser does not yet implement their native playback/UI behavior or
  // produce the corresponding diagnostics and metadata events.
  @sgField asyncStopSemantics = false;
  @sgField subtitleSelectionPreferences?: IVideoSubtitleSelectionPreferences;
  @sgField audioSelectionPreferences?: IVideoAudioSelectionPreferences;
  @sgField positionInfo?: IVideoPositionInfo;
  @sgField clipId = 0;
  @sgField timedMetaData?: { [key: string]: any };
  @sgField timedMetaData2?: IVideoTimedMetaData2;
  @sgField timedMetaDataSelectionKeys: string[] = [];
  @sgField streamInfo?: IVideoStreamInfo;
  @sgField completedStreamInfo?: IVideoCompletedStreamInfo;
  @sgField timeToStartStreaming = 0;
  @sgField pauseBufferStart = 0;
  @sgField pauseBufferEnd = 0;
  @sgField pauseBufferPosition = 0;
  @sgField pauseBufferOverflow = false;
  @sgField pauseBufferEpochOffset?: number;
  @sgField enableLiveAvailabilityWindow = false;
  @sgField enableThumbnailTilesDuringLive = false;
  @sgField trickPlayBackgroundOverlay = '';
  @sgField bifDisplay?: ISGNBifDisplay;
  @sgField bufferingTextColor: IColor = 0;
  @sgField retrievingTextColor: IColor = 0;
  @sgField pivotNode?: ISGNGroup;
  @sgField captionRenderArea?: IVideoCaptionRenderArea;
  @sgField seamlessAudioTrackSelection = false;
  @sgField audioFormat = '';
  @sgField supplementaryAudioVolume = 50;
  @sgField cdnSwitch?: IVideoCdnSwitch[];
  @sgField maxVideoDecodeResolution: [number, number] = [0, 0];
  @sgField cgms: 0 | 1 | 2 | 3 = 0;
  @sgField enableScreenSaverWhilePlaying = false;
  @sgField disableScreenSaver = false;
  @sgField contentBlocked = false;

  @sgField contentIndex?: number;
  @sgField contentIsPlaylist = false;
  @sgField decoderStats?: any;
  @sgField enableDecoderStats = false;
  @sgField errorInfo?: any;
  @sgField licenseStatus?: any;
  @sgField nextContentIndex?: number;
  @sgField playbackActionButtonFocused?: number;
  @sgField playbackActionButtonFocusedTextColor?: IColor;
  @sgField playbackActionButtonFocusedTextFont?: ISGROFont;
  @sgField playbackActionButtonFocusIndicatorBlendColor?: IColor;
  @sgField playbackActionButtons?: any;
  @sgField playbackActionButtonSelected?: number;
  @sgField playbackActionButtonUnfocusedTextColor?: IColor;
  @sgField playbackActionButtonUnfocusedTextFont?: ISGROFont;
  @sgField playStartInfo?: any;
  @sgField isLive = false;
  @sgField override state: VideoState = VideoState.Stopped;
  @sgField
  override get loop(): boolean {
    return this._loop;
  }
  override set loop(value: boolean) {
    super.loop = value;
    if (this.videoElement) this.videoElement.loop = this._loop;
    this.applyPlaylistOptionsToAllSlots();
  }
  @sgField bufferingStatus?: any;
  @sgField streamingSegment?: any;
  @sgField downloadedSegment?: any;
  @sgField videoFormat?: VideoCodec;
  @sgField
  override get mute(): boolean {
    return this._mute;
  }
  override set mute(value: boolean) {
    super.mute = value;
    if (this.videoElement) this.videoElement.muted = this._mute;
    this.applyCaptionVisibilityToVideoElement();
    this.applyPlaylistOptionsToAllSlots();
    this.updateSidecarCaption();
  }
  @sgField override width = 1920;
  @sgField override height = 1080;
  @sgField thumbnailTiles?: ThumbnailTiles = {};

  @sgField
  get globalCaptionMode(): VideoCaptionMode {
    return this._globalCaptionMode;
  }
  set globalCaptionMode(value: VideoCaptionMode) {
    if (this._globalCaptionMode !== value) {
      this._globalCaptionMode = value;
      this.applyCaptionVisibilityToVideoElement();
      this.applyPlaylistOptionsToAllSlots();
      this.updateSidecarCaption();
    }
  }
  @sgField
  get suppressCaptions(): boolean {
    return this._suppressCaptions;
  }
  set suppressCaptions(value: boolean) {
    this._suppressCaptions = !!value;
    this.applyCaptionVisibilityToVideoElement();
    this.applyPlaylistOptionsToAllSlots();
    this.updateSidecarCaption();
  }
  @sgField
  set subtitleTrack(value: string) {
    const next = String(value || '');
    if (this._subtitleTrack !== next) {
      this._subtitleTrack = next;
      this.applySubtitleTrackSelection();
      this.applyPlaylistOptionsToAllSlots();
      this.updateSidecarCaption();
    }
  }
  get subtitleTrack(): string {
    return this._subtitleTrack;
  }
  @sgField currentSubtitleTrack: string = '';
  @sgField availableSubtitleTracks: IVideoSubtitleTrackInfo[] = [];
  @sgField
  set audioTrack(value: string) {
    const next = String(value || '');
    if (this._audioTrack !== next) {
      this._audioTrack = next;
      this.applyAudioTrackSelection();
      this.applyPlaylistOptionsToAllSlots();
    }
  }
  get audioTrack(): string {
    return this._audioTrack;
  }
  @sgField currentAudioTrack: string = '';
  @sgField availableAudioTracks: IVideoAudioTrackInfo[] = [];
  @sgField
  set playbackSpeed(value: number) {
    const next = typeof value === 'number' && isFinite(value) && value > 0 ? value : 1;
    if (this._playbackSpeed !== next) {
      this._playbackSpeed = next;
      this.applyPlaybackSpeedToVideoElement();
      this.applyPlaylistOptionsToAllSlots();
    }
  }
  get playbackSpeed(): number {
    return this._playbackSpeed;
  }
  @sgField captionStyle: any = {}; // TODO: need more info on this type
  @sgField currentSidecarCaptionText = '';
  @sgField override enableUI = false;
  @sgField override enableTrickPlay = false;
  @sgField override notificationInterval = 0;
  @sgField seekMode = 'accurate';
  @sgField
  get drmHttpAgent(): ISGIHttpAgent | undefined {
    return this._drmHttpAgent;
  }
  set drmHttpAgent(value: ISGIHttpAgent | undefined) {
    this._drmHttpAgent = value;
    this.applyPlaylistOptionsToAllSlots();
  }
  @sgField castKind: WebVideoCastKind = 'none';
  @sgField castAvailable = false;
  @sgField castActive = false;

  // Watch for changes to the control property
  @sgField
  override set control(value: VideoControl) {
    if (this.packagePlayback) {
      super.control = value;
      return;
    }
    if (this._control !== value) {
      this._control = value;
      this.handleControlChange();
    } else if (value === VideoControl.SkipContent) {
      this.handleControlChange();
    }
  }

  // seek will allow seeking to a specific position in the video. The value is the number seconds from the beginning of the stream, specified as a double
  @sgField
  override set seek(value: number | undefined) {
    if (this.packagePlayback) {
      super.seek = value;
      return;
    }
    this._seek = value;
    if (this.isPlaylistContent() && value !== undefined) {
      this.activePlaylistSlot?.seek(value);
      this.position = value;
      void this.castController?.seek?.(value);
      return;
    }
    if (this.videoElement && value !== undefined) {
      this.videoElement.currentTime = value;
      this.position = value;
      void this.castController?.seek?.(value);
    }
  }

  override get seek(): number | undefined {
    return this._seek;
  }

  private videoElement?: HTMLVideoElement;

  // Map HTML5 video error codes to VideoErrorCode enum
  private errorCodeMap: Record<number, VideoErrorCode> = {
    1: VideoErrorCode.UnknownError, // MEDIA_ERR_ABORTED
    2: VideoErrorCode.NetworkError, // MEDIA_ERR_NETWORK
    3: VideoErrorCode.MediaError,   // MEDIA_ERR_DECODE
    4: VideoErrorCode.MediaError,   // MEDIA_ERR_SRC_NOT_SUPPORTED
  };
  private _suppressCaptions = false;
  private _drmHttpAgent?: ISGIHttpAgent;
  private _globalCaptionMode: VideoCaptionMode = VideoCaptionMode.Off;
  private _subtitleTrack = '';
  private _audioTrack = '';
  private _playbackSpeed = 1;
  private hls?: { destroy(): void };
  private currentContentUri: string | undefined = undefined;
  private dash?: { reset(): void };

  private hlsMgr?: HlsManager;
  private dashMgr?: DashManager;
  private castController?: IWebVideoCastController;
  private castVideoElement?: HTMLVideoElement;
  private castDisposers: Array<() => void> = [];
  private sidecarCaptions?: WebVideoSidecarCaptions;
  private playlistController = new PlaylistVideoController<ActiveVideoSlot>({
    slotCount: this.getPlaylistSlotCount(),
    getContentIndex: () => this.contentIndex,
    setContentIndex: (index) => { this.contentIndex = index; },
    getNextContentIndex: () => this.nextContentIndex,
    setNextContentIndex: (index) => { this.nextContentIndex = index; },
    getLoop: () => this.loop,
    getControl: () => this.control,
    getItems: () => this.getPlaylistItems(),
    getOptions: () => this.getPlaylistSlotLoadOptions(),
    createSlot: (callbacks) => this.createVideoSlot(callbacks),
    onBeforeConfigure: () => {
      this.detachSingleVideoElementForPlaylist();
      this.resetVideoPlaylistMangers();
      this.destroyCastController();
      this.resetContentState();
      const activeContent = this.getActiveContent();
      this.isLive = activeContent?.live === true;
      this.preparePlayStart(activeContent?.playStart, this.isAdaptiveContent(activeContent?.url));
    },
    onConfigured: async () => {
      this.applyPendingPlayStart();
      await this.preparePlaylistCastMedia();
    },
    onBeforePromote: () => this.clearSidecarCaptionState(),
    onPromoted: async () => {
      const activeContent = this.getActiveContent();
      this.isLive = activeContent?.live === true;
      this.preparePlayStart(activeContent?.playStart, this.isAdaptiveContent(activeContent?.url));
      this.applyPendingPlayStart();
      await this.preparePlaylistCastMedia();
      if (this.playlistPlaybackRequested) {
        void this.castController?.play?.();
      }
    },
    applySnapshot: (snapshot) => this.applyPlaylistSnapshot(snapshot),
    setPlayerState: (state) => this.setPlayerState(state),
    applyError: (slot, error, ignored) => this.applyPlaylistError(slot, error, ignored),
  });

  private get playlistSlots(): ActiveVideoSlot[] { return this.playlistController.slots; }
  private set playlistSlots(value: ActiveVideoSlot[]) { this.playlistController.slots = value; }
  private get activePlaylistSlot(): ActiveVideoSlot | undefined { return this.playlistController.activeSlot; }
  private set activePlaylistSlot(value: ActiveVideoSlot | undefined) { this.playlistController.activeSlot = value; }
  private get currentPlaylistSignature(): string { return this.playlistController.currentSignature; }
  private set currentPlaylistSignature(value: string) { this.playlistController.currentSignature = value; }
  private get playlistSlotGeneration(): number { return this.playlistController.generation; }
  private set playlistSlotGeneration(value: number) { this.playlistController.generation = value; }
  private get playlistSlotAssignmentQueue(): Promise<void> { return this.playlistController.assignmentQueue; }
  private set playlistSlotAssignmentQueue(value: Promise<void>) { this.playlistController.assignmentQueue = value; }
  private get pendingPlaylistPlay(): boolean { return this.playlistController.pendingPlay; }
  private set pendingPlaylistPlay(value: boolean) { this.playlistController.pendingPlay = value; }
  private get playlistPlaybackRequested(): boolean { return this.playlistController.playbackRequested; }
  private set playlistPlaybackRequested(value: boolean) { this.playlistController.playbackRequested = value; }

  private playIntent = false;
  private playRetryTimer: number = 0;
  private reconfigureInProgress = false;
  private pendingSourceReconfigure = false;
  private sourceLifecycleGeneration = 0;
  private pendingPlayStart: number | undefined;
  private pendingAdaptivePlayStart = false;

  private subtitleTrackRefreshTimer: number = 0;
  private audioTrackRefreshTimer: number = 0;
  private trackObserversAttached = false;
  private lastCaptionVisibilityKey = '';
  private lastSubtitleTracksHash = '';
  private lastAudioTracksHash = '';
  private lastTrackSource: 'hls' | 'dash' | 'html' | 'none' = 'none';
  /** Index of the text track that was showing when we last hid captions; used to restore visibility from the video element only. */
  private lastShowingTextTrackIndex = -1;

  // An ordinary app player keeps its existing slot, captions and casting
  // pipeline. A direct SG player with a single packaged MP4 shares the
  // lightweight file player with the ZIP host.
  private get packagePlayback() {
    if (this.boundView || this.contentIsPlaylist) return false;
    const content = this.content;
    if (!content?.url || !/^pkg:\/[^/\\].*\.mp4$/i.test(content.url)) return false;
    if (content.getChildCount) return content.getChildCount() === 0;
    return !('children' in content && Array.isArray(content.children) && content.children.length > 0);
  }

  override unmount(): void {
    // Invalidate source work before releasing the backing surface. A pending
    // slot teardown must not resume by mounting/configuring this pooled node.
    this.sourceLifecycleGeneration++;
    this.reconfigureInProgress = false;
    this.pendingSourceReconfigure = false;
    super.unmount();
    void this.destroyPlaylistSlots();
    try { this.hlsMgr?.destroy(); } catch { console.warn('Cannot destroy hls manager, not initialized') }
    try { this.dash?.reset(); } catch { console.warn('Cannot reset dash') }
    this.detachTrackObservers();
    this.destroyCastController();
    this.sidecarCaptions?.destroy();
    this.sidecarCaptions = undefined;
    this.currentSidecarCaptionText = '';
    // Reset hash tracking
    this.lastSubtitleTracksHash = '';
    this.lastAudioTracksHash = '';
    // Clear videoElement so render() recreates it in the new div after pool round-trip.
    // Without this, the old HTMLVideoElement reference survives unmount and render()
    // skips recreation (the element plays audio but is orphaned from the DOM).
    this.videoElement = undefined;
  }

  constructor() {
    super();
    this.position = this.duration = undefined;
    this.errorMsg = this.errorStr = undefined;
    this.readPackage = normalizePkgUri;
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    super.render();
    if (this.packagePlayback) {
      if (this.videoElement || this.playlistSlots.length) {
        this.sourceLifecycleGeneration++;
        this.reconfigureInProgress = this.pendingSourceReconfigure = false;
        this.detachSingleVideoElementForPlaylist();
        void this.destroyPlaylistSlots();
        this.destroyCastController();
        this.currentContentUri = undefined;
      }
      return;
    }
    this.ensureSidecarCaptions();

    if (this.isPlaylistContent()) {
      this.setStyling();
      if (this.hasContentChanged() || this.playlistSlots.length === 0) {
        void this.setSourceForMedia();
      }
      return;
    }

    if (this.div && !this.videoElement) {
      this.videoElement = document.createElement('video');
      this.div.appendChild(this.videoElement);
      this.setupVideoProperties();
      this.addEventListeners();
      this.attachTrackObservers();
      this.setupCastController();
    }

    if (this.videoElement) {
      this.updateVideoProperties();
    }
  }

  private applyPlaybackSpeedToVideoElement(): void {
    if (!this.videoElement) return;
    // defaultPlaybackRate too: loading a new resource resets playbackRate to it
    this.videoElement.defaultPlaybackRate = this._playbackSpeed;
    this.videoElement.playbackRate = this._playbackSpeed;
  }

  private setupVideoProperties(): void {
    if (this.videoElement) {
      this.videoElement.loop = this.loop; // Apply loop property
      this.applyPlaybackSpeedToVideoElement();
      this.videoElement.setAttribute('x-webkit-airplay', 'allow');
      this.videoElement.playsInline = true;
      this.videoElement.setAttribute('playsinline', '');
      this.videoElement.setAttribute('webkit-playsinline', '');
      this.setStyling();
      this.setSourceForMedia();
    }
  }

  protected setStyling() {
    if (this.div) {
      this.div.style.overflow = 'hidden';
      this.div.style.backgroundColor = 'black';
    }
    const d = this.getDpiScale();
    this.playlistSlots.forEach((slot) => slot.updatePresentation?.({
      x: 0,
      y: 0,
      width: this.width * d,
      height: this.height * d,
      visible: this.visible && slot.role === 'active',
    }));
    if (!this.videoElement) return;
    const videoStyle = this.videoElement.style;
    videoStyle.position = 'absolute';
    videoStyle.left = '0px';
    videoStyle.top = '0px';
    videoStyle.width = this.width * d + 'px';
    videoStyle.height = this.height * d + 'px';
    videoStyle.visibility = this.visible ? 'visible' : 'hidden';
    videoStyle.backgroundColor = 'black'; // Add solid black background
    videoStyle.objectFit = 'fill';
  }

  private updateVideoProperties(): void {
    if (this.videoElement) {
      this.setStyling();
      // Update playback properties
      this.videoElement.controls = false;
      this.videoElement.autoplay = false;
      this.videoElement.removeAttribute('autoplay');
      this.videoElement.muted = this.mute; // Set muted property based on mute state
      this.videoElement.setAttribute('x-webkit-airplay', 'allow');
      this.videoElement.playsInline = true;
      this.videoElement.setAttribute('playsinline', '');
      this.videoElement.setAttribute('webkit-playsinline', '');
      this.applyPlaybackSpeedToVideoElement();
    }
    this.updateCaptionVisibilityIfNeeded();
    //if the content has changed, then we need to reset the source
    if (this.hasContentChanged()) {
      this.setSourceForMedia();
    }
  }


  private hasContentChanged(): boolean {
    const nextContentUri = this.getContentSignature();
    const flag = nextContentUri !== this.currentContentUri;
    if (this.reconfigureInProgress) {
      return flag;
    }
    this.currentContentUri = nextContentUri;
    return flag;
  }

  private getContentSignature(): string | undefined {
    const items = this.getPlaylistItems();
    return items.length > 0 ? createPlaylistVideoItemsSignature(items) : undefined;
  }

  private updatePosition(): void {
    if (this.videoElement) {
      this.position = this.videoElement.currentTime;
      this.updateBufferedStatus(false);
    }
  }

  private updateBufferedStatus(isUnderrun: boolean): void {
    if (!this.videoElement) return;
    const ranges: Array<{ start: number; end: number; duration: number }> = [];
    const currentTime = this.videoElement.currentTime || 0;
    let currentBufferedEnd = currentTime;
    const buffered = this.videoElement.buffered;
    if (buffered) {
      try {
        for (let i = 0; i < buffered.length; i++) {
          const start = buffered.start(i);
          const end = buffered.end(i);
          ranges.push({ start, end, duration: Math.max(0, end - start) });
          if (currentTime >= start && currentTime <= end) {
            currentBufferedEnd = end;
          }
        }
      } catch (error) {
        console.warn('[WebSGVideo] Unable to read buffered ranges', error);
      }
    }
    const bufferedAhead = Math.max(0, currentBufferedEnd - currentTime);
    const duration = Number.isFinite(this.videoElement.duration) ? this.videoElement.duration : 0;
    const percentage = duration > 0 ? Math.min(100, (currentBufferedEnd / duration) * 100) : 0;
    this.bufferingStatus = {
      percentage,
      isUnderrun,
      prebufferDone: bufferedAhead > 0,
      actualStart: currentTime,
      currentBufferedEnd,
      bufferedAhead,
      ranges,
    };
  }



  private async setSourceForMedia(): Promise<void> {
    if (this.reconfigureInProgress) {
      this.pendingSourceReconfigure = true;
      console.info('setSourceForMedia suppressed: reconfiguration in progress');
      return;
    }
    const sourceLifecycleGeneration = this.sourceLifecycleGeneration;
    this.reconfigureInProgress = true;
    this.pendingSourceReconfigure = false;
    this.currentContentUri = this.getContentSignature();
    try {
      if (this.isPlaylistContent()) {
        await this.configurePlaylistSlots();
        return;
      }
      await this.destroyPlaylistSlots();
      if (sourceLifecycleGeneration !== this.sourceLifecycleGeneration) {
        return;
      }
      // Content can be assigned while the asynchronous slot teardown settles.
      // Re-evaluate the playback owner before entering the single-element path;
      // packaged TV targets intentionally provide no browser HLS runtime and
      // must route newly assigned content through their platform video slot.
      if (this.isPlaylistContent()) {
        this.currentContentUri = this.getContentSignature();
        await this.configurePlaylistSlots();
        return;
      }
      // Content may have been assigned while the awaits above settled (e.g. a
      // rig sets content right after the node's first render started this
      // pass). Re-capture the signature so this run is attributed to the
      // content it actually loads and the finally-block re-run only fires for
      // genuinely newer content.
      this.currentContentUri = this.getContentSignature();
      const rawContentUri = this.content?.url;
      const contentUri = normalizePkgUri(rawContentUri);
      if (!this.videoElement) {
        return;
      }
      if (typeof contentUri !== 'string' || !contentUri) {
        // Content cleared: reset pipeline, clear video element and all content-derived state
        this.resetContentState();
        this.resetVideoPlaylistMangers();
        try { this.hls?.destroy(); } catch { /* ignore */ }
        this.hls = undefined;
        try { this.dash?.reset(); } catch { /* ignore */ }
        this.dash = undefined;
        this.videoElement.removeAttribute('src');
        this.videoElement.load();
        await this.castController?.stop?.();
        return;
      }

      // New content: clear previous content's tracks and thumbnails, then load new source
      this.resetContentState();
      this.isLive = this.content?.live === true;
      const playStart = this.content?.playStart;
      const isRawFileSystemHlsUrl = this.isFileSystemHlsUrl(rawContentUri);
      const isHlsContent = isRawFileSystemHlsUrl || isHlsUrl(contentUri);
      const isDashContent = isDashUrl(contentUri);
      this.preparePlayStart(playStart, isHlsContent || isDashContent);
      if (isRawFileSystemHlsUrl || isHlsUrl(contentUri)) {
        await this.safeResetPlaybackPipeline();
        await this.handleHls(isRawFileSystemHlsUrl ? rawContentUri! : contentUri);
      } else if (isDashContent) {
        await this.safeResetPlaybackPipeline();
        await this.handleDash(contentUri);
      } else {
        // Fallback progressive
        try { this.hls?.destroy(); } catch { console.warn('Cannot destroy hls, not initialized') }
        this.hls = undefined;
        try { this.dash?.reset(); } catch { console.warn('Cannot reset dash') }
        this.dash = undefined;
        this.videoElement.src = contentUri;
      }

      // Track lists can arrive a tick later (MSE init, manifest parsed, etc.)
      this.scheduleTrackRefresh(250);

      // Re-apply global caption mode so the new HLS/DASH instance respects it (avoids subtitles showing when Off after stream toggle).
      this.applyCaptionVisibilityToVideoElement();

      this.applyPendingPlayStart();
      await this.castController?.loadMedia?.();
    } catch (error) {
      if (sourceLifecycleGeneration === this.sourceLifecycleGeneration) {
        console.error('[WebSGVideo] Failed to configure video source', error);
        this.errorCode = VideoErrorCode.UnknownError;
        this.errorMsg = error instanceof Error ? error.message : String(error);
        this.errorStr = this.errorMsg;
        this.errorInfo = {
          source: 'web',
          category: 'setup',
          errcode: this.errorCode,
          dbgmsg: this.errorMsg,
        };
        this.setPlayerState(VideoState.Error);
      }
    } finally {
      if (sourceLifecycleGeneration === this.sourceLifecycleGeneration) {
        this.reconfigureInProgress = false;
        if (this.pendingSourceReconfigure) {
          this.pendingSourceReconfigure = false;
          // Only rebuild the pipeline if the queued request is for different
          // content than this run just configured — otherwise we tear down a
          // healthy MediaSource mid-attach and stall playback.
          if (this.getContentSignature() !== this.currentContentUri) {
            void this.setSourceForMedia();
          }
        }
      }
    }
  }

  private async handleHls(contentUri: string): Promise<void> {
    console.info("Handling hls")
    try { this.hlsMgr?.destroy(); } catch { console.warn('Hls manager not initialized, cannot destroy') }
    const reportDrmIssue = (title: string, message: string) => {
      this.errorStr = title;
      this.errorMsg = message;
      this.errorInfo = { title, message };
      this.setPlayerState(VideoState.Error);
    };
    const reportHlsError = (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.errorCode = VideoErrorCode.NetworkError;
      this.errorStr = message;
      this.errorMsg = message;
      this.errorInfo = {
        source: 'web',
        category: 'hls',
        errcode: this.errorCode,
        dbgmsg: message,
      };
      this.setPlayerState(VideoState.Error);
    };
    this.hlsMgr = new HlsManager({
      video: this.videoElement!,
      content: this.content as any,
      drmHttpAgent: this.drmHttpAgent,
      enableVerboseLogs: true,
      onReadyToPlay: () => {
        this.safePlay();
        this.scheduleTrackRefresh(1);
      },
      onDrmIssue: (t, m) => reportDrmIssue(t, m),
      onError: (e) => reportHlsError(e),
      onThumbnails: (tiles) => {
        this.thumbnailTiles = tiles;
      },
      onStreamingSegment: (segment) => {
        this.streamingSegment = segment;
      },
      onDownloadedSegment: (segment) => {
        this.downloadedSegment = segment;
      },
      onLiveStatus: (status) => {
        this.isLive = this.resolveIsLiveFromHlsStatus(status.isLive, status.playlistType);
        this.applyPendingPlayStart();
      },
    });
    void this.hlsMgr.load(contentUri);
    return;
  }

  private isFileSystemHlsUrl(uri?: string): boolean {
    if (!uri) return false;
    return (/^(tmp|cachefs|common):\//.test(uri) || uri.startsWith('/tmp/')) && isHlsUrl(uri);
  }

  private async safePlay() {
    if (!this.videoElement) return;
    this.playIntent = true;
    try {
      await this.videoElement.play();
    } catch (e: any) {
      if (e?.name === 'AbortError' || e?.name === 'NotAllowedError') {
        // try again shortly – MSE/keys are still settling
        clearTimeout(this.playRetryTimer);
        this.playRetryTimer = window.setTimeout(() => {
          if (this.playIntent) this.safePlay();
        }, 120);
      } else {
        console.warn('play() failed:', e);
      }
    }
  }

  private async handleDash(contentUri: string): Promise<void> {
    console.info("Handling DASH");
    if (this.hls) { try { this.hls.destroy(); } catch { console.warn('Cannot destroy HLS') } this.hls = undefined; }

    const drmParams = (this.content as ISGNContentNode | undefined)?.drmParams as any;
    const drmHeaders = (this.content as ISGNContentNode | undefined)?.drmHeaders as any;

    const reportDrmIssue = (title: string, message: string) => {
      this.errorStr = title;
      this.errorMsg = message;
      this.errorInfo = { title, message };
      this.setPlayerState(VideoState.Error);
    };
    const reportDashError = (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.errorCode = VideoErrorCode.NetworkError;
      this.errorStr = message;
      this.errorMsg = message;
      this.errorInfo = {
        source: 'web',
        category: 'dash',
        errcode: this.errorCode,
        dbgmsg: message,
      };
      this.setPlayerState(VideoState.Error);
    };

    // (re)create manager
    try { await this.dashMgr?.destroy(); } catch { console.warn('Dash manager not initialized, cannot destroy') }
    this.dashMgr = new DashManager(this.videoElement!, { logLevel: 4, lowLatency: true, onError: (e) => reportDashError(e) });

    await this.dashMgr.initialize(contentUri, drmParams, drmHeaders, (t, m) => reportDrmIssue(t, m));
    this.scheduleTrackRefresh(1);
  }

  private handleVideoError(): void {
    const error = this.videoElement?.error?.code;
    // Ignore the phantom "Empty src attribute" error (MEDIA_ERR_SRC_NOT_SUPPORTED = 4)
    // that the browser raises when a DASH/DRM reset deliberately blanks the element
    // (DashManager.safeClearMediaKeys → video.src=''; video.load()) or when content is
    // cleared (removeAttribute('src'); load()). That is not a real playback failure —
    // dash.js/hls.js immediately re-attach a MediaSource (blob: src) and decoding
    // continues (audio is audible). Only treat code 4 as fatal once a source is actually
    // attached; genuine codec/URL "src not supported" errors keep a non-empty currentSrc.
    // Real DRM/manifest failures still surface via the DASH/HLS managers' own onError paths.
    const MEDIA_ERR_SRC_NOT_SUPPORTED = 4;
    if (error === MEDIA_ERR_SRC_NOT_SUPPORTED && (this.reconfigureInProgress || !this.videoElement?.currentSrc)) {
      console.info('[WebSGVideo] Ignoring transient empty-src error during source (re)configuration');
      return;
    }
    this.errorCode =
      error !== undefined
        ? this.errorCodeMap[error]
        : VideoErrorCode.UnknownError;
    this.errorMsg = this.videoElement?.error?.message || 'The video element reported a playback error.';
    this.errorInfo = this.videoElement?.error
      ? { code: this.videoElement.error.code, message: this.videoElement.error.message }
      : undefined;
    this.setPlayerState(VideoState.Error);
  }

  private handleVideoPlaying(): void {
    this.setPlayerState(VideoState.Playing);
  }

  private handleVideoPaused(): void {
    // Don't override Finished state - if video ended, keep it as Finished
    if (this.state === VideoState.Finished) {
      return;
    }
    //If the control is stop, then we need to set the state to stopped because the videoElement has no 'stopped' event.
    if (this.control === VideoControl.Stop) {
      this.setPlayerState(VideoState.Stopped);
    } else {
      this.setPlayerState(VideoState.Paused);
    }
  }

  private handleVideoEnded(): void {
    try { this.hlsMgr?.destroy(); } catch { console.warn('Cannot destroy hls manager, not initialized') }
    try { this.dash?.reset(); } catch { console.warn('Cannot reset dash') }
    this.setPlayerState(VideoState.Finished);
    if (this.loop) {
      this.videoElement?.play();
    }
  }

  private handleVideoBuffering(): void {
    this.updateBufferedStatus(true);
    this.setPlayerState(VideoState.Buffering);
  }

  private handleBufferingComplete(): void {
    // Only transition to Playing if video is actually playing
    // Buffering complete doesn't mean playback started - check paused state
    if (this.videoElement && !this.videoElement.paused) {
      // Video is actually playing, transition to Playing
      if (this.state !== VideoState.Playing) {
        this.setPlayerState(VideoState.Playing);
        this.updateBufferedStatus(false);
      }
    }
    // If video is paused/stopped, don't change state - let it stay as is
    // The playing event will fire when play() is actually called
  }

  private handleLoadedmetadata(): void {
    this.duration = this.videoElement?.duration;
    this.applyPendingPlayStart();
    this.scheduleTrackRefresh(1);
  }

  private getErrorMessage(): string {
    if (!this.errorStr) {
      return 'No error';
    }

    const errorParts = this.errorStr.split(':');
    const errorMessage = {
      category: errorParts[1],
      errorCode: parseInt(errorParts[3]),
      ignored: errorParts[5] === '1',
      source: errorParts[7],
      sourceName: errorParts[8],
      additionalComment: errorParts[9],
      errorString: errorParts[10],
      extra: errorParts[12],
    };

    return (
      `Error Category: ${errorMessage.category}\n` +
      `Error Code: ${errorMessage.errorCode}\n` +
      `Ignored: ${errorMessage.ignored}\n` +
      `Source: ${errorMessage.source}\n` +
      `Source Name: ${errorMessage.sourceName}\n` +
      `Additional Comment: ${errorMessage.additionalComment}\n` +
      `Error String: ${errorMessage.errorString}\n` +
      `Extra: ${errorMessage.extra}`
    );
  }

  private toggleMute(): void {
    this.mute = !this.mute;
    if (this.videoElement) {
      this.videoElement.muted = this.mute;
    }
  }

  private play(): void {
    if (this.isPlaylistContent()) {
      void this.playPlaylistSlot();
      return;
    }
    if (!this.content?.url) {
      console.info('no content');
      return;
    }
    this.setupVideoProperties();
    if (this.videoElement) {
      this.videoElement.play().catch((error) => {
        console.info('Play failed:', error);
      });
      void this.castController?.play?.();
      // Don't set state here - let video events handle it
      // The video will fire 'waiting' (buffering) then 'playing' events
      // The same for resume and pause.
      this.updatePosition();
    }
  }

  private resume(): void {
    if (this.isPlaylistContent()) {
      void this.playPlaylistSlot();
      return;
    }
    if (!this.content?.url) {
      console.info('no content');
      return;
    }
    if (this.videoElement) {
      this.videoElement.play().catch((error) => {
        console.info('Play failed:', error);
      });
      void this.castController?.play?.();
      this.updatePosition();
    }
  }

  private pause(): void {
    if (this.isPlaylistContent()) {
      this.playlistController.pause();
      void this.castController?.pause?.();
      return;
    }
    if (this.videoElement) {
      this.videoElement.pause();
      void this.castController?.pause?.();
      this.updatePosition();
    }
  }

  private async playPlaylistSlot(): Promise<void> {
    await this.playlistController.play();
    if (!this.playlistPlaybackRequested) {
      return;
    }
    void this.castController?.play?.();
  }

  private async preparePlaylistCastMedia(): Promise<void> {
    this.setupCastController();
    if (this.castActive) {
      await this.castController?.loadMedia?.();
    }
  }

  private stop(): void {
    this.clearSidecarCaptionState();
    if (this.isPlaylistContent()) {
      this.playlistController.stop();
      this.position = 0;
      void this.castController?.stop?.();
      return;
    }
    this.resetVideoPlaylistMangers()
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.currentTime = 0;
      void this.castController?.stop?.();
      //This is a special case for stop. We need to set the state coz videoElement has no 'stopped' event.
      this.setPlayerState(VideoState.Stopped);
      this.updatePosition();
    }
  }

  async showCastPicker(): Promise<void> {
    this.setupCastController();
    await this.castController?.showPicker();
    this.syncCastState();
  }

  getCastController(): IWebVideoCastController {
    this.setupCastController();
    return this.castController!;
  }

  getCastMediaState(): IWebVideoCastMediaState {
    const activeContent = this.activePlaylistSlot?.content ?? this.content;
    const url = normalizePkgUri(activeContent?.url);
    return {
      url: typeof url === 'string' ? url : undefined,
      contentType: this.getCastContentType(url),
      title: String((activeContent as any)?.title || (activeContent as any)?.Title || ''),
      currentTime: this.activePlaylistSlot?.video?.currentTime || this.videoElement?.currentTime || this.position || 0,
      paused: this.activePlaylistSlot?.video?.paused ?? this.videoElement?.paused ?? this.state !== VideoState.Playing,
    };
  }

  get videoStyle(): CSSStyleDeclaration {
    if (!this.videoElement?.style) {
      throw new Error('div is not defined');
    }
    return this.videoElement.style;
  }

  override get control(): VideoControl {
    return this._control;
  }

  private addEventListeners(): void {
    if (this.videoElement) {
      this.videoElement.addEventListener(
        'error',
        this.handleVideoError.bind(this)
      );
      this.videoElement.addEventListener(
        'playing',
        this.handleVideoPlaying.bind(this)
      );
      this.videoElement.addEventListener(
        'pause',
        this.handleVideoPaused.bind(this)
      );
      this.videoElement.addEventListener(
        'ended',
        this.handleVideoEnded.bind(this)
      );
      this.videoElement.addEventListener(
        'waiting',
        this.handleVideoBuffering.bind(this)
      );
      this.videoElement.addEventListener(
        'canplay',
        this.handleBufferingComplete.bind(this)
      );
      this.videoElement.addEventListener(
        'loadedmetadata',
        this.handleLoadedmetadata.bind(this)
      );
      this.videoElement.addEventListener(
        'timeupdate',
        this.updatePosition.bind(this)
      );
      this.videoElement.addEventListener(
        'progress',
        () => {
          this.applyPendingPlayStart();
          this.updateBufferedStatus(this.state === VideoState.Buffering);
        }
      );
      this.videoElement.addEventListener(
        'durationchange',
        () => {
          this.applyPendingPlayStart();
          this.updateBufferedStatus(this.state === VideoState.Buffering);
        }
      );
      this.videoElement.addEventListener(
        'loadeddata',
        () => {
          this.applyPendingPlayStart();
          this.updateBufferedStatus(false);
        }
      );
    }
  }

  private setupCastController(): void {
    const videoElement = this.getCastVideoElement();
    if (!videoElement) return;
    if (this.castController && this.castVideoElement === videoElement) return;
    if (this.castController?.kind === 'chromecast') return;
    if (this.castController) this.destroyCastController();
    this.castVideoElement = videoElement;
    this.castController = createWebVideoCastController(videoElement, this);
    this.castKind = this.castController.kind;
    this.castAvailable = this.castController.isAvailable();
    this.castActive = false;
    const availabilityDisposer = this.castController.onAvailabilityChanged?.((available) => {
      this.castAvailable = available;
      this.castKind = this.castController?.kind ?? 'none';
    });
    const routeDisposer = this.castController.onRouteChanged?.((active) => {
      this.castActive = active;
      this.castKind = this.castController?.kind ?? 'none';
    });
    if (availabilityDisposer) this.castDisposers.push(availabilityDisposer);
    if (routeDisposer) this.castDisposers.push(routeDisposer);
  }

  private destroyCastController(): void {
    this.castDisposers.forEach((dispose) => dispose());
    this.castDisposers = [];
    this.castController?.destroy?.();
    this.castController = undefined;
    this.castVideoElement = undefined;
    this.castKind = 'none';
    this.castAvailable = false;
    this.castActive = false;
  }

  private getCastVideoElement(): HTMLVideoElement | undefined {
    return this.activePlaylistSlot?.video ?? this.videoElement;
  }

  private syncCastState(): void {
    if (!this.castController) return;
    this.castKind = this.castController.kind;
    this.castAvailable = this.castController.isAvailable();
  }

  private getCastContentType(url: string | undefined): string {
    const value = String(url || '').toLowerCase();
    if (value.includes('.m3u8')) return 'application/x-mpegURL';
    if (value.includes('.mpd')) return 'application/dash+xml';
    if (value.includes('.mp4')) return 'video/mp4';
    return 'video/mp4';
  }

  private preparePlayStart(playStart: number | undefined, isAdaptive: boolean): void {
    this.pendingPlayStart = undefined;
    this.pendingAdaptivePlayStart = false;
    this.playStartInfo = {};
    if (!this.isUsablePlayStart(playStart)) {
      return;
    }
    if (isAdaptive && (this.isLiveEdgePlayStart(playStart) || playStart < 0)) {
      this.pendingPlayStart = playStart;
      this.pendingAdaptivePlayStart = true;
      return;
    }
    this.pendingPlayStart = playStart;
  }

  private applyPendingPlayStart(): void {
    const slot = this.activePlaylistSlot;
    const mediaElement = slot?.video ?? this.videoElement;
    if ((!slot && !mediaElement) || this.pendingPlayStart === undefined) {
      return;
    }
    const resolved = this.resolvePlayStart(this.pendingPlayStart);
    if (!resolved.canApply) {
      return;
    }
    const requestedPlayStart = this.pendingPlayStart;
    this.pendingPlayStart = undefined;
    this.pendingAdaptivePlayStart = false;
    if (slot) slot.seek(resolved.position);
    else if (mediaElement) mediaElement.currentTime = resolved.position;
    this.position = resolved.position;
    this.playStartInfo = {
      requestedPlayStart,
      resolvedPlayStart: resolved.position,
      reason: resolved.reason,
      seekableStart: resolved.seekableStart,
      seekableEnd: resolved.seekableEnd,
    };
  }

  private resolvePlayStart(playStart: number): {
    canApply: boolean;
    position: number;
    reason: string;
    seekableStart?: number;
    seekableEnd?: number;
  } {
    const seekable = this.getSeekableBounds();
    if (this.pendingAdaptivePlayStart && !this.isLive) {
      return { canApply: false, position: 0, reason: 'pending-live-status' };
    }
    if (this.isLive && this.isLiveEdgePlayStart(playStart)) {
      if (!seekable && this.pendingAdaptivePlayStart && (this.getActiveMediaElement() || !this.hasFiniteDuration())) {
        return { canApply: false, position: 0, reason: 'live-edge' };
      }
      const end = seekable?.end ?? this.getActiveDuration();
      const start = seekable?.start ?? 0;
      const position = this.clamp(end - LIVE_EDGE_LATENCY_SECONDS, start, end);
      return {
        canApply: true,
        position,
        reason: 'live-edge',
        seekableStart: start,
        seekableEnd: end,
      };
    }
    if (this.isLive && playStart < 0) {
      if (!seekable && this.pendingAdaptivePlayStart && (this.getActiveMediaElement() || !this.hasFiniteDuration())) {
        return { canApply: false, position: 0, reason: 'live-offset' };
      }
      const end = seekable?.end ?? this.getActiveDuration();
      const start = seekable?.start ?? 0;
      const position = this.clamp(end + playStart, start, end);
      return {
        canApply: true,
        position,
        reason: 'live-offset',
        seekableStart: start,
        seekableEnd: end,
      };
    }
    return {
      canApply: true,
      position: playStart,
      reason: 'literal',
      seekableStart: seekable?.start,
      seekableEnd: seekable?.end,
    };
  }

  private getSeekableBounds(): { start: number; end: number } | undefined {
    const seekable = this.getActiveMediaElement()?.seekable;
    if (!seekable || seekable.length <= 0) {
      return undefined;
    }
    try {
      const last = seekable.length - 1;
      return {
        start: seekable.start(0),
        end: seekable.end(last),
      };
    } catch {
      return undefined;
    }
  }

  private hasFiniteDuration(): boolean {
    const duration = this.getActiveDuration();
    return Number.isFinite(duration) && duration > 0;
  }

  private getActiveMediaElement(): HTMLVideoElement | undefined {
    return this.activePlaylistSlot?.video ?? this.videoElement;
  }

  private getActiveDuration(): number {
    const duration = this.activePlaylistSlot?.getSnapshot().duration ?? this.videoElement?.duration;
    return typeof duration === 'number' && Number.isFinite(duration) ? duration : 0;
  }

  private isAdaptiveContent(uri: string | undefined): boolean {
    return typeof uri === 'string' && /\.(?:m3u8|mpd)(?:$|[?#])/i.test(uri);
  }

  private isUsablePlayStart(playStart: number | undefined): playStart is number {
    return typeof playStart === 'number' && Number.isFinite(playStart) && playStart !== 0;
  }

  private isLiveEdgePlayStart(playStart: number): boolean {
    return playStart >= LIVE_EDGE_PLAYSTART_SENTINEL;
  }

  private resolveIsLiveFromHlsStatus(isManifestLive: boolean, playlistType: string): boolean {
    if (this.content?.live === true) {
      return true;
    }
    return isManifestLive || playlistType.toUpperCase() === 'EVENT';
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  protected isPlaylistContent(): boolean {
    return this.getPlaylistItems().length > 0;
  }

  protected getPlaylistItems(): ISGNContentNode[] {
    const content = this.content as any;
    if (!content) return [];
    if (typeof content.getChildren === 'function') {
      const children = (content.getChildren(-1, 0) || [])
        .filter((child: ISGNContentNode | undefined) => !!child?.url);
      return children.length > 0 ? children : content.url ? [content as ISGNContentNode] : [];
    }
    if (Array.isArray(content.children)) {
      const children = content.children
        .filter((child: ISGNContentNode | undefined) => !!child?.url);
      return children.length > 0 ? children : content.url ? [content as ISGNContentNode] : [];
    }
    return content.url ? [content as ISGNContentNode] : [];
  }

  protected getPlaylistSlotCount(): number {
    return DEFAULT_WEB_PLAYLIST_SLOT_COUNT;
  }

  protected createVideoSlot(callbacks: PlaylistVideoSlotCallbacks<ActiveVideoSlot>): ActiveVideoSlot {
    return new PlatformVideoSlot(this.div!, callbacks) as ActiveVideoSlot;
  }

  private getPlaylistSignature(): string {
    return createPlaylistVideoItemsSignature(this.getPlaylistItems());
  }

  private async configurePlaylistSlots(): Promise<void> {
    if (!this.div) {
      this.mount();
    }
    if (!this.div) return;
    await this.playlistController.configure();
    // Slots are created during configure(), after the render pass's first
    // styling update. Apply their initial presentation immediately so native
    // TV surfaces do not wait for a later SG render before becoming visible.
    this.setStyling();
    this.updateSidecarCaption();
    if (this.playlistPlaybackRequested || this.pendingPlaylistPlay || this.control === VideoControl.Play) {
      void this.castController?.play?.();
    }
  }

  private detachSingleVideoElementForPlaylist(): void {
    if (!this.videoElement) return;
    try { this.detachTrackObservers(); } catch { /* ignore */ }
    try { this.videoElement.pause(); } catch { /* ignore */ }
    try { this.videoElement.removeAttribute('src'); } catch { /* ignore */ }
    try { this.videoElement.load(); } catch { /* ignore */ }
    try { this.videoElement.parentElement?.removeChild(this.videoElement); } catch { /* ignore */ }
    this.videoElement = undefined;
  }

  private ensurePlaylistSlotCount(count: number): void {
    this.playlistController.ensureSlotCount(count);
  }

  private assignPlaylistSlots(items: ISGNContentNode[], generation = this.playlistSlotGeneration): Promise<boolean> {
    return this.playlistController.assignSlots(items, generation);
  }

  private async assignPlaylistSlotsNow(items: ISGNContentNode[], generation = this.playlistSlotGeneration): Promise<boolean> {
    return this.playlistController.assignSlotsNow(items, generation);
  }

  private getWarmPlaylistIndexes(activeIndex: number, itemCount: number, slotCount: number): number[] {
    return this.playlistController.getWarmIndexes(activeIndex, itemCount, slotCount);
  }

  private getPlaylistSlotLoadOptions() {
    return {
      drmHttpAgent: this.drmHttpAgent,
      mute: this.mute,
      loop: false,
      globalCaptionMode: this.globalCaptionMode,
      suppressCaptions: this.suppressCaptions,
      subtitleTrack: this.subtitleTrack,
      audioTrack: this.audioTrack,
      playbackSpeed: this.playbackSpeed,
    };
  }

  private applyPlaylistOptionsToAllSlots(): void {
    this.playlistController.applyOptions();
  }

  private skipPlaylistContent(): void {
    this.playlistController.skip();
  }

  private promotePlaylistIndex(target: number): void {
    this.playlistController.promote(target);
  }

  private handlePlaylistSlotSnapshot(slot: ActiveVideoSlot, snapshot: PlaylistVideoSlotSnapshot): void {
    this.playlistController.handleSlotSnapshot(slot, snapshot);
  }

  private applyPlaylistSnapshot(snapshot: PlaylistVideoSlotSnapshot): void {
    this.state = snapshot.state;
    this.position = snapshot.position;
    this.duration = snapshot.duration;
    this.bufferingStatus = snapshot.bufferingStatus;
    this.decoderStats = snapshot.decoderStats;
    this.thumbnailTiles = snapshot.thumbnailTiles;
    this.streamingSegment = snapshot.streamingSegment;
    this.downloadedSegment = snapshot.downloadedSegment;
    const liveStatus = snapshot.streamingSegment as { isLive?: unknown; playlistType?: unknown };
    if (typeof liveStatus.isLive === 'boolean') {
      this.isLive = this.resolveIsLiveFromHlsStatus(liveStatus.isLive, String(liveStatus.playlistType ?? ''));
    }
    const sidecarTracks = this.getActiveContent()?.subtitleTracks ?? [];
    this.availableSubtitleTracks = mergeSubtitleTracks(snapshot.availableSubtitleTracks, sidecarTracks);
    const selectedSidecar = sidecarTracks.find((track) => track.TrackName === this.subtitleTrack);
    this.currentSubtitleTrack = selectedSidecar?.TrackName ?? snapshot.currentSubtitleTrack;
    this.availableAudioTracks = snapshot.availableAudioTracks;
    this.currentAudioTrack = snapshot.currentAudioTrack;
    this.errorCode = snapshot.errorCode;
    this.errorMsg = snapshot.errorMsg;
    this.errorStr = snapshot.errorStr;
    this.errorInfo = snapshot.errorInfo;
    this.applyPendingPlayStart();
    if (snapshot.state === VideoState.Error || snapshot.state === VideoState.Stopped) {
      this.clearSidecarCaptionState();
    } else {
      this.updateSidecarCaption();
    }
  }

  private handlePlaylistSlotError(slot: ActiveVideoSlot, error: PlaylistVideoSlotError): void {
    this.playlistController.handleSlotError(slot, error);
  }

  private applyPlaylistError(slot: ActiveVideoSlot, error: PlaylistVideoSlotError, ignored: number): void {
    this.errorCode = error.code;
    this.errorMsg = error.message;
    this.errorInfo = {
      clipId: slot.contentIndex,
      ignored,
      source: 'web',
      category: 'playback',
      errcode: error.code,
      dbgmsg: error.message,
      ...(error.errorInfo || {}),
    };
    this.errorStr = error.errorStr ?? `Category:playback:Code:${error.code}:Ignored:${ignored}:Source:web:Clip:${slot.contentIndex}:Message:${error.message}`;
  }

  private clampPlaylistIndex(index: number, itemCount: number): number {
    return this.playlistController.clampIndex(index, itemCount);
  }

  private async destroyPlaylistSlots(): Promise<void> {
    await this.playlistController.destroySlots();
  }

  // ---------------- Tracks (Audio/Subtitles) ----------------

  private attachTrackObservers(): void {
    if (this.trackObserversAttached || !this.videoElement) return;
    this.trackObserversAttached = true;

    // Text tracks (subtitles / captions)
    try {
      const tt: any = this.videoElement.textTracks as any;
      if (tt?.addEventListener) {
        tt.addEventListener('change', this.onTextTracksChanged);
        tt.addEventListener('addtrack', this.onTextTracksChanged);
        tt.addEventListener('removetrack', this.onTextTracksChanged);
      }
    } catch { /* ignore */ }

    // Audio tracks (non-standard, Safari / some engines)
    try {
      const at: any = (this.videoElement as any).audioTracks;
      if (at?.addEventListener) {
        at.addEventListener('change', this.onAudioTracksChanged);
        at.addEventListener('addtrack', this.onAudioTracksChanged);
        at.addEventListener('removetrack', this.onAudioTracksChanged);
      }
    } catch { /* ignore */ }
  }

  private detachTrackObservers(): void {
    clearTimeout(this.subtitleTrackRefreshTimer);
    this.subtitleTrackRefreshTimer = 0;
    clearTimeout(this.audioTrackRefreshTimer);
    this.audioTrackRefreshTimer = 0;

    if (!this.trackObserversAttached || !this.videoElement) return;
    this.trackObserversAttached = false;

    try {
      const tt: any = this.videoElement.textTracks as any;
      if (tt?.removeEventListener) {
        tt.removeEventListener('change', this.onTextTracksChanged);
        tt.removeEventListener('addtrack', this.onTextTracksChanged);
        tt.removeEventListener('removetrack', this.onTextTracksChanged);
      }
    } catch { /* ignore */ }

    try {
      const at: any = (this.videoElement as any).audioTracks;
      if (at?.removeEventListener) {
        at.removeEventListener('change', this.onAudioTracksChanged);
        at.removeEventListener('addtrack', this.onAudioTracksChanged);
        at.removeEventListener('removetrack', this.onAudioTracksChanged);
      }
    } catch { /* ignore */ }
  }

  private onTextTracksChanged = () => {
    this.scheduleSubtitleTrackRefresh(0);
  };

  private onAudioTracksChanged = () => {
    this.scheduleAudioTrackRefresh(0);
  };

  private scheduleSubtitleTrackRefresh(delayMs: number): void {
    clearTimeout(this.subtitleTrackRefreshTimer);
    this.subtitleTrackRefreshTimer = window.setTimeout(() => {
      if (!this.reconfigureInProgress) {
        this.refreshSubtitleTracks();
      }
    }, Math.max(0, delayMs));
  }

  private scheduleAudioTrackRefresh(delayMs: number): void {
    clearTimeout(this.audioTrackRefreshTimer);
    this.audioTrackRefreshTimer = window.setTimeout(() => {
      if (!this.reconfigureInProgress) {
        this.refreshAudioTracks();
      }
    }, Math.max(0, delayMs));
  }

  private scheduleTrackRefresh(delayMs: number): void {
    // Convenience method to schedule both subtitle and audio track refreshes
    this.scheduleSubtitleTrackRefresh(delayMs);
    this.scheduleAudioTrackRefresh(delayMs);
  }

  private refreshSubtitleTracks(): void {
    const subs = this.getSubtitleTracksSnapshot();
    const subsHash = hashTracksArray(subs.available);

    let tracksListJustUpdated = false;

    // Only update if tracks actually changed (prevents unnecessary observer notifications)
    // Also skip empty arrays if we already have tracks (prevents clearing during manager reset transitions)
    if (subsHash !== this.lastSubtitleTracksHash) {
      // Don't update to empty array if we had tracks before (during manager reset/transition)
      // CRITICAL: Don't update to HTML tracks if we have existing HLS/DASH tracks OR if we've ever had HLS/DASH tracks
      const isHtmlTracks = subs.available.length > 0 &&
        !subs.available[0]?.TrackName?.startsWith('webvtt/') &&
        !subs.available[0]?.TrackName?.startsWith('dash/');
      const hasHlsDashTracks = this.availableSubtitleTracks.length > 0 &&
        (this.availableSubtitleTracks[0]?.TrackName?.startsWith('webvtt/') ||
          this.availableSubtitleTracks[0]?.TrackName?.startsWith('dash/'));
      // Never store HTML tracks if we've ever had HLS/DASH tracks (even if current tracks are HTML or empty)
      const shouldUpdate = (subs.available.length > 0 || this.availableSubtitleTracks.length === 0) &&
        !(isHtmlTracks && hasHlsDashTracks); // Don't replace HLS/DASH with HTML
      if (shouldUpdate) {
        // Double-check: only assign if content actually differs (prevents duplicate observer calls)
        // This handles edge cases where hash might match but arrays are different references
        if (!tracksArraysEqual(this.availableSubtitleTracks, subs.available)) {
          // Update hash BEFORE assignment to prevent race conditions from multiple refresh calls
          this.lastSubtitleTracksHash = subsHash;
          this.availableSubtitleTracks = subs.available;
          tracksListJustUpdated = true;
        } else {
          // Content is the same, just update hash to prevent future unnecessary checks
          this.lastSubtitleTracksHash = subsHash;
        }
      }
    }

    // Always update current track (it can change without tracks array changing)
    if (this.currentSubtitleTrack !== subs.current) {
      this.currentSubtitleTrack = subs.current;
    }

    // If app requested a specific subtitleTrack, try to apply it.
    // If subtitleTrack is empty, do NOT override the player’s automatic selection.
    if (this.subtitleTrack && this.subtitleTrack !== subs.current) {
      this.applySubtitleTrackSelection();
    }

    // When a new stream's track list first appears, re-apply global caption mode so subtitles stay off if caption mode is Off.
    // Only when the list changed (new stream), not on every refresh, so track selection (Next Subtitle / Next Audio) is unchanged.
    if (tracksListJustUpdated) {
      this.applyCaptionVisibilityToVideoElement();
    }
  }

  private refreshAudioTracks(): void {
    const aud = this.getAudioTracksSnapshot();
    const audHash = hashTracksArray(aud.available);

    // Only update if tracks actually changed (prevents unnecessary observer notifications)
    // Also skip empty arrays if we already have tracks (prevents clearing during manager reset transitions)
    if (audHash !== this.lastAudioTracksHash) {
      // Don't update to empty array if we had tracks before (during manager reset/transition)
      // This prevents switching to HTML fallback when HLS/DASH managers are temporarily destroyed
      if (aud.available.length > 0 || this.availableAudioTracks.length === 0) {
        // Double-check: only assign if content actually differs (prevents duplicate observer calls)
        // This handles edge cases where hash might match but arrays are different references
        if (!tracksArraysEqual(this.availableAudioTracks, aud.available)) {
          // Update hash BEFORE assignment to prevent race conditions from multiple refresh calls
          console.info('BEFORE updating audio tracks, audHash:', audHash);
          this.lastAudioTracksHash = audHash;
          this.availableAudioTracks = aud.available;
        } else {
          // Content is the same, just update hash to prevent future unnecessary checks
          this.lastAudioTracksHash = audHash;
        }
      }
    }

    // Always update current track (it can change without tracks array changing)
    if (this.currentAudioTrack !== aud.current) {
      this.currentAudioTrack = aud.current;
    }

    // If audioTrack is empty, keep the player’s automatic selection.
    if (this.audioTrack && this.audioTrack !== aud.current) {
      this.applyAudioTrackSelection();
    }
  }

  private applySubtitleTrackSelection(): void {
    const target = this.subtitleTrack || '';
    const show = this.shouldShowCaptions();

    // Prefer the underlying playback pipeline (HLS/DASH) when present
    if (this.hlsMgr && typeof (this.hlsMgr as any).selectSubtitleTrack === 'function') {
      try {
        const success = (this.hlsMgr as any).selectSubtitleTrack(target, show);
        if (success && typeof (this.hlsMgr as any).getCurrentSubtitleTrack === 'function') {
          // Immediately update currentSubtitleTrack after successful selection
          // This ensures the UI reflects the change without waiting for async refresh
          const current = (this.hlsMgr as any).getCurrentSubtitleTrack();
          if (current !== undefined && current !== null) {
            this.currentSubtitleTrack = String(current);
          }
        }
        // Schedule refresh to ensure everything is in sync (events may not fire immediately)
        this.scheduleSubtitleTrackRefresh(100);
      } catch { /* ignore */ }
      return;
    }
    if (this.dashMgr && typeof (this.dashMgr as any).selectSubtitleTrack === 'function') {
      try {
        const success = (this.dashMgr as any).selectSubtitleTrack(target, show);
        if (success && typeof (this.dashMgr as any).getCurrentSubtitleTrack === 'function') {
          // Immediately update currentSubtitleTrack after successful selection
          // This ensures the UI reflects the change without waiting for async refresh
          const current = (this.dashMgr as any).getCurrentSubtitleTrack();
          if (current !== undefined && current !== null) {
            this.currentSubtitleTrack = String(current);
          }
        }
        // Schedule refresh to ensure everything is in sync (events may not fire immediately)
        this.scheduleSubtitleTrackRefresh(100);
      } catch { /* ignore */ }
      return;
    }

    // Fallback: HTML TextTracks
    if (!this.videoElement) return;
    const list = this.videoElement.textTracks;
    if (!list) return;

    if (!target) {
      for (let i = 0; i < list.length; i++) {
        const tt = (list as any)[i] as TextTrack | undefined;
        if (tt) tt.mode = 'disabled';
      }
      this.currentSubtitleTrack = '';
      return;
    }

    const match = this.findTextTrackByIdOrLang(target);
    for (let i = 0; i < list.length; i++) {
      const tt = (list as any)[i] as TextTrack | undefined;
      if (!tt) continue;
      if (match && tt === match.track) {
        tt.mode = show ? 'showing' : 'hidden';
        this.currentSubtitleTrack = match.id;
      } else {
        tt.mode = 'disabled';
      }
    }
  }

  private applyAudioTrackSelection(): void {
    const target = this.audioTrack || '';

    // Prefer the underlying playback pipeline (HLS/DASH) when present
    if (this.hlsMgr && typeof (this.hlsMgr as any).selectAudioTrack === 'function') {
      try {
        const success = (this.hlsMgr as any).selectAudioTrack(target);
        if (success && typeof (this.hlsMgr as any).getCurrentAudioTrack === 'function') {
          // Immediately update currentAudioTrack after successful selection
          // This ensures the UI reflects the change without waiting for async refresh
          const current = (this.hlsMgr as any).getCurrentAudioTrack();
          if (current !== undefined && current !== null) {
            this.currentAudioTrack = String(current);
          }
        }
        // Schedule refresh to ensure everything is in sync (events may not fire immediately)
        this.scheduleAudioTrackRefresh(100);
      } catch { /* ignore */ }
      return;
    }
    if (this.dashMgr && typeof (this.dashMgr as any).selectAudioTrack === 'function') {
      try {
        const success = (this.dashMgr as any).selectAudioTrack(target);
        if (success && typeof (this.dashMgr as any).getCurrentAudioTrack === 'function') {
          // Immediately update currentAudioTrack after successful selection
          // This ensures the UI reflects the change without waiting for async refresh
          const current = (this.dashMgr as any).getCurrentAudioTrack();
          if (current !== undefined && current !== null) {
            this.currentAudioTrack = String(current);
          }
        }
        // Schedule refresh to ensure everything is in sync (events may not fire immediately)
        this.scheduleAudioTrackRefresh(100);
      } catch { /* ignore */ }
      return;
    }

    // Fallback: HTMLAudioTrackList (not widely supported)
    if (!this.videoElement) return;
    const at: any = (this.videoElement as any).audioTracks;
    if (!at || typeof at.length !== 'number') return;

    if (!target) return; // keep default selection

    const idx = parseInt(target, 10);
    if (!Number.isNaN(idx) && idx >= 0 && idx < at.length) {
      for (let i = 0; i < at.length; i++) {
        const t = at[i];
        if (t) t.enabled = i === idx;
      }
      this.currentAudioTrack = String(idx);
      return;
    }

    // Best-effort match by language
    const want = target.toLowerCase();
    for (let i = 0; i < at.length; i++) {
      const t = at[i];
      const lang = String(t?.language || '').toLowerCase();
      if (lang && lang === want) {
        for (let j = 0; j < at.length; j++) {
          const t2 = at[j];
          if (t2) t2.enabled = j === i;
        }
        this.currentAudioTrack = String(i);
        return;
      }
    }
  }

  /**
   * Applies caption visibility directly to the HTML video element's text tracks.
   * Does not change which subtitle track is selected. When turning off we remember
   * which track was showing; when turning on we set that same track back to showing.
   * For HLS, also syncs HLS.js subtitleDisplay so the first toggle takes effect (HLS renders via its own flag).
   */
  private applyCaptionVisibilityToVideoElement(): void {
    const show = this.shouldShowCaptions();
    if (this.hlsMgr && typeof (this.hlsMgr as any).setSubtitleDisplay === 'function') {
      (this.hlsMgr as any).setSubtitleDisplay(show);
    }
    if (this.dashMgr && typeof (this.dashMgr as any).setSubtitleDisplay === 'function') {
      (this.dashMgr as any).setSubtitleDisplay(show);
      // For DASH: when turning captions on, re-select by the current subtitleTrack so
      // we show the track the user chose, not just the stored index
      if (show && this.subtitleTrack) {
        (this.dashMgr as any).selectSubtitleTrack(this.subtitleTrack, true);
      }
    }
    const v = this.videoElement;
    if (!v?.textTracks) return;
    const list = v.textTracks;

    if (!show) {
      // Turning off: remember which track is currently showing, then hide all
      for (let i = 0; i < list.length; i++) {
        const tt = list[i] as TextTrack | undefined;
        if (tt?.mode === 'showing') this.lastShowingTextTrackIndex = i;
        if (tt) tt.mode = 'hidden';
      }
      return;
    }

    // Turning on: remember which track is currently showing (if any), hide all, then show that track
    if (this.lastShowingTextTrackIndex < 0) {
      for (let i = 0; i < list.length; i++) {
        if ((list[i] as TextTrack | undefined)?.mode === 'showing') {
          this.lastShowingTextTrackIndex = i;
          break;
        }
      }
    }
    for (let i = 0; i < list.length; i++) {
      const tt = list[i] as TextTrack | undefined;
      if (tt) tt.mode = 'hidden';
    }
    if (this.lastShowingTextTrackIndex >= 0 && this.lastShowingTextTrackIndex < list.length) {
      const tt = list[this.lastShowingTextTrackIndex] as TextTrack | undefined;
      if (tt) tt.mode = 'showing';
    }
  }

  private updateCaptionVisibilityIfNeeded(): void {
    const key = `${this.globalCaptionMode}|${this.suppressCaptions}|${this.mute}`;
    if (key === this.lastCaptionVisibilityKey) return;
    this.lastCaptionVisibilityKey = key;
    // Re-apply caption display mode without changing selection
    if (this.subtitleTrack) this.applySubtitleTrackSelection();
  }

  private shouldShowCaptions(): boolean {
    if (this.suppressCaptions) return false;
    if (this.globalCaptionMode === VideoCaptionMode.On) return true;
    if (this.globalCaptionMode === VideoCaptionMode.WhenMuted) return !!this.mute;
    // InstantReplay is not modeled on web; treat as off
    return false;
  }

  private getSubtitleTracksSnapshot(): { available: IVideoSubtitleTrackInfo[]; current: string } {
    // Prefer HLS/DASH sources - if manager exists, always use it (even if tracks aren't ready yet)
    // This prevents switching between HLS and HTML fallback during initialization
    if (this.hlsMgr && typeof (this.hlsMgr as any).getAvailableSubtitleTracks === 'function') {
      const available = ((this.hlsMgr as any).getAvailableSubtitleTracks?.() as IVideoSubtitleTrackInfo[]) || [];
      const current = String((this.hlsMgr as any).getCurrentSubtitleTrack?.() || '');
      this.lastTrackSource = 'hls';
      // Always return HLS manager results if manager exists (even if empty initially)
      return { available, current };
    }
    if (this.dashMgr && typeof (this.dashMgr as any).getAvailableSubtitleTracks === 'function') {
      const available = ((this.dashMgr as any).getAvailableSubtitleTracks?.() as IVideoSubtitleTrackInfo[]) || [];
      const current = String((this.dashMgr as any).getCurrentSubtitleTrack?.() || '');
      this.lastTrackSource = 'dash';
      // Always return DASH manager results if manager exists (even if empty initially)
      return { available, current };
    }

    // If we were using HLS/DASH before but managers are temporarily gone (during reset),
    // don't fall back to HTML - preserve last tracks until new managers are ready
    if (this.lastTrackSource === 'hls' || this.lastTrackSource === 'dash') {
      return { available: this.availableSubtitleTracks, current: this.currentSubtitleTrack };
    }

    this.lastTrackSource = 'html';

    // HTML TextTracks - only use as fallback if HLS/DASH managers don't exist
    const v = this.videoElement;
    if (!v?.textTracks) return { available: [], current: '' };
    const list = v.textTracks;

    const tracksEls = Array.from(v.querySelectorAll('track'));
    const out: IVideoSubtitleTrackInfo[] = [];
    let current = '';
    for (let i = 0; i < list.length; i++) {
      const tt = (list as any)[i] as TextTrack | undefined;
      if (!tt) continue;

      const el = tracksEls.find((x) => (x as any).track === tt) as HTMLTrackElement | undefined;
      const id = makeTrackId('sub', i, tt, el);
      const desc = String(el?.label || tt.label || tt.language || `Subtitle ${i + 1}`);
      const lang = toIso639_2(String(el?.srclang || tt.language || ''));

      out.push({
        Description: desc,
        Language: lang,
        TrackName: id,
        HasAccessibilityDescription: false,
        HasAccessibilityCaption: false,
        HasAccessibilitySign: false,
      });

      if (tt.mode === 'showing' || tt.mode === 'hidden') {
        current = id;
      }
    }
    return { available: out, current };
  }

  private getAudioTracksSnapshot(): { available: IVideoAudioTrackInfo[]; current: string } {
    // Prefer HLS/DASH sources - if manager exists, always use it (even if tracks aren't ready yet)
    // This prevents switching between HLS and HTML fallback during initialization
    if (this.hlsMgr && typeof (this.hlsMgr as any).getAvailableAudioTracks === 'function') {
      const available = ((this.hlsMgr as any).getAvailableAudioTracks?.() as IVideoAudioTrackInfo[]) || [];
      const current = String((this.hlsMgr as any).getCurrentAudioTrack?.() || '');
      this.lastTrackSource = 'hls';
      // Always return HLS manager results if manager exists (even if empty initially)
      return { available, current };
    }
    if (this.dashMgr && typeof (this.dashMgr as any).getAvailableAudioTracks === 'function') {
      const available = ((this.dashMgr as any).getAvailableAudioTracks?.() as IVideoAudioTrackInfo[]) || [];
      const current = String((this.dashMgr as any).getCurrentAudioTrack?.() || '');
      this.lastTrackSource = 'dash';
      // Always return DASH manager results if manager exists (even if empty initially)
      return { available, current };
    }

    // If we were using HLS/DASH before but managers are temporarily gone (during reset),
    // don't fall back to HTML - preserve last tracks until new managers are ready
    if (this.lastTrackSource === 'hls' || this.lastTrackSource === 'dash') {
      return { available: this.availableAudioTracks, current: this.currentAudioTrack };
    }

    this.lastTrackSource = 'html';

    // Best-effort via HTMLAudioTrackList
    const v = this.videoElement as any;
    const at = v?.audioTracks;
    if (!at || typeof at.length !== 'number') return { available: [], current: '' };

    const out: IVideoAudioTrackInfo[] = [];
    let current = '';
    for (let i = 0; i < at.length; i++) {
      const t = at[i] || {};
      // Preserve full language code (don't convert to ISO-639-2)
      const lang = String(t.language || '').trim();
      const name = String(t.label || t.id || lang || `Audio ${i + 1}`);
      // Build a simple track identifier
      const trackId = `html/a~AAC~${lang}~main~~~${name}`;
      out.push({
        Language: lang,
        Name: name,
        Track: trackId,
        Format: '', // HTML audio tracks don't expose format
        HasAccessibilityDescription: false,
        HasAccessibilityEAI: false,
      });
      if (t.enabled) current = trackId;
    }
    return { available: out, current };
  }

  private findTextTrackByIdOrLang(idOrLang: string): { id: string; track: TextTrack } | null {
    if (!this.videoElement?.textTracks) return null;
    const list = this.videoElement.textTracks;
    const want = String(idOrLang || '').trim();
    if (!want) return null;

    const tracksEls = Array.from(this.videoElement.querySelectorAll('track'));
    // 1) Exact id match (our generated TrackName)
    for (let i = 0; i < list.length; i++) {
      const tt = (list as any)[i] as TextTrack | undefined;
      if (!tt) continue;
      const el = tracksEls.find((x) => (x as any).track === tt) as HTMLTrackElement | undefined;
      const id = makeTrackId('sub', i, tt, el);
      if (id === want) return { id, track: tt };
    }

    // 2) Language match
    const wantLow = want.toLowerCase();
    for (let i = 0; i < list.length; i++) {
      const tt = (list as any)[i] as TextTrack | undefined;
      if (!tt) continue;
      const el = tracksEls.find((x) => (x as any).track === tt) as HTMLTrackElement | undefined;
      const lang = String(el?.srclang || tt.language || '').toLowerCase();
      if (lang && lang === wantLow) {
        const id = makeTrackId('sub', i, tt, el);
        return { id, track: tt };
      }
    }

    // 3) Fallback: numeric index
    const idx = parseInt(want, 10);
    if (!Number.isNaN(idx) && idx >= 0 && idx < list.length) {
      const tt = (list as any)[idx] as TextTrack | undefined;
      if (tt) {
        const el = tracksEls.find((x) => (x as any).track === tt) as HTMLTrackElement | undefined;
        const id = makeTrackId('sub', idx, tt, el);
        return { id, track: tt };
      }
    }

    return null;
  }

  private controlActions: { [key in VideoControl]: () => void } = {
    [VideoControl.Play]: () => this.play(),
    [VideoControl.Pause]: () => this.pause(),
    [VideoControl.Stop]: () => this.stop(),
    [VideoControl.Resume]: () => this.resume(), // Assuming resume is same as play
    [VideoControl.Replay]: () => {
      this.stop();
      this.play();
    },
    [VideoControl.Prebuffer]: () => {
      // Implement prebuffer logic if needed
    },
    [VideoControl.SkipContent]: () => {
      this.skipPlaylistContent();
    },
    [VideoControl.None]: () => {
      /* No operation */
    },
  };

  private handleControlChange(): void {
    const action = this.controlActions[this._control];
    if (action) {
      action();
    }
  }

  private setPlayerState(state: VideoState): void {
    this.state = state;
    if (state === VideoState.Error || state === VideoState.Stopped) this.clearSidecarCaptionState();
    this.toggleObservers(state === VideoState.Playing);
  }

  private toggleObservers(active: boolean) {
    console.info('toggling sg node position observers to ', active);
    if (active) {
      this.videoElement?.addEventListener('timeupdate', this.updatePosition.bind(this));
    } else {
      this.videoElement?.removeEventListener('timeupdate', this.updatePosition.bind(this));
    }
  }

  /**
   * Clears all content-derived state (tracks, thumbnails) so the UI and element
   * are reset when content is changed or cleared.
   */
  private resetContentState(): void {
    this._seek = undefined;
    this.thumbnailTiles = {};
    this.availableSubtitleTracks = [];
    this.availableAudioTracks = [];
    this.currentSubtitleTrack = '';
    this.currentAudioTrack = '';
    this.lastShowingTextTrackIndex = -1;
    this.lastSubtitleTracksHash = '';
    this.lastAudioTracksHash = '';
    this.lastTrackSource = 'none';
    this.streamingSegment = {};
    this.downloadedSegment = {};
    this.playStartInfo = {};
    this.isLive = false;
    this.pendingPlayStart = undefined;
    this.pendingAdaptivePlayStart = false;
    this.clearSidecarCaptionState();
  }

  private clearSidecarCaptionState(): void {
    this.sidecarCaptions?.clear();
    this.currentSidecarCaptionText = '';
  }

  private ensureSidecarCaptions(): void {
    if (!this.div || this.sidecarCaptions) return;
    this.sidecarCaptions = new WebVideoSidecarCaptions(this.div, (text) => {
      this.currentSidecarCaptionText = text;
    });
  }

  private getActiveContent(): ISGNContentNode | undefined {
    const items = this.getPlaylistItems();
    return items[this.contentIndex ?? 0] ?? this.content;
  }

  private updateSidecarCaption(): void {
    if (!this.sidecarCaptions) return;
    const sidecarTracks = this.getActiveContent()?.subtitleTracks ?? [];
    const selected = sidecarTracks.find((track) => track.TrackName === this.subtitleTrack);
    this.sidecarCaptions.selectTrack(selected);
    this.sidecarCaptions.update(
      this.position ?? 0,
      !!selected && this.shouldShowCaptions(),
      this.captionStyle as Record<string, unknown>,
    );
  }

  private resetVideoPlaylistMangers() {
    console.info('resetVideoPlaylistMangers');
    // Stop events first
    this.toggleObservers(false);
    try { this.hlsMgr?.destroy(); } catch { console.warn('Cannot destroy hls manager, not initialized') }
    try { this.dashMgr?.destroy(); } catch { console.warn('Cannot destroy dash manager, not initialized') }
    try { this.dash?.reset(); } catch { console.warn('Cannot reset dash') }
    this.dashMgr = undefined;
    this.hlsMgr = undefined;
  }

  private async safeResetPlaybackPipeline(): Promise<void> {
    // Helper to serialize teardown steps to avoid SourceBuffer races
    this.resetVideoPlaylistMangers();
    // Give the browser a tick to settle MSE teardown
    await new Promise((r) => setTimeout(r, 0));
  }
}

function toIso639_2(lang: string): string {
  const s = (lang || '').trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (/^[a-z]{3}([_-].+)?$/.test(low)) return s;
  const map: Record<string, string> = {
    en: 'eng',
    es: 'spa',
    fr: 'fra',
    de: 'deu',
    it: 'ita',
    pt: 'por',
    nl: 'nld',
    sv: 'swe',
    no: 'nor',
    da: 'dan',
    fi: 'fin',
    ru: 'rus',
    uk: 'ukr',
    pl: 'pol',
    cs: 'ces',
    tr: 'tur',
    ar: 'ara',
    he: 'heb',
    ja: 'jpn',
    ko: 'kor',
    zh: 'zho',
  };
  const base = low.split(/[-_]/)[0];
  if (map[base]) return map[base];
  return s;
}

/**
 * Creates a hash string from tracks array to detect changes.
 * Only updates observers when tracks actually change, not just reference.
 */
function hashTracksArray(tracks: any[]): string {
  if (!tracks || tracks.length === 0) {
    return '[]';
  }

  // Create a deterministic hash by extracting and normalizing key properties
  // This ensures consistent hashing even if object property order differs
  const normalized = tracks.map(t => {
    if (t.Track !== undefined) {
      // Audio track - normalize all key properties
      return `${String(t.Language || '')}|${String(t.Name || '')}|${String(t.Track || '')}|${String(t.Format || '')}`;
    } else if (t.TrackName !== undefined) {
      // Subtitle track - normalize all key properties
      return `${String(t.Language || '')}|${String(t.Description || '')}|${String(t.TrackName || '')}`;
    }
    return JSON.stringify(t);
  });
  return normalized.join('||');
}

/**
 * Compares two track arrays to see if they have the same content.
 * Returns true if arrays are deeply equal (same length and same track properties).
 */
function tracksArraysEqual(a: any[], b: any[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  if (a.length === 0) {
    return true;
  }

  for (let i = 0; i < a.length; i++) {
    const trackA = a[i];
    const trackB = b[i];

    if (trackA.Track !== undefined && trackB.Track !== undefined) {
      // Audio tracks
      if (trackA.Language !== trackB.Language ||
        trackA.Name !== trackB.Name ||
        trackA.Track !== trackB.Track ||
        (trackA.Format || '') !== (trackB.Format || '')) {
        return false;
      }
    } else if (trackA.TrackName !== undefined && trackB.TrackName !== undefined) {
      // Subtitle tracks
      if (trackA.Language !== trackB.Language ||
        trackA.Description !== trackB.Description ||
        trackA.TrackName !== trackB.TrackName) {
        return false;
      }
    } else {
      return false; // Different track types
    }
  }

  return true;
}

function makeTrackId(prefix: 'sub' | 'aud', idx: number, tt?: TextTrack, el?: HTMLTrackElement): string {
  const stable =
    (el && (el.id || el.getAttribute('data-track-id') || el.getAttribute('label') || el.getAttribute('src'))) ||
    (tt && (tt.label || tt.language)) ||
    '';
  // Keep identifiers short & deterministic
  if (stable) return `${prefix}:${idx}:${stable}`;
  return `${prefix}:${idx}`;
}

function mergeSubtitleTracks(
  nativeTracks: readonly IVideoSubtitleTrackInfo[],
  sidecarTracks: readonly IVideoSubtitleTrackInfo[],
): IVideoSubtitleTrackInfo[] {
  const merged: IVideoSubtitleTrackInfo[] = [];
  const seen = new Set<string>();
  for (const track of [...nativeTracks, ...sidecarTracks]) {
    if (!track?.TrackName || seen.has(track.TrackName)) continue;
    seen.add(track.TrackName);
    merged.push(track);
  }
  return merged;
}

export { WebSGVideo as PlatformSGVideo };
