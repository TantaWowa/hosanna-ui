import { describe, expect, it } from 'vitest';
import { Hs2dLcg } from '../core/Hs2dLcg';
import {
  Hs2dCollectibleField,
  type Hs2dCollectorState,
  type Hs2dCollectibleFieldOptions,
} from './Hs2dCollectibleField';

const OPTIONS: Hs2dCollectibleFieldOptions = {
  capacity: 16,
  eventCapacity: 8,
  maxLifetimeMs: 10000,
  driftVy: 0,
  dragPerSecond: 2,
  seed: 1,
};

function collector(x: number, y: number, magnetRadius = 200, collectRadius = 40): Hs2dCollectorState {
  return { x, y, magnetRadius, magnetPullSpeed: 900, collectRadius };
}

function activeCount(field: Hs2dCollectibleField): number {
  let n = 0;
  const all = field.getCollectibles();
  for (let i = 0; i < all.length; i++) if (all[i].active) n++;
  return n;
}

describe('Hs2dCollectibleField', () => {
  it('spawns a burst and eventually collects coins onto a nearby collector', () => {
    const field = new Hs2dCollectibleField(OPTIONS, new Hs2dLcg(7));
    field.spawnBurst(0, 5, 10, 500, 500, 60, 120);
    expect(activeCount(field)).toBe(5);
    const collectors = [collector(500, 500)];
    let totalCollected = 0;
    for (let step = 0; step < 120 && activeCount(field) > 0; step++) {
      field.update(16, collectors, 1, -100000, 100000);
      totalCollected += field.eventCount;
    }
    expect(totalCollected).toBe(5);
    expect(activeCount(field)).toBe(0);
  });

  it('does not pull coins outside the magnet radius', () => {
    const field = new Hs2dCollectibleField({ ...OPTIONS, dragPerSecond: 100 }, new Hs2dLcg(7));
    // Spawn a single coin at rest far from the collector by using zero scatter speed.
    field.spawnBurst(0, 1, 10, 0, 0, 0, 0);
    const collectors = [collector(1000, 0, 100, 40)]; // 1000px away, radius 100
    const coin = field.getCollectibles()[0];
    for (let step = 0; step < 60; step++) {
      field.update(16, collectors, 1, -100000, 100000);
    }
    // Drag kills residual velocity; no magnet pull -> coin stays put, uncollected.
    expect(coin.active).toBe(true);
    expect(Math.abs(coin.x)).toBeLessThan(5);
  });

  it('homes a coin onto the nearest of several collectors', () => {
    const field = new Hs2dCollectibleField(OPTIONS, new Hs2dLcg(3));
    field.spawnBurst(1, 1, 10, 0, 0, 0, 0);
    const collectors = [collector(-800, 0), collector(120, 0)]; // second is nearest
    let collectedBy = -1;
    for (let step = 0; step < 120 && collectedBy < 0; step++) {
      field.update(16, collectors, 2, -100000, 100000);
      if (field.eventCount > 0) collectedBy = field.getEvents()[0].collectorIndex;
    }
    expect(collectedBy).toBe(1);
  });

  it('reports collect event fields', () => {
    const field = new Hs2dCollectibleField(OPTIONS, new Hs2dLcg(9));
    field.spawnAt(2, 25, 300, 300); // floating pickup at collector position-ish
    const collectors = [collector(300, 300, 0, 50)]; // no magnet, proximity only
    field.update(16, collectors, 1, -100000, 100000);
    expect(field.eventCount).toBe(1);
    const event = field.getEvents()[0];
    expect(event.kindIndex).toBe(2);
    expect(event.value).toBe(25);
    expect(event.collectorIndex).toBe(0);
  });

  it('culls collectibles outside the world-Y band', () => {
    const field = new Hs2dCollectibleField({ ...OPTIONS, driftVy: 500 }, new Hs2dLcg(1));
    field.spawnAt(0, 1, 0, 0);
    const collectors = [collector(9999, 9999)]; // far away, never collects
    field.update(16, collectors, 1, -100, 100); // drift 500px/s * ...
    // After enough steps it drifts past cullMaxY=100.
    for (let step = 0; step < 30; step++) field.update(16, collectors, 1, -100, 100);
    expect(activeCount(field)).toBe(0);
  });

  it('reuses slots with stable identity across updates (zero-alloc)', () => {
    const field = new Hs2dCollectibleField(OPTIONS, new Hs2dLcg(2));
    const first = field.getCollectibles();
    field.spawnBurst(0, 3, 5, 100, 100, 40, 80);
    field.update(16, [collector(9999, 9999)], 1, -100000, 100000);
    const second = field.getCollectibles();
    expect(second).toBe(first); // same array reference
    expect(second[0]).toBe(first[0]); // same slot objects
  });

  it('clear deactivates everything', () => {
    const field = new Hs2dCollectibleField(OPTIONS, new Hs2dLcg(4));
    field.spawnBurst(0, 5, 5, 0, 0, 40, 80);
    field.clear();
    expect(activeCount(field)).toBe(0);
    expect(field.activeCount).toBe(0);
  });
});
