// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { VideoPlayerViewStruct, VideoPlayer } from '@hs-generated/hosanna-ui/views/primitives/VideoPlayer-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { VideoPlayerState } from '@hs-generated/hosanna-ui/views/primitives/VideoPlayer-generated-struct';
export { VideoPlayerViewStruct, VideoPlayer };

import { layoutState, state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { IROSGNodeEvent, ISGNContentNode, ISGNVideo, IVideoAudioTrackInfo, IVideoCaptionRenderArea, IVideoSubtitleTrackInfo, VideoCaptionMode, VideoControl, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ThumbnailTiles, ThumbnailManager } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';
import { SharedVideoPlayerState } from '../lib/SharedVideoPlayerState';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IMemoryPressureResponder } from '@hs-src/hosanna-ui/hosanna-api';
import { INodePool } from '@hs-src/hosanna-ui/lib/NodePool';

const FAST_STREAM_DEBUG_ID = 'dbg_fs_hls_0518';

/** Keeps a detached native Video out of the pool until its external owner exits. */
class RetainedVideoRenderer {
  isComplete = false;
  private detached = false;
  private released = false;

  constructor(readonly renderer: ISGNVideo, private pool: INodePool) {}

  complete(): void {
    this.isComplete = true;
    this.releaseIfComplete();
  }

  detach(): void {
    this.detached = true;
    const parent = this.renderer.getParent();
    if (parent) parent.removeChild(this.renderer);
    this.releaseIfComplete();
  }

  private releaseIfComplete(): void {
    if (!this.detached || !this.isComplete || this.released) return;
    this.released = true;
    this.pool.release(this.renderer);
    // hs:exclude-from-platform roku
    this.renderer.unmount();
  }
}

/**
 * VideoPlayerView is a primitive view for displaying and controlling video playback.
 *
 * @remarks
 * - Supports playback controls, seeking, mute, captions, and state observation.
 * - Integrates with the native renderer for efficient video rendering and event handling.
 * - Handles thumbnail tiles and exposes video state changes.
 *
 * @example
 * ```typescript
 * VideoPlayer({
 *   id: 'videoPlayer',
 *   videoPlayerState: this.videoPlayerState,
 *   content: this.createVideoContentNode(),
 *   mute: true
 * })
 * ```
 */
@view('VideoPlayer')
export class VideoPlayerView<T extends VideoPlayerState = VideoPlayerState, R extends ISGNVideo = ISGNVideo> extends BaseView<T, R> {
  @state videoPlayerState!: SharedVideoPlayerState;

  /** Width of the video player view. */
  @layoutState width = 1920;
  /** Height of the video player view. */
  @layoutState height = 1080;
  /** Video playback control (play, pause, etc). */
  @state control?: VideoControl = VideoControl.None;
  /** Content node for the video. */
  @state content?: ISGNContentNode;
  /** Whether the video is muted. */
  @state mute = false;
  /** Seek position in seconds. */
  @state seek?: number;
  /** Global caption mode for the video. */
  @state globalCaptionMode?: VideoCaptionMode;
  /**
   * App-supplied caption bounds. Requires Roku OS 15.3+; browser storage only.
   * Set to undefined to restore native fullscreen defaults.
   */
  @state captionRenderArea?: IVideoCaptionRenderArea;
  /** Callback for global caption mode changes. */
  @state onGlobalCaptionMode?: (mode: VideoCaptionMode) => void;
  /** Callback for video state changes. */
  @state onStateChange?: (state: VideoState) => void;
  /** Callback for playlist content index changes. */
  @state onContentIndexChange?: (contentIndex: number) => void;
  /** Thumbnail tiles for the video player. */
  @state thumbnailTiles?: ThumbnailTiles;
  /** Callback for available subtitle tracks changes. */
  @state onAvailableSubtitleTracksChange?: (availableSubtitleTracks: IVideoSubtitleTrackInfo[]) => void;
  /** Callback for current subtitle track changes. */
  @state onCurrentSubtitleTrackChange?: (currentSubtitleTrack: string) => void;
  /** Callback for subtitle track changes. */
  @state onSubtitleTrackChange?: (subtitleTrack: string) => void;
  /** Callback for available audio tracks changes. */
  @state onAvailableAudioTracksChange?: (availableAudioTracks: IVideoAudioTrackInfo[]) => void;
  /** Callback for current audio track changes. */
  @state onCurrentAudioTrackChange?: (currentAudioTrack: string) => void;
  /** Callback for audio track changes. */
  @state onAudioTrackChange?: (audioTrack: string) => void;
  /** Playback speed multiplier; 1 is normal speed. Routed through videoPlayerState like control/seek. */
  @state playbackSpeed?: number;
  /** Callback for playback speed changes. */
  @state onPlaybackSpeedChange?: (playbackSpeed: number) => void;
  /** Callback for cast availability changes. */
  @state onCastAvailableChange?: (available: boolean) => void;
  /** Callback for active cast route changes. */
  @state onCastActiveChange?: (active: boolean) => void;
  /** Callback for cast kind changes. */
  @state onCastKindChange?: (kind: 'airplay' | 'chromecast' | 'none') => void;
  /** Thumbnail manager for video preview tiles. */
  @inject({ eager: true }) thumbnailManager!: ThumbnailManager;

