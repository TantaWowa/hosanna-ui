import type { IFrameClock, TimerService } from '@hs-src/hosanna-bridge-core/TimerService';

const interval = 1000 / 60;

/** One outstanding timeout. A key preempts it while preserving the cadence of a hold. */
export class FrameClock implements IFrameClock {
  running = false;
  timers?: TimerService;
  private requested = false;
  private advancing = false;
  private handle?: number;
  private deadline = 0;
  private previous = 0;

  private readonly onFrame = () => {
    // Consume this deadline even if Roku fired the timer early. Immediate
    // input can still advance the UI without consuming a scheduled frame.
    this.deadline += interval;
    this.advance();
  };

  constructor(private readonly tick: (delta: number) => void) {}

  start() {
    if (this.running) return;
    this.running = true;
    this.requestFrame();
  }

  private cancel() {
    if (this.handle !== undefined) clearTimeout(this.handle);
    this.handle = undefined;
  }

  stop() {
    this.cancel();
    this.requested = this.running = false;
    this.deadline = this.previous = 0;
  }

  onInput() {
    // Input is dispatched inside the session transaction, before app.tick().
    if (!this.advancing) this.requestFrame();
  }

  requestFrame() {
    if (this.requested || !this.running) return;
    this.requested = true;
    if (!this.advancing) this.schedule(performance.now());
  }

  timersChanged() {
    if (this.running && !this.advancing && !this.requested) this.schedule(performance.now());
  }

  advance() {
    if (this.advancing) return this.requestFrame();
    this.cancel();
    const start = performance.now();
    const delta = this.previous ? Math.round(start - this.previous) : 17;
    this.previous = start;
    this.requested = false;
    this.advancing = true;
    try {
      this.tick(delta);
    } finally {
      this.advancing = false;
    }
    if (this.running) this.schedule(start);
  }

  private schedule(start: number) {
    this.cancel();
    const delay = this.requested ? 0 : this.timers?.nextFrameDelay() ?? -1;
    if (delay < 0) {
      this.previous = this.deadline = 0;
      return;
    }
    const now = performance.now();
    if (delay > interval) {
      this.deadline = 0;
      this.handle = setTimeout(() => this.advance(), Math.ceil(delay));
      return;
    }
    if (this.deadline <= start + 1) this.deadline = start + interval;
    this.handle = setTimeout(this.onFrame, Math.max(1, Math.round(this.deadline - now)));
  }
}
