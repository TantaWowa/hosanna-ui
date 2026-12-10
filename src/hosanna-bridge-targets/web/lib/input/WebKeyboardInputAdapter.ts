import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsInputEvent, IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';
import { NativeKeyInputSequencer } from '@hs-src/hosanna-ui/lib/input/NativeKeyInputSequencer';

export class WebKeyboardInputAdapter implements IUIInputAdapter {
  readonly name = 'webKeyboard';
  enabled = true;
  private manager: IInputAdapterManager | undefined;
  private keydownHandler: ((event: KeyboardEvent) => void) | undefined;
  private keyupHandler: ((event: KeyboardEvent) => void) | undefined;
  private mediaKeydownCaptureHandler: ((event: KeyboardEvent) => void) | undefined;
  private mediaKeyupCaptureHandler: ((event: KeyboardEvent) => void) | undefined;
  private blurHandler: (() => void) | undefined;
  private readonly pressedNavigationKeysByCode = new Map<string, string>();
  private readonly systemCapturedKeysByCode = new Set<string>();
  private sequencer = new NativeKeyInputSequencer({
    sourceAdapter: this.name,
    dispatch: (event) => this.dispatchSequencedInputEvent(event),
    now: () => performance.now(),
  });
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
    // @ts-expect-error - populated by FocusManager during dispatch.
    view: undefined,
  };

  attach(manager: IInputAdapterManager): void {
    this.manager = manager;
    if (typeof document === 'undefined') return;

    this.keydownHandler = (event: KeyboardEvent) => {
      this.handleKeydown(event);
    };

    this.keyupHandler = (event: KeyboardEvent) => {
      this.handleKeyup(event);
    };

    this.mediaKeydownCaptureHandler = (event: KeyboardEvent) => {
      this.handleWindowCapturedKey(event, true);
    };

    this.mediaKeyupCaptureHandler = (event: KeyboardEvent) => {
      this.handleWindowCapturedKey(event, false);
    };

    this.blurHandler = () => this.cancelActiveKeyboardInput('blur');

    document.addEventListener('keydown', this.keydownHandler);
    document.addEventListener('keyup', this.keyupHandler);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.mediaKeydownCaptureHandler, true);
      window.addEventListener('keyup', this.mediaKeyupCaptureHandler, true);
      window.addEventListener('blur', this.blurHandler);
    }
  }

  detach(): void {
    this.cancelActiveKeyboardInput('adapterDisabled');
    if (typeof document !== 'undefined') {
      if (this.keydownHandler) {
        document.removeEventListener('keydown', this.keydownHandler);
      }
      if (this.keyupHandler) {
        document.removeEventListener('keyup', this.keyupHandler);
      }
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      if (this.mediaKeydownCaptureHandler) {
        window.removeEventListener('keydown', this.mediaKeydownCaptureHandler, true);
      }
      if (this.mediaKeyupCaptureHandler) {
        window.removeEventListener('keyup', this.mediaKeyupCaptureHandler, true);
      }
      if (this.blurHandler) window.removeEventListener('blur', this.blurHandler);
    }
    this.keydownHandler = undefined;
    this.keyupHandler = undefined;
    this.mediaKeydownCaptureHandler = undefined;
    this.mediaKeyupCaptureHandler = undefined;
    this.blurHandler = undefined;
    this.manager = undefined;
  }

  onEnabledChanged(enabled: boolean): void {
    if (!enabled) this.cancelActiveKeyboardInput('adapterDisabled');
  }

  private handleKeydown(event: KeyboardEvent, bypassFocusExclusion = false): boolean {
    if (!this.enabled) return false;
    const navigationKey = this.resolveKeyboardNavigationKey(event);
    if (!navigationKey) return false;
    if (!bypassFocusExclusion && this.isFocusManagerExclusion(event) && !this.isMediaPlaybackEvent(event)) return false;
    if (event.repeat) return true;
    if (!(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)) {
      event.preventDefault();
    }
    this.pressedNavigationKeysByCode.set(this.getKeyCode(event), navigationKey);
    this.dispatchWebKeyboardInput(event, true, navigationKey);
    return true;
  }

  private handleKeyup(event: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    const keyCode = this.getKeyCode(event);
    const navigationKey = this.pressedNavigationKeysByCode.get(keyCode);
    if (!navigationKey) return false;
    if (!(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)) {
      event.preventDefault();
    }
    this.pressedNavigationKeysByCode.delete(keyCode);
    this.dispatchWebKeyboardInput(event, false, navigationKey);
    return true;
  }

  private isFocusManagerExclusion(event: KeyboardEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (!target) return false;
    const tagName = target.tagName?.toUpperCase();
    return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'BUTTON' ||
      tagName === 'SELECT' || target.isContentEditable;
  }

  private dispatchWebKeyboardInput(event: KeyboardEvent, pressed: boolean, resolvedKey?: string): void {
    this.sequencer.onKeyEvent(resolvedKey ?? this.resolveKeyboardNavigationKey(event) ?? event.key, pressed);
  }

  private resolveKeyboardNavigationKey(event: KeyboardEvent): string | undefined {
    if (event.metaKey || event.altKey || event.ctrlKey) {
      return undefined;
    }

    if (event.key === ' ' || event.code === 'Space') {
      return 'Space';
    }

    const mediaKey = event.key === 'MediaPlay' || event.key === 'MediaPause' || event.key === 'MediaPlayPause';
    const mediaCode = event.code === 'MediaPlay' || event.code === 'MediaPause' || event.code === 'MediaPlayPause';
    if (mediaKey) {
      return event.key;
    }
    if (mediaCode) {
      return event.code;
    }

    return event.key.length !== 1 ? event.key : undefined;
  }

  private isMediaPlaybackEvent(event: KeyboardEvent): boolean {
    return event.key === 'MediaPlay'
      || event.key === 'MediaPause'
      || event.key === 'MediaPlayPause'
      || event.code === 'MediaPlay'
      || event.code === 'MediaPause'
      || event.code === 'MediaPlayPause';
  }

  private handleWindowCapturedKey(event: KeyboardEvent, pressed: boolean): void {
    const keyCode = this.getKeyCode(event);
    const isTrackedRelease = !pressed && this.systemCapturedKeysByCode.has(keyCode);
    const shouldCapture = this.isMediaPlaybackEvent(event)
      || isTrackedRelease
      || (pressed
        && this.manager?.isSystemKeyCaptureActive?.() === true
        && this.isSystemCaptureRemoteEvent(event));
    if (!shouldCapture) return;

    if (pressed) this.systemCapturedKeysByCode.add(keyCode);
    const handled = pressed
      ? this.handleKeydown(event, true)
      : this.handleKeyup(event);
    if (!pressed || !handled) this.systemCapturedKeysByCode.delete(keyCode);
    if (!handled) return;
    event.preventDefault();
    event.stopPropagation();
  }

  private isSystemCaptureRemoteEvent(event: KeyboardEvent): boolean {
    const key = this.resolveKeyboardNavigationKey(event);
    return key === 'ArrowUp'
      || key === 'ArrowDown'
      || key === 'ArrowLeft'
      || key === 'ArrowRight'
      || key === 'Enter'
      || key === 'Escape'
      || key === 'Backspace'
      || key === 'Space';
  }

  private getKeyCode(event: KeyboardEvent): string {
    return event.code || event.key;
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) this.cancelActiveKeyboardInput('blur');
  };

  private cancelActiveKeyboardInput(reason: NonNullable<HsInputEvent['longPress']>['cancelReason']): void {
    this.sequencer.cancelActiveInput(reason);
    this.pressedNavigationKeysByCode.clear();
    this.systemCapturedKeysByCode.clear();
  }

  private dispatchSequencedInputEvent(event: HsInputEvent): void {
    if (!this.manager) return;
    this.inputEvent.type = event.type;
    this.inputEvent.key = event.key;
    this.inputEvent.rawKey = event.rawKey;
    this.inputEvent.keyState = event.keyState;
    this.inputEvent.phase = event.phase;
    this.inputEvent.direction = event.direction;
    this.inputEvent.isKeyPress = event.isKeyPress;
    this.inputEvent.isKeyRelease = event.isKeyRelease;
    this.inputEvent.timestamp = event.timestamp;
    this.inputEvent.preventDefault = event.preventDefault;
    this.inputEvent.sourceAdapter = event.sourceAdapter;
    this.inputEvent.sceneX = event.sceneX;
    this.inputEvent.sceneY = event.sceneY;
    this.inputEvent.consumed = event.consumed;
    this.inputEvent.isInputCancelled = event.isInputCancelled;
    this.inputEvent.longPress = event.longPress;
    this.inputEvent.view = undefined as never;
    this.inputEvent.target = undefined;
    this.inputEvent.isFocusHandledByView = false;
    this.manager.dispatchInputEvent(this.inputEvent);
    event.preventDefault = this.inputEvent.preventDefault;
    event.consumed = this.inputEvent.consumed;
    event.isInputCancelled = this.inputEvent.isInputCancelled;
    event.phase = this.inputEvent.phase;
  }
}
