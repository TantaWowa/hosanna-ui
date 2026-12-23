import { HsObservable } from '../../hosanna-api';
import { observableField } from '../../lib/decorators';
import { ISGNContentNode, IVideoAudioTrackInfo, IVideoSubtitleTrackInfo, VideoControl, VideoErrorCode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ThumbnailTiles } from '../../lib/video/ThumbnailManager';
import { IDeveloperUtils } from './DeveloperUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ActionState, BaseActionType } from '../../action/action-api';
import { HsAction } from '../../action/Action';
import { clamp } from '@hs-src/hosanna-list/ListUtil';
import { Key } from '@hs-src/hosanna-bridge-core/api';

export function isAtLiveEdge(
  isLive: boolean,
  isSeeking: boolean,
  duration: number,
  position: number,
  toleranceSeconds: number,
): boolean {
  if (!isLive || isSeeking) return false;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position) || position < 0) {
    return true;
  }
  return Math.max(duration - position, 0) <= toleranceSeconds;
}

export class SharedVideoPlayerState extends HsObservable {

  /** The native player is temporarily owned by an external playback controller. */
  @observableField isPlayerLocked = false;

  /** A session controller will publish terminal state after its native cleanup/postroll. */
  deferPlaybackCompletion = false;

  private externalPlaybackSessionId?: string;
  private isResettingPlayback = false;

  /** Acquire before the task changes native playback; acknowledge only after this returns. */
  beginExternalPlayback(sessionId: string): void {
    this.externalPlaybackSessionId = sessionId;
    this.isPlayerLocked = true;
    if (this.autoSeekTimer) {
      clearInterval(this.autoSeekTimer);
      this.autoSeekTimer = undefined;
    }
    this.autoSeekEnabled = false;
    this.autoSeekPosition = undefined;
    this.autoSeekSpeed = 0;
    this.isSeeking = false;
    // Cancelling seeking here must never emit its normal Resume command.
    this.control = VideoControl.None;
    this.seek = undefined;
  }

  /** Ignore a late release from an earlier session or ad break. */
  endExternalPlayback(sessionId: string): boolean {
    if (this.externalPlaybackSessionId !== sessionId) {
      return false;
    }
    this.control = VideoControl.None;
    this.seek = undefined;
    this.externalPlaybackSessionId = undefined;
    this.isPlayerLocked = false;
    return true;
  }

  @observableField position = 0;
  @observableField duration = 0;
  @observableField bufferingStatus: Record<string, unknown> = {};
  @observableField playStartInfo: Record<string, unknown> = {};
  @observableField decoderStats: Record<string, unknown> = {};
  @observableField streamingSegment: Record<string, unknown> = {};
  @observableField downloadedSegment: Record<string, unknown> = {};
  @observableField errorCode?: VideoErrorCode;
  @observableField errorInfo?: unknown;
  @observableField errorMsg?: string;
  @observableField errorStr?: string;

  /** A seek command must notify even when its target matches the previous seek. */
  @observableField(true) seek: number | undefined = undefined;

  @observableField isSeeking: boolean = false;

  /** Set to true on first play start */
  @observableField isPlaybackStarted: boolean = false;

  @observableField(true) control: VideoControl = VideoControl.None;
  @observableField state: VideoState = VideoState.None;
  @observableField contentIsPlaylist = false;
  @observableField contentIndex: number | undefined = undefined;
  @observableField nextContentIndex: number | undefined = undefined;
  @observableField thumbnailTiles: ThumbnailTiles = {};

  @observableField isLive: boolean = false;
  @observableField isAtLiveEdge: boolean = false;
  @observableField autoSeekSpeed = 0;
  @observableField isAutoHideAvailable = false;

  /** Subtitle and audio tracks */
  @observableField currentSubtitleTrack: string = '';
  @observableField subtitleTrack: string = '';
  @observableField availableSubtitleTracks: IVideoSubtitleTrackInfo[] = [];
  @observableField currentAudioTrack: string = '';
  @observableField audioTrack: string = '';
  @observableField availableAudioTracks: IVideoAudioTrackInfo[] = [];

  /** Playback speed multiplier; 1 is normal speed. Applied to the player on change. */
  @observableField playbackSpeed = 1;
  @observableField castKind: 'airplay' | 'chromecast' | 'none' = 'none';
  @observableField castAvailable: boolean = false;
  @observableField castActive: boolean = false;

  @inject({ eager: true }) developerUtils!: IDeveloperUtils;

  rokuContentNode?: ISGNContentNode;

  sourceAction: HsAction<BaseActionType> | undefined = undefined;
  showCastPicker?: () => Promise<void>;

