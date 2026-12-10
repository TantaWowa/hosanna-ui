import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNContentNode, IVideoAudioTrackInfo, IVideoSubtitleTrackInfo, VideoCaptionMode, VideoControl, VideoErrorCode, VideoState } from '../../common/sg-api';
import { ThumbnailTiles } from '@hs-src/hosanna-ui/lib/video/ThumbnailManager';

export type PlaylistVideoSlotRole = 'active' | 'warm' | 'idle';

export interface PlaylistVideoSlotSnapshot {
  state: VideoState;
  position: number;
  duration: number;
  bufferingStatus: Record<string, unknown>;
  decoderStats: Record<string, unknown>;
  thumbnailTiles: ThumbnailTiles;
  streamingSegment: Record<string, unknown>;
  downloadedSegment: Record<string, unknown>;
  availableSubtitleTracks: IVideoSubtitleTrackInfo[];
  currentSubtitleTrack: string;
  availableAudioTracks: IVideoAudioTrackInfo[];
  currentAudioTrack: string;
  errorCode: VideoErrorCode;
  errorMsg?: string;
  errorStr?: string;
  errorInfo?: Record<string, unknown>;
}

export interface PlaylistVideoSlotError {
  code: VideoErrorCode;
  message: string;
  fatal: boolean;
  errorStr?: string;
  errorInfo?: Record<string, unknown>;
}

export interface PlaylistVideoSlotLoadOptions {
  drmHttpAgent?: ISGIHttpAgent;
  mute: boolean;
  loop: boolean;
  globalCaptionMode: VideoCaptionMode;
  suppressCaptions: boolean;
  subtitleTrack: string;
  audioTrack: string;
  /** Playback speed multiplier; 1 is normal speed. */
  playbackSpeed: number;
}

export interface PlaylistVideoPresentation {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface PlaylistVideoSlot {
  role: PlaylistVideoSlotRole;
  contentIndex: number;
  content?: ISGNContentNode;
  load(content: ISGNContentNode, contentIndex: number, role: PlaylistVideoSlotRole, options: PlaylistVideoSlotLoadOptions): Promise<void> | void;
  setRole(role: PlaylistVideoSlotRole): void;
  applyOptions(options: PlaylistVideoSlotLoadOptions): void;
  updatePresentation?(presentation: PlaylistVideoPresentation): void;
  play(): Promise<void> | void;
  pause(): void;
  stop(): void;
  seek(position: number): void;
  reset?(): Promise<void> | void;
  destroy(): Promise<void> | void;
  getSnapshot(): PlaylistVideoSlotSnapshot;
}

export interface PlaylistVideoControllerHost<TSlot extends PlaylistVideoSlot> {
  slotCount: number;
  getContentIndex(): number | undefined;
  setContentIndex(index: number | undefined): void;
  getNextContentIndex(): number | undefined;
  setNextContentIndex(index: number | undefined): void;
  getLoop(): boolean;
  getControl(): VideoControl;
  getItems(): ISGNContentNode[];
  getOptions(): PlaylistVideoSlotLoadOptions;
  createSlot(callbacks: PlaylistVideoSlotCallbacks<TSlot>): TSlot;
  onBeforeConfigure?(): void;
  onConfigured?(): Promise<void> | void;
  onBeforePromote?(): void;
  onPromoted?(): Promise<void> | void;
  applySnapshot(snapshot: PlaylistVideoSlotSnapshot): void;
  setPlayerState(state: VideoState): void;
  applyError(slot: TSlot, error: PlaylistVideoSlotError, ignored: number): void;
}

export interface PlaylistVideoSlotCallbacks<TSlot extends PlaylistVideoSlot> {
  onSnapshot?: (slot: TSlot, snapshot: PlaylistVideoSlotSnapshot) => void;
  onError?: (slot: TSlot, error: PlaylistVideoSlotError) => void;
  onEnded?: (slot: TSlot) => void;
}

export class PlaylistVideoController<TSlot extends PlaylistVideoSlot> {
  slots: TSlot[] = [];
  activeSlot?: TSlot;
  currentSignature = '';
  generation = 0;
  assignmentQueue: Promise<void> = Promise.resolve();
  pendingPlay = false;
  playbackRequested = false;

  constructor(private readonly host: PlaylistVideoControllerHost<TSlot>) { }

  isPlaylistContent(): boolean {
    return this.host.getItems().length > 0;
  }

  getSignature(): string {
    return createPlaylistVideoItemsSignature(this.host.getItems());
  }

