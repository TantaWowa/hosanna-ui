import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { ISGROMessagePort, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ITickable, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';

const MESSAGE_WAIT_MS = 16;
const MAX_MESSAGES_PER_TICK = 32;
let nextLoopId = 0;

/**
 * Runs a private message port for one session on a dedicated command Task.
 *
 * Roku occupies the Task until stop(), keeping its runtime services ticking.
 * Other targets yield to the existing task-scoped TimerService scheduler.
 * The caller owns field observers and removes them when run() settles. Stop
 * must arrive through the private port while Roku's command dispatcher is busy.
 */
export class AsyncTaskMessageLoop<T = unknown> implements ITickable {
  @inject({ eager: true }) private systemService!: ISystemService;
  @inject({ eager: true }) private timerService!: TimerService;

  readonly id: string;
  private completion = new HsPromise<void>();
  private started = false;
  private stopped = false;
  private registered = false;
  private pumping = false;

  constructor(
    private port: ISGROMessagePort,
    private onMessage: (message: T) => void,
  ) {
    nextLoopId++;
    this.id = 'asyncTaskMessageLoop-' + String(nextLoopId);
  }

  /** Starts once. Repeated calls return the same session completion promise. */
  run(): HsPromise<void> {
    if (this.started || this.stopped) return this.completion;
    this.started = true;
    if (GetGlobalAA().isAsyncManagerTask !== true) {
      this.fail(new Error('AsyncTaskMessageLoop must run inside a Hosanna command Task'));
      return this.completion;
    }

    try {
      if (AppUtils.getPlatform() === PlatformType.Roku) {
        this.pumping = true;
        this.runRokuLoop();
        this.finishPump();
      } else {
        this.timerService.registerTickable(this);
        this.registered = true;
      }
    } catch (error) {
      this.fail(error);
    }
    return this.completion;
  }

  /** Stops permanently, including when called before run(). */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.unregister();
    // The current callback can still touch retained nodes or throw after stop().
    if (!this.pumping) this.completion.resolve();
  }

  /** Called in the owning Task's scope by its existing TimerService. */
  _tick(_delta: number): void {
    if (!this.started || this.stopped || this.pumping) return;
    this.pumping = true;
    try {
      for (let index = 0; index < MAX_MESSAGES_PER_TICK && !this.stopped; index++) {
        const message = this.port.GetMessage();
        if (message === undefined || message === null) break;
        this.onMessage(message);
      }
    } catch (error) {
      this.fail(error);
      return;
    }
    this.finishPump();
  }

  private runRokuLoop(): void {
    const elapsed = CreateObject<ISGROTimespan>('roTimespan');
    elapsed.Mark();
    while (!this.stopped) {
      const message = this.port.WaitMessage(MESSAGE_WAIT_MS);
      const delta = elapsed.TotalMilliseconds();
      elapsed.Mark();
      this.systemService._tick(delta);
      this.timerService._tick(delta);
      if (!this.stopped && message !== undefined && message !== null) {
        this.onMessage(message);
      }
    }
  }

  private fail(error: unknown): void {
    this.pumping = false;
    this.stopped = true;
    this.unregister();
    this.completion.reject(error);
  }

  private finishPump(): void {
    this.pumping = false;
    if (this.stopped) this.completion.resolve();
  }

  private unregister(): void {
    if (this.registered) {
      this.registered = false;
      this.timerService.unregisterTickable(this);
    }
  }
}
