// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FastStreamRigViewStruct, FastStreamRig } from '@hs-generated/hosanna-ui-examples/rigs/video/FastStreamRig-generated-struct';

export { FastStreamRigViewStruct, FastStreamRig };

import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { ISGNContentNode, MediaType, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { LivePlaylist } from '@hs-generated-async/AsyncManagerCommands';
import { LivePlaylistSessionResult, LivePlaylistTimeMapEntry } from '@hs-src/hosanna-ui/lib/video/live-playlist/LivePlaylistTypes';
import { VideoPlayer } from '@hs-src/hosanna-ui/views/primitives/VideoPlayer';
import { SharedVideoPlayerState } from '@hs-src/hosanna-ui/views/lib/SharedVideoPlayerState';
import { Key, PlatformType } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';

interface FastStreamItem {
  title: string;
  url: string;
}

export interface FastStreamRigState extends ViewState {
  selectedIndex: number;
  playingIndex: number;
  playingClipTime: number;
  status: string;
  playlistUrl: string;
  playerTime: number;
  manifestPreview: string;
  segmentPreview: string;
  bufferPreview: string;
  writePreview: string;
}

const FAST_STREAM_ITEMS: FastStreamItem[] = [
  {
    title: 'Bunny 720p',
    url: 'https://test-streams.mux.dev/x36xhzz/url_0/193039199_mp4_h264_aac_hd_7.m3u8',
  },
  {
    title: 'Bunny 240p',
    url: 'https://test-streams.mux.dev/x36xhzz/url_2/193039199_mp4_h264_aac_ld_7.m3u8',
  },
  {
    title: 'Bunny 380p',
    url: 'https://test-streams.mux.dev/x36xhzz/url_4/193039199_mp4_h264_aac_7.m3u8',
  },
  {
    title: 'Bunny 480p',
    url: 'https://test-streams.mux.dev/x36xhzz/url_6/193039199_mp4_h264_aac_hq_7.m3u8',
  },
  {
    title: 'Bunny 1080p',
    url: 'https://test-streams.mux.dev/x36xhzz/url_8/193039199_mp4_h264_aac_fhd_7.m3u8',
  },
  {
    title: 'Bunny 720p again',
    url: 'https://test-streams.mux.dev/x36xhzz/url_0/193039199_mp4_h264_aac_hd_7.m3u8',
  },
  {
    title: 'Issue 666 short',
    url: 'https://test-streams.mux.dev/issue666/playlists/cisq0gim60007xzvi505emlxx.m3u8',
  },
  {
    title: 'Turntable 678k',
    url: 'https://test-streams.mux.dev/pts_shift/25774983_7654066_lsid3f54xlucafyahfr_1@678000p.m3u8',
  },
  {
    title: 'Broken stream',
    url: 'https://test-streams.mux.dev/fast-stream-rig/broken-stream.m3u8',
  },
  {
    title: 'Tears 1080p',
    url: 'https://test-streams.mux.dev/tos_ismc/tos_1080p/index.m3u8',
  },
  {
    title: 'ARTE China',
    url: 'https://test-streams.mux.dev/test_001/stream.m3u8',
  },
  {
    title: 'ARTE 110k',
    url: 'https://test-streams.mux.dev/test_001/stream_110k_48k_416x234.m3u8',
  },
  {
    title: 'ARTE 1000k',
    url: 'https://test-streams.mux.dev/test_001/stream_1000k_48k_640x360.m3u8',
  },
  {
    title: 'Turntable',
    url: 'https://test-streams.mux.dev/pts_shift/master.m3u8',
  },
  {
    title: 'Turntable 198k',
    url: 'https://test-streams.mux.dev/pts_shift/25774983_7654066_lsid3f54xlucafyahfr_1@198000p.m3u8',
  },
  {
    title: 'Tears fMP4',
    url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
  },
];

const PLAYER_X = 720;
const PLAYER_Y = 84;
const PLAYER_WIDTH = 960;
const PLAYER_HEIGHT = 540;
const BUTTON_HEIGHT = 36;
const BUTTON_SPACING = 5;
const BUTTON_WIDTH = 460;
const FAST_STREAM_DEBUG_ID = 'dbg_fs_hls_0518';
const ROKU_PENDING_SWITCH_FALLBACK_MS = 3500;
const PLAYBACK_STALL_RECOVERY_MS = 3500;
const PLAYBACK_STALL_POSITION_EPSILON = 0.25;

@view('FastStreamRig')
export class FastStreamRigView extends BaseExampleScreenView<FastStreamRigState> {
  @state selectedIndex = 0;
  @state playingIndex = 0;
  @state playingClipTime = 0;
  @state status = 'Idle';
  @state playlistUrl = '';
  @state playerTime = 0;
  @state manifestPreview = '';
  @state segmentPreview = '';
  @state bufferPreview = 'Waiting for player buffer data';
  @state writePreview = 'No playlist write yet';
  @observable(['streamingSegment'])
  videoPlayerState = new SharedVideoPlayerState();

  private playerTimer: unknown;
  private lastSentSegmentTime = -1;
  private latestTimeMap: LivePlaylistTimeMapEntry[] = [];
  private lastBufferDebugText = '';
  private isAutoRecentering = false;
  private isMoveIndexPending = false;
  private moveIndexRequestId = 0;
  private pendingSwitchIndex: number | undefined = undefined;
  private pendingSwitchPlaylistUrl = '';
  private pendingSwitchSawBuffering = false;
  private pendingSwitchRequiresReload = false;
  private pendingSwitchStartedAtMs = 0;
  private pendingSwitchFallbackRequested = false;
  private livePlaylistSessionId = '';
  private playlistPositionBase = 0;
  private playlistClipTimeBase = 0;
  private isRoku = AppUtils.getPlatform() === PlatformType.Roku;
  private lastErrorClipIndex = -1;
  private playbackStallStartedAtMs = 0;
  private playbackStallPosition = -1;
  private lastPlaybackStallRecoveryAtMs = 0;

  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.setFocusedSubview('fastStreamItem0');
    this.startSession();
    this.startPlayerTimer();
  }

  override onDisappear(): void {
    this.stopPlayback();
    super.onDisappear();
  }

  override onUnmount(): void {
    this.stopPlayback();
    super.onUnmount();
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.isKeyPress && keyEvent.key === Key.Down) {
      keyEvent.preventDefault = true;
      this.moveIndex(Math.min(FAST_STREAM_ITEMS.length - 1, this.selectedIndex + 1));
      return;
    }
    if (keyEvent.isKeyPress && keyEvent.key === Key.Up) {
      keyEvent.preventDefault = true;
      this.moveIndex(Math.max(0, this.selectedIndex - 1));
      return;
    }
    if (keyEvent.isKeyPress && keyEvent.key === Key.Ok) {
      keyEvent.preventDefault = true;
      this.moveIndex(this.selectedIndex);
      return;
    }
    super.onInputEvent(keyEvent);
  }

  protected override onObservableFieldUpdated(observableFieldName: string, field?: string): boolean {
    if (observableFieldName === 'videoPlayerState') {
      if (field === 'streamingSegment') {
        this.followObservedSegment(this.videoPlayerState.streamingSegment, 'streamingSegment');
        this.tryConfirmPendingSwitch('streamingSegment');
      }
    }
    return super.onObservableFieldUpdated(observableFieldName, field);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ color: '#101820', width: 1920, height: 1080 }),
      Rectangle({
        color: '#D8DEE9',
        width: PLAYER_WIDTH + 12,
        height: PLAYER_HEIGHT + 12,
      }).translation([PLAYER_X - 6, PLAYER_Y - 6]),
      Rectangle({
        color: '#000000',
        width: PLAYER_WIDTH,
        height: PLAYER_HEIGHT,
      }).translation([PLAYER_X, PLAYER_Y]),
      VideoPlayer({
        id: 'fastStreamPlayer',
        videoPlayerState: this.videoPlayerState,
        content: this.playlistUrl ? this.createVideoContentNode(this.playlistUrl) : undefined,
        mute: true,
        width: PLAYER_WIDTH,
        height: PLAYER_HEIGHT,
        control: this.videoPlayerState.control,
      }).translation([PLAYER_X, PLAYER_Y])
        .canReceiveFocus(false)
        .onStateChange((state) => {
          if (this.isMoveIndexPending && state === VideoState.Buffering) {
            this.pendingSwitchSawBuffering = true;
          }
          console.info('[FastStreamRig] Player state changed:', state);
          this.log('rig.playerStateChange', {
            state,
            control: this.videoPlayerState.control,
            position: this.videoPlayerState.position,
            duration: this.videoPlayerState.duration,
            playlistUrl: this.playlistUrl,
            selectedIndex: this.selectedIndex,
            playingIndex: this.playingIndex,
            playingClipTime: this.playingClipTime,
            pendingSwitchIndex: this.pendingSwitchIndex,
            pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
            pendingSwitchSawBuffering: this.pendingSwitchSawBuffering,
            pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
            streamingSegment: this.videoPlayerState.streamingSegment,
            downloadedSegment: this.videoPlayerState.downloadedSegment,
          });
          if (state === VideoState.Playing) {
            this.tryConfirmPendingSwitch('state-playing');
          }
          if (state === VideoState.Finished) {
            this.tryAdvanceAfterFinished('state-finished');
          }
          if (state === VideoState.Error) {
            this.maybeAutoSkipOnPlayerError('state-error');
          }
        }),
      Rectangle({
        color: '#101820',
        width: PLAYER_WIDTH,
        height: PLAYER_HEIGHT,
      }).opacity(this.shouldShowSwitchOverlay() ? 0.88 : 0)
        .translation([PLAYER_X, PLAYER_Y]),
      Label({
        text: this.switchOverlayText(),
        width: PLAYER_WIDTH,
        height: 48,
        fontKey: 'MediumBold,30',
        color: '#F8FAFC',
        horizontalAlignment: 'center',
      }).opacity(this.shouldShowSwitchOverlay() ? 1 : 0)
        .translation([PLAYER_X, PLAYER_Y + Math.floor(PLAYER_HEIGHT / 2) - 24]),
      VGroup([
          Label({
            text: 'Fast Stream',
            width: 460,
            height: 56,
            fontKey: 'LargeBold,42',
          }),
          Label({
            text: `State: ${this.status}`,
            width: 500,
            height: 42,
            fontKey: 'Medium,24',
          }),
          Label({
            text: `Target: ${this.selectedIndex}  Playing: ${this.playingIndex}  Clip: ${this.formatSeconds(this.playingClipTime)}`,
            width: 500,
            height: 42,
            fontKey: 'Medium,24',
          }),
          Label({
            text: `Player: ${this.videoPlayerState.state}  Control: ${this.videoPlayerState.control}`,
            width: 500,
            height: 42,
            fontKey: 'Medium,22',
          }),
          Label({
            text: `Position: ${this.formatSeconds(this.videoPlayerState.position)}  Duration: ${this.formatSeconds(this.videoPlayerState.duration)}`,
            width: 500,
            height: 42,
            fontKey: 'Medium,22',
          }),
          Label({
            text: this.writePreview,
            width: 500,
            height: 54,
            fontKey: 'Small,18',
            wrap: true,
            maxLines: 2,
          }),
          Label({
            text: this.playlistUrl,
            width: 500,
            height: 50,
            fontKey: 'Medium,20',
            wrap: true,
            maxLines: 2,
          }),
          Label({
            text: `${FAST_STREAM_ITEMS.length} streams loaded`,
            width: 500,
            height: 30,
            fontKey: 'Medium,20',
          }),
          Spacer({ height: 10 }),
          VGroup(
            FAST_STREAM_ITEMS.map((item, index) => Button({
              id: `fastStreamItem${index}`,
              text: `${index === this.playingIndex ? '* ' : index === this.selectedIndex ? '> ' : '  '}${item.title}`,
              isSelected: index === this.playingIndex,
              width: BUTTON_WIDTH,
              height: BUTTON_HEIGHT,
              expandOnFocus: false,
              styleKey: 'controls.Button.fastStream',
            })
              .isInitialFocus(index === 0)
              .onFocus(() => {
                if (index !== this.selectedIndex) {
                  this.moveIndex(index);
                }
              })
              .onClick(() => {
                this.moveIndex(index);
              }))
          ).itemSpacing(BUTTON_SPACING),
      ]).itemSpacing(8).translation([48, 64]),
      HGroup([
        VGroup([
          Label({
            text: 'Segment Window',
            width: 360,
            height: 36,
            fontKey: 'MediumBold,28',
          }),
          Label({
            text: this.segmentPreview,
            width: 360,
            height: 190,
            fontKey: 'Small,18',
            wrap: true,
            maxLines: 8,
          }),
        ]).itemSpacing(6),
        Spacer({ width: 20 }),
        VGroup([
          Label({
            text: 'Raw M3U8',
            width: 390,
            height: 36,
            fontKey: 'MediumBold,28',
          }),
          Label({
            text: this.manifestPreview,
            width: 390,
            height: 190,
            fontKey: 'Small,18',
            wrap: true,
            maxLines: 9,
          }),
        ]).itemSpacing(6),
        Spacer({ width: 20 }),
        VGroup([
          Label({
            text: 'Buffer Insight',
            width: 390,
            height: 36,
            fontKey: 'MediumBold,28',
          }),
          Label({
            text: this.bufferPreview,
            width: 390,
            height: 190,
            fontKey: 'Small,18',
            wrap: true,
            maxLines: 9,
          }),
        ]).itemSpacing(6),
      ]).translation([PLAYER_X, 650]),
    ];
  }

  private startSession(): void {
    this.moveIndexRequestId = this.moveIndexRequestId + 1;
    const requestId = this.moveIndexRequestId;
    this.livePlaylistSessionId = String(HsDate.now()) + '-' + String(requestId);
    this.prepareNewPlaybackPresentation();
    this.status = 'Loading manifests';
    this.log('rig.startSession', {
      requestId,
      sessionId: this.livePlaylistSessionId,
      selectedIndex: this.selectedIndex,
      streamCount: FAST_STREAM_ITEMS.length,
    });
    this.dispatch<LivePlaylistSessionResult>(LivePlaylist.SetPlaylistUrls, {
      urls: FAST_STREAM_ITEMS.map((item) => item.url),
      selectedIndex: this.selectedIndex,
      sessionId: this.livePlaylistSessionId,
      useVersionedPlaybackUrl: this.isRoku,
    }).then((result) => {
      const isStale = requestId !== this.moveIndexRequestId;
      this.log('rig.startSession.result', {
        requestId,
        isStale,
        result: this.resultSummary(result),
      });
      if (isStale) {
        return;
      }
      this.applySessionResult(result, true);
    }).catch((reason) => {
      if (requestId !== this.moveIndexRequestId) {
        return;
      }
      this.log('rig.startSession.failed', { reason: String(reason) });
      this.status = 'Failed: ' + String(reason);
    });
  }

  private moveIndex(index: number): void {
    this.moveIndexRequestId = this.moveIndexRequestId + 1;
    const requestId = this.moveIndexRequestId;
    this.log('rig.moveIndex.start', {
      requestId,
      previousSelectedIndex: this.selectedIndex,
      nextIndex: index,
      playerState: this.videoPlayerState.state,
      playerPosition: this.videoPlayerState.position,
      currentPlaylistUrl: this.playlistUrl,
    });
    this.isAutoRecentering = false;
    this.isMoveIndexPending = true;
    if (index !== this.selectedIndex) {
      this.lastErrorClipIndex = -1;
    }
    this.pendingSwitchIndex = index;
    this.pendingSwitchPlaylistUrl = '';
    this.pendingSwitchSawBuffering = false;
    this.pendingSwitchRequiresReload = false;
    this.pendingSwitchStartedAtMs = HsDate.now();
    this.pendingSwitchFallbackRequested = false;
    this.selectedIndex = index;
    this.setFocusedSubview(`fastStreamItem${index}`);
    this.status = 'Switching to ' + FAST_STREAM_ITEMS[index].title;
    const minMediaSequence = this.getNextRokuMediaSequence();
    const currentStreamingSegmentUri = this.segmentUrlFromPayload(this.videoPlayerState.streamingSegment);
    const currentDownloadedSegmentUri = this.segmentUrlFromPayload(this.videoPlayerState.downloadedSegment);
    const currentAnchorSegmentUri = currentStreamingSegmentUri || currentDownloadedSegmentUri;
    const useVersionedPlaybackUrl = this.isRoku;
    this.log('rig.moveIndex.sequence', {
      requestId,
      index,
      minMediaSequence,
      streamingSegment: this.videoPlayerState.streamingSegment,
      downloadedSegment: this.videoPlayerState.downloadedSegment,
    });
    this.log('rig.moveIndex.anchorPayload', {
      requestId,
      index,
      minMediaSequence,
      currentStreamingSegmentUri,
      currentDownloadedSegmentUri,
      currentAnchorSegmentUri,
      useVersionedPlaybackUrl,
    });
    this.dispatch<LivePlaylistSessionResult>(LivePlaylist.MoveIndex, {
      index,
      minMediaSequence,
      useVersionedPlaybackUrl,
      currentStreamingSegmentUri: currentAnchorSegmentUri,
    })
      .then((result) => {
        const isStale = requestId !== this.moveIndexRequestId;
        this.log('rig.moveIndex.result', {
          requestId,
          isStale,
          result: this.resultSummary(result),
        });
        if (isStale) {
          return;
        }
        if (result.selectedIndex !== index) {
          this.log('rig.moveIndex.skippedBroken', {
            requestId,
            requestedIndex: index,
            requestedTitle: FAST_STREAM_ITEMS[index].title,
            playableIndex: result.selectedIndex,
            playableTitle: FAST_STREAM_ITEMS[result.selectedIndex]?.title ?? '',
          });
          this.pendingSwitchIndex = result.selectedIndex;
          this.selectedIndex = result.selectedIndex;
          this.setFocusedSubview(`fastStreamItem${result.selectedIndex}`);
          this.status = 'Skipping broken: ' + FAST_STREAM_ITEMS[index].title;
        }
        const willReloadContentUrl = result.playlistUrl !== this.playlistUrl;
        this.pendingSwitchPlaylistUrl = result.playlistUrl;
        this.pendingSwitchRequiresReload = willReloadContentUrl;
        this.applySessionResult(result, false, willReloadContentUrl, 0, false);
        if (!this.isRoku) {
          this.tryConfirmPendingSwitch('web-move-result');
        }
      })
      .catch((reason) => {
        if (requestId === this.moveIndexRequestId) {
          this.clearPendingSwitch();
        }
        this.log('rig.moveIndex.failed', { requestId, reason: String(reason) });
        this.status = 'Move failed: ' + String(reason);
      });
  }

  private maybeAutoSkipOnPlayerError(reason: string): void {
    const errorCode = this.videoPlayerState.errorCode ?? 0;
    const errorMsg = this.videoPlayerState.errorMsg ?? '';
    this.log('rig.error.playerError', {
      reason,
      errorCode,
      errorMsg,
      selectedIndex: this.selectedIndex,
      playingIndex: this.playingIndex,
      playerPosition: this.videoPlayerState.position,
      streamingSegment: this.videoPlayerState.streamingSegment,
    });
    if (this.lastErrorClipIndex === this.selectedIndex) {
      return;
    }
    this.lastErrorClipIndex = this.selectedIndex;
    const fromIndex = this.selectedIndex;
    const toIndex = this.getNextPlaylistIndex(this.selectedIndex);
    if (toIndex === fromIndex) {
      this.log('rig.error.autoSkip', {
        fromIndex,
        toIndex,
        reason: 'atListEnd',
        lastErrorClipIndex: this.lastErrorClipIndex,
      });
      return;
    }
    this.log('rig.error.autoSkip', {
      fromIndex,
      toIndex,
      reason,
      lastErrorClipIndex: this.lastErrorClipIndex,
    });
    this.status = 'Skipping broken: ' + FAST_STREAM_ITEMS[fromIndex].title;
    this.moveIndex(toIndex);
  }

  private applySessionResult(
    result: LivePlaylistSessionResult,
    shouldStartPlayer: boolean,
    shouldResetPositionBase = false,
    clipTimeBase = this.playingClipTime,
    shouldConfirmPlaying = true
  ): void {
    this.log('rig.applySessionResult.start', {
      shouldStartPlayer,
      shouldResetPositionBase,
      clipTimeBase,
      previousPlaylistUrl: this.playlistUrl,
      playerState: this.videoPlayerState.state,
      playerPosition: this.videoPlayerState.position,
      shouldConfirmPlaying,
      pendingSwitchIndex: this.pendingSwitchIndex,
      pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
      pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
      result: this.resultSummary(result),
    });
    this.selectedIndex = result.selectedIndex;
    if (shouldConfirmPlaying) {
      this.playingIndex = result.selectedIndex;
    }
    if (shouldStartPlayer || shouldResetPositionBase) {
      this.playlistPositionBase = 0;
      this.playlistClipTimeBase = Math.max(0, clipTimeBase);
      if (shouldConfirmPlaying) {
        this.playingClipTime = this.playlistClipTimeBase;
      }
    } else {
      this.playlistPositionBase = Math.max(0, this.videoPlayerState.position ?? 0);
      this.playlistClipTimeBase = Math.max(0, clipTimeBase);
      if (shouldConfirmPlaying) {
        this.playingClipTime = this.playlistClipTimeBase;
      }
    }
    this.playlistUrl = result.playlistUrl;
    this.status = shouldConfirmPlaying ? `Ready: ${result.segmentCount} segments` : `Switching: ${result.segmentCount} segments`;
    this.updateManifestDebug(result, shouldStartPlayer || shouldResetPositionBase ? 0 : this.videoPlayerState.position ?? 0, shouldConfirmPlaying);
    this.updateWriteDebug(result);
    this.updateBufferDebug();
    if (shouldStartPlayer) {
      console.info('[FastStreamRig] Starting single VideoPlayer at ' + result.playlistUrl);
      this.log('rig.applySessionResult.play', {
        playlistUrl: result.playlistUrl,
        playerStateBeforePlay: this.videoPlayerState.state,
        controlBeforePlay: this.videoPlayerState.control,
      });
      this.videoPlayerState.play();
    }
  }

  private startPlayerTimer(): void {
    this.playerTimer = setInterval(() => {
      const observedPosition = this.videoPlayerState.position ?? 0;
      const nextTime = Math.floor(observedPosition);
      this.playerTime = nextTime;
      console.info('[FastStreamRig] Player tick', {
        state: this.videoPlayerState.state,
        control: this.videoPlayerState.control,
        position: this.videoPlayerState.position,
        duration: this.videoPlayerState.duration,
        bufferingStatus: this.videoPlayerState.bufferingStatus,
        decoderStats: this.videoPlayerState.decoderStats,
      });
      this.log('rig.tick', {
        state: this.videoPlayerState.state,
        control: this.videoPlayerState.control,
        position: this.videoPlayerState.position,
        duration: this.videoPlayerState.duration,
        playlistUrl: this.playlistUrl,
        selectedIndex: this.selectedIndex,
        playingIndex: this.playingIndex,
        playingClipTime: this.playingClipTime,
        pendingSwitchIndex: this.pendingSwitchIndex,
        pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
        pendingSwitchSawBuffering: this.pendingSwitchSawBuffering,
        pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
        streamingSegment: this.videoPlayerState.streamingSegment,
        downloadedSegment: this.videoPlayerState.downloadedSegment,
        bufferingStatus: this.videoPlayerState.bufferingStatus,
        playStartInfo: this.videoPlayerState.playStartInfo,
        decoderStats: this.videoPlayerState.decoderStats,
      });
      const didConfirmPendingSwitch = this.tryConfirmPendingSwitch('tick');
      if (!didConfirmPendingSwitch) {
        this.tryFallbackPendingSwitch('tick');
      }
      const playbackEntry = this.updatePlaybackMapping(nextTime, !this.isMoveIndexPending);
      this.updateBufferDebug();
      if (this.tryRecoverPlaybackStall(playbackEntry)) {
        return;
      }
      if (this.tryAdvanceAfterFinished('tick')) {
        return;
      }
      if (this.videoPlayerState.state !== VideoState.Playing && nextTime === 0) {
        this.log('rig.tick.waitingForStart', {
          state: this.videoPlayerState.state,
          control: this.videoPlayerState.control,
          position: this.videoPlayerState.position,
          duration: this.videoPlayerState.duration,
          playlistUrl: this.playlistUrl,
        });
        return;
      }
      if (playbackEntry && playbackEntry.playlistIndex !== this.selectedIndex) {
        if (this.isMoveIndexPending) {
          this.log('rig.tick.recenterSkippedPendingMove', {
            selectedIndex: this.selectedIndex,
            playbackIndex: playbackEntry.playlistIndex,
            playerPosition: this.videoPlayerState.position,
            relativePosition: this.getRelativePlaylistPosition(this.videoPlayerState.position ?? 0),
            clipTime: this.playingClipTime,
            segmentUri: playbackEntry.segmentUri,
            moveIndexRequestId: this.moveIndexRequestId,
          });
          return;
        }
        this.log('rig.tick.recenterCandidate', {
          selectedIndex: this.selectedIndex,
          playbackIndex: playbackEntry.playlistIndex,
          playerPosition: this.videoPlayerState.position,
          relativePosition: this.getRelativePlaylistPosition(this.videoPlayerState.position ?? 0),
          clipTime: this.playingClipTime,
          segmentUri: playbackEntry.segmentUri,
        });
        this.recenterOnPlayingEntry(playbackEntry, 'tick-rollover');
        return;
      }
      this.logNearEndCondition(nextTime, playbackEntry);
      if (!this.isRoku && nextTime > 0 && nextTime !== this.lastSentSegmentTime && nextTime % 2 === 0) {
        this.lastSentSegmentTime = nextTime;
        const clipTime = this.playingClipTime;
        const setPlayerTimeAnchorUri = this.segmentUrlFromPayload(this.videoPlayerState.streamingSegment);
        const requestId = this.moveIndexRequestId;
        this.dispatch<LivePlaylistSessionResult>(LivePlaylist.SetPlayerTime, {
          time: clipTime,
          currentStreamingSegmentUri: setPlayerTimeAnchorUri,
        })
          .then((result) => {
            const isStale = requestId !== this.moveIndexRequestId;
            this.log('rig.setPlayerTime.result', {
              requestId,
              isStale,
              sentClipTime: clipTime,
              result: this.resultSummary(result),
            });
            if (isStale) {
              return;
            }
            this.status = `Updated: ${result.segmentCount} segments`;
            this.applySessionResult(result, false, false, clipTime);
          })
          .catch((reason) => {
            if (requestId !== this.moveIndexRequestId) {
              return;
            }
            this.log('rig.setPlayerTime.failed', {
              requestId,
              sentClipTime: clipTime,
              reason: String(reason),
            });
            this.status = 'Time update failed: ' + String(reason);
          });
      }
    }, 1000);
  }

  private stopPlayback(): void {
    const staleRequestId = this.moveIndexRequestId + 1;
    this.moveIndexRequestId = staleRequestId;
    const sessionId = this.livePlaylistSessionId;
    this.livePlaylistSessionId = '';
    const hadPlayerTimer = this.playerTimer !== undefined;
    if (this.playerTimer) {
      clearInterval(this.playerTimer as number);
      this.playerTimer = undefined;
    }
    const hadPendingSwitch = this.isMoveIndexPending;
    this.videoPlayerState.stop();
    this.videoPlayerState.reset();
    this.clearPendingSwitch();
    this.lastErrorClipIndex = -1;
    this.clearPlaybackStallTracking();
    this.log('rig.cleanup.stopPlayback', {
      playerTimerCleared: hadPlayerTimer,
      pendingSwitchCleared: hadPendingSwitch,
      staleRequestId,
      sessionId,
    });
    this.dispatch<LivePlaylistSessionResult>(LivePlaylist.EndSession, { sessionId }).catch((reason) => {
      this.log('rig.stopPlayback.endSessionFailed', { reason: String(reason) });
      console.warn('[FastStreamRig] EndSession failed', reason);
      return {
        playlistUrl: '',
        playlistPath: '',
        playlistText: '',
        selectedIndex: this.selectedIndex,
        mediaSequence: 0,
        segmentCount: 0,
        timeMap: [],
      };
    });
  }

  private prepareNewPlaybackPresentation(): void {
    this.videoPlayerState.reset();
    this.playlistUrl = '';
    this.playerTime = 0;
    this.playingClipTime = 0;
    this.playlistPositionBase = 0;
    this.playlistClipTimeBase = 0;
    this.latestTimeMap = [];
    this.lastSentSegmentTime = -1;
    this.lastBufferDebugText = '';
    this.isAutoRecentering = false;
    this.clearPlaybackStallTracking();
    this.clearPendingSwitch();
    this.manifestPreview = 'No manifest text';
    this.segmentPreview = 'No segments in generated window';
    this.bufferPreview = 'Waiting for player buffer data';
    this.writePreview = 'No playlist write yet';
  }

  private updateManifestDebug(
    result: LivePlaylistSessionResult,
    playerPosition = this.videoPlayerState.position ?? 0,
    shouldCommitPlayback = true
  ): void {
    const timeMap: LivePlaylistTimeMapEntry[] = result.timeMap;
    this.latestTimeMap = timeMap.slice();
    this.updatePlaybackMapping(playerPosition, shouldCommitPlayback);
    const manifestText = this.readManifestText(result);
    const visibleTimeMap: LivePlaylistTimeMapEntry[] = timeMap.slice(0, 8);
    const segmentRows: string[] = visibleTimeMap.map((entry, index) => {
      return `${index + 1}. V ${this.range(entry.virtualStart, entry.virtualEnd)} | item ${entry.playlistIndex} | clip ${this.range(entry.clipStart, entry.clipEnd)} | ${this.fileName(entry.segmentUri)}`;
    });
    this.segmentPreview = segmentRows.length > 0 ? segmentRows.join('\n') : 'No segments in generated window';
    this.manifestPreview = this.previewManifest(manifestText);
    console.info('[FastStreamRig] Segment window:\n' + this.segmentPreview);
    console.info('[FastStreamRig] Manifest from ' + result.playlistPath + ':\n' + manifestText);
  }

  private updatePlaybackMapping(playerPosition: number, shouldCommitPlayback = true): LivePlaylistTimeMapEntry | undefined {
    const relativePosition = this.getRelativePlaylistPosition(playerPosition);
    const entry = this.findTimeMapEntry(relativePosition);
    if (!entry) {
      this.log('rig.playbackMapping.miss', {
        playerPosition,
        relativePosition,
        timeMapCount: this.latestTimeMap.length,
        firstEntry: this.latestTimeMap[0],
        lastEntry: this.latestTimeMap[this.latestTimeMap.length - 1],
      });
      return undefined;
    }
    const clipTime = this.getClipTimeForEntry(entry, relativePosition);
    if (shouldCommitPlayback) {
      this.playingIndex = entry.playlistIndex;
      this.playingClipTime = clipTime;
    }
    return entry;
  }

  private followObservedSegment(payload: Record<string, unknown> | undefined, reason: string): void {
    if (this.isMoveIndexPending || this.isAutoRecentering) {
      return;
    }
    const observedUrl = this.segmentUrlFromPayload(payload);
    if (!observedUrl) {
      return;
    }
    const entry = this.latestTimeMap.find((candidate) => this.segmentUrlsMatch(candidate.segmentUri, observedUrl));
    if (!entry || entry.playlistIndex === this.selectedIndex) {
      return;
    }
    const relativePosition = this.getRelativePlaylistPosition(this.videoPlayerState.position ?? 0);
    this.log('rig.passiveRollover.segment', {
      reason,
      observedUrl,
      selectedIndex: this.selectedIndex,
      playbackIndex: entry.playlistIndex,
      playerPosition: this.videoPlayerState.position,
      relativePosition,
      segmentUri: entry.segmentUri,
      streamingSegment: this.videoPlayerState.streamingSegment,
      downloadedSegment: this.videoPlayerState.downloadedSegment,
    });
    this.recenterOnPlayingEntry(entry, reason);
  }

  private recenterOnPlayingEntry(entry: LivePlaylistTimeMapEntry, reason: string): void {
    if (this.isAutoRecentering) {
      return;
    }
    this.isAutoRecentering = true;
    const relativePosition = this.getRelativePlaylistPosition(this.videoPlayerState.position ?? 0);
    const entryRelativePosition = Math.max(entry.virtualStart, Math.min(relativePosition, entry.virtualEnd));
    const clipTime = this.getClipTimeForEntry(entry, entryRelativePosition);
    const minMediaSequence = this.getNextRokuMediaSequence();
    this.selectedIndex = entry.playlistIndex;
    this.playingIndex = entry.playlistIndex;
    this.playingClipTime = clipTime;
    this.playlistPositionBase = 0;
    this.playlistClipTimeBase = clipTime;
    this.status = `Following item ${entry.playlistIndex}`;
    console.info('[FastStreamRig] Re-centering playlist on actual playback item', {
      reason,
      virtualPosition: this.videoPlayerState.position,
      relativePosition,
      entryRelativePosition,
      playlistIndex: entry.playlistIndex,
      clipTime,
      minMediaSequence,
      segmentUri: entry.segmentUri,
    });
    this.log('rig.recenter.start', {
      reason,
      playlistIndex: entry.playlistIndex,
      playerPosition: this.videoPlayerState.position,
      relativePosition,
      entryRelativePosition,
      clipTime,
      minMediaSequence,
      segmentUri: entry.segmentUri,
      streamingSegment: this.videoPlayerState.streamingSegment,
      downloadedSegment: this.videoPlayerState.downloadedSegment,
    });
    const anchorUri = this.segmentUrlFromPayload(this.videoPlayerState.streamingSegment);
    this.log('rig.passiveRollover.dispatched', {
      reason,
      playlistIndex: entry.playlistIndex,
      clipTime,
      minMediaSequence,
      anchorUri,
    });
    this.dispatch<LivePlaylistSessionResult>(LivePlaylist.MoveIndex, {
      index: entry.playlistIndex,
      time: clipTime,
      minMediaSequence,
      currentStreamingSegmentUri: anchorUri,
    })
      .then((result) => {
        const willReloadContentUrl = result.playlistUrl !== this.playlistUrl;
        this.log('rig.recenter.result', {
          reason,
          clipTime,
          willReloadContentUrl,
          result: this.resultSummary(result),
        });
        this.isAutoRecentering = false;
        this.applySessionResult(result, false, willReloadContentUrl, clipTime);
      })
      .catch((reason) => {
        this.log('rig.recenter.failed', {
          index: entry.playlistIndex,
          clipTime,
          reason: String(reason),
        });
        this.isAutoRecentering = false;
        this.status = 'Follow failed: ' + String(reason);
      });
  }

  private updateWriteDebug(result: LivePlaylistSessionResult): void {
    const write = result.writeInfo;
    const execution = result.executionInfo;
    const sinkLine = write
      ? `${write.sinkName} ${write.didWrite ? 'wrote' : 'failed'} ${write.byteLength}b`
      : 'No write info returned';
    const taskLine = execution
      ? `task=${execution.taskId} asyncTask=${execution.isAsyncManagerTask} platform=${execution.platform}`
      : 'No execution info returned';
    this.writePreview = `${sinkLine}\n${taskLine}`;
    console.info('[FastStreamRig] Playlist write/debug info', {
      write,
      execution,
    });
    this.log('rig.writeInfo', {
      playlistUrl: result.playlistUrl,
      playlistPath: result.playlistPath,
      write,
      execution,
    });
  }

  private updateBufferDebug(): void {
    const status = this.videoPlayerState.bufferingStatus ?? {};
    const position = this.videoPlayerState.position ?? 0;
    const relativePosition = this.getRelativePlaylistPosition(position);
    const playbackEntry = this.findTimeMapEntry(relativePosition);
    const bufferedAhead = this.numberFromStatus(status, 'bufferedAhead');
    const currentBufferedEnd = this.numberFromStatus(status, 'currentBufferedEnd');
    const inferredEnd = currentBufferedEnd > 0 ? currentBufferedEnd : position + bufferedAhead;
    const relativeBufferedEnd = this.getRelativePlaylistPosition(inferredEnd);
    const nativeRanges = this.formatNativeRanges(status);
    const coveredSegments = this.latestTimeMap
      .filter((entry) => entry.virtualEnd > relativePosition && entry.virtualStart <= relativeBufferedEnd)
      .slice(0, 5)
      .map((entry) => {
        const state = entry.virtualEnd <= relativeBufferedEnd ? 'buffered' : 'buffering';
        return `${state}: item ${entry.playlistIndex} ${this.range(entry.clipStart, entry.clipEnd)} ${this.fileName(entry.segmentUri)}`;
      });
    const nextSegment = this.latestTimeMap.find((entry) => entry.virtualStart > relativeBufferedEnd);
    const lines = [
      `Native: underrun=${status.isUnderrun === true} ahead=${this.formatSeconds(bufferedAhead)} pct=${this.formatPercent(status.percentage)}`,
      `Ranges: ${nativeRanges}`,
      `Playing: item=${playbackEntry?.playlistIndex ?? this.playingIndex} clip=${this.formatSeconds(this.playingClipTime)}`,
      `Virtual: pos=${this.formatSeconds(relativePosition)} end=${this.formatSeconds(relativeBufferedEnd)}`,
      ...(coveredSegments.length > 0 ? coveredSegments : ['No buffered stitched segments reported yet']),
      nextSegment ? `Next: item ${nextSegment.playlistIndex} ${this.range(nextSegment.clipStart, nextSegment.clipEnd)}` : 'Next: none in current window',
    ];
    this.bufferPreview = lines.join('\n');
    if (this.bufferPreview !== this.lastBufferDebugText) {
      this.lastBufferDebugText = this.bufferPreview;
      console.info('[FastStreamRig] Buffer insight:\n' + this.bufferPreview);
      console.info('[FastStreamRig] Native bufferingStatus', status);
      this.log('rig.buffer', {
        position,
        relativePosition,
        relativeBufferedEnd,
        playbackIndex: playbackEntry?.playlistIndex ?? this.playingIndex,
        playingClipTime: this.playingClipTime,
        pendingSwitchIndex: this.pendingSwitchIndex,
        pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
        streamingSegment: this.videoPlayerState.streamingSegment,
        downloadedSegment: this.videoPlayerState.downloadedSegment,
        bufferingStatus: status,
      });
    }
  }

  private tryConfirmPendingSwitch(reason: string): boolean {
    if (!this.isMoveIndexPending) {
      return false;
    }
    const targetIndex = this.pendingSwitchIndex ?? this.selectedIndex;
    if (this.videoPlayerState.state !== VideoState.Playing) {
      return false;
    }
    const relativePosition = this.getRelativePlaylistPosition(this.videoPlayerState.position ?? 0);
    const playbackEntry = this.findTimeMapEntry(relativePosition);
    const segmentMatch = this.isObservedSegmentForPendingSwitch();
    const confirmedEntry = this.getPendingSwitchConfirmedEntry(playbackEntry, targetIndex);
    if (this.pendingSwitchPlaylistUrl && this.playlistUrl !== this.pendingSwitchPlaylistUrl && !segmentMatch && !confirmedEntry) {
      this.log('rig.pendingSwitch.confirmBlockedUrl', {
        reason,
        pendingSwitchIndex: this.pendingSwitchIndex,
        targetIndex,
        playbackIndex: playbackEntry?.playlistIndex,
        relativePosition,
        playerPosition: this.videoPlayerState.position,
        playlistUrl: this.playlistUrl,
        pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
        pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
        streamingSegment: this.videoPlayerState.streamingSegment,
        downloadedSegment: this.videoPlayerState.downloadedSegment,
      });
      return false;
    }
    if (this.isRoku && this.pendingSwitchRequiresReload && !this.pendingSwitchSawBuffering && !segmentMatch && !confirmedEntry) {
      this.log('rig.pendingSwitch.confirmBlockedReload', {
        reason,
        pendingSwitchIndex: this.pendingSwitchIndex,
        targetIndex,
        playbackIndex: playbackEntry?.playlistIndex,
        relativePosition,
        playerPosition: this.videoPlayerState.position,
        playlistUrl: this.playlistUrl,
        pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
        pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
        streamingSegment: this.videoPlayerState.streamingSegment,
        downloadedSegment: this.videoPlayerState.downloadedSegment,
      });
      return false;
    }
    if (this.isRoku && !segmentMatch && !confirmedEntry) {
      this.log('rig.pendingSwitch.confirmBlockedSegment', {
        reason,
        pendingSwitchIndex: this.pendingSwitchIndex,
        targetIndex,
        relativePosition,
        playerPosition: this.videoPlayerState.position,
        playlistUrl: this.playlistUrl,
        pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
        pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
        streamingSegment: this.videoPlayerState.streamingSegment,
        downloadedSegment: this.videoPlayerState.downloadedSegment,
      });
      return false;
    }
    if (playbackEntry && playbackEntry.playlistIndex !== targetIndex && !confirmedEntry) {
      this.log('rig.pendingSwitch.confirmBlocked', {
        reason,
        pendingSwitchIndex: this.pendingSwitchIndex,
        targetIndex,
        playbackIndex: playbackEntry.playlistIndex,
        relativePosition,
        playerPosition: this.videoPlayerState.position,
        playlistUrl: this.playlistUrl,
        pendingSwitchPlaylistUrl: this.pendingSwitchPlaylistUrl,
        pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
        segmentMatch,
        streamingSegment: this.videoPlayerState.streamingSegment,
        downloadedSegment: this.videoPlayerState.downloadedSegment,
      });
      return false;
    }
    const confirmedIndex = confirmedEntry?.playlistIndex ?? targetIndex;
    this.log('rig.pendingSwitch.confirmed', {
      reason,
      confirmedIndex,
      pendingSwitchIndex: this.pendingSwitchIndex,
      targetIndex,
      playbackIndex: playbackEntry?.playlistIndex,
      playerPosition: this.videoPlayerState.position,
      relativePosition,
      playlistUrl: this.playlistUrl,
      pendingSwitchRequiresReload: this.pendingSwitchRequiresReload,
      segmentMatch,
      streamingSegment: this.videoPlayerState.streamingSegment,
      downloadedSegment: this.videoPlayerState.downloadedSegment,
    });
    this.clearPendingSwitch();
    this.selectedIndex = confirmedIndex;
    this.playingIndex = confirmedIndex;
    this.updatePlaybackMapping(this.videoPlayerState.position ?? 0, true);
    this.status = 'Ready: ' + FAST_STREAM_ITEMS[confirmedIndex].title;
    this.updateBufferDebug();
    return true;
  }

  private getPendingSwitchConfirmedEntry(playbackEntry: LivePlaylistTimeMapEntry | undefined, targetIndex: number): LivePlaylistTimeMapEntry | undefined {
    if (!playbackEntry) {
      return undefined;
    }
    if (playbackEntry.playlistIndex === targetIndex) {
      return playbackEntry;
    }
    if (playbackEntry.playlistIndex !== this.playingIndex) {
      return playbackEntry;
    }
    return undefined;
  }

  private clearPendingSwitch(): void {
    this.isMoveIndexPending = false;
    this.pendingSwitchIndex = undefined;
    this.pendingSwitchPlaylistUrl = '';
    this.pendingSwitchSawBuffering = false;
    this.pendingSwitchRequiresReload = false;
    this.pendingSwitchStartedAtMs = 0;
    this.pendingSwitchFallbackRequested = false;
  }

  private tryRecoverPlaybackStall(playbackEntry: LivePlaylistTimeMapEntry | undefined): boolean {
    if (!this.isRecoverablePlaybackState() || this.isMoveIndexPending || this.isAutoRecentering) {
      this.clearPlaybackStallTracking();
      return false;
    }
    const playerPosition = this.videoPlayerState.position ?? 0;
    if (this.playbackStallStartedAtMs === 0 || Math.abs(playerPosition - this.playbackStallPosition) > PLAYBACK_STALL_POSITION_EPSILON) {
      this.playbackStallStartedAtMs = HsDate.now();
      this.playbackStallPosition = playerPosition;
      return false;
    }
    const now = HsDate.now();
    const stalledMs = now - this.playbackStallStartedAtMs;
    if (stalledMs < PLAYBACK_STALL_RECOVERY_MS || now - this.lastPlaybackStallRecoveryAtMs < PLAYBACK_STALL_RECOVERY_MS) {
      return false;
    }
    const relativePosition = this.getRelativePlaylistPosition(playerPosition);
    const currentIndex = playbackEntry?.playlistIndex ?? this.playingIndex;
    const nextEntry = this.findNextDifferentEntry(relativePosition, currentIndex);
    const nextIndex = nextEntry?.playlistIndex ?? this.getNextPlaylistIndex(currentIndex);
    if (nextIndex === currentIndex) {
      this.log('rig.playbackStall.noRecoveryTarget', {
        playerPosition,
        relativePosition,
        stalledMs,
        state: this.videoPlayerState.state,
        control: this.videoPlayerState.control,
        selectedIndex: this.selectedIndex,
        playingIndex: this.playingIndex,
        playbackIndex: playbackEntry?.playlistIndex,
        currentIndex,
        timeMapCount: this.latestTimeMap.length,
        lastEntry: this.latestTimeMap[this.latestTimeMap.length - 1],
      });
      return false;
    }
    this.lastPlaybackStallRecoveryAtMs = now;
    this.clearPlaybackStallTracking(false);
    this.log('rig.playbackStall.recover', {
      playerPosition,
      relativePosition,
      stalledMs,
      state: this.videoPlayerState.state,
      control: this.videoPlayerState.control,
      selectedIndex: this.selectedIndex,
      playingIndex: this.playingIndex,
      playbackIndex: playbackEntry?.playlistIndex,
      currentIndex,
      nextIndex,
      nextTitle: FAST_STREAM_ITEMS[nextIndex]?.title ?? '',
      nextEntry,
      bufferingStatus: this.videoPlayerState.bufferingStatus,
    });
    this.status = 'Recovering stalled stream';
    this.moveIndex(nextIndex);
    return true;
  }

  private isRecoverablePlaybackState(): boolean {
    return this.videoPlayerState.control === 'play'
      && (this.videoPlayerState.state === VideoState.Playing || this.videoPlayerState.state === VideoState.Buffering);
  }

  private clearPlaybackStallTracking(clearRecoveryTime = true): void {
    this.playbackStallStartedAtMs = 0;
    this.playbackStallPosition = -1;
    if (clearRecoveryTime) {
      this.lastPlaybackStallRecoveryAtMs = 0;
    }
  }

  private findNextDifferentEntry(relativePosition: number, currentIndex: number): LivePlaylistTimeMapEntry | undefined {
    const safePosition = Math.max(0, relativePosition);
    const forwardEntry = this.latestTimeMap.find((entry) => entry.virtualStart >= safePosition && entry.playlistIndex !== currentIndex);
    if (forwardEntry) {
      return forwardEntry;
    }
    const wrapIndex = this.getNextPlaylistIndex(currentIndex);
    return this.latestTimeMap.find((entry) => entry.playlistIndex === wrapIndex)
      ?? this.latestTimeMap.find((entry) => entry.playlistIndex !== currentIndex);
  }

  private getNextPlaylistIndex(fromIndex: number): number {
    if (FAST_STREAM_ITEMS.length <= 1) {
      return fromIndex;
    }
    const safeIndex = Math.max(0, Math.min(FAST_STREAM_ITEMS.length - 1, fromIndex));
    return safeIndex + 1 < FAST_STREAM_ITEMS.length ? safeIndex + 1 : 0;
  }

  private tryFallbackPendingSwitch(reason: string): void {
    if (!this.isRoku || !this.isMoveIndexPending || this.pendingSwitchIndex === undefined) {
      return;
    }
    if (this.pendingSwitchRequiresReload || this.pendingSwitchFallbackRequested || !this.pendingSwitchPlaylistUrl) {
      return;
    }
    const elapsedMs = HsDate.now() - this.pendingSwitchStartedAtMs;
    if (elapsedMs < ROKU_PENDING_SWITCH_FALLBACK_MS) {
      return;
    }
    const index = this.pendingSwitchIndex;
    this.moveIndexRequestId = this.moveIndexRequestId + 1;
    const requestId = this.moveIndexRequestId;
    const minMediaSequence = this.getNextRokuMediaSequence();
    const currentStreamingSegmentUri = this.segmentUrlFromPayload(this.videoPlayerState.streamingSegment);
    const currentDownloadedSegmentUri = this.segmentUrlFromPayload(this.videoPlayerState.downloadedSegment);
    const currentAnchorSegmentUri = currentStreamingSegmentUri || currentDownloadedSegmentUri;
    this.pendingSwitchFallbackRequested = true;
    this.pendingSwitchRequiresReload = true;
    this.status = 'Reloading ' + FAST_STREAM_ITEMS[index].title;
    this.log('rig.pendingSwitch.fallbackReload', {
      reason,
      requestId,
      index,
      elapsedMs,
      minMediaSequence,
      playerPosition: this.videoPlayerState.position,
      playlistUrl: this.playlistUrl,
      currentStreamingSegmentUri,
      currentDownloadedSegmentUri,
      currentAnchorSegmentUri,
      streamingSegment: this.videoPlayerState.streamingSegment,
      downloadedSegment: this.videoPlayerState.downloadedSegment,
    });
    this.dispatch<LivePlaylistSessionResult>(LivePlaylist.MoveIndex, {
      index,
      minMediaSequence,
      useVersionedPlaybackUrl: true,
      currentStreamingSegmentUri: currentAnchorSegmentUri,
    })
      .then((result) => {
        const isStale = requestId !== this.moveIndexRequestId;
        this.log('rig.pendingSwitch.fallbackResult', {
          requestId,
          isStale,
          result: this.resultSummary(result),
        });
        if (isStale) {
          return;
        }
        const willReloadContentUrl = result.playlistUrl !== this.playlistUrl;
        this.pendingSwitchPlaylistUrl = result.playlistUrl;
        this.pendingSwitchRequiresReload = willReloadContentUrl;
        this.applySessionResult(result, false, willReloadContentUrl, 0, false);
      })
      .catch((reason) => {
        if (requestId === this.moveIndexRequestId) {
          this.clearPendingSwitch();
        }
        this.log('rig.pendingSwitch.fallbackFailed', {
          requestId,
          reason: String(reason),
        });
        this.status = 'Reload failed: ' + String(reason);
      });
  }

  private isObservedSegmentForPendingSwitch(): boolean {
    if (this.pendingSwitchIndex === undefined) {
      return false;
    }
    const observedUrl = this.segmentUrlFromPayload(this.videoPlayerState.streamingSegment);
    if (!observedUrl) {
      return false;
    }
    return this.latestTimeMap.some((entry) => {
      return entry.playlistIndex === this.pendingSwitchIndex
        && this.segmentUrlsMatch(entry.segmentUri, observedUrl);
    });
  }

  private getNextRokuMediaSequence(): number | undefined {
    if (!this.isRoku) {
      return undefined;
    }
    const streamingSequence = this.segmentSequenceFromPayload(this.videoPlayerState.streamingSegment);
    const downloadedSequence = this.segmentSequenceFromPayload(this.videoPlayerState.downloadedSegment);
    const maxSequence = Math.max(streamingSequence, downloadedSequence);
    if (maxSequence < 0) {
      return undefined;
    }
    return Math.floor(maxSequence) + 1;
  }

  private segmentSequenceFromPayload(payload: Record<string, unknown> | undefined): number {
    if (!payload) {
      return -1;
    }
    const value = payload.segSequence;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    return -1;
  }

  private segmentUrlFromPayload(payload: Record<string, unknown> | undefined): string {
    if (!payload) {
      return '';
    }
    const candidates = ['segUrl', 'url', 'uri', 'segmentUrl', 'segmentUri'];
    for (const key of candidates) {
      const value = payload[key];
      if (typeof value === 'string' && value.length > 0) {
        return value;
      }
    }
    return '';
  }

  private segmentUrlsMatch(expected: string, observed: string): boolean {
    if (!expected || !observed) {
      return false;
    }
    if (expected === observed) {
      return true;
    }
    return this.fileName(expected) === this.fileName(observed);
  }

  private readManifestText(result: LivePlaylistSessionResult): string {
    if (result.playlistText) return result.playlistText;
    try {
      const text = ReadAsciiFile(result.playlistPath);
      if (text) return text;
    } catch (error) {
      console.warn('[FastStreamRig] Could not read generated playlist file', error);
    }
    return result.playlistText;
  }

  private findTimeMapEntry(virtualPosition: number): LivePlaylistTimeMapEntry | undefined {
    if (this.latestTimeMap.length === 0) {
      return undefined;
    }
    const safePosition = Math.max(0, virtualPosition);
    return this.latestTimeMap.find((entry) => safePosition >= entry.virtualStart && safePosition < entry.virtualEnd)
      ?? this.latestTimeMap[this.latestTimeMap.length - 1];
  }

  private getRelativePlaylistPosition(playerPosition: number): number {
    return Math.max(0, playerPosition - this.playlistPositionBase);
  }

  private getClipTimeForEntry(entry: LivePlaylistTimeMapEntry, relativePosition: number): number {
    const entryOffset = Math.max(0, relativePosition - entry.virtualStart);
    if (entry.virtualStart === 0 && entry.playlistIndex === this.selectedIndex) {
      return this.playlistClipTimeBase + entryOffset;
    }
    return entry.clipStart + entryOffset;
  }

  private createVideoContentNode(url: string): ISGNContentNode {
    this.log('rig.createVideoContentNode', {
      url,
      streamFormat: MediaType.HLS,
    });
    const videoContent = CreateObject<ISGNContentNode>('roSGNode', 'ContentNode');
    videoContent.url = url;
    videoContent.streamFormat = MediaType.HLS;
    return videoContent;
  }

  private previewManifest(text: string): string {
    if (!text) return 'No manifest text';
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    return lines.slice(0, 14).join('\n');
  }

  private shouldShowSwitchOverlay(): boolean {
    return this.isRoku
      && this.isMoveIndexPending
      && (this.pendingSwitchPlaylistUrl.length === 0
        || this.pendingSwitchRequiresReload
        || this.pendingSwitchSawBuffering
        || this.videoPlayerState.state === VideoState.Buffering);
  }

  private switchOverlayText(): string {
    if (this.pendingSwitchIndex === undefined) {
      return 'Switching stream';
    }
    return 'Switching to ' + FAST_STREAM_ITEMS[this.pendingSwitchIndex].title;
  }

  private range(start: number, endTime: number): string {
    return `${this.formatSeconds(start)}-${this.formatSeconds(endTime)}`;
  }

  private formatSeconds(value: number | undefined): string {
    if (value === undefined || isNaN(value)) return '--';
    return `${value.toFixed(1) || '0.0'}s`;
  }

  private formatPercent(value: unknown): string {
    return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(0) || '0'}%` : '--';
  }

  private numberFromStatus(status: Record<string, unknown>, key: string): number {
    const value = status[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
  }

  private formatNativeRanges(status: Record<string, unknown>): string {
    const ranges = Array.isArray(status.ranges) ? status.ranges : [];
    if (ranges.length === 0) return 'none';
    return ranges.slice(0, 3).map((range: unknown) => {
      const entry = range && typeof range === 'object' && !Array.isArray(range) ? range : {};
      const start = 'start' in entry && typeof entry.start === 'number' ? entry.start : undefined;
      const endTime = 'end' in entry && typeof entry.end === 'number' ? entry.end : undefined;
      return `${this.formatSeconds(start)}-${this.formatSeconds(endTime)}`;
    }).join(', ');
  }

  private fileName(uri: string): string {
    const clean = uri.split('?')[0];
    const index = clean.lastIndexOf('/');
    return index >= 0 ? clean.substring(index + 1) : clean;
  }

  private resultSummary(result: LivePlaylistSessionResult): Record<string, unknown> {
    return {
      playlistUrl: result.playlistUrl,
      playlistPath: result.playlistPath,
      selectedIndex: result.selectedIndex,
      segmentCount: result.segmentCount,
      timeMapCount: result.timeMap.length,
      firstEntry: result.timeMap[0],
      lastEntry: result.timeMap[result.timeMap.length - 1],
      writeInfo: result.writeInfo,
      executionInfo: result.executionInfo,
      playlistHead: this.previewManifest(result.playlistText),
    };
  }

  private logNearEndCondition(nextTime: number, playbackEntry: LivePlaylistTimeMapEntry | undefined): void {
    const duration = this.videoPlayerState.duration ?? 0;
    if (duration <= 0) {
      return;
    }
    const remaining = duration - nextTime;
    if (remaining > 3 && this.videoPlayerState.state !== VideoState.Finished) {
      return;
    }
    this.log('rig.nearEnd', {
      state: this.videoPlayerState.state,
      control: this.videoPlayerState.control,
      position: this.videoPlayerState.position,
      nextTime,
      duration,
      remaining,
      selectedIndex: this.selectedIndex,
      playingIndex: this.playingIndex,
      playbackIndex: playbackEntry?.playlistIndex,
      playingClipTime: this.playingClipTime,
      timeMapCount: this.latestTimeMap.length,
      lastEntry: this.latestTimeMap[this.latestTimeMap.length - 1],
      playlistUrl: this.playlistUrl,
    });
  }

  private tryAdvanceAfterFinished(reason: string): boolean {
    if (this.videoPlayerState.state !== VideoState.Finished) {
      return false;
    }
    if (this.isMoveIndexPending || this.isAutoRecentering) {
      return false;
    }
    const nextIndex = this.getNextPlaylistIndex(this.playingIndex);
    if (nextIndex === this.playingIndex) {
      this.log('rig.finished.autoAdvanceSkipped', {
        reason,
        selectedIndex: this.selectedIndex,
        playingIndex: this.playingIndex,
        position: this.videoPlayerState.position,
        duration: this.videoPlayerState.duration,
        playlistUrl: this.playlistUrl,
      });
      return false;
    }
    this.log('rig.finished.autoAdvance', {
      reason,
      fromIndex: this.playingIndex,
      selectedIndex: this.selectedIndex,
      toIndex: nextIndex,
      position: this.videoPlayerState.position,
      duration: this.videoPlayerState.duration,
      playlistUrl: this.playlistUrl,
    });
    this.moveIndex(nextIndex);
    return true;
  }

  private log(message: string, data: Record<string, unknown>): void {
    console.info('[FSHLS ' + FAST_STREAM_DEBUG_ID + '] ' + message + ' ' + JSON.stringify(data));
  }
}