  private LIVE_EDGE_OFFSET_SECONDS = 30;
  private LIVE_MAX_SEEK_BEFORE_SECONDS = 60;
  private autoSeekEnabled: boolean = false;
  protected autoSeekPosition?: number;

  private autoSeekTimer?: ReturnType<typeof setTimeout>;

  /** Starts a seeking operation */
  startSeek() {
    if (this.isPlayerLocked) return;
    console.info('[SharedVideoPlayerState] startSeek');
    // if (!this.isSeeking) {
    this.isSeeking = true;
    this.pause(); // Optional: Pause video during seeking
    // }
  }

  /** Updates visible position during seek (doesn't affect player yet) */
  seekTo(position: number) {
    if (this.isPlayerLocked) return;
    console.info('[SharedVideoPlayerState] seekTo', position);
    if (!this.isSeeking) {
      this.startSeek();
    }

    const duration = this.duration;

    if (this.isLive) {
      // if (position < this.duration - this.LIVE_MAX_SEEK_BEFORE_SECONDS) {
      //   position = this.LIVE_MAX_SEEK_BEFORE_SECONDS;
      // } else if (position > duration) {
      //   position = duration;
      // }
      if (position < 0) {
        position = 0;
      } else if (position > duration) {
        position = duration;
      }
    } else {
      if (position < 0) {
        position = 0;
      } else if (position > duration) {
        position = duration;
      }
    }

    this.position = position;
  }

  /** Ends seeking, optionally applies it to the player */
  endSeek(applyChanges: boolean = true) {
    if (this.isPlayerLocked) return;
    console.info('[SharedVideoPlayerState] endSeek', applyChanges);
    if (this.isSeeking) {
      this.isSeeking = false;
      if (applyChanges) {
        if (this.position === 0) {
          this.seek = 1
        } else {
          this.seek = this.position;

        }


      }
      this.resume();
    }
  }

  setAutoSeekEnabled(enabled: boolean, acceptChanges = false) {
    if (this.isPlayerLocked) return;
    if (this.autoSeekEnabled !== enabled) {
      this.autoSeekEnabled = enabled;
      if (enabled) {
        console.info(`[SharedVideoPlayerState] setAutoSeekEnabled: ${enabled}`);
        this.autoSeekSpeed = 0;
        this.autoSeekPosition = this.position;
        this.startSeek();
        this.autoSeekTimer = setInterval(() => {
          if (this.autoSeekSpeed !== 0) {
            const seekSeconds = (2 ** Math.abs(this.autoSeekSpeed)) * 0.2;
            console.info(`[SharedVideoPlayerState] Auto-seek speed: ${this.autoSeekSpeed}, seeking by ${seekSeconds} seconds`);
            const newPosition = (this.autoSeekPosition ?? this.position) + ((this.autoSeekSpeed * 15) * seekSeconds);
            this.autoSeekPosition = Math.max(0, Math.min(this.duration, newPosition));
            this.seekTo(this.autoSeekPosition);
          } else {
            console.info('[SharedVideoPlayerState] Auto-seek speed is zero, not seeking');
          }
        }
          , 250);
      } else {
        if (this.autoSeekTimer) {
          clearInterval(this.autoSeekTimer);
          this.autoSeekTimer = undefined;
        }
        this.autoSeekSpeed = 0;
        if (acceptChanges && this.autoSeekPosition !== undefined) {
          this.position = this.autoSeekPosition;
        }
        this.autoSeekPosition = undefined;
        this.endSeek(acceptChanges);
      }
    }
    this.isAutoHideAvailable = !enabled;
    //TODO start/stop timer in here
  }

  /** Playback commands */
  play() {
    console.info(`[SharedVideoPlayerState] play, control was ${this.control}`);
    this.control = VideoControl.Play;
  }

  pause() {
    console.info(`[SharedVideoPlayerState] pause, control was ${this.control}`);
    this.control = VideoControl.Pause;
  }

  resume() {
    console.info(`[SharedVideoPlayerState] resume, control was ${this.control}`);
    this.control = VideoControl.Resume;
  }

  stop() {
    console.info(`[SharedVideoPlayerState] stop, control was ${this.control}`);
    this.control = VideoControl.Stop;
  }

  replay() {
    console.info(`[SharedVideoPlayerState] replay, control was ${this.control}`);
    this.control = VideoControl.Replay;
  }

  prebuffer() {
    console.info(`[SharedVideoPlayerState] prebuffer, control was ${this.control}`);
    this.control = VideoControl.Prebuffer;
  }

