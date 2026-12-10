import { describe, expect, it } from 'vitest';
import { Hs2dUpgradeCatalog, type Hs2dUpgradeTrackDef } from './Hs2dUpgradeCatalog';
import { Hs2dProgressStore, type Hs2dProgressPersistence } from './Hs2dProgressStore';

const TRACKS: Hs2dUpgradeTrackDef[] = [
  { id: 'power', name: 'Power', description: '', maxLevel: 3, costs: [10, 20, 40] },
  { id: 'speed', name: 'Speed', description: '', maxLevel: 2, costs: [15, 30] },
];

class FakePersistence implements Hs2dProgressPersistence {
  store: Record<string, unknown> = {};
  constructor(seed?: Record<string, unknown>) {
    if (seed) this.store = seed;
  }
  readProgress(gameId: string): unknown {
    return this.store[gameId];
  }
  writeProgress(gameId: string, data: unknown): void {
    this.store[gameId] = data;
  }
}

function makeStore(persistence: FakePersistence): Hs2dProgressStore {
  return new Hs2dProgressStore('game', new Hs2dUpgradeCatalog(TRACKS), persistence);
}

describe('Hs2dProgressStore', () => {
  it('starts empty and banks currency, persisting a JSON-safe payload', () => {
    const persistence = new FakePersistence();
    const store = makeStore(persistence);
    expect(store.getCurrency()).toBe(0);
    store.addCurrency(50);
    store.addCurrency(-10); // ignored
    store.addCurrency(0); // ignored
    expect(store.getCurrency()).toBe(50);
    expect(persistence.store.game).toEqual({ currency: 50, upgrades: {} });
  });

  it('purchases upgrades: deducts, raises level, blocks when broke or maxed', () => {
    const store = makeStore(new FakePersistence());
    store.addCurrency(100);
    expect(store.purchaseUpgrade('ship', 'power')).toBe(true); // -10
    expect(store.getUpgradeLevel('ship', 'power')).toBe(1);
    expect(store.getCurrency()).toBe(90);
    expect(store.purchaseUpgrade('ship', 'power')).toBe(true); // -20 -> lvl 2
    expect(store.purchaseUpgrade('ship', 'power')).toBe(true); // -40 -> lvl 3 (max)
    expect(store.getUpgradeLevel('ship', 'power')).toBe(3);
    expect(store.getNextCost('ship', 'power')).toBe(-1);
    expect(store.purchaseUpgrade('ship', 'power')).toBe(false); // maxed
    expect(store.canPurchase('ship', 'power')).toBe(false);
  });

  it('blocks a purchase the wallet cannot afford', () => {
    const store = makeStore(new FakePersistence());
    store.addCurrency(5);
    expect(store.canPurchase('ship', 'power')).toBe(false);
    expect(store.purchaseUpgrade('ship', 'power')).toBe(false);
    expect(store.getCurrency()).toBe(5);
  });

  it('keeps upgrade levels isolated per entity id (multiple ships)', () => {
    const store = makeStore(new FakePersistence());
    store.addCurrency(100);
    store.purchaseUpgrade('shipA', 'power');
    expect(store.getUpgradeLevel('shipA', 'power')).toBe(1);
    expect(store.getUpgradeLevel('shipB', 'power')).toBe(0);
    const levels = store.getUpgradeLevels('shipB');
    expect(levels).toEqual({ power: 0, speed: 0 });
  });

  it('round-trips through persistence and normalizes garbage payloads', () => {
    const persistence = new FakePersistence();
    const store = makeStore(persistence);
    store.addCurrency(60);
    store.purchaseUpgrade('ship', 'speed'); // -15 -> lvl 1, 45 left
    // Reload from the same persistence.
    const reloaded = makeStore(persistence);
    expect(reloaded.getCurrency()).toBe(45);
    expect(reloaded.getUpgradeLevel('ship', 'speed')).toBe(1);

    // Garbage payload: unknown track dropped, over-cap level clamped, bad currency zeroed.
    const dirty = new FakePersistence({
      game: { currency: -99, upgrades: { ship: { power: 99, bogus: 5 } } },
    });
    const fromDirty = makeStore(dirty);
    expect(fromDirty.getCurrency()).toBe(0);
    expect(fromDirty.getUpgradeLevel('ship', 'power')).toBe(3); // clamped to max
    expect(fromDirty.getUpgradeLevels('ship')).toEqual({ power: 3, speed: 0 });
  });
});
