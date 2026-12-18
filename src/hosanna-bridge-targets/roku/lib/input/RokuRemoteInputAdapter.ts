import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { isRemoteDebugRecordingRelayEnabled, relayFocusKeyDown } from '@hs-src/hosanna-bridge-core/focus-dev-relay';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsInputEvent, HsInputPhase, HsNativeInputEvent, IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';

export const HS_ROKU_GLOBAL_INPUT_MANAGER = 'HS_RokuGlobalInputManager';
const LONG_PRESS_DURATION = 500;
const LONG_PRESS_UPDATE_INTERVAL = 100;

export interface IKeyEventInfo {
  key: Key;
  rawKey: string;
  pressed: boolean;
  timestamp: number;
  finished: boolean;
}

export class RokuRemoteInputAdapter implements IUIInputAdapter {
  frameClock?: { readonly running: boolean; onInput(): void; requestFrame(): void };
  readonly name = 'rokuRemote';
  enabled = true;
  private manager: IInputAdapterManager | undefined;
  private systemService: ISystemService | undefined;
  private currentKeyEventInfo: IKeyEventInfo = {
    key: Key.None,
    rawKey: '',
    pressed: false,
    timestamp: 0,
    finished: true,
  };
  private nativeInputEvent: HsNativeInputEvent = {
    type: HsInputEventType.Key,
    timestamp: 0,
    sourceAdapter: this.name,
    rawKey: '',
    pressed: false,
  };
  private inputEvent: HsInputEvent = {
    type: HsInputEventType.Key,
    key: Key.None,
    rawKey: '',
    keyState: KeyState.None,
    direction: Direction.None,
    isKeyPress: false,
    isKeyRelease: false,
    timestamp: 0,
    preventDefault: false,
    sourceAdapter: this.name,
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    // @ts-ignore - populated by FocusManager during dispatch.
    view: undefined,
  };
  private deferredKeys?: { key: string; pressed: boolean }[];
  private isPendingKeyEventInfo = false;
  private longPressTriggered = false;
  private lastLongPressUpdateAt = 0;
  private cancelledKey = Key.None;

  private keyMap: Record<string, Key> = {
    ArrowUp: Key.Up,
    ArrowDown: Key.Down,
    ArrowLeft: Key.Left,
    ArrowRight: Key.Right,
    Enter: Key.Ok,
    Backspace: Key.Back,
    r: Key.Replay,
    Home: Key.Rewind,
    End: Key.FastForward,
    Space: Key.Play,
    ' ': Key.Play,
    down: Key.Down,
    up: Key.Up,
    left: Key.Left,
    right: Key.Right,
    OK: Key.Ok,
    ok: Key.Ok,
    back: Key.Back,
    rewind: Key.Rewind,
    fastforward: Key.FastForward,
    Replay: Key.Replay,
    replay: Key.Replay,
    play: Key.Play,
    p: Key.Play,
    MediaPlay: Key.Play,
    MediaPause: Key.Play,
    MediaPlayPause: Key.Play,
    '*': Key.Options,
    options: Key.Options,
    Options: Key.Options,
    Left: Key.Left,
    Right: Key.Right,
    Up: Key.Up,
    Down: Key.Down,
    Back: Key.Back,
    Play: Key.Play,
    Select: Key.Ok,
    Rev: Key.Rewind,
    Fwd: Key.FastForward,
    InstantReplay: Key.Replay,
    Info: Key.Options,
    Search: Key.Options,
  };

  private keyToDirectionMap: Record<string, Direction> = {
    [Key.Up]: Direction.Up,
    [Key.Down]: Direction.Down,
    [Key.Left]: Direction.Left,
    [Key.Right]: Direction.Right,
    [Key.Ok]: Direction.None,
    [Key.Back]: Direction.None,
    [Key.Rewind]: Direction.None,
    [Key.FastForward]: Direction.None,
    [Key.Play]: Direction.None,
    [Key.Replay]: Direction.None,
    [Key.Options]: Direction.None,
    [Key.None]: Direction.None,
  };

