import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEventType, KeyState } from './input-api';
import type { HsInputEvent, HsInputPhase } from './input-api';

export interface NativeKeyInputSequencerOptions {
  sourceAdapter: string;
  dispatch: (event: HsInputEvent) => void;
  now?: () => number;
  setTimeout?: (callback: () => void, timeout: number) => unknown;
  clearTimeout?: (timerId: unknown) => void;
  longPressDuration?: number;
  longPressUpdateInterval?: number;
}

interface PendingKeyEventInfo {
  key: Key;
  rawKey: string;
  timestamp: number;
}

const LONG_PRESS_DURATION = 500;
const LONG_PRESS_UPDATE_INTERVAL = 100;

const nativeKeyMap: Record<string, Key> = {
  ArrowUp: Key.Up,
  ArrowDown: Key.Down,
  ArrowLeft: Key.Left,
  ArrowRight: Key.Right,
  Enter: Key.Ok,
  Backspace: Key.Back,
  Escape: Key.Back,
  Space: Key.Play,
  ' ': Key.Play,
  '*': Key.Options,
  OK: Key.Ok,
  Ok: Key.Ok,
  ok: Key.Ok,
  Select: Key.Ok,
  select: Key.Ok,
  up: Key.Up,
  Up: Key.Up,
  down: Key.Down,
  Down: Key.Down,
  left: Key.Left,
  Left: Key.Left,
  right: Key.Right,
  Right: Key.Right,
  back: Key.Back,
  Back: Key.Back,
  menu: Key.Back,
  Menu: Key.Back,
  rewind: Key.Rewind,
  Rewind: Key.Rewind,
  Rev: Key.Rewind,
  fastforward: Key.FastForward,
  FastForward: Key.FastForward,
  Fwd: Key.FastForward,
  play: Key.Play,
  Play: Key.Play,
  p: Key.Play,
  MediaPlay: Key.Play,
  MediaPause: Key.Play,
  MediaPlayPause: Key.Play,
  media_play: Key.Play,
  media_pause: Key.Play,
  media_play_pause: Key.Play,
  stop: Key.Stop,
  Stop: Key.Stop,
  MediaStop: Key.Stop,
  replay: Key.Replay,
  Replay: Key.Replay,
  InstantReplay: Key.Replay,
  options: Key.Options,
  Options: Key.Options,
  Info: Key.Options,
  Red: Key.Red,
  Green: Key.Green,
  Yellow: Key.Yellow,
  Blue: Key.Blue,
};

const keyToDirectionMap: Record<string, Direction> = {
  [Key.Up]: Direction.Up,
  [Key.Down]: Direction.Down,
  [Key.Left]: Direction.Left,
  [Key.Right]: Direction.Right,
  [Key.Ok]: Direction.None,
  [Key.Back]: Direction.None,
  [Key.Rewind]: Direction.None,
  [Key.FastForward]: Direction.None,
  [Key.Play]: Direction.None,
  [Key.Stop]: Direction.None,
  [Key.Replay]: Direction.None,
  [Key.Options]: Direction.None,
  [Key.Red]: Direction.None,
  [Key.Green]: Direction.None,
  [Key.Yellow]: Direction.None,
  [Key.Blue]: Direction.None,
  [Key.None]: Direction.None,
};

export function normalizeNativeKey(rawKey: string): Key {
  return nativeKeyMap[rawKey] ?? Key.None;
}

export function getDirectionFromKey(key: Key): Direction {
  return keyToDirectionMap[key] ?? Direction.None;
}

export class NativeKeyInputSequencer {
  private pendingKeyEventInfo: PendingKeyEventInfo | undefined;
  private longPressTimerId: unknown;
  private longPressUpdateTimerId: unknown;
  private longPressTriggered = false;
  private cancelledKey = Key.None;
  private readonly sourceAdapter: string;
  private readonly dispatch: (event: HsInputEvent) => void;
  private readonly now: () => number;
  private readonly scheduleTimeout: (callback: () => void, timeout: number) => unknown;
  private readonly cancelTimeout: (timerId: unknown) => void;
  private readonly longPressDuration: number;
  private readonly longPressUpdateInterval: number;