  skipcontent(nextContentIndex?: number) {
    console.info(`[SharedVideoPlayerState] skipcontent, control was ${this.control}`);
    if (typeof nextContentIndex === 'number') {
      this.nextContentIndex = nextContentIndex;
    }
    this.control = VideoControl.SkipContent;
  }

  skipToContentIndex(index: number) {
    this.skipcontent(index);
  }

  openCastPicker(): Promise<void> {
    try {
      if (!this.showCastPicker) {
        console.info('[SharedVideoPlayerState] Cast picker is not available');
        return Promise.resolve();
      }
      return Promise.resolve(this.showCastPicker());
    } catch (error) {
      return Promise.reject(error);
    }
  }

  /** Internal control to clear pending seek, if needed */
  clearSeek() {
    console.info(`[SharedVideoPlayerState] clearSeek, seek was ${this.seek}`);
    this.seek = undefined;
  }

  private resetComputedFields() {
    this.isLive = false;
    this.isAtLiveEdge = false;
    this.position = 0;
    this.duration = 0;
    this.bufferingStatus = {};
    this.playStartInfo = {};
    this.decoderStats = {};
    this.streamingSegment = {};
    this.downloadedSegment = {};
    this.errorCode = undefined;
    this.errorInfo = undefined;
    this.errorMsg = undefined;
    this.errorStr = undefined;
    this.isPlaybackStarted = false;
    this.isSeeking = false;
  }

  /**
   * Reset every session-scoped field back to construction defaults. Call from the
   * owning view's onWillReuse() so that a pooled view begins the next presentation
   * with a fresh playback state. Preserves the object identity — safe to call while
   * external observers remain bound to this instance.
   *
   * Self-sufficient: if called while playback is still active (e.g. the owner's
   * onDisappear didn't run for some reason), the method emits a VideoControl.Stop
   * to subscribers before wiping control, and marks any in-flight sourceAction as
   * Completed before nulling it. Callers that already stopped playback pay only
   * a harmless duplicate Stop.
   *
   * Note on super.reset(): HsObservable.reset() (hosanna-api.ts:187) wipes the
   * internal `_state` dict and emits a single '__internalState' broadcast. That
   * would leave every `@observableField` at `undefined` (getter returns
   * `_state[key]`), and per-field subscribers (the common `@observable(['foo'])`
   * case) would never fire. We intentionally override without delegating: the
   * explicit per-field assignments below go through `setField`, which notifies
   * BOTH the specific key AND '__internalState' (see HsObservable.notifyValueChanged),
   * so both `@observable videoPlayerState` and `@observable(['autoSeekSpeed'])`
   * subscribers get correctly notified, and fields land at their class defaults
   * rather than `undefined`.
   */
  reset(): void {
    this.isResettingPlayback = true;
    // Emit a final Stop so any live VideoPlayer subscriber tears down the stream
    // before we wipe control/state. No-op if nothing was playing.
    if (this.control !== VideoControl.Stop && this.control !== VideoControl.None) {
      this.control = VideoControl.Stop;
    }

    // Mark an in-flight action's finish state as Completed so it can't linger
    // pending forever. HsAction.setFinishState() writes to finishState (not state)
    // and is a no-op once already set, but we skip the call explicitly so consumers
    // can spy on it and verify we don't double-fire on already-finished actions.
    // Mirrors updatePlayerState's Stopped/Finished → Completed transition.
    if (this.sourceAction && this.sourceAction.finishState === ActionState.Pending) {
      this.sourceAction.setFinishState(ActionState.Completed);
    }

    if (this.autoSeekTimer) {
      clearInterval(this.autoSeekTimer);
      this.autoSeekTimer = undefined;
    }
    this.autoSeekEnabled = false;
    this.autoSeekPosition = undefined;
    this.autoSeekSpeed = 0;
    this.isAutoHideAvailable = false;

    this.control = VideoControl.None;
    this.state = VideoState.None;
    this.contentIsPlaylist = false;
    this.contentIndex = undefined;
    this.nextContentIndex = undefined;
    this.seek = undefined;

    this.currentSubtitleTrack = '';
    this.subtitleTrack = '';
    this.availableSubtitleTracks = [];
    this.currentAudioTrack = '';
    this.audioTrack = '';
    this.availableAudioTracks = [];
    this.playbackSpeed = 1;
    this.castKind = 'none';
    this.castAvailable = false;
    this.castActive = false;
    this.thumbnailTiles = {};

    this.rokuContentNode = undefined;
    this.sourceAction = undefined;
    this.showCastPicker = undefined;

    this.resetComputedFields();
    this.externalPlaybackSessionId = undefined;
    this.deferPlaybackCompletion = false;
    this.isPlayerLocked = false;
    this.isResettingPlayback = false;
  }

