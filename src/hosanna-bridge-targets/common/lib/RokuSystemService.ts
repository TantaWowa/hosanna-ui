/**
 * `RokuSystemService` implements the `ISystemService` interface for simulating system time and ticking on Roku.
 * It provides a simple mechanism for tracking time and periodic updates in a Roku environment.
 */
export class RokuSystemService {
  /**
   * Unique identifier for the service.
   */
  id = 'webSystemService';

  /**
   * The current simulated system time in milliseconds.
   */
  nowMs = 0;

  timeSpan: { TotalMilliseconds(): number };

  /**
   * Creates a new instance of `RokuSystemService`.
   */
  constructor() {
    this.timeSpan = CreateObject('roTimespan') as { TotalMilliseconds(): number };
    console.info('Created RokuSystemService');
  }

  /**
   * Returns the current simulated system time in milliseconds.
   * @returns The current time in ms.
   */
  now(): number {
    return this.nowMs;
  }

  /**
   * The last recorded seconds value (not currently used).
   */
  // lastSeconds = 0;

  /**
   * Advances the simulated system time by the given delta (default 16.6 ms per tick).
   * @param delta - The time delta in milliseconds since the last tick.
   */
  _tick(delta: number): void {
    //FIXME
    // const diff = this.nowMs - this.lastSeconds;
    // this.nowMs = Date.now() / 1000;
    this.nowMs = this.timeSpan.TotalMilliseconds();
    // console.info('RokuSystemService: Tick: ', this.nowMs);
    // hs_native_roku(`? "nowMs: " m.nowMs `)
    // this.lastSeconds = this.nowMs;
    // this.nowMs += 16.6; // 16 FPS
  }
}
