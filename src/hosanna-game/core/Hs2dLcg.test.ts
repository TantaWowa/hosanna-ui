import { describe, expect, it } from 'vitest';
import { Hs2dLcg } from './Hs2dLcg';

describe('Hs2dLcg', () => {
  it('is deterministic for a given seed', () => {
    const a = new Hs2dLcg(12345);
    const b = new Hs2dLcg(12345);
    for (let i = 0; i < 100; i++) {
      expect(a.nextFloat()).toBe(b.nextFloat());
    }
  });

  it('produces different streams for different seeds', () => {
    const a = new Hs2dLcg(1);
    const b = new Hs2dLcg(2);
    let anyDifferent = false;
    for (let i = 0; i < 20; i++) {
      if (a.nextFloat() !== b.nextFloat()) anyDifferent = true;
    }
    expect(anyDifferent).toBe(true);
  });

  it('keeps next() in [0, 1)', () => {
    const lcg = new Hs2dLcg(7);
    for (let i = 0; i < 1000; i++) {
      const v = lcg.nextFloat();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('remaps a zero seed to a non-collapsing stream', () => {
    const lcg = new Hs2dLcg(0);
    expect(lcg.nextFloat()).toBeGreaterThan(0);
    expect(lcg.nextFloat()).not.toBe(lcg.nextFloat());
  });

  it('nextRange stays within bounds; nextInt within [min, max)', () => {
    const lcg = new Hs2dLcg(99);
    for (let i = 0; i < 500; i++) {
      const r = lcg.nextRange(10, 20);
      expect(r).toBeGreaterThanOrEqual(10);
      expect(r).toBeLessThan(20);
      const n = lcg.nextInt(3, 6);
      expect(n === 3 || n === 4 || n === 5).toBe(true);
    }
    expect(lcg.nextInt(5, 5)).toBe(5); // empty range returns min
  });

  it('reset restores the stream', () => {
    const lcg = new Hs2dLcg(42);
    const first = [lcg.nextFloat(), lcg.nextFloat(), lcg.nextFloat()];
    lcg.reset(42);
    expect([lcg.nextFloat(), lcg.nextFloat(), lcg.nextFloat()]).toEqual(first);
  });
});
