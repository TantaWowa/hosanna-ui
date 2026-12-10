export interface Hs2dPhaseTimer {
  Mark(): void;
  TotalMilliseconds(): number;
}

/**
 * Phase timing for the frame loop. `markPhase`/`readPhaseMs` wrap an optional
 * platform timer; named accumulators collect per-phase milliseconds across a
 * stats window (typically one second) and are reset with the window.
 */
export class Hs2dTelemetry {
  private readonly accumulatedMs: Record<string, number> = {};
  private readonly accumulatorNames: string[] = [];

  constructor(private readonly phaseTimer: Hs2dPhaseTimer | undefined) {
  }

  markPhase(): void {
    const timer = this.phaseTimer;
    if (timer) {
      timer.Mark();
    }
  }

  readPhaseMs(): number {
    const timer = this.phaseTimer;
    if (!timer) {
      return 0;
    }
    return timer.TotalMilliseconds();
  }

  /** Read the current phase timer and add it to a named accumulator. */
  accumulatePhase(name: string): number {
    const ms = this.readPhaseMs();
    this.accumulate(name, ms);
    return ms;
  }

  accumulate(name: string, ms: number): void {
    if (this.accumulatedMs[name] === undefined) {
      this.accumulatedMs[name] = 0;
      this.accumulatorNames.push(name);
    }
    this.accumulatedMs[name] += ms;
  }

  getAccumulatedMs(name: string): number {
    return this.accumulatedMs[name] ?? 0;
  }

  resetAccumulators(): void {
    for (let i = 0; i < this.accumulatorNames.length; i++) {
      this.accumulatedMs[this.accumulatorNames[i]] = 0;
    }
  }

  static formatPerfMs(value: number): number {
    return Math.floor(value * 10) / 10;
  }
}