  private seekTo: number | undefined = undefined;
  private lastRenderedContentUrl: string | undefined = undefined;
  private retainedRenderer?: RetainedVideoRenderer;
  private isRefreshingPlaybackMetadata = false;

  override setField<K extends keyof T>(field: K, value: T[K]): void {
    if (this.videoPlayerState?.isPlayerLocked && (
      field === 'content' || field === 'control' || field === 'seek' ||
      field === 'mute' || field === 'globalCaptionMode' || field === 'playbackSpeed'
    )) return;
    super.setField(field, value);
  }

  /**
   * Retains the current native Video until an external playback session settles.
   * View removal detaches presentation immediately, while the session keeps the
   * native node alive. The completion must represent Task exit, not merely a
   * stop request or an ownership-lock release.
   */
  retainRendererUntil<TResult>(completion: HsPromise<TResult>): void {
    if (!this.renderer) throw new Error('Cannot retain a Video renderer before it is mounted');
    if (this.retainedRenderer && !this.retainedRenderer.isComplete) {
      throw new Error('The Video renderer already has an active external owner');
    }
    const retained = new RetainedVideoRenderer(this.renderer, this.nodePool);
    this.retainedRenderer = retained;
    completion.then(retained.complete.bind(retained), retained.complete.bind(retained));
  }

  /** Refresh content metadata missed while a Task owned the native Video. */
  refreshPlaybackMetadata(): void {
    const renderer = this.renderer;
    const playerState = this.videoPlayerState;
    if (!renderer || !playerState || playerState.isPlayerLocked || this.isRefreshingPlaybackMetadata) return;
    const metadata = {
      availableSubtitleTracks: renderer.availableSubtitleTracks ?? [],
      currentSubtitleTrack: renderer.currentSubtitleTrack ?? '',
      subtitleTrack: renderer.subtitleTrack ?? '',
      availableAudioTracks: renderer.availableAudioTracks ?? [],
      currentAudioTrack: renderer.currentAudioTrack ?? '',
      audioTrack: renderer.audioTrack ?? '',
      globalCaptionMode: renderer.globalCaptionMode,
      playStartInfo: renderer.playStartInfo ?? {},
      thumbnailTiles: renderer.getField<ThumbnailTiles>('thumbnailTiles') ?? {},
    };
    this.isRefreshingPlaybackMetadata = true;
    try {
      playerState.availableSubtitleTracks = metadata.availableSubtitleTracks;
      playerState.currentSubtitleTrack = metadata.currentSubtitleTrack;
      playerState.subtitleTrack = metadata.subtitleTrack;
      playerState.availableAudioTracks = metadata.availableAudioTracks;
      playerState.currentAudioTrack = metadata.currentAudioTrack;
      playerState.audioTrack = metadata.audioTrack;
      playerState.playStartInfo = metadata.playStartInfo;
      playerState.thumbnailTiles = metadata.thumbnailTiles;
      // Commit the native caption snapshot without queuing a render/playback write.
      if (metadata.globalCaptionMode !== undefined) {
        this.state.globalCaptionMode = metadata.globalCaptionMode;
        delete this.pendingState.globalCaptionMode;
        delete this.dirtyFields.globalCaptionMode;
      }
    } catch (error) {
      this.isRefreshingPlaybackMetadata = false;
      throw error;
    }
    this.isRefreshingPlaybackMetadata = false;
    this.onAvailableSubtitleTracksChange?.(metadata.availableSubtitleTracks);
    this.onCurrentSubtitleTrackChange?.(metadata.currentSubtitleTrack);
    this.onSubtitleTrackChange?.(metadata.subtitleTrack);
    this.onAvailableAudioTracksChange?.(metadata.availableAudioTracks);
    this.onCurrentAudioTrackChange?.(metadata.currentAudioTrack);
    this.onAudioTrackChange?.(metadata.audioTrack);
    if (metadata.globalCaptionMode !== undefined) this.onGlobalCaptionMode?.(metadata.globalCaptionMode);
  }

