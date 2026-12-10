import { GameInput } from '../core/GameInput';
import type { GameInputAdapterContext, IGameInputAdapter, GameInputAdapterManager } from './GameInputAdapterManager';
import type { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';

type RoInputMessage = {
  GetInt(): number;
};

export class RokuGameInputAdapter implements IGameInputAdapter {
  readonly name = 'rokuGameInput';
  enabled = true;
  private manager?: GameInputAdapterManager;
  private messagePort?: Pick<ISGROMessagePort, 'GetMessage'>;
  private pendingMessage?: { message?: unknown };
  private now: () => number = () => 0;
  private messageHandlers: Array<(message: unknown) => boolean> = [];
  private lastInputLabel = 'none';
  private lastPressCode = -1;

  attach(manager: GameInputAdapterManager, context?: GameInputAdapterContext): void {
    this.manager = manager;
    this.messagePort = context?.messagePort;
    this.pendingMessage = context?.pendingMessage;
    this.now = context?.now ?? this.now;
    this.messageHandlers = context?.messageHandlers ?? [];
  }

  detach(): void {
    this.manager = undefined;
    this.messagePort = undefined;
    this.pendingMessage = undefined;
    this.messageHandlers = [];
  }

  _tick(_deltaMs: number): void {
    if (!this.manager) return;
    let message = this.takeMessage();
    while (message) {
      this.processMessage(message);
      message = this.takeMessage();
    }
  }

  processMessage(message: unknown): void {
    if (!this.manager || !message) return;
    for (let i = 0; i < this.messageHandlers.length; i++) {
      if (this.messageHandlers[i](message)) return;
    }
    const event = message as RoInputMessage;
    const rawCode = event.GetInt();
    this.lastInputLabel = 'key ' + String(rawCode);
    const buttonCode = this.resolveButtonCode(rawCode);
    if (buttonCode < 0) return;
    const release = this.isReleaseCode(rawCode);
    const held = this.isHeldCode(rawCode);
    const press = !release && !held;
    this.manager.dispatchInput(new GameInput({
      buttonCode,
      button: this.mapButton(buttonCode),
      press,
      held,
      release,
      sourceAdapter: this.name,
      deviceType: 'remote',
      timestamp: this.now(),
    }));
  }

  getLastInputLabel(): string {
    return this.lastInputLabel;
  }

  private takeMessage(): unknown {
    if (this.pendingMessage?.message) {
      const message = this.pendingMessage.message;
      this.pendingMessage.message = undefined;
      return message;
    }
    return this.messagePort?.GetMessage();
  }

  private isReleaseCode(rawCode: number): boolean {
    return rawCode >= 100 && rawCode < 1000;
  }

  private isHeldCode(rawCode: number): boolean {
    return rawCode >= 1000;
  }

  private resolveButtonCode(rawCode: number): number {
    if (this.isHeldCode(rawCode)) {
      return rawCode - 1000;
    }
    if (!this.isReleaseCode(rawCode)) {
      this.lastPressCode = rawCode;
      return rawCode;
    }
    const buttonCode = rawCode - 100;
    if (this.lastPressCode === buttonCode) {
      this.lastPressCode = -1;
    }
    return buttonCode;
  }

  private mapButton(rawCode: number): GameInput['button'] {
    if (rawCode === 0) return 'back';
    if (rawCode === 2) return 'up';
    if (rawCode === 3) return 'down';
    if (rawCode === 4) return 'left';
    if (rawCode === 5) return 'right';
    if (rawCode === 6) return 'ok';
    if (rawCode === 7) return 'replay';
    if (rawCode === 8) return 'rewind';
    if (rawCode === 9) return 'fastForward';
    if (rawCode === 10) return 'options';
    if (rawCode === 13) return 'play';
    return 'unknown';
  }
}
