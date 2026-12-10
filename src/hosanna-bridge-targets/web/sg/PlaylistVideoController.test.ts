import { describe, expect, it, vi } from 'vitest';
import {
  PlaylistVideoController,
  PlaylistVideoSlot,
  PlaylistVideoSlotCallbacks,
  PlaylistVideoSlotLoadOptions,
  PlaylistVideoSlotRole,
  PlaylistVideoSlotSnapshot,
} from './PlaylistVideoController';
import { ISGNContentNode, VideoCaptionMode, VideoControl, VideoErrorCode, VideoState } from '../../common/sg-api';

class TestSlot implements PlaylistVideoSlot {
  role: PlaylistVideoSlotRole = 'idle';
  contentIndex = -1;
  content?: ISGNContentNode;
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  stop = vi.fn();
  seek = vi.fn();
  applyOptions = vi.fn();
  destroy = vi.fn().mockResolvedValue(undefined);
  load = vi.fn().mockImplementation(async (content: ISGNContentNode, contentIndex: number, role: PlaylistVideoSlotRole) => {
    this.content = content;
    this.contentIndex = contentIndex;
    this.role = role;
  });

  constructor(readonly callbacks: PlaylistVideoSlotCallbacks<TestSlot>) { }

  setRole(role: PlaylistVideoSlotRole): void {
    this.role = role;
  }

  getSnapshot(): PlaylistVideoSlotSnapshot {
    return {
      state: VideoState.Stopped,
      position: 0,
      duration: 0,
      bufferingStatus: {},
      decoderStats: {},
      thumbnailTiles: {},
      streamingSegment: {},
      downloadedSegment: {},
      availableSubtitleTracks: [],
      currentSubtitleTrack: '',
      availableAudioTracks: [],
      currentAudioTrack: '',
      errorCode: VideoErrorCode.NoError,
    };
  }
}

function makeItems(count: number): ISGNContentNode[] {
  return Array.from({ length: count }, (_, index) => ({
    url: `https://example.com/${index}.m3u8`,
    title: `Item ${index}`,
  } as ISGNContentNode));
}

function makeHarness(items = makeItems(4)) {
  let contentIndex: number | undefined;
  let nextContentIndex: number | undefined;
  let loop = false;
  let control = VideoControl.None;
  const slots: TestSlot[] = [];
  const appliedSnapshots: PlaylistVideoSlotSnapshot[] = [];
  const appliedErrors: Array<{ slot: TestSlot; ignored: number }> = [];
  const states: VideoState[] = [];
  const options: PlaylistVideoSlotLoadOptions = {
    mute: false,
    loop: false,
    globalCaptionMode: VideoCaptionMode.Off,
    suppressCaptions: false,
    subtitleTrack: '',
    audioTrack: '',
    playbackSpeed: 1,
  };
  const controller = new PlaylistVideoController<TestSlot>({
    slotCount: 3,
    getContentIndex: () => contentIndex,
    setContentIndex: (index) => { contentIndex = index; },
    getNextContentIndex: () => nextContentIndex,
    setNextContentIndex: (index) => { nextContentIndex = index; },
    getLoop: () => loop,
    getControl: () => control,
    getItems: () => items,
    getOptions: () => options,
    createSlot: (callbacks) => {
      const slot = new TestSlot(callbacks);
      slots.push(slot);
      return slot;
    },
    applySnapshot: (snapshot) => appliedSnapshots.push(snapshot),
    setPlayerState: (state) => states.push(state),
    applyError: (slot, _error, ignored) => appliedErrors.push({ slot, ignored }),
  });
  return {
    controller,
    slots,
    appliedSnapshots,
    appliedErrors,
    states,
    get contentIndex() { return contentIndex; },
    set contentIndex(value: number | undefined) { contentIndex = value; },
    get nextContentIndex() { return nextContentIndex; },
    set nextContentIndex(value: number | undefined) { nextContentIndex = value; },
    set loop(value: boolean) { loop = value; },
    set control(value: VideoControl) { control = value; },
  };
}