  protected override releaseRenderer(): void {
    const renderer = this.renderer;
    const retained = this.retainedRenderer;
    this.retainedRenderer = undefined;
    if (renderer && retained && retained.renderer.isSameNode(renderer) && !retained.isComplete) {
      this.onReleaseRenderer(renderer);
      this.detachRenderer();
      retained.detach();
      return;
    }
    super.releaseRenderer();
  }

  override onWillReuse(): void {
    // A stale URL from a prior presentation makes didContentUrlChange false when the
    // same content is played again, skipping the None→control restart in render() —
    // the renderer (already at control 'play' via createRenderer) is never kicked and
    // playback never starts. Clear it so the first render after reuse always restarts.
    this.lastRenderedContentUrl = undefined;
    super.onWillReuse();
  }

  /** Whether this view can receive focus. */
  canReceiveFocus = true;
  /** Whether this is a composite view. */
  compositeView = false;
  /** Whether this view can receive native focus. */
  canReceiveNativeFocus = true;


  /**
   * Renders the view with the given state changes and synchronizes observable fields.
   * @param changes Partial state changes to apply.
   */
  override render(changes: Partial<T>): void {
    if (Object.keys(changes).includes('captionRenderArea')) {
      this.applyCaptionRenderArea(this.renderer, changes.captionRenderArea);
    }
    if (this.videoPlayerState.isPlayerLocked) {
      // Layout remains Hosanna-owned while the task owns playback.
      delete changes.content;
      delete changes.control;
      delete changes.seek;
      delete changes.mute;
      delete changes.globalCaptionMode;
      delete changes.playbackSpeed;
      // render() can receive this.state itself. Keep the declarative value while
      // preventing ordinary forwarding from bypassing native field detection.
      const forwardedChanges = { ...changes };
      delete forwardedChanges.captionRenderArea;
      super.render(forwardedChanges);
      return;
    }
    console.info('VideoPlayerView.render===========');

    console.info(`changes.seek = ${changes.seek} changes.control = ${changes.control}`);
    const didReceiveContent = Object.keys(changes).includes('content');
    const nextContent = changes.content;
    const nextContentUrl = nextContent?.url;
    const didContentUrlChange = didReceiveContent && nextContentUrl !== this.lastRenderedContentUrl;
    this.logFastStream('video.render', {
      nextContentUrl,
      lastRenderedContentUrl: this.lastRenderedContentUrl,
      didContentUrlChange,
      changesControl: changes.control,
      stateControl: this.videoPlayerState.control,
      rendererControl: this.renderer?.control,
      rendererState: this.renderer?.state,
    });
    delete (changes.control);
    delete (changes.seek);

    // playbackSpeed routes through videoPlayerState (single runtime source, like control/seek)
    const nextPlaybackSpeed = changes.playbackSpeed;
    delete (changes.playbackSpeed);
    if (nextPlaybackSpeed !== undefined && this.videoPlayerState.playbackSpeed !== nextPlaybackSpeed) {
      this.videoPlayerState.playbackSpeed = nextPlaybackSpeed;
    }

    if (nextContent && didReceiveContent && this.renderer) {
      const drmHttpAgent = this.buildDrmAgent(nextContent.drmHeaders as JsonData);
      if (drmHttpAgent) {
        this.renderer.drmHttpAgent = drmHttpAgent;
      }
    }

    const forwardedChanges = { ...changes };
    delete forwardedChanges.captionRenderArea;
    super.render(forwardedChanges);

    if (didReceiveContent && didContentUrlChange) {
      this.lastRenderedContentUrl = nextContentUrl;
    }

    // Apply pending control state if renderer just became available
    if (this.renderer) {
      this.applySharedPlaylistStateToRenderer();

      if (didContentUrlChange && this.videoPlayerState.control !== VideoControl.None) {
        console.info('Re-applying pending control command after content url change:', this.videoPlayerState.control);
        this.logFastStream('video.render.reapplyControlForContentChange', {
          nextContentUrl,
          control: this.videoPlayerState.control,
          rendererState: this.renderer.state,
          rendererPosition: this.renderer.position,
        });
        this.renderer.control = VideoControl.None;
        this.applyRendererControl(this.renderer, this.videoPlayerState.control);
      } else if (this.videoPlayerState.control !== VideoControl.None && this.renderer.control !== this.videoPlayerState.control) {
        console.info('Applying pending control command in render:', this.videoPlayerState.control);
        this.logFastStream('video.render.applyPendingControl', {
          nextContentUrl,
          control: this.videoPlayerState.control,
          rendererControl: this.renderer.control,
          rendererState: this.renderer.state,
        });
        this.applyRendererControl(this.renderer, this.videoPlayerState.control);
      }
      //also ensure seek is applied if it is set
      if (this.videoPlayerState.seek !== undefined && this.renderer.seek !== this.videoPlayerState.seek) {
        console.info('Applying pending seek command in render:', this.videoPlayerState.seek);
        this.renderer.seek = this.videoPlayerState.seek;
      }

      if (this.videoPlayerState.subtitleTrack !== this.renderer.subtitleTrack) {
        console.info('Applying pending subtitle track command in render:', this.videoPlayerState.subtitleTrack);
        this.renderer.subtitleTrack = this.videoPlayerState.subtitleTrack;
      }

      if (this.videoPlayerState.audioTrack !== this.renderer.audioTrack) {
        console.info('Applying pending audio track command in render:', this.videoPlayerState.audioTrack);
        this.renderer.audioTrack = this.videoPlayerState.audioTrack;
      }

      if (this.renderer.playbackSpeed !== this.videoPlayerState.playbackSpeed) {
        console.info('Applying pending playback speed in render:', this.videoPlayerState.playbackSpeed);
        this.renderer.playbackSpeed = this.videoPlayerState.playbackSpeed;
      }

      if (this.globalCaptionMode !== undefined && this.renderer.globalCaptionMode !== this.globalCaptionMode) {
        console.info('Applying globalCaptionMode in render:', this.globalCaptionMode);
        this.renderer.globalCaptionMode = this.globalCaptionMode;
      }
    }
  }

