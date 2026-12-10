import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';

export class WebSystemService implements ISystemService {
  id = 'webSystemService';

  private nowMs = 0;
  private keyListenersRegistered = false;

  constructor() {
    this.nowMs = window.performance.now();
  }

  /**
   * Disables keyboard listeners in favor of the WebKeyboardInputAdapter.
   * Called by the input adapter system when it takes over key handling.
   */
  disableKeyListeners(): void {
    this.keyListenersRegistered = true;
  }

  now(): number {
    return this.nowMs;
  }

  _tick(delta: number): void {
    this.nowMs = window.performance.now();
  }

}