  constructor(options: NativeKeyInputSequencerOptions) {
    this.sourceAdapter = options.sourceAdapter;
    this.dispatch = options.dispatch;
    this.now = options.now ?? (() => Date.now());
    this.scheduleTimeout = options.setTimeout ?? ((callback, timeout) => setTimeout(callback, timeout));
    this.cancelTimeout = options.clearTimeout ?? ((timerId) => clearTimeout(timerId as ReturnType<typeof setTimeout>));
    this.longPressDuration = options.longPressDuration ?? LONG_PRESS_DURATION;
    this.longPressUpdateInterval = options.longPressUpdateInterval ?? LONG_PRESS_UPDATE_INTERVAL;
  }

  onKeyEvent(rawKey: string, pressed: boolean): boolean {
    const key = normalizeNativeKey(rawKey);
    if (key === Key.None) return false;
    if (pressed && this.cancelledKey === key) {
      this.cancelledKey = Key.None;
    }
    if (!pressed && this.cancelledKey === key) {
      this.cancelledKey = Key.None;
      return true;
    }

    if (pressed) {
      if (this.pendingKeyEventInfo?.key === key) return true;
      if (this.pendingKeyEventInfo) {
        const pending = this.pendingKeyEventInfo;
        this.clearLongPressTimer();
        this.clearLongPressUpdateTimer();
        this.dispatchKeyInputEvent(
          pending.rawKey,
          pending.key,
          this.longPressTriggered ? KeyState.LongPressEnd : KeyState.Release,
        );
        this.cancelledKey = pending.key;
        this.pendingKeyEventInfo = undefined;
        this.longPressTriggered = false;
      }
      this.startPendingKey(rawKey, key);
      this.dispatchKeyInputEvent(rawKey, key, KeyState.None, undefined, 'start');
      return true;
    }

    if (!this.pendingKeyEventInfo || this.pendingKeyEventInfo.key !== key) {
      this.dispatchKeyInputEvent(rawKey, key, KeyState.Release);
      return true;
    }

    this.clearLongPressTimer();
    this.clearLongPressUpdateTimer();
    const pendingKeyEventInfo = this.pendingKeyEventInfo;
    if (this.longPressTriggered) {
      this.dispatchKeyInputEvent(pendingKeyEventInfo.rawKey, pendingKeyEventInfo.key, KeyState.LongPressEnd);
    } else {
      const cancelled = this.dispatchKeyInputEvent(pendingKeyEventInfo.rawKey, pendingKeyEventInfo.key, KeyState.Press);
      if (!cancelled) {
        this.dispatchKeyInputEvent(pendingKeyEventInfo.rawKey, pendingKeyEventInfo.key, KeyState.Release);
      }
    }

    this.pendingKeyEventInfo = undefined;
    this.longPressTriggered = false;
    return true;
  }

  cancelActiveInput(
    reason: NonNullable<HsInputEvent['longPress']>['cancelReason'] = 'adapterDisabled',
  ): void {
    if (!this.pendingKeyEventInfo) return;
    this.cancelPendingInput(this.pendingKeyEventInfo.rawKey, this.pendingKeyEventInfo.key, reason);
  }

  /** Cancels only when the supplied native key names the current pending key. */
  cancelKeyInput(
    rawKey: string,
    reason: NonNullable<HsInputEvent['longPress']>['cancelReason'] = 'manual',
  ): boolean {
    const key = normalizeNativeKey(rawKey);
    const pending = this.pendingKeyEventInfo;
    if (key === Key.None || !pending || pending.key !== key) return false;
    this.cancelPendingInput(pending.rawKey, pending.key, reason);
    return true;
  }

