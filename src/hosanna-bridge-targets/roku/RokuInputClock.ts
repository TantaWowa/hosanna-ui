import type { IFrameClock, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { HsMainCommandType, type IHosannaScene } from '@hs-src/hosanna-ui/hosanna-api';
import type { IROSGNodeEvent, ISGNTimer } from '@hs-src/hosanna-bridge-targets/common/sg-api';

const FRAME_MS = 1000 / 60;

/** Main drives input bursts. Scene owns other work only after Main confirms it stopped. */
export class RokuInputClock implements IFrameClock {
  running = false;
  private active = false;
  private awaitingPark = false;
  private advancing = false;
  private requested = false;
  // -1 is stopped, 0 is repeating. A positive delay is a one-shot deadline.
  private armed = -1;

  constructor(private timers: TimerService, private timer: ISGNTimer, private scene: IHosannaScene) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.awaitingPark = true;
    this.scene.observeFieldScoped('hsMainClock', this.onMainClock.bind(this));
    this.timer.observeFieldScoped('fire', this.onFire.bind(this));
    this.scene.mainCommand = { command: HsMainCommandType.UseSceneClock };
    this.requestFrame();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.active && !this.awaitingPark) this.driveMain(false);
    this.active = false;
    this.requested = false;
    this.timer.control = 'stop';
    this.armed = -1;
    this.timer.unobserveFieldScoped('fire');
    this.scene.unobserveFieldScoped('hsMainClock');
  }

  requestFrame(): void {
    if (!this.running || this.requested) return;
    this.requested = true;
    if (!this.advancing) this.schedule();
  }

  timersChanged(): void {
    if (this.running && !this.advancing && !this.requested) this.schedule();
  }

  onInput(): void {
    if (!this.running) return;
    this.requested = true;
    if (this.active) return;
    this.active = true;
    if (this.armed >= 0) {
      this.timer.control = 'stop';
      this.armed = -1;
    }
    if (!this.awaitingPark) this.driveMain(true);
  }

  private driveMain(active: boolean): void {
    this.scene.mainCommand = { command: HsMainCommandType.SetSceneClockActive, active };
  }

  private onMainClock(event: IROSGNodeEvent<boolean>): void {
    if (!this.running) return;
    if (event.getData()) {
      if (this.active && !this.awaitingPark && !this.advancing) this.advance();
      return;
    }

    if (!this.awaitingPark) return;
    this.awaitingPark = false;
    // Input or a deadline may have arrived while Main was processing the stop.
    if (this.active) this.driveMain(true);
    else this.schedule();
  }

  private onFire(): void {
    if (!this.running || this.armed < 0 || this.advancing) return;
    if (this.armed > 0) this.armed = -1;
    this.advance();
  }

  private advance(): void {
    this.advancing = true;
    this.requested = false;
    try {
      this.tick();
    } catch (error) {
      this.advancing = false;
      this.stop();
      throw error;
    }
    this.advancing = false;
    if (this.running) this.schedule();
  }

  protected tick(): void {
    hs_native_roku('hs_app_tick()');
  }

  private schedule(): void {
    if (this.awaitingPark) return;
    if (this.active) {
      // Only explicit follow-up frames should extend an input burst.
      if (!this.requested) {
        this.active = false;
        this.awaitingPark = true;
        this.driveMain(false);
      }
      return;
    }

    const delay = this.requested ? 0 : this.timers.nextFrameDelay();
    const repeating = delay >= 0 && delay <= FRAME_MS;
    if (repeating && this.armed === 0) return;
    if (this.armed >= 0) this.timer.control = 'stop';
    this.armed = repeating ? 0 : delay;
    if (delay < 0) return;
    // LongInteger division loses milliseconds and Timer.duration rejects the result.
    // HSC lowers ceil to Int, so division yields Float seconds without rounding down.
    let durationMs = FRAME_MS;
    if (!repeating) durationMs = Math.ceil(delay);
    this.timer.duration = durationMs / 1000;
    this.timer.repeat = repeating;
    this.timer.control = 'start';
  }
}