  /**
   * IReusable hook wired up by InstancePool.get() when an object is popped out of
   * the pool. HsObservable implements IReusable (see hosanna-api.ts:150) and has
   * a `_cacheKey = 'TODO'` slot, so this class is designed to be poolable even
   * though nothing pools observables today. Delegating to reset() keeps the class
   * safe if a future refactor adds HsObservable subclasses to the pool.
   */
  override onWillReuse(): void {
    this.reset();
    super.onWillReuse();
  }

  goToLiveEdge(): void {
    if (this.isPlayerLocked) return;
    console.info(`[SharedVideoPlayerState] goToLiveEdge, control was ${this.control}`);
    const offset = this.LIVE_EDGE_OFFSET_SECONDS;
    const remaining = this.duration - this.position;
    const isAtLiveEdge = remaining <= offset;
    if (this.rokuContentNode) {
      this.rokuContentNode.playStart = 99999;
    }
    if (this.state === VideoState.Playing) {
      if (!isAtLiveEdge) {
        this.pause();
        this.seekTo(this.duration);
        this.endSeek(true);
      } else {
        console.info('[SharedVideoPlayerState] Already at live edge');
        this.resume();
      }
    }
  }

  override setField(name: string, value: unknown) {
    // Observable initializers enter here before the other fields exist. Keep
    // boolean operands defined for Roku's eager logical evaluation.
    // Drop playback intents during handover, rather than replaying them on release.
    if (this.isPlayerLocked === true && this.isResettingPlayback !== true && (
      (name === 'control' && value !== VideoControl.None) ||
      (name === 'seek' && value !== undefined) ||
      name === 'subtitleTrack' || name === 'audioTrack' || name === 'playbackSpeed' ||
      name === 'contentIsPlaylist' || name === 'contentIndex' || name === 'nextContentIndex'
    )) {
      return;
    }
    if (name === 'position' || name === 'duration' || name === 'isLive' || name === 'isSeeking') {
      const nextIsLive = name === 'isLive' ? value === true : this.isLive === true;
      const nextIsSeeking = name === 'isSeeking' ? value === true : this.isSeeking === true;
      const nextDuration = name === 'duration'
        ? (typeof value === 'number' ? value : -1)
        : this.duration;
      const nextPosition = name === 'position'
        ? (typeof value === 'number' ? value : -1)
        : this.position;
      const preservesConfirmedLiveEdge = nextIsLive
        && !nextIsSeeking
        && (
          (name === 'duration' && this.isAtLiveEdge === true)
          || (name === 'isLive' && value === true)
        );
      this.isAtLiveEdge = preservesConfirmedLiveEdge || isAtLiveEdge(
        nextIsLive,
        nextIsSeeking,
        nextDuration,
        nextPosition,
        this.LIVE_EDGE_OFFSET_SECONDS,
      );
    }
    super.setField(name, value);
    if (this.isPlaybackErrorField(name) && this.state === VideoState.Error) {
      this.failSourceActionForPlaybackError();
    }
  }

  updatePlayerState(state: VideoState) {
    if (this.isPlayerLocked || ((state === VideoState.Finished || state === VideoState.Stopped) && this.deferPlaybackCompletion)) return;
    console.info(`[SharedVideoPlayerState] updatePlayerState, state was ${this.state}`);
    this.state = state;
    if (this.sourceAction) {
      if (state === VideoState.Error) {
        this.failSourceActionForPlaybackError();
      } else if (state === VideoState.Finished || state === VideoState.Stopped) {
        this.sourceAction.setFinishState(ActionState.Completed);
      }
    }
    this.isAutoHideAvailable = !(state !== VideoState.Buffering && state !== VideoState.Paused);
  }

  private isPlaybackErrorField(name: string): boolean {
    return name === 'errorCode' || name === 'errorInfo' || name === 'errorMsg' || name === 'errorStr';
  }

  private failSourceActionForPlaybackError(): void {
    if (!this.sourceAction) {
      return;
    }
    this.sourceAction.payload = {
      ...(this.sourceAction.payload ?? {}),
      playbackError: this.getPlaybackErrorDetails(),
    };
    this.sourceAction.setFinishState(ActionState.Failed);
  }

  private getPlaybackErrorDetails(): Record<string, unknown> {
    const details: Record<string, unknown> = {};
    if (this.errorMsg) details.message = this.errorMsg;
    if (this.errorStr) details.errorString = this.errorStr;
    if (this.errorCode !== undefined) details.code = this.errorCode;
    if (this.errorInfo !== undefined) details.info = this.errorInfo;
    return details;
  }