  /**
   * Creates the native renderer for the video player and sets up event observers.
   * @returns The video renderer instance.
   */
  protected override createRenderer(): R {
    console.info('VideoPlayerView.createRenderer');
    const videoPlayer = this.reserveRenderer('Video') as R;
    videoPlayer.observeFieldScoped('state', (event: IROSGNodeEvent<VideoState>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const newState = event.getData();
      if ((newState === VideoState.Finished || newState === VideoState.Stopped) && this.videoPlayerState.deferPlaybackCompletion) return;
      const previousState = this.videoPlayerState.state;
      this.logFastStream('video.event.state', {
        previousState,
        newState,
        contentUri: videoPlayer.contentUri,
        position: videoPlayer.position,
        duration: videoPlayer.duration,
        errorCode: videoPlayer.errorCode,
        errorMsg: videoPlayer.errorMsg,
        errorStr: videoPlayer.errorStr,
        errorInfo: videoPlayer.errorInfo,
      });

      // Only update and notify if state actually changed
      // This prevents duplicate callbacks when the native player emits multiple events for the same state
      if (newState !== previousState) {
        this.videoPlayerState.updatePlayerState(newState);
        if (this.onStateChange) {
          this.onStateChange(newState);
        }
      }
    });
    videoPlayer.observeFieldScoped('position', (event: IROSGNodeEvent<number>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const position = event.getData();
      if (!this.videoPlayerState.isSeeking) {
        this.videoPlayerState.position = position;
      }
      this.logFastStream('video.event.position', {
        position,
        state: videoPlayer.state,
        duration: videoPlayer.duration,
      });
    });
    videoPlayer.observeFieldScoped('duration', (event: IROSGNodeEvent<number>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const duration = event.getData();
      this.videoPlayerState.duration = duration;
      this.logFastStream('video.event.duration', {
        duration,
        state: videoPlayer.state,
        position: videoPlayer.position,
      });
    });
    videoPlayer.observeFieldScoped('bufferingStatus', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const bufferingStatus = event.getData() ?? {};
      this.videoPlayerState.bufferingStatus = bufferingStatus;
      this.logFastStream('video.event.bufferingStatus', {
        state: videoPlayer.state,
        position: videoPlayer.position,
        duration: videoPlayer.duration,
        bufferingStatus,
      });
    });
    videoPlayer.observeFieldScoped('playStartInfo', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const playStartInfo = event.getData() ?? {};
      this.videoPlayerState.playStartInfo = playStartInfo;
      this.logFastStream('video.event.playStartInfo', {
        contentUri: videoPlayer.contentUri,
        playStartInfo,
      });
    });
    videoPlayer.observeFieldScoped('decoderStats', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const decoderStats = event.getData() ?? {};
      this.videoPlayerState.decoderStats = decoderStats;
      this.logFastStream('video.event.decoderStats', {
        state: videoPlayer.state,
        position: videoPlayer.position,
        decoderStats,
      });
    });
    videoPlayer.observeFieldScoped('streamingSegment', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const streamingSegment = event.getData() ?? {};
      this.videoPlayerState.streamingSegment = streamingSegment;
      this.logFastStream('video.event.streamingSegment', {
        streamingSegment,
        state: videoPlayer.state,
        position: videoPlayer.position,
        duration: videoPlayer.duration,
        contentUri: videoPlayer.contentUri,
        control: videoPlayer.control,
      });
    });
    videoPlayer.observeFieldScoped('downloadedSegment', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const downloadedSegment = event.getData() ?? {};
      this.videoPlayerState.downloadedSegment = downloadedSegment;
      this.logFastStream('video.event.downloadedSegment', {
        downloadedSegment,
        state: videoPlayer.state,
        position: videoPlayer.position,
        duration: videoPlayer.duration,
        contentUri: videoPlayer.contentUri,
        control: videoPlayer.control,
      });
    });
    videoPlayer.observeFieldScoped('errorCode', (event: IROSGNodeEvent<number>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const code = event.getData();
      this.videoPlayerState.errorCode = code;
      this.logFastStream('video.event.errorCode', {
        errorCode: code,
        errorMsg: videoPlayer.errorMsg,
        errorStr: videoPlayer.errorStr,
        errorInfo: videoPlayer.errorInfo,
        contentUri: videoPlayer.contentUri,
        state: videoPlayer.state,
      });
    });
    videoPlayer.observeFieldScoped('errorMsg', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const msg = event.getData();
      this.videoPlayerState.errorMsg = msg;
      this.logFastStream('video.event.errorMsg', {
        errorMsg: msg,
        errorCode: videoPlayer.errorCode,
        errorStr: videoPlayer.errorStr,
        errorInfo: videoPlayer.errorInfo,
        contentUri: videoPlayer.contentUri,
        state: videoPlayer.state,
      });
    });
    videoPlayer.observeFieldScoped('errorInfo', (event: IROSGNodeEvent<Record<string, unknown>>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const errorInfo = event.getData();
      this.videoPlayerState.errorInfo = errorInfo;
      this.logFastStream('video.event.errorInfo', {
        errorInfo,
        errorCode: videoPlayer.errorCode,
        errorMsg: videoPlayer.errorMsg,
        errorStr: videoPlayer.errorStr,
        contentUri: videoPlayer.contentUri,
        state: videoPlayer.state,
      });
    });
    videoPlayer.observeFieldScoped('errorStr', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const errorStr = event.getData();
      this.videoPlayerState.errorStr = errorStr;
      this.logFastStream('video.event.errorStr', {
        errorStr,
        errorCode: videoPlayer.errorCode,
        errorMsg: videoPlayer.errorMsg,
        errorInfo: videoPlayer.errorInfo,
        contentUri: videoPlayer.contentUri,
        state: videoPlayer.state,
      });
    });
    videoPlayer.observeFieldScoped('contentUri', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const contentUri = event.getData() ?? '';
      this.logFastStream('video.event.contentUri', {
        contentUri,
        state: videoPlayer.state,
        control: videoPlayer.control,
      });
    });
    videoPlayer.observeFieldScoped('contentIndex', (event: IROSGNodeEvent<number>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const contentIndex = event.getData();
      this.logFastStream('video.event.contentIndex', {
        contentIndex,
        state: videoPlayer.state,
        control: videoPlayer.control,
      });
      if (typeof contentIndex === 'number') {
        this.videoPlayerState.contentIndex = contentIndex;
        if (this.onContentIndexChange) {
          this.onContentIndexChange(contentIndex);
        }
      }
    });
    videoPlayer.observeFieldScoped('nextContentIndex', (event: IROSGNodeEvent<number | undefined>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const nextContentIndex = event.getData();
      this.logFastStream('video.event.nextContentIndex', {
        nextContentIndex,
        contentIndex: videoPlayer.contentIndex,
        state: videoPlayer.state,
        control: videoPlayer.control,
      });
      this.videoPlayerState.nextContentIndex = nextContentIndex;
    });
    videoPlayer.observeFieldScoped('contentIsPlaylist', (event: IROSGNodeEvent<boolean>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const contentIsPlaylist = !!event.getData();
      this.logFastStream('video.event.contentIsPlaylist', {
        contentIsPlaylist,
        contentIndex: videoPlayer.contentIndex,
        nextContentIndex: videoPlayer.nextContentIndex,
        state: videoPlayer.state,
        control: videoPlayer.control,
      });
      this.videoPlayerState.contentIsPlaylist = contentIsPlaylist;
    });
    videoPlayer.enableUI = false;
    videoPlayer.enableTrickPlay = false;
    videoPlayer.notificationInterval = 1;
    videoPlayer.focusable = false;
    videoPlayer.seekMode = 'accurate';
    videoPlayer.observeFieldScoped('thumbnailTiles', (event: IROSGNodeEvent<ThumbnailTiles>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      console.info('thumbnailTiles', event.getData());
      this.videoPlayerState.thumbnailTiles = event.getData();
    })
    videoPlayer.observeFieldScoped('globalCaptionMode', (event: IROSGNodeEvent<VideoCaptionMode>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      this.globalCaptionMode = event.getData();
      if (this.onGlobalCaptionMode) {
        this.onGlobalCaptionMode(this.globalCaptionMode);
      }
    })
    // Subtitle tracks
    videoPlayer.observeFieldScoped('availableSubtitleTracks', (event: IROSGNodeEvent<IVideoSubtitleTrackInfo[]>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const availableSubtitleTracks = event.getData();
      this.videoPlayerState.availableSubtitleTracks = availableSubtitleTracks;
      if (this.onAvailableSubtitleTracksChange) {
        this.onAvailableSubtitleTracksChange(availableSubtitleTracks);
      }
    })
    videoPlayer.observeFieldScoped('currentSubtitleTrack', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const currentSubtitleTrack = event.getData();
      this.videoPlayerState.currentSubtitleTrack = currentSubtitleTrack;
      if (this.onCurrentSubtitleTrackChange) {
        this.onCurrentSubtitleTrackChange(currentSubtitleTrack);
      }
    })
    videoPlayer.observeFieldScoped('subtitleTrack', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const subtitleTrack = event.getData();
      this.videoPlayerState.subtitleTrack = subtitleTrack;
      if (this.onSubtitleTrackChange) {
        this.onSubtitleTrackChange(subtitleTrack);
      }
    })
    // Audio tracks
    videoPlayer.observeFieldScoped('availableAudioTracks', (event: IROSGNodeEvent<IVideoAudioTrackInfo[]>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const availableAudioTracks = event.getData();
      this.videoPlayerState.availableAudioTracks = availableAudioTracks;
      if (this.onAvailableAudioTracksChange) {
        this.onAvailableAudioTracksChange(availableAudioTracks);
      }
    })
    videoPlayer.observeFieldScoped('currentAudioTrack', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const currentAudioTrack = event.getData();
      this.videoPlayerState.currentAudioTrack = currentAudioTrack;
      if (this.onCurrentAudioTrackChange) {
        this.onCurrentAudioTrackChange(currentAudioTrack);
      }
    })
    videoPlayer.observeFieldScoped('audioTrack', (event: IROSGNodeEvent<string>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const audioTrack = event.getData();
      this.videoPlayerState.audioTrack = audioTrack;
      if (this.onAudioTrackChange) {
        this.onAudioTrackChange(audioTrack);
      }
    })
    videoPlayer.observeFieldScoped('playbackSpeed', (event: IROSGNodeEvent<number>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const playbackSpeed = event.getData();
      if (typeof playbackSpeed === 'number' && playbackSpeed > 0 && this.videoPlayerState.playbackSpeed !== playbackSpeed) {
        this.videoPlayerState.playbackSpeed = playbackSpeed;
        if (this.onPlaybackSpeedChange) {
          this.onPlaybackSpeedChange(playbackSpeed);
        }
      }
    })
    videoPlayer.observeFieldScoped('castAvailable', (event: IROSGNodeEvent<boolean>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const available = !!event.getData();
      this.videoPlayerState.castAvailable = available;
      if (this.onCastAvailableChange) {
        this.onCastAvailableChange(available);
      }
    })
    videoPlayer.observeFieldScoped('castActive', (event: IROSGNodeEvent<boolean>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const active = !!event.getData();
      this.videoPlayerState.castActive = active;
      if (this.onCastActiveChange) {
        this.onCastActiveChange(active);
      }
    })
    videoPlayer.observeFieldScoped('castKind', (event: IROSGNodeEvent<'airplay' | 'chromecast' | 'none'>) => {
      if (this.videoPlayerState.isPlayerLocked) return;
      const kind = event.getData() || 'none';
      this.videoPlayerState.castKind = kind;
      if (this.onCastKindChange) {
        this.onCastKindChange(kind);
      }
    })
    this.videoPlayerState.showCastPicker = () => {
      if (!videoPlayer.showCastPicker) {
        return Promise.resolve();
      }
      return videoPlayer.showCastPicker();
    };

    this.configurePlayerDRM(videoPlayer);
    this.applyCaptionRenderArea(videoPlayer, this.captionRenderArea);
    this.applySharedPlaylistStateToRenderer(videoPlayer);
    this.applySharedControlStateToRenderer(videoPlayer);
    this.applySharedPlaybackSpeedToRenderer(videoPlayer);

    this.toggleVideoPlayerStateObserver(true);
    return videoPlayer;
  }

  protected override onReleaseRenderer(renderer: R): void {
    this.applyCaptionRenderArea(renderer, undefined);
    this.toggleVideoPlayerStateObserver(false);
    renderer.unobserveFieldScoped('state');
    renderer.unobserveFieldScoped('position');
    renderer.unobserveFieldScoped('duration');
    renderer.unobserveFieldScoped('bufferingStatus');
    renderer.unobserveFieldScoped('playStartInfo');
    renderer.unobserveFieldScoped('decoderStats');
    renderer.unobserveFieldScoped('streamingSegment');
    renderer.unobserveFieldScoped('downloadedSegment');
    renderer.unobserveFieldScoped('errorCode');
    renderer.unobserveFieldScoped('errorMsg');
    renderer.unobserveFieldScoped('errorInfo');
    renderer.unobserveFieldScoped('errorStr');
    renderer.unobserveFieldScoped('contentUri');
    renderer.unobserveFieldScoped('contentIndex');
    renderer.unobserveFieldScoped('nextContentIndex');
    renderer.unobserveFieldScoped('contentIsPlaylist');
    renderer.unobserveFieldScoped('thumbnailTiles');
    renderer.unobserveFieldScoped('globalCaptionMode');
    renderer.unobserveFieldScoped('availableSubtitleTracks');
    renderer.unobserveFieldScoped('availableAudioTracks');
    renderer.unobserveFieldScoped('currentSubtitleTrack');
    renderer.unobserveFieldScoped('subtitleTrack');
    renderer.unobserveFieldScoped('currentAudioTrack');
    renderer.unobserveFieldScoped('audioTrack');
    renderer.unobserveFieldScoped('playbackSpeed');
    renderer.unobserveFieldScoped('castAvailable');
    renderer.unobserveFieldScoped('castActive');
    renderer.unobserveFieldScoped('castKind');
    if (this.videoPlayerState.showCastPicker) {
      this.videoPlayerState.showCastPicker = undefined;
    }
  }

  private applyCaptionRenderArea(renderer: R | undefined, area: IVideoCaptionRenderArea | undefined): void {
    if (!renderer) return;
    if (__ROKU__) {
      if (!renderer.hasField('captionRenderArea')) return;
    }
    // Fullscreen ignores the custom rectangle. Restore its documented control
    // defaults explicitly; undefined/invalid is not a documented native reset.
    // https://developer.roku.com/dev/docs/video#closed-caption-fields
    renderer.captionRenderArea = area ?? {
      mode: 'fullscreen',
      overridePlacement: false,
      scaleFonts: 'by-width',
      keepSafeMargins: true,
    };
  }

  private toggleVideoPlayerStateObserver(active: boolean): void {
    if (this.videoPlayerState) {
      this.videoPlayerState.removeObserver('__internalState', this);
    }
    if (active) {
      this.videoPlayerState.addObserver('__internalState', this, (field) => {
        // console.info(`VideoPlayerView.toggleVideoPlayerStateObserver: field = ${field}`);
        if (!this.renderer) {
          console.warn('>>>> PLAYER STATE CHANGE: No renderer available');
          return;
        }
        if (this.videoPlayerState.isPlayerLocked || this.isRefreshingPlaybackMetadata) return;
        switch (field) {
          case 'control':
            if (this.videoPlayerState.control) {
              console.info('>>>> PLAYER STATE CHANGE: control changed', this.videoPlayerState.control);
              this.logFastStream('video.stateObserver.control', {
                control: this.videoPlayerState.control,
                rendererControl: this.renderer.control,
                rendererState: this.renderer.state,
                rendererPosition: this.renderer.position,
                rendererContentUri: this.renderer.contentUri,
              });
              // this.control = this.videoPlayerState.control;
              this.applyRendererControl(this.renderer, this.videoPlayerState.control);
            }
            break;
          case 'seek':
            if (this.videoPlayerState.seek) {
              console.info('>>>> PLAYER STATE CHANGE: seek changed', this.videoPlayerState.seek);
              this.renderer.seek = this.videoPlayerState.seek;
              // this.seek = this.videoPlayerState.seek;
            }
            break;
          case 'subtitleTrack':
            if (this.videoPlayerState.subtitleTrack !== undefined) {
              console.info('>>>> PLAYER STATE CHANGE: subtitle track changed', this.videoPlayerState.subtitleTrack);
              this.renderer.subtitleTrack = this.videoPlayerState.subtitleTrack;
            }
            break;
          case 'audioTrack':
            if (this.videoPlayerState.audioTrack !== undefined) {
              console.info('>>>> PLAYER STATE CHANGE: audio track changed', this.videoPlayerState.audioTrack);
              this.renderer.audioTrack = this.videoPlayerState.audioTrack;
            }
            break;
          case 'playbackSpeed':
            if (this.videoPlayerState.playbackSpeed !== undefined && this.renderer.playbackSpeed !== this.videoPlayerState.playbackSpeed) {
              console.info('>>>> PLAYER STATE CHANGE: playback speed changed', this.videoPlayerState.playbackSpeed);
              this.renderer.playbackSpeed = this.videoPlayerState.playbackSpeed;
            }
            break;
          case 'contentIsPlaylist':
          case 'contentIndex':
          case 'nextContentIndex':
            this.applySharedPlaylistStateToRenderer();
            break;
        }

      });
    }
  }

  private applySharedPlaylistStateToRenderer(renderer: R | undefined = this.renderer): void {
    if (!renderer || !this.videoPlayerState || this.videoPlayerState.isPlayerLocked) {
      return;
    }

    renderer.contentIsPlaylist = this.videoPlayerState.contentIsPlaylist;
    renderer.contentIndex = this.videoPlayerState.contentIndex;
    renderer.nextContentIndex = this.videoPlayerState.nextContentIndex;
  }

  private applySharedControlStateToRenderer(renderer: R | undefined = this.renderer): void {
    if (!renderer || !this.videoPlayerState || this.videoPlayerState.isPlayerLocked || this.videoPlayerState.control === VideoControl.None) {
      return;
    }

    this.applyRendererControl(renderer, this.videoPlayerState.control);
  }

  private applyRendererControl(renderer: R, control: VideoControl): void {
    if (
      control === VideoControl.Play ||
      control === VideoControl.Prebuffer ||
      control === VideoControl.Replay
    ) {
      try {
        const responder = AppUtils.resolve<IMemoryPressureResponder>('memoryPressureResponder', false);
        responder?.onBeforeVideoPlayback();
      } catch {
        // Optional service may not be registered in minimal unit test environments.
      }
    }
    renderer.control = control;
  }

  private applySharedPlaybackSpeedToRenderer(renderer: R | undefined = this.renderer): void {
    if (!renderer || !this.videoPlayerState || this.videoPlayerState.isPlayerLocked) {
      return;
    }

    if (renderer.playbackSpeed !== this.videoPlayerState.playbackSpeed) {
      renderer.playbackSpeed = this.videoPlayerState.playbackSpeed;
    }
  }

  private configurePlayerDRM(videoPlayer: R): void {
    if (this.videoPlayerState.isPlayerLocked) return;
    console.info('Configure player drm');
    if (this.content?.drmHeaders) {
      videoPlayer.drmHttpAgent = this.buildDrmAgent(this.content.drmHeaders);
    }
  }

  /**
   * Builds and configures a DRM HTTP agent with the provided headers.
   * @param drmHeaders Headers to configure for DRM requests.
   * @returns Configured HTTP agent or undefined if no headers provided.
   */
  private buildDrmAgent(drmHeaders: JsonData | undefined): ISGIHttpAgent | undefined {
    if (drmHeaders) {
      const drmHttpAgent = CreateObject<ISGIHttpAgent>('roHttpAgent');
      drmHttpAgent.SetHeaders(drmHeaders);
      drmHttpAgent.SetCertificatesFile('common:/certs/ca-bundle.crt');
      return drmHttpAgent;
    }
    return undefined;
  }

  private logFastStream(message: string, data: Record<string, unknown>): void {
    console.info('[FSHLS ' + FAST_STREAM_DEBUG_ID + '] ' + message + ' ' + JSON.stringify(data));
  }
}