describe('PlaylistVideoController', () => {
  it('assigns active and warm slots from the current playlist index', async () => {
    const h = makeHarness();

    await h.controller.configure();

    expect(h.controller.slots).toHaveLength(3);
    expect(h.contentIndex).toBe(0);
    expect(h.nextContentIndex).toBe(-1);
    expect(h.controller.slots.map((slot) => slot.contentIndex)).toEqual([0, 1, 2]);
    expect(h.controller.slots.map((slot) => slot.role)).toEqual(['active', 'warm', 'warm']);
  });

  it('does not publish a preparatory Stopped snapshot before pending playback starts', async () => {
    const h = makeHarness();
    h.control = VideoControl.Play;
    h.controller.ensureSlotCount(3);
    const activeSlot = h.controller.slots[0];
    activeSlot.load.mockImplementation(async (content: ISGNContentNode, contentIndex: number, role: PlaylistVideoSlotRole) => {
      activeSlot.content = content;
      activeSlot.contentIndex = contentIndex;
      activeSlot.role = role;
      activeSlot.callbacks.onSnapshot?.(activeSlot, activeSlot.getSnapshot());
    });

    await h.controller.configure();

    expect(activeSlot.play).toHaveBeenCalledOnce();
    expect(h.appliedSnapshots).toEqual([]);

    const playingSnapshot = { ...activeSlot.getSnapshot(), state: VideoState.Playing };
    activeSlot.callbacks.onSnapshot?.(activeSlot, playingSnapshot);
    expect(h.appliedSnapshots).toEqual([playingSnapshot]);
  });

  it('keeps the initial Stopped snapshot when playback was not requested', async () => {
    const h = makeHarness();

    await h.controller.configure();

    expect(h.appliedSnapshots).toEqual([expect.objectContaining({ state: VideoState.Stopped })]);
  });

  it('publishes Stopped after an explicit stop clears playback intent', async () => {
    const h = makeHarness();
    h.control = VideoControl.Play;
    await h.controller.configure();
    const activeSlot = h.controller.activeSlot!;
    activeSlot.stop.mockImplementation(() => {
      activeSlot.callbacks.onSnapshot?.(activeSlot, activeSlot.getSnapshot());
    });
    h.control = VideoControl.Stop;

    h.controller.stop();

    expect(h.appliedSnapshots).toEqual([expect.objectContaining({ state: VideoState.Stopped })]);
    expect(h.states).toContain(VideoState.Stopped);
  });

  it('promotes a prepared warm slot and resets nextContentIndex', async () => {
    const h = makeHarness();
    await h.controller.configure();

    h.nextContentIndex = 2;
    h.controller.skip();
    await Promise.resolve();
    await Promise.resolve();

    expect(h.contentIndex).toBe(2);
    expect(h.nextContentIndex).toBe(-1);
    expect(h.controller.activeSlot?.contentIndex).toBe(2);
  });

  it('finishes at playlist end when loop is false', async () => {
    const h = makeHarness(makeItems(2));
    h.contentIndex = 1;
    await h.controller.configure();

    h.controller.skip();

    expect(h.nextContentIndex).toBe(-1);
    expect(h.states).toContain(VideoState.Finished);
  });

  it('wraps at playlist end when loop is true', async () => {
    const h = makeHarness(makeItems(2));
    h.loop = true;
    h.contentIndex = 1;
    await h.controller.configure();

    h.controller.skip();
    await Promise.resolve();
    await Promise.resolve();

    expect(h.contentIndex).toBe(0);
  });

  it('ignores stale active-slot snapshots after contentIndex changes', async () => {
    const h = makeHarness();
    await h.controller.configure();
    const stale = h.controller.activeSlot!;
    h.contentIndex = 1;

    h.controller.handleSlotSnapshot(stale, { ...stale.getSnapshot(), state: VideoState.Playing, position: 99 });

    expect(h.appliedSnapshots).toHaveLength(1);
  });

  it('applies only active-slot errors and skips non-fatal failures', async () => {
    const h = makeHarness();
    await h.controller.configure();

    h.controller.handleSlotError(h.controller.slots[1], {
      code: VideoErrorCode.NetworkError,
      message: 'warm failed',
      fatal: false,
    });
    expect(h.appliedErrors).toHaveLength(0);

    h.controller.handleSlotError(h.controller.activeSlot!, {
      code: VideoErrorCode.NetworkError,
      message: 'active failed',
      fatal: false,
    });
    await Promise.resolve();

    expect(h.appliedErrors).toHaveLength(1);
    expect(h.appliedErrors[0].ignored).toBe(1);
    expect(h.contentIndex).toBe(1);
  });

  it('does not resume playback when a skipped assignment is superseded', async () => {
    const h = makeHarness(makeItems(2));
    await h.controller.configure();
    h.controller.playbackRequested = true;
    let resolveAssign: (value: boolean) => void = () => { };
    vi.spyOn(h.controller, 'assignSlots').mockReturnValue(new Promise<boolean>((resolve) => {
      resolveAssign = resolve;
    }));

    h.controller.promote(1);
    h.controller.generation++;
    resolveAssign(true);
    await Promise.resolve();

    expect(h.controller.activeSlot?.play).not.toHaveBeenCalled();
  });
});