  togglePlayPause() {
    console.info(`[SharedVideoPlayerState] togglePlayPause, state was ${this.state}`);
    if (this.autoSeekEnabled) {
      this.setAutoSeekEnabled(false, true);
      return;
    }
    if (this.isSeeking) {
      this.endSeek(true);
      return;
    }
    if (!this.canTogglePlayPause()) {
      return;
    }
    if (this.state === VideoState.Playing) {
      console.info('[SharedVideoPlayerState] Toggling play/pause, pausing playback');
      this.pause();
    } else if (this.state === VideoState.Paused) {
      console.info('[SharedVideoPlayerState] Toggling play/pause, resuming playback');
      this.resume();
    } else {
      console.info('[SharedVideoPlayerState] Toggling play/pause, starting playback');
      this.play();
    }
  }

  protected canTogglePlayPause(): boolean {
    return !this.isPlayerLocked && this.state !== VideoState.Buffering &&
      this.state !== VideoState.Stopping &&
      this.state !== VideoState.Error;
  }

  repeat() {
    console.info('[SharedVideoPlayerState] Repeating playback');
    this.setAutoSeekEnabled(false);
    this.seekTo(Math.max(0, this.position - 15));
    this.endSeek();
  }

  rewind() {
    if (this.isPlayerLocked) return;
    console.info('[SharedVideoPlayerState] Rewinding playback');
    this.setAutoSeekEnabled(true);
    const nextSpeed = this.autoSeekSpeed > 0 ? 0 : this.autoSeekSpeed;
    this.autoSeekSpeed = clamp(nextSpeed - 1, -3, -1);
    console.info(`[SharedVideoPlayerState] New autoSeekSpeed: ${this.autoSeekSpeed}`);
  }

  fastForward() {
    if (this.isPlayerLocked) return;
    console.info('[SharedVideoPlayerState] Fast forwarding playback');
    this.setAutoSeekEnabled(true);
    const nextSpeed = this.autoSeekSpeed < 0 ? 0 : this.autoSeekSpeed;
    this.autoSeekSpeed = clamp(nextSpeed + 1, 1, 3);
    console.info(`[SharedVideoPlayerState] New autoSeekSpeed: ${this.autoSeekSpeed}`);
  }

  accept() {
    if (this.autoSeekEnabled) {
      console.info('[SharedVideoPlayerState] Accepting auto-seek changes');
      this.setAutoSeekEnabled(false, true);
    }

    if (this.isSeeking) {
      console.info('[SharedVideoPlayerState] Accepting seek operation');
      this.endSeek(true);
    }
  }

  cancel() {
    console.info(`[SharedVideoPlayerState] cancel, autoSeekEnabled was ${this.autoSeekEnabled}, isSeeking was ${this.isSeeking}`);
    if (this.autoSeekEnabled) {
      console.info('[SharedVideoPlayerState] Cancelling auto-seek changes');
      this.setAutoSeekEnabled(false, false);
    }

    if (this.isSeeking) {
      console.info('[SharedVideoPlayerState] Cancelling seek operation');
      this.endSeek(false);
    }
  }

  movePlayhead(direction: number, applyNow: boolean = false): void {
    const position = this.position;
    const duration = this.duration;
    let stepAmount = 15;
    if (position === undefined || duration === undefined) {
      return;
    }
    if (this.isLive) {
      stepAmount = 5;
    }

    const newPosition = position + direction * stepAmount;
    this.seekTo(newPosition);

    if (applyNow) {
      this.endSeek();
    }
  }

  handleVideoStateKey(key: Key): boolean {
    console.info(`[SharedVideoPlayerState] handleVideoStateKey, key: ${key}`);
    switch (key) {
      case Key.Ok:
        this.accept();
        return true;
        break;
      case Key.Play:
        console.info('Play key pressed');
        this.togglePlayPause();
        return true;
        break;
      case Key.Stop:
        console.info('Stop key pressed');
        this.stop();
        return true;
      case Key.Replay:
        console.info('Repeat key pressed');
        this.repeat();
        return true;
        break;

      case Key.FastForward:
        console.info('FastForward key pressed');
        this.fastForward();
        return true;
      case Key.Rewind:
        console.info('Rewind key pressed');
        this.rewind();
        return true;
      case Key.Left:
        this.movePlayhead(-1)
        return true;
      case Key.Right:
        this.movePlayhead(1)
        return true;
      default:
        this.setAutoSeekEnabled(false);
        this.endSeek(false);
        return false;
    }
  }
}
