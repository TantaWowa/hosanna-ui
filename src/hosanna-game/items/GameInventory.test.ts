import { describe, expect, it } from 'vitest';
import { GameItemCatalog, GAME_ITEM_NO_SLOT, type GameItem } from './GameItemCatalog';
import { GameInventory, type GameInventorySave } from './GameInventory';

interface TestItem extends GameItem {
  readonly category: string;
}

interface TestCatalog {
  catalog: GameItemCatalog<TestItem>;
  melee: number;
  ranged: number;
  sword: number;
  axe: number;
  bow: number;
  potion: number;
  elixir: number;
}

function testItem(key: string, slot: number, maxCount = 1): TestItem {
  return { key, name: key, slot, maxCount, category: 'test' };
}

function makeCatalog(seal = true): TestCatalog {
  const catalog = new GameItemCatalog<TestItem>();
  const melee = catalog.defineSlot('melee');
  const ranged = catalog.defineSlot('ranged');
  const sword = catalog.register(testItem('sword', melee));
  const axe = catalog.register(testItem('axe', melee));
  const bow = catalog.register(testItem('bow', ranged));
  const potion = catalog.register(testItem('potion', GAME_ITEM_NO_SLOT, 5));
  const elixir = catalog.register(testItem('elixir', GAME_ITEM_NO_SLOT, 2));
  if (seal) {
    catalog.seal();
  }
  return { catalog, melee, ranged, sword, axe, bow, potion, elixir };
}

function makeInventory(): { inv: GameInventory<TestItem> } & TestCatalog {
  const data = makeCatalog();
  return { ...data, inv: new GameInventory(data.catalog, ['gold', 'xp']) };
}