  attach(manager: IInputAdapterManager): void {
    this.manager = manager;
    this.systemService = AppUtils.resolve<ISystemService>('systemService', false);
    GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] = this;
  }

  detach(): void {
    if (GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] === this) {
      GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] = undefined;
    }
    this.manager = undefined;
    this.systemService = undefined;
    this.frameClock = undefined;
    this.deferredKeys = undefined;
  }

  onEnabledChanged(enabled: boolean): void {
    if (!enabled && this.deferredKeys) this.deferredKeys = undefined;
    if (!enabled && !this.currentKeyEventInfo.finished) {
      this.cancelActiveInput('adapterDisabled');
    }
  }

  onKeyEvent(key: string, pressed: boolean): boolean {
    // A release owns the shared event record until both Press and Release
    // have been delivered. Keep any overlapping edges in arrival order.
    if (this.frameClock?.running && this.enabled && (this.deferredKeys || (!this.currentKeyEventInfo.pressed && !this.currentKeyEventInfo.finished))) {
      if (!this.deferredKeys) this.deferredKeys = [];
      this.deferredKeys.push({ key, pressed });
      this.frameClock.requestFrame();
      return true;
    }
    return this.applyKeyEvent(key, pressed);
  }

  private applyKeyEvent(key: string, pressed: boolean): boolean {
    const keyEnum = this.keyMap[key] ?? Key.None;
    if (pressed && this.cancelledKey === keyEnum) {
      this.cancelledKey = Key.None;
    }
    if (!pressed && this.cancelledKey === keyEnum) {
      this.cancelledKey = Key.None;
      return true;
    }
    if (this.currentKeyEventInfo.key === keyEnum && this.currentKeyEventInfo.pressed === pressed) {
      return true;
    }
    if (pressed && this.currentKeyEventInfo.key !== Key.None && this.currentKeyEventInfo.pressed && this.currentKeyEventInfo.key !== keyEnum) {
      if (this.longPressTriggered) {
        this.dispatchKeyInputEvent(KeyState.LongPressEnd);
      }
      this.cancelledKey = this.currentKeyEventInfo.key;
      this.isPendingKeyEventInfo = false;
      this.longPressTriggered = false;
      this.lastLongPressUpdateAt = 0;
    }

    if (this.frameClock) this.systemService?._tick(0);
    this.nativeInputEvent.timestamp = this.now();
    this.nativeInputEvent.rawKey = key;
    this.nativeInputEvent.pressed = pressed;
    this.nativeInputEvent.phase = pressed ? 'start' : 'finish';

    this.currentKeyEventInfo.key = keyEnum;
    this.currentKeyEventInfo.rawKey = this.nativeInputEvent.rawKey ?? key;
    this.currentKeyEventInfo.pressed = pressed;
    this.currentKeyEventInfo.timestamp = this.nativeInputEvent.timestamp;
    this.currentKeyEventInfo.finished = false;

    if (pressed) {
      this.isPendingKeyEventInfo = true;
      this.dispatchKeyInputEvent(KeyState.None, undefined, 'start');
    }

    if (isRemoteDebugRecordingRelayEnabled()) {
      if (pressed) {
        const focusManager = AppUtils.resolve<IFocusManager>('focusManager', false);
        const focusedView = focusManager?.focusedView as IHosannaView<ViewState> | undefined;
        relayFocusKeyDown(key, {
          id: focusedView?.id ?? '',
          _hid: focusedView?._hid ?? '',
          name: focusedView?.constructor.name ?? '',
        });
      }
    }

    if (this.frameClock?.running && this.enabled) {
      if (!pressed) this.processKeyState();
      this.frameClock?.onInput();
    }
    return true;
  }

  _tick(_delta: number): void {
    this.processKeyState();
    if (this.deferredKeys && this.frameClock?.running) {
      const keys = this.deferredKeys;
      this.deferredKeys = undefined;
      for (const edge of keys) {
        if (!this.enabled || !this.frameClock?.running) break;
        this.applyKeyEvent(edge.key, edge.pressed);
      }
    }
    if (!this.currentKeyEventInfo.finished) this.frameClock?.requestFrame();
  }

  getCurrentKeyEventInfo(): IKeyEventInfo {
    return this.currentKeyEventInfo;
  }

  private processKeyState(): void {
    if (!this.manager || this.currentKeyEventInfo.finished) return;

    const currentKey = this.currentKeyEventInfo.key;
    if (currentKey === Key.None) {
      this.currentKeyEventInfo.finished = true;
      return;
    }

    const keyPressed = this.currentKeyEventInfo.pressed;
    const keyTimestamp = this.currentKeyEventInfo.timestamp;
    const elapsedMs = this.now() - keyTimestamp;

    if (keyPressed) {
      this.isPendingKeyEventInfo = true;
      if (!this.longPressTriggered && elapsedMs >= LONG_PRESS_DURATION) {
        this.longPressTriggered = true;
        this.lastLongPressUpdateAt = this.now();
        if (this.dispatchKeyInputEvent(KeyState.LongPress)) {
          this.cancelActiveInput('manual');
        }
        return;
      }
      if (this.longPressTriggered && this.now() - this.lastLongPressUpdateAt >= LONG_PRESS_UPDATE_INTERVAL) {
        this.lastLongPressUpdateAt = this.now();
        if (this.dispatchKeyInputEvent(KeyState.LongPressUpdate)) {
          this.cancelActiveInput('manual');
        }
      }
      return;
    }

    if (!this.longPressTriggered && this.isPendingKeyEventInfo) {
      const cancelled = this.dispatchKeyInputEvent(KeyState.Press);
      if (!cancelled) {
        this.dispatchKeyInputEvent(KeyState.Release);
      }
      this.isPendingKeyEventInfo = false;
      this.currentKeyEventInfo.finished = true;
      return;
    }

    this.dispatchKeyInputEvent(this.longPressTriggered ? KeyState.LongPressEnd : KeyState.Release);
    this.isPendingKeyEventInfo = false;
    this.longPressTriggered = false;
    this.currentKeyEventInfo.finished = true;
  }

  private dispatchKeyInputEvent(
    keyState: KeyState,
    cancelReason?: NonNullable<HsInputEvent['longPress']>['cancelReason'],
    phase = this.getPhaseForKeyState(keyState, cancelReason),
  ): boolean {
    if (!this.manager) return false;
    const key = this.currentKeyEventInfo.key;
    const isLongPressEvent = keyState === KeyState.LongPress ||
      keyState === KeyState.LongPressUpdate ||
      keyState === KeyState.LongPressEnd;
    const isCancelled = cancelReason !== undefined;
    const elapsedMs = Math.max(0, this.now() - this.currentKeyEventInfo.timestamp);
    this.inputEvent.key = key;
    this.inputEvent.rawKey = this.currentKeyEventInfo.rawKey;
    this.inputEvent.keyState = keyState;
    this.inputEvent.phase = phase;
    this.inputEvent.direction = this.keyToDirectionMap[key] ?? Direction.None;
    this.inputEvent.isKeyPress = keyState === KeyState.Press ||
      keyState === KeyState.LongPress;
    this.inputEvent.isKeyRelease = keyState === KeyState.Release || keyState === KeyState.LongPressEnd;
    this.inputEvent.timestamp = this.now();
    this.inputEvent.preventDefault = false;
    this.inputEvent.sourceAdapter = this.name;
    this.inputEvent.sceneX = 0;
    this.inputEvent.sceneY = 0;
    this.inputEvent.consumed = false;
    this.inputEvent.isInputCancelled = isCancelled;
    this.inputEvent.longPress = isLongPressEvent ? {
      id: `${this.currentKeyEventInfo.rawKey}:${this.currentKeyEventInfo.timestamp}`,
      thresholdMs: LONG_PRESS_DURATION,
      elapsedMs,
      progress: Math.min(1, elapsedMs / LONG_PRESS_DURATION),
      completed: keyState === KeyState.LongPressEnd && !isCancelled,
      isCancelled,
      cancelReason,
    } : undefined;
    this.inputEvent.view = undefined as never;
    this.inputEvent.target = undefined;
    this.inputEvent.isFocusHandledByView = false;
    const dispatchedEvent: HsInputEvent = this.inputEvent;
    this.manager.dispatchInputEvent(dispatchedEvent);
    return dispatchedEvent.isInputCancelled === true;
  }

  private getPhaseForKeyState(
    keyState: KeyState,
    cancelReason?: NonNullable<HsInputEvent['longPress']>['cancelReason'],
  ): HsInputPhase | undefined {
    if (keyState === KeyState.LongPress || keyState === KeyState.LongPressUpdate) return 'repeat';
    if (keyState === KeyState.Release || keyState === KeyState.LongPressEnd) return cancelReason ? 'cancel' : 'finish';
    return undefined;
  }

  private cancelActiveInput(cancelReason: NonNullable<HsInputEvent['longPress']>['cancelReason']): void {
    this.dispatchKeyInputEvent(KeyState.LongPressEnd, cancelReason);
    this.cancelledKey = this.currentKeyEventInfo.key;
    this.isPendingKeyEventInfo = false;
    this.longPressTriggered = false;
    this.lastLongPressUpdateAt = 0;
    this.currentKeyEventInfo.finished = true;
    this.currentKeyEventInfo.key = Key.None;
    this.currentKeyEventInfo.pressed = false;
  }

  private now(): number {
    return this.systemService?.now() ?? 0;
  }
}
