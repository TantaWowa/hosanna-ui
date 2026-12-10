import type { GameInput } from '../core/GameInput';
import type { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';

export interface GameInputAdapterContext {
  messagePort?: Pick<ISGROMessagePort, 'GetMessage'>;
  pendingMessage?: { message?: unknown };
  window?: {
    addEventListener(type: string, listener: (event: unknown) => void): void;
    removeEventListener(type: string, listener: (event: unknown) => void): void;
  };
  navigator?: {
    getGamepads?: () => Array<unknown | null>;
  };
  now?: () => number;
  /** Shared-port consumers (for example roChannelStore) get first refusal. */
  messageHandlers?: Array<(message: unknown) => boolean>;
}

export interface IGameInputAdapter {
  readonly name: string;
  enabled: boolean;
  attach(manager: GameInputAdapterManager, context?: GameInputAdapterContext): void;
  detach(): void;
  _tick?(deltaMs: number): void;
}

export class GameInputAdapterManager {
  private readonly adapters = new Map<string, IGameInputAdapter>();
  private readonly adapterList: IGameInputAdapter[] = [];
  // Two retained buffers swap ownership on drain. Held Roku/controller input
  // can arrive every frame, so splice(0) here used to allocate at exactly the
  // cadence players perceive as camera judder.
  private inputQueue: GameInput[] = [];
  private drainedInputQueue: GameInput[] = [];

  constructor(private readonly context: GameInputAdapterContext = {}) {
  }

  registerAdapter(adapter: IGameInputAdapter): void {
    const previous = this.adapters.get(adapter.name);
    if (previous) {
      previous.detach();
      const index = this.adapterList.indexOf(previous);
      if (index >= 0) {
        this.adapterList[index] = adapter;
      }
    } else {
      this.adapterList.push(adapter);
    }
    this.adapters.set(adapter.name, adapter);
    adapter.attach(this, this.context);
  }

  unregisterAdapter(name: string): void {
    const adapter = this.adapters.get(name);
    if (!adapter) return;
    adapter.detach();
    this.adapters.delete(name);
    const index = this.adapterList.indexOf(adapter);
    if (index >= 0) {
      this.adapterList.splice(index, 1);
    }
  }

  getAdapter<T extends IGameInputAdapter>(name: string): T | undefined {
    return this.adapters.get(name) as T | undefined;
  }

  setAdapterEnabled(name: string, enabled: boolean): void {
    const adapter = this.adapters.get(name);
    if (adapter) {
      adapter.enabled = enabled;
    }
  }

  dispatchInput(input: GameInput): void {
    this.inputQueue.push(input);
  }

  drainInputs(): GameInput[] {
    // The returned array is borrowed until the next drainInputs() call. Runtime
    // consumers already finish dispatch before the next adapter tick.
    const drained = this.inputQueue;
    this.inputQueue = this.drainedInputQueue;
    this.inputQueue.length = 0;
    this.drainedInputQueue = drained;
    return drained;
  }

  _tick(deltaMs: number): void {
    for (let i = 0; i < this.adapterList.length; i++) {
      const adapter = this.adapterList[i];
      if (adapter.enabled) {
        adapter._tick?.(deltaMs);
      }
    }
  }
}