describe('GameInventory', () => {
  it('throws when constructed with an unsealed catalog', () => {
    const data = makeCatalog(false);
    expect(() => new GameInventory(data.catalog, ['gold'])).toThrow(Error);
  });

  it('handles currency add, floor, negative ignore, spend success, and spend refusal', () => {
    const { inv } = makeInventory();
    const gold = inv.getCurrencyHandle('gold');
    expect(gold).toBe(0);
    expect(inv.getCurrencyHandle('missing')).toBe(-1);
    inv.addCurrency(gold, 10.9);
    expect(inv.getCurrency(gold)).toBe(10);
    const revision = inv.snapshot.revision;
    inv.addCurrency(gold, -5);
    inv.addCurrency(gold, Number.NaN);
    expect(inv.getCurrency(gold)).toBe(10);
    expect(inv.snapshot.revision).toBe(revision);
    expect(inv.spendCurrency(gold, 4.8)).toBe(true);
    expect(inv.getCurrency(gold)).toBe(6);
    expect(inv.spendCurrency(gold, 7)).toBe(false);
    expect(inv.getCurrency(gold)).toBe(6);
  });

  it('adds items, clamps at maxCount, and returns the actual quantity added', () => {
    const { inv, potion, sword } = makeInventory();
    expect(inv.add(potion, 3.9)).toBe(3);
    expect(inv.getCount(potion)).toBe(3);
    expect(inv.add(potion, 10)).toBe(2);
    expect(inv.getCount(potion)).toBe(5);
    expect(inv.add(potion)).toBe(0);
    expect(inv.add(sword, 2)).toBe(1);
    expect(inv.getCount(sword)).toBe(1);
  });

  it('refuses consume when not enough are held and leaves count unchanged', () => {
    const { inv, potion } = makeInventory();
    inv.add(potion, 2);
    const revision = inv.snapshot.revision;
    expect(inv.consume(potion, 3)).toBe(false);
    expect(inv.getCount(potion)).toBe(2);
    expect(inv.snapshot.revision).toBe(revision);
    expect(inv.consume(potion)).toBe(true);
    expect(inv.getCount(potion)).toBe(1);
  });

  it('equips only owned matching-slot items and exposes cached item identity', () => {
    const { catalog, inv, melee, ranged, sword } = makeInventory();
    expect(inv.equip(melee, sword)).toBe(false);
    inv.add(sword);
    expect(inv.equip(ranged, sword)).toBe(false);
    expect(inv.equip(melee, sword)).toBe(true);
    expect(inv.getEquippedIndex(melee)).toBe(sword);
    expect(inv.getEquipped(melee)).toBe(catalog.getItem(sword));
    inv.unequip(melee);
    expect(inv.getEquippedIndex(melee)).toBe(-1);
    expect(inv.getEquipped(melee)).toBeUndefined();
  });

  it('bumps revision once for successful mutations and never for no-ops', () => {
    const { inv, melee, ranged, sword, potion } = makeInventory();
    const gold = inv.getCurrencyHandle('gold');
    expect(inv.snapshot.revision).toBe(0);
    inv.addCurrency(gold, 0);
    expect(inv.snapshot.revision).toBe(0);
    inv.addCurrency(gold, 1);
    expect(inv.snapshot.revision).toBe(1);
    expect(inv.spendCurrency(gold, 2)).toBe(false);
    expect(inv.snapshot.revision).toBe(1);
    expect(inv.spendCurrency(gold, 1)).toBe(true);
    expect(inv.snapshot.revision).toBe(2);
    expect(inv.add(sword)).toBe(1);
    expect(inv.snapshot.revision).toBe(3);
    expect(inv.add(sword)).toBe(0);
    expect(inv.snapshot.revision).toBe(3);
    expect(inv.consume(potion)).toBe(false);
    expect(inv.snapshot.revision).toBe(3);
    expect(inv.equip(melee, sword)).toBe(true);
    expect(inv.snapshot.revision).toBe(4);
    expect(inv.equip(melee, sword)).toBe(true);
    expect(inv.snapshot.revision).toBe(4);
    expect(inv.equip(ranged, sword)).toBe(false);
    expect(inv.snapshot.revision).toBe(4);
    inv.unequip(ranged);
    expect(inv.snapshot.revision).toBe(4);
    inv.unequip(melee);
    expect(inv.snapshot.revision).toBe(5);
    inv.reset();
    expect(inv.snapshot.revision).toBe(6);
  });

  it('resets currencies, counts, and equipment', () => {
    const { inv, melee, sword, potion } = makeInventory();
    const gold = inv.getCurrencyHandle('gold');
    inv.addCurrency(gold, 20);
    inv.add(potion, 4);
    inv.add(sword);
    inv.equip(melee, sword);
    inv.reset();
    expect(inv.snapshot.currencies).toEqual([0, 0]);
    expect(inv.snapshot.counts).toEqual([0, 0, 0, 0, 0]);
    expect(inv.snapshot.equipped).toEqual([-1, -1]);
    expect(inv.getEquipped(melee)).toBeUndefined();
  });

  it('serializes and loads a round trip into matching snapshot arrays', () => {
    const { inv, catalog, melee, sword, potion } = makeInventory();
    const gold = inv.getCurrencyHandle('gold');
    const xp = inv.getCurrencyHandle('xp');
    inv.addCurrency(gold, 37);
    inv.addCurrency(xp, 8);
    inv.add(potion, 4);
    inv.add(sword);
    inv.equip(melee, sword);
    const save = inv.serialize();
    expect(save).toEqual({
      currencies: { gold: 37, xp: 8 },
      items: { sword: 1, potion: 4 },
      equipped: { melee: 'sword' },
    });
    const fresh = new GameInventory(catalog, ['gold', 'xp']);
    fresh.load(save);
    expect(fresh.snapshot.currencies).toEqual(inv.snapshot.currencies);
    expect(fresh.snapshot.counts).toEqual(inv.snapshot.counts);
    expect(fresh.snapshot.equipped).toEqual(inv.snapshot.equipped);
  });

  it('loads by dropping unknown keys, clamping over max, and validating equipped items', () => {
    const { inv, melee, sword, axe, potion } = makeInventory();
    const save: GameInventorySave = {
      currencies: { gold: 12.9, gems: 99, xp: -5 },
      items: { sword: 1, axe: 9, potion: 99, missing: 3 },
      equipped: { melee: 'sword', ranged: 'axe', missing: 'sword' },
    };
    inv.load(save);
    expect(inv.snapshot.currencies).toEqual([12, 0]);
    expect(inv.getCount(sword)).toBe(1);
    expect(inv.getCount(axe)).toBe(1);
    expect(inv.getCount(potion)).toBe(5);
    expect(inv.getEquippedIndex(melee)).toBe(sword);
    expect(inv.snapshot.equipped).toEqual([sword, -1]);
  });

  it('keeps snapshot array object identities across mutations', () => {
    const { inv, melee, sword, potion } = makeInventory();
    const currencies = inv.snapshot.currencies;
    const counts = inv.snapshot.counts;
    const equipped = inv.snapshot.equipped;
    inv.addCurrency(inv.getCurrencyHandle('gold'), 5);
    inv.add(sword);
    inv.add(potion, 2);
    inv.equip(melee, sword);
    inv.reset();
    inv.load({ currencies: { xp: 3 }, items: { potion: 1 }, equipped: {} });
    expect(inv.snapshot.currencies).toBe(currencies);
    expect(inv.snapshot.counts).toBe(counts);
    expect(inv.snapshot.equipped).toBe(equipped);
  });
});
