/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

// Critical: file-level platform mocks to avoid IDE resolution issues
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { isAtLiveEdge, SharedVideoPlayerState } from './SharedVideoPlayerState';
import { VideoControl, VideoErrorCode, VideoState } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../../lib/test-utils';
import { HsAction } from '../../action/Action';
import { ActionState, BaseActionType } from '../../action/action-api';

describe('SharedVideoPlayerState.reset', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        developerUtils: { getFlag: vi.fn() },
      },
      __hs_ioc: { resolve: vi.fn().mockReturnValue(undefined) },
    });
    // setInterval / clearInterval need to be real for the auto-seek timer test
    (global as any).CreateObject = vi.fn().mockReturnValue({});
  });

  let state: SharedVideoPlayerState;

  beforeEach(() => {
    state = new SharedVideoPlayerState();
  });

  it('completes cold observable initialization before timeline peers have defaults', () => {
    const entries: Array<{ name: string; locked: boolean | undefined; live: boolean | undefined; seeking: boolean | undefined }> = [];
    const setField = SharedVideoPlayerState.prototype.setField;
    const spy = vi.spyOn(SharedVideoPlayerState.prototype, 'setField').mockImplementation(function(this: SharedVideoPlayerState, name, value) {
      entries.push({ name, locked: this.isPlayerLocked, live: this.isLive, seeking: this.isSeeking });
      return setField.call(this, name, value);
    });
    try {
      const cold = new SharedVideoPlayerState();
      expect(entries[0]).toEqual({ name: 'isPlayerLocked', locked: undefined, live: undefined, seeking: undefined });
      expect(entries.find(entry => entry.name === 'position')).toMatchObject({ live: undefined, seeking: undefined });
      expect(entries.find(entry => entry.name === 'duration')).toMatchObject({ live: undefined, seeking: undefined });
      expect(cold).toMatchObject({
        isPlayerLocked: false, isLive: false, isSeeking: false, isAtLiveEdge: false,
        position: 0, duration: 0, control: VideoControl.None, state: VideoState.None,
        playbackSpeed: 1, subtitleTrack: '', audioTrack: '', contentIsPlaylist: false,
      });
      cold.duration = 120;
      cold.position = 30;
      cold.play();
      expect(cold.control).toBe(VideoControl.Play);
      expect(cold.isAtLiveEdge).toBe(false);
      cold.isLive = true;
      cold.position = 110;
      expect(cold.isAtLiveEdge).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('hands playback to a task without resuming an active seek or replaying locked controls', () => {
    vi.useFakeTimers();
    state.duration = 300;
    state.position = 60;
    state.setAutoSeekEnabled(true);
    state.autoSeekSpeed = 2;
    const resume = vi.spyOn(state, 'resume');
    state.beginExternalPlayback('session-1:ad-1');
    expect(state.isSeeking).toBe(false);
    expect(state.autoSeekSpeed).toBe(0);
    expect(resume).not.toHaveBeenCalled();

    state.play();
    state.stop();
    state.seek = 90;
    state.fastForward();
    state.subtitleTrack = 'ad-subtitles';
    state.playbackSpeed = 2;
    vi.advanceTimersByTime(1000);
    expect(state.position).toBe(60);
    expect(state.control).toBe(VideoControl.None);
    expect(state.seek).toBeUndefined();
    expect(state.subtitleTrack).toBe('');
    expect(state.playbackSpeed).toBe(1);
    expect(state.endExternalPlayback('session-1:ad-1')).toBe(true);
    expect(state.control).toBe(VideoControl.None);
    state.play();
    expect(state.control).toBe(VideoControl.Play);
    vi.useRealTimers();
  });

  it('does not let an old ad release ownership of a newer session', () => {
    state.beginExternalPlayback('session-1:ad-1');
    state.beginExternalPlayback('session-2:ad-1');
    expect(state.endExternalPlayback('session-1:ad-1')).toBe(false);
    expect(state.isPlayerLocked).toBe(true);
    expect(state.endExternalPlayback('session-2:ad-1')).toBe(true);
    expect(state.isPlayerLocked).toBe(false);
  });

  it('keeps native ad completion from settling the content action', () => {
    state.sourceAction = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);
    state.state = VideoState.Playing;
    state.beginExternalPlayback('session-1:ad-1');
    state.updatePlayerState(VideoState.Stopped);
    state.updatePlayerState(VideoState.Finished);
    expect(state.state).toBe(VideoState.Playing);
    expect(state.sourceAction.finishState).toBe(ActionState.Pending);
    state.endExternalPlayback('session-1:ad-1');
    state.deferPlaybackCompletion = true;
    state.updatePlayerState(VideoState.Stopped);
    state.updatePlayerState(VideoState.Finished);
    expect(state.sourceAction.finishState).toBe(ActionState.Pending);
    state.deferPlaybackCompletion = false;
    state.updatePlayerState(VideoState.Finished);
    expect(state.sourceAction.finishState).toBe(ActionState.Completed);
  });

  it('does not mutate the content node through live-edge seeking while a task owns it', () => {
    const content = { playStart: 12 };
    state.rokuContentNode = content as any;
    state.beginExternalPlayback('session-1:ad-1');
    state.goToLiveEdge();
    expect(content.playStart).toBe(12);
  });

  it('clears ownership and all locked playback settings when reused', () => {
    state.subtitleTrack = 'en';
    state.playbackSpeed = 2;
    state.contentIsPlaylist = true;
    state.beginExternalPlayback('session-1:ad-1');
    state.deferPlaybackCompletion = true;
    state.reset();
    expect(state.isPlayerLocked).toBe(false);
    expect(state.deferPlaybackCompletion).toBe(false);
    expect(state.endExternalPlayback('session-1:ad-1')).toBe(false);
    expect(state.subtitleTrack).toBe('');
    expect(state.playbackSpeed).toBe(1);
    expect(state.contentIsPlaylist).toBe(false);
  });

  it('returns every @observableField to its construction default', () => {
    // Dirty every field first
    state.position = 1234;
    state.duration = 5678;
    state.seek = 42;
    state.isSeeking = true;
    state.isPlaybackStarted = true;
    state.control = VideoControl.Play;
    state.state = VideoState.Playing;
    state.contentIsPlaylist = true;
    state.contentIndex = 2;
    state.nextContentIndex = 3;
    state.isLive = true;
    state.isAtLiveEdge = true;
    state.autoSeekSpeed = 3;
    state.isAutoHideAvailable = true;
    state.currentSubtitleTrack = 'en';
    state.subtitleTrack = 'en';
    state.availableSubtitleTracks = [{ TrackName: 'en', Language: 'en' } as any];
    state.currentAudioTrack = 'en';
    state.audioTrack = 'en';
    state.availableAudioTracks = [{ TrackName: 'en', Language: 'en' } as any];
    state.thumbnailTiles = { stale: true } as any;
    state.errorCode = VideoErrorCode.UnknownError;
    state.errorMsg = 'stale error message';
    state.errorStr = 'stale error string';
    state.errorInfo = { stale: true };

    state.reset();

    expect(state.position).toBe(0);
    expect(state.duration).toBe(0);
    expect(state.seek).toBeUndefined();
    expect(state.isSeeking).toBe(false);
    expect(state.isPlaybackStarted).toBe(false);
    expect(state.control).toBe(VideoControl.None);
    expect(state.state).toBe(VideoState.None);
    expect(state.contentIsPlaylist).toBe(false);
    expect(state.contentIndex).toBeUndefined();
    expect(state.nextContentIndex).toBeUndefined();
    expect(state.isLive).toBe(false);
    expect(state.isAtLiveEdge).toBe(false);
    expect(state.autoSeekSpeed).toBe(0);
    expect(state.isAutoHideAvailable).toBe(false);
    expect(state.currentSubtitleTrack).toBe('');
    expect(state.subtitleTrack).toBe('');
    expect(state.availableSubtitleTracks).toEqual([]);
    expect(state.currentAudioTrack).toBe('');
    expect(state.audioTrack).toBe('');
    expect(state.availableAudioTracks).toEqual([]);
    expect(state.thumbnailTiles).toEqual({});
    expect(state.errorCode).toBeUndefined();
    expect(state.errorMsg).toBeUndefined();
    expect(state.errorStr).toBeUndefined();
    expect(state.errorInfo).toBeUndefined();
  });

  it('nulls rokuContentNode and sourceAction', () => {
    state.rokuContentNode = { id: 'stale' } as any;
    state.sourceAction = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);

    state.reset();

    expect(state.rokuContentNode).toBeUndefined();
    expect(state.sourceAction).toBeUndefined();
  });

  it('clears autoSeekTimer and calls clearInterval when a timer is active', () => {
    const clearIntervalSpy = vi.spyOn(global, 'clearInterval');
    state.setAutoSeekEnabled(true);
    // setAutoSeekEnabled schedules a setInterval — confirm it's set
    expect((state as any).autoSeekTimer).toBeDefined();

    state.reset();

    expect(clearIntervalSpy).toHaveBeenCalled();
    expect((state as any).autoSeekTimer).toBeUndefined();
    expect((state as any).autoSeekEnabled).toBe(false);
    expect(state.autoSeekSpeed).toBe(0);

    clearIntervalSpy.mockRestore();
  });

  it('leaves isSeeking === false even when called mid-seek', () => {
    state.duration = 100;
    state.startSeek();
    expect(state.isSeeking).toBe(true);

    state.reset();

    expect(state.isSeeking).toBe(false);
  });

  it('preserves object identity so bound observers survive the reset', () => {
    const originalRef = state;
    originalRef.position = 99;

    state.reset();

    expect(state).toBe(originalRef);
    expect(state.position).toBe(0);
  });

  it('emits a final VideoControl.Stop before wiping control when playback is active', () => {
    const controlValues: VideoControl[] = [];
    const owner = { _hid: 'testOwner' };
    state.addObserver('control', owner as any, () => controlValues.push(state.control));
    state.control = VideoControl.Play;
    controlValues.length = 0; // don't count the Play

    state.reset();

    expect(controlValues).toEqual([VideoControl.Stop, VideoControl.None]);
    expect(state.control).toBe(VideoControl.None);
  });

  it('skips the intermediate Stop when nothing was playing', () => {
    const controlValues: VideoControl[] = [];
    const owner = { _hid: 'testOwner' };
    state.addObserver('control', owner as any, () => controlValues.push(state.control));

    // control starts at None — reset should only emit the reassignment, not a phantom Stop
    state.reset();

    expect(controlValues).not.toContain(VideoControl.Stop);
    expect(state.control).toBe(VideoControl.None);
  });

  it('marks a pending sourceAction finishState=Completed before nulling it', () => {
    const action = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);
    state.sourceAction = action;
    expect(action.finishState).toBe(ActionState.Pending);

    state.reset();

    expect(action.finishState).toBe(ActionState.Completed);
    expect(state.sourceAction).toBeUndefined();
  });

  it('does not double-complete an already-completed sourceAction', () => {
    const action = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);
    action.setFinishState(ActionState.Completed);
    const setFinishSpy = vi.spyOn(action, 'setFinishState');
    state.sourceAction = action;

    state.reset();

    expect(setFinishSpy).not.toHaveBeenCalled();
    expect(state.sourceAction).toBeUndefined();
  });

  it('marks sourceAction finishState=Failed when playback enters error state', () => {
    const action = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);
    state.errorCode = VideoErrorCode.UnknownError;
    state.errorMsg = 'mediakeys is not supported';
    state.errorStr = 'DRM NOT SUPPORTED ON WEB';
    state.sourceAction = action;

    state.updatePlayerState(VideoState.Error);

    expect(action.finishState).toBe(ActionState.Failed);
    expect(action.payload?.playbackError).toEqual({
      code: VideoErrorCode.UnknownError,
      message: 'mediakeys is not supported',
      errorString: 'DRM NOT SUPPORTED ON WEB',
    });
  });

  it('updates sourceAction playbackError details when error fields arrive after error state', () => {
    const action = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);
    state.sourceAction = action;

    state.updatePlayerState(VideoState.Error);
    state.errorMsg = 'mediakeys is not supported';
    state.errorStr = 'DRM NOT SUPPORTED ON WEB';
    state.errorCode = VideoErrorCode.UnknownError;

    expect(action.finishState).toBe(ActionState.Failed);
    expect(action.payload?.playbackError).toEqual({
      code: VideoErrorCode.UnknownError,
      message: 'mediakeys is not supported',
      errorString: 'DRM NOT SUPPORTED ON WEB',
    });
  });

  it('marks sourceAction finishState=Completed when playback stops normally', () => {
    const action = new HsAction<BaseActionType>({ actionType: BaseActionType.Play } as any);
    state.sourceAction = action;

    state.updatePlayerState(VideoState.Stopped);

    expect(action.finishState).toBe(ActionState.Completed);
  });

  it('is a safe no-op on a freshly-constructed instance', () => {
    const clearIntervalSpy = vi.spyOn(global, 'clearInterval');
    const fresh = new SharedVideoPlayerState();

    expect(() => fresh.reset()).not.toThrow();
    expect(clearIntervalSpy).not.toHaveBeenCalled(); // no timer existed
    expect(fresh.position).toBe(0);
    expect(fresh.control).toBe(VideoControl.None);
    expect(fresh.state).toBe(VideoState.None);

    clearIntervalSpy.mockRestore();
  });

  it('supports repeatable playlist skip commands with an optional target index', () => {
    const controls: VideoControl[] = [];
    const owner = { _hid: 'repeatSkipOwner' };
    state.addObserver('control', owner as any, () => controls.push(state.control));

    state.skipcontent(2);

    expect(state.nextContentIndex).toBe(2);
    expect(state.control).toBe(VideoControl.SkipContent);

    state.skipToContentIndex(4);

    expect(state.nextContentIndex).toBe(4);
    expect(state.control).toBe(VideoControl.SkipContent);
    expect(controls).toEqual([VideoControl.SkipContent, VideoControl.SkipContent]);
  });

  it('onWillReuse delegates to reset so InstancePool pops start clean', () => {
    // HsObservable implements IReusable; if anyone ever pools SharedVideoPlayerState,
    // onWillReuse must produce the same fresh-instance state as reset().
    state.position = 42;
    state.control = VideoControl.Play;
    state.currentSubtitleTrack = 'en';

    state.onWillReuse();

    expect(state.position).toBe(0);
    expect(state.control).toBe(VideoControl.None);
    expect(state.currentSubtitleTrack).toBe('');
  });

  it('is idempotent when called twice in a row', () => {
    state.position = 42;
    state.duration = 100;
    state.control = VideoControl.Play;
    state.isPlaybackStarted = true;
    state.currentSubtitleTrack = 'en';

    state.reset();
    const firstSnapshot = {
      position: state.position,
      duration: state.duration,
      control: state.control,
      state: state.state,
      isPlaybackStarted: state.isPlaybackStarted,
      currentSubtitleTrack: state.currentSubtitleTrack,
      autoSeekSpeed: state.autoSeekSpeed,
    };

    state.reset();
    const secondSnapshot = {
      position: state.position,
      duration: state.duration,
      control: state.control,
      state: state.state,
      isPlaybackStarted: state.isPlaybackStarted,
      currentSubtitleTrack: state.currentSubtitleTrack,
      autoSeekSpeed: state.autoSeekSpeed,
    };

    expect(secondSnapshot).toEqual(firstSnapshot);
  });
});