  async configure(): Promise<void> {
    this.host.onBeforeConfigure?.();
    const items = this.host.getItems();
    if (!items.length) {
      await this.destroySlots();
      this.host.setContentIndex(undefined);
      this.host.setNextContentIndex(-1);
      this.host.setPlayerState(VideoState.Stopped);
      return;
    }

    const signature = this.getSignature();
    if (signature !== this.currentSignature) {
      this.currentSignature = signature;
      this.host.setContentIndex(this.clampIndex(this.host.getContentIndex() ?? 0, items.length));
    } else if (this.host.getContentIndex() === undefined) {
      this.host.setContentIndex(0);
    }
    this.host.setNextContentIndex(-1);

    this.ensureSlotCount(Math.min(this.host.slotCount, items.length));
    const generation = ++this.generation;
    const didAssign = await this.assignSlots(items, generation);
    if (didAssign && generation === this.generation) {
      await this.host.onConfigured?.();
      if (generation !== this.generation) return;
      if (this.playbackRequested || this.pendingPlay || this.host.getControl() === VideoControl.Play) {
        this.playbackRequested = true;
        this.pendingPlay = false;
        await this.activeSlot?.play();
      }
    }
  }

  async play(): Promise<void> {
    this.pendingPlay = true;
    this.playbackRequested = true;
    if (!this.activeSlot) {
      await this.configure();
    }
    if (!this.activeSlot) return;
    this.pendingPlay = false;
    if (!this.playbackRequested) return;
    await this.activeSlot.play();
  }

  pause(): void {
    this.pendingPlay = false;
    this.playbackRequested = false;
    this.activeSlot?.pause();
  }

  stop(): void {
    this.pendingPlay = false;
    this.playbackRequested = false;
    this.slots.forEach((slot) => slot.stop());
    this.host.setPlayerState(VideoState.Stopped);
  }

  seek(position: number): void {
    this.activeSlot?.seek(position);
  }

  applyOptions(): void {
    if (this.slots.length === 0) return;
    const options = this.host.getOptions();
    this.slots.forEach((slot) => slot.applyOptions(options));
  }

  skip(): void {
    const items = this.host.getItems();
    if (!items.length) return;
    const current = this.host.getContentIndex() ?? 0;
    const requested = this.host.getNextContentIndex();
    let target = typeof requested === 'number' && requested >= 0 && requested < items.length
      ? requested
      : current + 1;

    if (target >= items.length) {
      if (!this.host.getLoop()) {
        this.host.setNextContentIndex(-1);
        this.playbackRequested = false;
        this.host.setPlayerState(VideoState.Finished);
        return;
      }
      target = 0;
    }

    this.promote(target);
  }

  promote(target: number): void {
    const items = this.host.getItems();
    if (!items.length) return;
    const clamped = this.clampIndex(target, items.length);
    const shouldResumePlayback = this.playbackRequested || this.pendingPlay;
    this.host.onBeforePromote?.();
    this.activeSlot?.pause();
    this.host.setContentIndex(clamped);
    this.host.setNextContentIndex(-1);

    const preparedIndex = this.slots.findIndex((slot) => slot.contentIndex === clamped);
    if (preparedIndex > 0) {
      const [prepared] = this.slots.splice(preparedIndex, 1);
      this.slots.unshift(prepared);
    }

    const generation = ++this.generation;
    void this.assignSlots(items, generation).then(async (didAssign) => {
      if (didAssign && generation === this.generation) {
        await this.host.onPromoted?.();
        if (generation !== this.generation) return;
        if (shouldResumePlayback && this.playbackRequested) {
          await this.activeSlot?.play();
        }
      }
    });
  }

  assignSlots(items: ISGNContentNode[], generation = this.generation): Promise<boolean> {
    const assignment = this.assignmentQueue.then(() => this.assignSlotsNow(items, generation));
    this.assignmentQueue = assignment.catch(() => false).then(() => undefined);
    return assignment;
  }

  async assignSlotsNow(items: ISGNContentNode[], generation = this.generation): Promise<boolean> {
    if (generation !== this.generation) return false;
    const activeIndex = this.clampIndex(this.host.getContentIndex() ?? 0, items.length);
    this.host.setContentIndex(activeIndex);
    const slots = [...this.slots];
    const activeSlot = slots[0];
    if (!activeSlot) return false;
    this.activeSlot = activeSlot;

    const indexes = this.getWarmIndexes(activeIndex, items.length, slots.length);
    const options = this.host.getOptions();
    await Promise.all(slots.map((slot, slotIndex) => {
      const contentIndex = indexes[slotIndex];
      const role: PlaylistVideoSlotRole = slotIndex === 0 ? 'active' : 'warm';
      if (typeof slot.load !== 'function') {
        return Promise.resolve();
      }
      return slot.load(items[contentIndex], contentIndex, role, options);
    }));
    if (generation !== this.generation || this.activeSlot !== activeSlot) return false;
    if (typeof activeSlot.getSnapshot === 'function') {
      this.handleSlotSnapshot(activeSlot, activeSlot.getSnapshot());
    }
    return true;
  }

