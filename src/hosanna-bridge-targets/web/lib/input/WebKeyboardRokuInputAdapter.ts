import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import type { IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';

interface IRokuGlobalInputManager {
  onKeyEvent(key: string, pressed: boolean): boolean;
}

export class WebKeyboardRokuInputAdapter implements IUIInputAdapter {
  readonly name = 'webKeyboardRoku';
  enabled = true;
  private manager: IInputAdapterManager | undefined;
  private keydownHandler: ((event: KeyboardEvent) => void) | undefined;
  private keyupHandler: ((event: KeyboardEvent) => void) | undefined;
  private mediaKeydownCaptureHandler: ((event: KeyboardEvent) => void) | undefined;
  private mediaKeyupCaptureHandler: ((event: KeyboardEvent) => void) | undefined;
  private blurHandler: (() => void) | undefined;
  private readonly pressedRemoteKeysByCode = new Map<string, string>();
  private readonly systemCapturedKeysByCode = new Set<string>();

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

    this.blurHandler = () => this.releasePressedRemoteKeys();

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
    this.releasePressedRemoteKeys();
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
    if (!enabled) this.releasePressedRemoteKeys();
  }

  private handleKeydown(event: KeyboardEvent, bypassFocusExclusion = false): boolean {
    if (!this.enabled) return false;
    if (!bypassFocusExclusion && this.isFocusManagerExclusion(event) && !this.isMediaPlaybackEvent(event)) return false;
    const remoteKey = this.resolveRemoteKey(event, true);
    if (!remoteKey) return false;
    if (event.repeat) return true;
    if (!(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)) {
      event.preventDefault();
    }
    this.pressedRemoteKeysByCode.set(this.getKeyCode(event), remoteKey);
    this.getRokuInputManager()?.onKeyEvent(remoteKey, true);
    return true;
  }

  private handleKeyup(event: KeyboardEvent): boolean {
    if (!this.enabled) return false;
    const remoteKey = this.resolveRemoteKey(event, false);
    if (!remoteKey) return false;
    if (!(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)) {
      event.preventDefault();
    }
    this.pressedRemoteKeysByCode.delete(this.getKeyCode(event));
    this.getRokuInputManager()?.onKeyEvent(remoteKey, false);
    return true;
  }

  private getRokuInputManager(): IRokuGlobalInputManager | undefined {
    return GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] as IRokuGlobalInputManager | undefined;
  }

  private isFocusManagerExclusion(event: KeyboardEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (!target) return false;
    const tagName = target.tagName?.toUpperCase();
    return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'BUTTON' ||
      tagName === 'SELECT' || target.isContentEditable;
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
    const key = this.resolveRemoteKey(event, true);
    return key === 'ArrowUp'
      || key === 'ArrowDown'
      || key === 'ArrowLeft'
      || key === 'ArrowRight'
      || key === 'Enter'
      || key === 'Escape'
      || key === 'Backspace'
      || key === 'Space';
  }

  private resolveRemoteKey(event: KeyboardEvent, pressed: boolean): string | undefined {
    const keyCode = this.getKeyCode(event);
    if (!pressed) {
      // Only release keys we actually recorded pressing, so we never emit a
      // release-without-press (e.g. '*' from the shift+8 path) on a keyup whose
      // keydown was never recorded. Modifier state may change before keyup.
      return this.pressedRemoteKeysByCode.get(keyCode);
    }

    if (event.metaKey || event.altKey || event.ctrlKey) {
      return undefined;
    }

    if (event.key === '*' || (event.code === 'Digit8' && event.shiftKey)) {
      return '*';
    }

    if (event.key === ' ' || event.code === 'Space') {
      return 'Space';
    }

    const mediaCode = event.code === 'MediaPlay'
      || event.code === 'MediaPause'
      || event.code === 'MediaPlayPause';
    if (mediaCode) {
      return event.code;
    }

    if (event.key.length === 1) {
      return undefined;
    }

    return event.key;
  }

  private getKeyCode(event: KeyboardEvent): string {
    return event.code || event.key;
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) this.releasePressedRemoteKeys();
  };

  private releasePressedRemoteKeys(): void {
    const manager = this.getRokuInputManager();
    for (const remoteKey of this.pressedRemoteKeysByCode.values()) {
      manager?.onKeyEvent(remoteKey, false);
    }
    this.pressedRemoteKeysByCode.clear();
    this.systemCapturedKeysByCode.clear();
  }
}