describe('SharedVideoPlayerState playback controls', () => {
  let state: SharedVideoPlayerState;

  beforeEach(() => {
    vi.useFakeTimers();
    state = new SharedVideoPlayerState();
    state.duration = 330;
  });

  afterEach(() => {
    state.reset();
    vi.useRealTimers();
  });

  it('resolves when the cast picker is unavailable', async () => {
    await expect(state.openCastPicker()).resolves.toBeUndefined();
  });

  it('opens the cast picker immediately and waits for it to finish', async () => {
    let finish!: () => void;
    state.showCastPicker = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const completed = vi.fn();
    const result = state.openCastPicker().then(completed);
    expect(state.showCastPicker).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(completed).not.toHaveBeenCalled();
    finish();
    await result;
    expect(completed).toHaveBeenCalledWith(undefined);
  });

  it('passes through a cast picker rejection', async () => {
    const error = new Error('Cast picker failed');
    state.showCastPicker = () => Promise.reject(error);
    await expect(state.openCastPicker()).rejects.toBe(error);
  });

  it('rejects when the cast picker throws synchronously', async () => {
    const error = new Error('Cast picker failed');
    state.showCastPicker = () => { throw error; };
    await expect(state.openCastPicker()).rejects.toBe(error);
  });

  it('delivers repeated seeks to the same target after playback advances', () => {
    const seeks: Array<number | undefined> = [];
    const owner = { id: 'repeated-seek-observer', _hid: 'repeated-seek-observer' };
    state.addObserver('seek', owner, () => seeks.push(state.seek));

    state.position = state.duration;
    state.updatePlayerState(VideoState.Finished);
    state.seekTo(0);
    state.endSeek();
    expect(seeks).toEqual([1]);

    state.updatePlayerState(VideoState.Playing);
    state.position = 30;
    state.position = state.duration;
    state.updatePlayerState(VideoState.Finished);
    state.seekTo(0);
    state.endSeek();
    expect(seeks).toEqual([1, 1]);

    state.beginExternalPlayback('repeated-seek-ad');
    seeks.length = 0;
    state.seekTo(0);
    state.endSeek();
    state.seek = 1;
    expect(seeks).toEqual([]);
    expect(state.endExternalPlayback('repeated-seek-ad')).toBe(true);
    expect(seeks.every(value => value === undefined)).toBe(true);
    state.removeObservers(owner);
  });

  it('keeps auto-seek anchored when the renderer reports a stale position', () => {
    state.position = 120;

    state.fastForward();
    state.position = 0;
    vi.advanceTimersByTime(250);
    state.accept();

    expect(state.position).toBe(126);
    expect(state.seek).toBe(126);
    expect(state.isSeeking).toBe(false);
  });

  it('preserves a pending seek resume command when play/pause is pressed while buffering', () => {
    state.position = 75.5;
    state.state = VideoState.Buffering;
    state.control = VideoControl.Resume;
    state.seek = 75.5;

    state.togglePlayPause();

    expect(state.control).toBe(VideoControl.Resume);
    expect(state.seek).toBe(75.5);
    expect(state.position).toBe(75.5);
  });

  it.each([VideoState.Stopping, VideoState.Error])(
    'ignores ordinary play/pause input while playback is %s',
    (videoState) => {
      state.state = videoState;
      state.control = VideoControl.Stop;

      state.togglePlayPause();

      expect(state.control).toBe(VideoControl.Stop);
    }
  );

  it('accepts active auto-seek and resumes when play/pause is pressed while buffering', () => {
    state.position = 120;
    state.fastForward();
    vi.advanceTimersByTime(250);
    state.state = VideoState.Buffering;

    state.togglePlayPause();

    expect(state.position).toBe(126);
    expect(state.seek).toBe(126);
    expect(state.control).toBe(VideoControl.Resume);
    expect(state.isSeeking).toBe(false);
    expect(state.autoSeekSpeed).toBe(0);
  });
});

