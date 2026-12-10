import { describe, expect, it } from 'vitest';
import { GameItemCatalog, GAME_ITEM_NO_SLOT, type GameItem } from './GameItemCatalog';

interface TestItem extends GameItem {
  readonly category: string;
}

function item(key: string, slot: number, maxCount = 1): TestItem {
  return { key, name: key, slot, maxCount, category: 'test' };
}

describe('GameItemCatalog', () => {
  it('returns registration indices in order', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    expect(catalog.register(item('sword', weapon))).toBe(0);
    expect(catalog.register(item('potion', GAME_ITEM_NO_SLOT, 5))).toBe(1);
    expect(catalog.size).toBe(2);
    catalog.seal();
    expect(catalog.getItem(0).key).toBe('sword');
    expect(catalog.getItem(1).key).toBe('potion');
  });

  it('throws on duplicate item keys', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    catalog.register(item('sword', weapon));
    expect(() => catalog.register(item('sword', weapon))).toThrow(Error);
  });

  it('throws on unknown slots', () => {
    const catalog = new GameItemCatalog<TestItem>();
    catalog.defineSlot('weapon');
    expect(() => catalog.register(item('sword', 5))).toThrow(Error);
  });

  it('throws when defining or registering after seal', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    catalog.register(item('sword', weapon));
    catalog.seal();
    expect(() => catalog.defineSlot('armor')).toThrow(Error);
    expect(() => catalog.register(item('axe', weapon))).toThrow(Error);
  });

  it('accepts no-slot items without adding them to slot lists', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    catalog.register(item('potion', GAME_ITEM_NO_SLOT, 5));
    catalog.register(item('sword', weapon));
    catalog.seal();
    expect(catalog.getItemsForSlot(weapon)).toEqual([1]);
  });

  it('returns per-slot lists in registration order', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    const armor = catalog.defineSlot('armor');
    const trinket = catalog.defineSlot('trinket');
    catalog.register(item('sword', weapon));
    catalog.register(item('shield', armor));
    catalog.register(item('axe', weapon));
    catalog.register(item('potion', GAME_ITEM_NO_SLOT, 5));
    catalog.seal();
    expect(catalog.getItemsForSlot(weapon)).toEqual([0, 2]);
    expect(catalog.getItemsForSlot(armor)).toEqual([1]);
    expect(catalog.getItemsForSlot(trinket)).toEqual([]);
    expect(catalog.getItemsForSlot(trinket)).toBe(catalog.getItemsForSlot(99));
    // Immutability is enforced by the readonly types + the sealed guard; the code
    // no longer runtime-freezes (Object.freeze is unsupported on Roku — HS-1051).
  });

  it('finds item indices by key and returns -1 for misses', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    catalog.register(item('sword', weapon));
    catalog.register(item('axe', weapon));
    catalog.seal();
    expect(catalog.getIndexForKey('axe')).toBe(1);
    expect(catalog.getIndexForKey('missing')).toBe(-1);
  });

  it('seals idempotently', () => {
    const catalog = new GameItemCatalog<TestItem>();
    const weapon = catalog.defineSlot('weapon');
    catalog.register(item('sword', weapon));
    catalog.seal();
    const list = catalog.getItemsForSlot(weapon);
    catalog.seal();
    expect(catalog.isSealed).toBe(true);
    expect(catalog.getItemsForSlot(weapon)).toBe(list);
  });
});
