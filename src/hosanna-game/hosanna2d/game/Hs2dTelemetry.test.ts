import { describe, expect, it, vi } from 'vitest';
import { Hs2dTelemetry } from './Hs2dTelemetry';

describe('Hs2dTelemetry', () => {
  it('marks and reads phase timing from an injected timer', () => {
    const timer = {
      Mark: vi.fn(),
      TotalMilliseconds: vi.fn(() => 12.34),
    };
    const telemetry = new Hs2dTelemetry(timer);

    telemetry.markPhase();

    expect(timer.Mark).toHaveBeenCalledTimes(1);
    expect(telemetry.readPhaseMs()).toBe(12.34);
  });

  it('returns zero phase time when no timer is available', () => {
    const telemetry = new Hs2dTelemetry(undefined);

    telemetry.markPhase();

    expect(telemetry.readPhaseMs()).toBe(0);
  });

  it('formats perf values to one decimal place by flooring', () => {
    expect(Hs2dTelemetry.formatPerfMs(12.39)).toBe(12.3);
    expect(Hs2dTelemetry.formatPerfMs(0.04)).toBe(0);
  });

  it('accumulates named phase milliseconds across a stats window', () => {
    let nextMs = 0;
    const timer = {
      Mark: vi.fn(),
      TotalMilliseconds: vi.fn(() => nextMs),
    };
    const telemetry = new Hs2dTelemetry(timer);

    nextMs = 2.5;
    expect(telemetry.accumulatePhase('render')).toBe(2.5);
    nextMs = 1.5;
    telemetry.accumulatePhase('render');
    telemetry.accumulate('sprites', 3);

    expect(telemetry.getAccumulatedMs('render')).toBe(4);
    expect(telemetry.getAccumulatedMs('sprites')).toBe(3);
    expect(telemetry.getAccumulatedMs('missing')).toBe(0);

    telemetry.resetAccumulators();

    expect(telemetry.getAccumulatedMs('render')).toBe(0);
    expect(telemetry.getAccumulatedMs('sprites')).toBe(0);
  });

  it('accumulates zero phase time without a timer', () => {
    const telemetry = new Hs2dTelemetry(undefined);

    expect(telemetry.accumulatePhase('render')).toBe(0);
    expect(telemetry.getAccumulatedMs('render')).toBe(0);
  });
});