  private startPendingKey(rawKey: string, key: Key): void {
    this.pendingKeyEventInfo = {
      key,
      rawKey,
      timestamp: this.now(),
    };
    this.longPressTriggered = false;
    this.clearLongPressTimer();
    this.longPressTimerId = this.scheduleTimeout(() => {
      if (!this.pendingKeyEventInfo || this.pendingKeyEventInfo.key !== key) return;
      this.longPressTriggered = true;
      if (this.dispatchKeyInputEvent(rawKey, key, KeyState.LongPress)) {
        this.cancelPendingInput(rawKey, key, 'manual');
        return;
      }
      this.scheduleLongPressUpdate(rawKey, key);
    }, this.longPressDuration);
  }

  private scheduleLongPressUpdate(rawKey: string, key: Key): void {
    this.clearLongPressUpdateTimer();
    this.longPressUpdateTimerId = this.scheduleTimeout(() => {
      if (!this.pendingKeyEventInfo || this.pendingKeyEventInfo.key !== key || !this.longPressTriggered) return;
      if (this.dispatchKeyInputEvent(rawKey, key, KeyState.LongPressUpdate)) {
        this.cancelPendingInput(rawKey, key, 'manual');
        return;
      }
      this.scheduleLongPressUpdate(rawKey, key);
    }, this.longPressUpdateInterval);
  }

  private dispatchKeyInputEvent(
    rawKey: string,
    key: Key,
    keyState: KeyState,
    cancelReason?: NonNullable<HsInputEvent['longPress']>['cancelReason'],
    phase = this.getPhaseForKeyState(keyState, cancelReason),
  ): boolean {
    const isLongPressEvent = keyState === KeyState.LongPress ||
      keyState === KeyState.LongPressUpdate ||
      keyState === KeyState.LongPressEnd;
    const isCancelled = cancelReason !== undefined;
    const elapsedMs = Math.max(0, this.now() - (this.pendingKeyEventInfo?.timestamp ?? this.now()));
    const event: HsInputEvent = {
      type: HsInputEventType.Key,
      key,
      rawKey,
      keyState,
      phase,
      direction: getDirectionFromKey(key),
      isKeyPress: keyState === KeyState.Press ||
        keyState === KeyState.LongPress,
      isKeyRelease: keyState === KeyState.Release || keyState === KeyState.LongPressEnd,
      timestamp: this.now(),
      preventDefault: false,
      sourceAdapter: this.sourceAdapter,
      sceneX: 0,
      sceneY: 0,
      consumed: false,
      isInputCancelled: isCancelled,
      longPress: isLongPressEvent ? {
        id: `${rawKey}:${this.pendingKeyEventInfo?.timestamp ?? 0}`,
        thresholdMs: this.longPressDuration,
        elapsedMs,
        progress: Math.min(1, elapsedMs / this.longPressDuration),
        completed: keyState === KeyState.LongPressEnd && !isCancelled,
        isCancelled,
        cancelReason,
      } : undefined,
      view: undefined as never,
    };
    this.dispatch(event);
    return event.isInputCancelled === true;
  }

  private getPhaseForKeyState(
    keyState: KeyState,
    cancelReason?: NonNullable<HsInputEvent['longPress']>['cancelReason'],
  ): HsInputPhase | undefined {
    if (keyState === KeyState.LongPress || keyState === KeyState.LongPressUpdate) return 'repeat';
    if (keyState === KeyState.Release || keyState === KeyState.LongPressEnd) return cancelReason ? 'cancel' : 'finish';
    return undefined;
  }

  private cancelPendingInput(rawKey: string, key: Key, cancelReason: NonNullable<HsInputEvent['longPress']>['cancelReason']): void {
    this.dispatchKeyInputEvent(rawKey, key, KeyState.LongPressEnd, cancelReason);
    this.cancelledKey = key;
    this.clearLongPressTimer();
    this.clearLongPressUpdateTimer();
    this.pendingKeyEventInfo = undefined;
    this.longPressTriggered = false;
  }

  private clearLongPressTimer(): void {
    if (this.longPressTimerId === undefined) return;
    this.cancelTimeout(this.longPressTimerId);
    this.longPressTimerId = undefined;
  }

  private clearLongPressUpdateTimer(): void {
    if (this.longPressUpdateTimerId === undefined) return;
    this.cancelTimeout(this.longPressUpdateTimerId);
    this.longPressUpdateTimerId = undefined;
  }
}
