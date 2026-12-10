import { GameInput, type GameButton } from '../../core/GameInput';
import type { GameInputAdapterContext, IGameInputAdapter, GameInputAdapterManager } from '../GameInputAdapterManager';

const KEY_TO_BUTTON: Record<string, { buttonCode: number; button: GameButton }> = {
  Backspace: { buttonCode: 0, button: 'back' },
  Escape: { buttonCode: 0, button: 'back' },
  ArrowUp: { buttonCode: 2, button: 'up' },
  ArrowDown: { buttonCode: 3, button: 'down' },
  ArrowLeft: { buttonCode: 4, button: 'left' },
  ArrowRight: { buttonCode: 5, button: 'right' },
  Enter: { buttonCode: 6, button: 'ok' },
  OK: { buttonCode: 6, button: 'ok' },
  Select: { buttonCode: 6, button: 'ok' },
  InstantReplay: { buttonCode: 7, button: 'replay' },
  r: { buttonCode: 8, button: 'rewind' },
  R: { buttonCode: 8, button: 'rewind' },
  ',': { buttonCode: 8, button: 'rewind' },
  '<': { buttonCode: 8, button: 'rewind' },
  '[': { buttonCode: 8, button: 'rewind' },
  PageUp: { buttonCode: 8, button: 'rewind' },
  Home: { buttonCode: 8, button: 'rewind' },
  Rev: { buttonCode: 8, button: 'rewind' },
  Rewind: { buttonCode: 8, button: 'rewind' },
  f: { buttonCode: 9, button: 'fastForward' },
  F: { buttonCode: 9, button: 'fastForward' },
  '.': { buttonCode: 9, button: 'fastForward' },
  '>': { buttonCode: 9, button: 'fastForward' },
  ']': { buttonCode: 9, button: 'fastForward' },
  PageDown: { buttonCode: 9, button: 'fastForward' },
  End: { buttonCode: 9, button: 'fastForward' },
  Fwd: { buttonCode: 9, button: 'fastForward' },
  FastForward: { buttonCode: 9, button: 'fastForward' },
  '*': { buttonCode: 10, button: 'options' },
  Info: { buttonCode: 10, button: 'options' },
  Options: { buttonCode: 10, button: 'options' },
  Search: { buttonCode: 10, button: 'options' },
  p: { buttonCode: 13, button: 'play' },
  P: { buttonCode: 13, button: 'play' },
  Play: { buttonCode: 13, button: 'play' },
  ' ': { buttonCode: 13, button: 'play' },
};

type KeyboardEventLike = KeyboardEvent & {
  code?: string;
  shiftKey?: boolean;
};

export class WebKeyboardGameInputAdapter implements IGameInputAdapter {
  readonly name = 'webKeyboardGameInput';
  enabled = true;
  private manager?: GameInputAdapterManager;
  private window?: GameInputAdapterContext['window'];
  private now: () => number = () => 0;
  private readonly pressedAt = new Map<string, number>();
  private readonly keydownListener = (event: unknown): void => this.handleKeyEvent(event as KeyboardEvent, true);
  private readonly keyupListener = (event: unknown): void => this.handleKeyEvent(event as KeyboardEvent, false);

  attach(manager: GameInputAdapterManager, context?: GameInputAdapterContext): void {
    this.manager = manager;
    this.window = context?.window;
    this.now = context?.now ?? this.now;
    this.window?.addEventListener('keydown', this.keydownListener);
    this.window?.addEventListener('keyup', this.keyupListener);
  }

  detach(): void {
    this.window?.removeEventListener('keydown', this.keydownListener);
    this.window?.removeEventListener('keyup', this.keyupListener);
    this.window = undefined;
    this.manager = undefined;
    this.pressedAt.clear();
  }

  private handleKeyEvent(event: KeyboardEventLike, pressed: boolean): void {
    const keyId = this.resolveKeyId(event);
    const mapping = this.resolveMapping(event, pressed, keyId);
    if (!this.manager || !mapping) return;
    event.preventDefault();

    const timestamp = this.now();
    const wasPressed = this.pressedAt.has(keyId);
    if (pressed) {
      if (wasPressed && event.repeat) {
        this.manager.dispatchInput(new GameInput({
          ...mapping,
          held: true,
          heldTimeMs: timestamp - (this.pressedAt.get(keyId) ?? timestamp),
          sourceAdapter: this.name,
          deviceType: 'keyboard',
          timestamp,
        }));
        return;
      }
      if (wasPressed) return;
      this.pressedAt.set(keyId, timestamp);
      this.manager.dispatchInput(new GameInput({
        ...mapping,
        press: true,
        sourceAdapter: this.name,
        deviceType: 'keyboard',
        timestamp,
      }));
      return;
    }

    const startedAt = this.pressedAt.get(keyId) ?? timestamp;
    this.pressedAt.delete(keyId);
    this.manager.dispatchInput(new GameInput({
      ...mapping,
      release: true,
      heldTimeMs: timestamp - startedAt,
      sourceAdapter: this.name,
      deviceType: 'keyboard',
      timestamp,
    }));
  }

  private resolveMapping(event: KeyboardEventLike, pressed: boolean, keyId: string): { buttonCode: number; button: GameButton } | undefined {
    if (event.code === 'Digit8' && (event.shiftKey || (!pressed && this.pressedAt.has(keyId)))) {
      return KEY_TO_BUTTON['*'];
    }
    return KEY_TO_BUTTON[event.key];
  }

  private resolveKeyId(event: KeyboardEventLike): string {
    return event.code || event.key;
  }
}