describe('SharedVideoPlayerState live timeline', () => {
  it('treats an unavailable live timeline as the semantic live edge', () => {
    expect(isAtLiveEdge(true, false, 0, 0, 30)).toBe(true);
    expect(isAtLiveEdge(true, false, Number.NaN, Number.NaN, 30)).toBe(true);
    expect(isAtLiveEdge(true, false, Number.POSITIVE_INFINITY, 0, 30)).toBe(true);
  });

  it('distinguishes a seekable DVR offset from the live edge', () => {
    expect(isAtLiveEdge(true, false, 600, 480, 30)).toBe(false);
    expect(isAtLiveEdge(true, false, 600, 575, 30)).toBe(true);
    expect(isAtLiveEdge(true, true, 600, 600, 30)).toBe(false);
    expect(isAtLiveEdge(false, false, 600, 600, 30)).toBe(false);
  });

  it('computes live-edge state from the incoming observable value without a one-event lag', () => {
    const state = new SharedVideoPlayerState();

    state.isLive = true;
    expect(state.isAtLiveEdge).toBe(true);

    state.duration = 600;
    state.position = 480;
    expect(state.isAtLiveEdge).toBe(false);

    state.position = 590;
    expect(state.isAtLiveEdge).toBe(true);

    state.isSeeking = true;
    expect(state.isAtLiveEdge).toBe(false);
  });

  it('does not leave a confirmed live edge when duration arrives before its matching position', () => {
    const state = new SharedVideoPlayerState();

    state.isLive = true;
    expect(state.isAtLiveEdge).toBe(true);

    state.duration = 600;
    expect(state.isAtLiveEdge).toBe(true);

    state.position = 480;
    expect(state.isAtLiveEdge).toBe(false);
  });
});
