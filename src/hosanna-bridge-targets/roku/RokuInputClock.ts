import type { IFrameClock, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import type { ISGNTimer } from '@hs-src/hosanna-bridge-targets/common/sg-api';

const FRAME_MS = 1000 / 60;
// Leave the Scene thread room to advance twice per output frame while handling input.
const ACTIVE_FRAME_MS = 8;

/** Scene-thread driver. Keep the native repeat phase across key down and up. */
export class RokuInputClock implements IFrameClock {
  running = false;
  private active = false;
  private advancing = false;
  private requested = false;
  // -1 is stopped, 0 is repeating. A positive delay is a one-shot deadline.
  private armed = -1;

  constructor(private timers: TimerService, private timer: ISGNTimer) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer.observeFieldScoped('fire', this.onFire.bind(this));
    this.requestFrame();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.setActive(false);
    this.requested = false;
    this.timer.control = 'stop';
    this.armed = -1;
    this.timer.unobserveFieldScoped('fire');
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
    // A key can be injected by a Main-driven tick. Do not re-enter the
    // application while its timers are still being processed.
    this.setActive(true);
    this.requested = true;
    if (!this.advancing) this.schedule();
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.driveMain(active);
    // Switch cadence exactly once on entering or leaving an input burst.
    if (this.running && this.armed === 0) {
      this.timer.control = 'stop';
      this.armed = -1;
    }
  }

  protected driveMain(active: boolean): void {
    hs_native_roku('GetGlobalAA().scene.mainCommand = { command: "SetSceneClockActive", active: active }');
  }

  private onFire(): void {
    if (!this.running || this.armed < 0) return;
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
    const delay = this.requested ? 0 : this.timers.nextFrameDelay();
    const repeating = delay >= 0 && delay <= FRAME_MS;
    // Held input and changes to the UI request follow-up frames. A repeating
    // background timer alone must not keep the Main timer awake.
    if (!this.requested) this.setActive(false);
    if (repeating && this.armed === 0) return;
    if (this.armed >= 0) this.timer.control = 'stop';
    this.armed = repeating ? 0 : delay;
    if (delay < 0) return;
    // LongInteger division loses milliseconds and Timer.duration rejects the result.
    // HSC lowers ceil to Int, so division yields Float seconds without rounding down.
    let durationMs = this.active ? ACTIVE_FRAME_MS : FRAME_MS;
    if (!repeating) durationMs = Math.ceil(delay);
    this.timer.duration = durationMs / 1000;
    this.timer.repeat = repeating;
    this.timer.control = 'start';
  }
}
