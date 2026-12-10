import { describe, expect, it } from 'vitest';
import { Hs2dAutoScrollCamera } from './Hs2dAutoScrollCamera';

function createRig(): Hs2dAutoScrollCamera {
  return new Hs2dAutoScrollCamera({
    baseSpeed: 130,
    boostSpeed: 45,
    brakeSpeed: 118,
    minSpeed: 12,
    boostPushPerSecond: 0.24,
    brakePushPerSecond: 0.72,
    coolPerSecond: 0.2,
    speedChangePerSecond: 26,
    turboSpeedChangePerSecond: 520,
    megaBoostMultiplier: 9,
    zoom: {
      max: 1.0,
      mid: 1.0,
      min: 0.8,
      changePerSecond: 0.65,
      baseSpeed: 130,
      midSpeed: 140,
      maxSpeed: 1000,
    },
  });
}

describe('Hs2dAutoScrollCamera', () => {
  it('starts at base speed and max zoom', () => {
    const rig = createRig();

    expect(rig.speed).toBe(130);
    expect(rig.zoom).toBe(1);
    expect(rig.throttle).toBe(0);
  });

  it('ramps throttle and speed while pushing forward', () => {
    const rig = createRig();

    for (let i = 0; i < 120; i++) {
      rig.update(1000 / 60, { direction: -1, pushDepth: 1 });
    }

    expect(rig.throttle).toBeCloseTo(0.48, 2);
    expect(rig.speed).toBeGreaterThan(130);
    expect(rig.speed).toBeLessThanOrEqual(130 + 45);
  });

  it('brakes below base speed but never under minSpeed, then cools back', () => {
    const rig = createRig();

    for (let i = 0; i < 600; i++) {
      rig.update(1000 / 60, { direction: 1, pushDepth: 1 });
    }
    expect(rig.throttle).toBeCloseTo(-1, 1);
    expect(rig.speed).toBeGreaterThanOrEqual(12);
    expect(rig.speed).toBeLessThan(130);

    for (let i = 0; i < 1200; i++) {
      rig.update(1000 / 60, { direction: 0, pushDepth: 0 });
    }
    expect(rig.throttle).toBeCloseTo(0, 1);
    expect(rig.speed).toBeCloseTo(130, 0);
  });

  it('snaps to mega-boost speed, zooms out, and decays after it expires', () => {
    const rig = createRig();

    rig.startMegaBoost(3000);
    rig.update(1000 / 60, { direction: 0, pushDepth: 0 });
    expect(rig.speed).toBe(130 * 9);

    for (let i = 0; i < 120; i++) {
      rig.update(1000 / 60, { direction: 0, pushDepth: 0 });
    }
    // mid-boost: zoomed out toward min while speed is pegged
    expect(rig.zoom).toBeLessThan(1);

    for (let i = 0; i < 480; i++) {
      rig.update(1000 / 60, { direction: 0, pushDepth: 0 });
    }
    expect(rig.megaBoostMs).toBe(0);
    expect(rig.speed).toBeLessThan(130 * 9);

    for (let i = 0; i < 1200; i++) {
      rig.update(1000 / 60, { direction: 0, pushDepth: 0 });
    }
    expect(rig.speed).toBeCloseTo(130, 0);
    expect(rig.zoom).toBeCloseTo(1, 1);
  });

  it('reset restores base speed, max zoom, and clears boosts', () => {
    const rig = createRig();

    rig.startMegaBoost(3000);
    for (let i = 0; i < 60; i++) {
      rig.update(1000 / 60, { direction: -1, pushDepth: 1 });
    }
    rig.reset();

    expect(rig.speed).toBe(130);
    expect(rig.zoom).toBe(1);
    expect(rig.throttle).toBe(0);
    expect(rig.megaBoostMs).toBe(0);
  });
});