  getWarmIndexes(activeIndex: number, itemCount: number, slotCount: number): number[] {
    const indexes: number[] = [];
    for (let i = 0; i < slotCount; i++) {
      const next = activeIndex + i;
      if (next < itemCount) {
        indexes.push(next);
      } else if (this.host.getLoop()) {
        indexes.push(next % itemCount);
      } else {
        indexes.push(itemCount - 1);
      }
    }
    return indexes;
  }

  handleSlotSnapshot(slot: TSlot, snapshot: PlaylistVideoSlotSnapshot): void {
    if (slot !== this.activeSlot || slot.contentIndex !== this.host.getContentIndex()) return;
    // Platform slots reset to Stopped while a new source is prepared. That is
    // an internal load state, not a terminal playback event, when Play is
    // already pending. Publishing it before configure() invokes slot.play()
    // can make consumers tear down the player before playback has a chance to
    // start. Explicit Pause/Stop clears the play intent first, so genuine
    // terminal Stopped snapshots still flow through this path.
    if (snapshot.state === VideoState.Stopped && this.hasPlaybackIntent()) return;
    this.host.applySnapshot(snapshot);
  }

  private hasPlaybackIntent(): boolean {
    return this.playbackRequested || this.pendingPlay || this.host.getControl() === VideoControl.Play;
  }

  handleSlotError(slot: TSlot, error: PlaylistVideoSlotError): void {
    if (slot !== this.activeSlot || slot.contentIndex !== this.host.getContentIndex()) return;

    const items = this.host.getItems();
    const nextIndex = (slot.contentIndex ?? -1) + 1;
    const canSkip = !error.fatal && items.length > 1 && (nextIndex < items.length || this.host.getLoop());
    const ignored = canSkip ? 1 : 0;
    this.host.applyError(slot, error, ignored);

    if (canSkip) {
      this.promote(nextIndex >= items.length ? 0 : nextIndex);
      return;
    }

    this.host.setPlayerState(VideoState.Error);
  }

  handleSlotEnded(slot: TSlot): void {
    if (slot === this.activeSlot) this.skip();
  }

  ensureSlotCount(count: number): void {
    while (this.slots.length < count) {
      const slot = this.host.createSlot({
        onSnapshot: (slot, snapshot) => this.handleSlotSnapshot(slot, snapshot),
        onError: (slot, error) => this.handleSlotError(slot, error),
        onEnded: (slot) => this.handleSlotEnded(slot),
      });
      this.slots.push(slot);
    }
    while (this.slots.length > count) {
      const slot = this.slots.pop();
      if (slot === this.activeSlot) this.activeSlot = undefined;
      void slot?.destroy();
    }
  }

  async destroySlots(): Promise<void> {
    this.generation++;
    const slots = this.slots;
    this.slots = [];
    this.activeSlot = undefined;
    this.currentSignature = '';
    await Promise.all(slots.map((slot) => slot.destroy()));
  }

  clampIndex(index: number, itemCount: number): number {
    if (itemCount <= 0) return 0;
    return Math.min(itemCount - 1, Math.max(0, Math.floor(index)));
  }
}

/**
 * Playback configuration is content, not only its URL. A host can replace an
 * SG ContentNode in place while retaining the media URL (for example when a
 * sidecar caption or DRM token changes), and that replacement must rebuild the
 * selected platform slot.
 */
export function createPlaylistVideoItemsSignature(items: readonly ISGNContentNode[]): string {
  return stableStringify(items.map((item) => ({
    url: item.url,
    streamFormat: item.streamFormat,
    live: item.live,
    playStart: item.playStart,
    drmParams: item.drmParams,
    drmHeaders: item.drmHeaders,
    subtitleTracks: item.subtitleTracks,
  })));
}

function stableStringify(value: unknown): string {
  const ancestors = new Set<object>();
  const normalize = (input: unknown): unknown => {
    if (input === undefined) return '[undefined]';
    if (typeof input === 'number' && !Number.isFinite(input)) return String(input);
    if (input === null || typeof input === 'string' || typeof input === 'number' || typeof input === 'boolean') return input;
    if (typeof input !== 'object') return String(input);
    if (ancestors.has(input)) return '[circular]';
    ancestors.add(input);
    let result: unknown;
    if (Array.isArray(input)) {
      result = input.map((entry) => normalize(entry));
    } else {
      const record: Record<string, unknown> = {};
      for (const key of Object.keys(input as Record<string, unknown>).sort()) {
        record[key] = normalize((input as Record<string, unknown>)[key]);
      }
      result = record;
    }
    ancestors.delete(input);
    return result;
  };
  return JSON.stringify(normalize(value));
}
