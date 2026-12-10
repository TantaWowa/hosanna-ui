import { describe, expect, it } from 'vitest';
import { Hs2dUpgradeCatalog, type Hs2dUpgradeTrackDef } from './Hs2dUpgradeCatalog';

const TRACKS: Hs2dUpgradeTrackDef[] = [
  { id: 'power', name: 'Power', description: 'more power', maxLevel: 3, costs: [10, 20, 40] },
  { id: 'speed', name: 'Speed', description: 'faster', maxLevel: 2, costs: [15, 30] },
];

describe('Hs2dUpgradeCatalog', () => {
  it('looks up tracks and returns undefined for unknown ids', () => {
    const catalog = new Hs2dUpgradeCatalog(TRACKS);
    expect(catalog.getTrack('power')?.name).toBe('Power');
    expect(catalog.getTrack('nope')).toBeUndefined();
  });

  it('clamps levels to 0..maxLevel integers', () => {
    const catalog = new Hs2dUpgradeCatalog(TRACKS);
    expect(catalog.clampLevel('power', -5)).toBe(0);
    expect(catalog.clampLevel('power', 2.9)).toBe(2);
    expect(catalog.clampLevel('power', 99)).toBe(3);
    expect(catalog.clampLevel('power', 'x' as unknown)).toBe(0);
    expect(catalog.clampLevel('unknown', 1)).toBe(0);
  });

  it('reports next cost and -1 when maxed', () => {
    const catalog = new Hs2dUpgradeCatalog(TRACKS);
    expect(catalog.getNextCost('power', 0)).toBe(10);
    expect(catalog.getNextCost('power', 2)).toBe(40);
    expect(catalog.getNextCost('power', 3)).toBe(-1);
    expect(catalog.getNextCost('unknown', 0)).toBe(-1);
  });
});
