import { describe, expect, it } from 'vitest';
import { Hs2dLcg } from '../core/Hs2dLcg';
import { Hs2dDropTable } from './Hs2dDropTable';

describe('Hs2dDropTable', () => {
  it('returns -1 for no-drop and valid indices for entries, roughly by weight', () => {
    const table = new Hs2dDropTable([
      { token: 'a', weight: 3 },
      { token: 'b', weight: 1 },
    ], 6); // total weight 10: 60% no drop, 30% a, 10% b
    const lcg = new Hs2dLcg(123);
    const counts = { noDrop: 0, a: 0, b: 0 };
    for (let i = 0; i < 10000; i++) {
      const index = table.roll(lcg);
      if (index < 0) counts.noDrop++;
      else if (table.getEntry(index).token === 'a') counts.a++;
      else counts.b++;
    }
    expect(counts.noDrop).toBeGreaterThan(counts.a);
    expect(counts.a).toBeGreaterThan(counts.b);
    // Rough proportions (wide tolerance for determinism drift).
    expect(counts.noDrop / 10000).toBeGreaterThan(0.5);
    expect(counts.noDrop / 10000).toBeLessThan(0.7);
  });

  it('always drops when no-drop weight is zero', () => {
    const table = new Hs2dDropTable([{ token: 'only', weight: 1 }], 0);
    const lcg = new Hs2dLcg(5);
    for (let i = 0; i < 50; i++) {
      expect(table.roll(lcg)).toBe(0);
    }
  });

  it('returns -1 when all weights are zero', () => {
    const table = new Hs2dDropTable([{ token: 'x', weight: 0 }], 0);
    expect(table.roll(new Hs2dLcg(1))).toBe(-1);
  });
});
