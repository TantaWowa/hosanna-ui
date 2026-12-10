import { GameItemCatalog, type GameItem } from './GameItemCatalog';

export interface GameInventorySnapshot {
  currencies: number[];
  counts: number[];
  equipped: number[];
  revision: number;
}

export interface GameInventorySave {
  currencies: Record<string, number>;
  items: Record<string, number>;
  equipped: Record<string, string>;
}

export class GameInventory<TItem extends GameItem> {
  private readonly currencyKeys: string[];
  private readonly currencies: number[];
  private readonly counts: number[];
  private readonly equipped: number[];
  private readonly equippedItems: (TItem | undefined)[];
  readonly snapshot: GameInventorySnapshot;

  constructor(
    private readonly catalog: GameItemCatalog<TItem>,
    currencyKeys: string[],
  ) {
    if (!catalog.isSealed) {
      throw new Error('GameInventory requires a sealed GameItemCatalog');
    }
    this.currencyKeys = currencyKeys.slice();
    this.currencies = new Array(this.currencyKeys.length).fill(0);
    this.counts = new Array(catalog.size).fill(0);
    this.equipped = new Array(catalog.slotCount).fill(-1);
    this.equippedItems = new Array(catalog.slotCount).fill(undefined);
    this.snapshot = {
      currencies: this.currencies,
      counts: this.counts,
      equipped: this.equipped,
      revision: 0,
    };
  }

  getCurrencyHandle(key: string): number {
    for (let i = 0; i < this.currencyKeys.length; i++) {
      if (this.currencyKeys[i] === key) {
        return i;
      }
    }
    return -1;
  }

  getCurrency(handle: number): number {
    if (!this.isCurrencyHandle(handle)) {
      return 0;
    }
    return this.currencies[handle];
  }

  addCurrency(handle: number, amount: number): void {
    if (!this.isCurrencyHandle(handle)) {
      return;
    }
    const added = floorPositive(amount);
    if (added <= 0) {
      return;
    }
    const updated = this.currencies[handle] + added;
    if (updated === this.currencies[handle]) {
      return;
    }
    this.currencies[handle] = updated;
    this.bumpRevision();
  }

  spendCurrency(handle: number, amount: number): boolean {
    if (!this.isCurrencyHandle(handle)) {
      return false;
    }
    const spent = floorPositive(amount);
    if (spent <= 0 || this.currencies[handle] < spent) {
      return false;
    }
    this.currencies[handle] -= spent;
    this.bumpRevision();
    return true;
  }

  getCount(index: number): number {
    if (!this.isItemIndex(index)) {
      return 0;
    }
    return this.counts[index];
  }

  has(index: number): boolean {
    return this.getCount(index) > 0;
  }

  add(index: number, count = 1): number {
    if (!this.isItemIndex(index)) {
      return 0;
    }
    const added = floorPositive(count);
    if (added <= 0) {
      return 0;
    }
    const item = this.catalog.getItem(index);
    const maxCount = floorPositive(item.maxCount);
    if (maxCount <= 0 || this.counts[index] >= maxCount) {
      return 0;
    }
    const actual = Math.min(added, maxCount - this.counts[index]);
    if (actual <= 0) {
      return 0;
    }
    this.counts[index] += actual;
    this.bumpRevision();
    return actual;
  }

  consume(index: number, count = 1): boolean {
    if (!this.isItemIndex(index)) {
      return false;
    }
    const consumed = floorPositive(count);
    if (consumed <= 0 || this.counts[index] < consumed) {
      return false;
    }
    this.counts[index] -= consumed;
    if (this.counts[index] <= 0) {
      this.clearEquippedIndex(index);
    }
    this.bumpRevision();
    return true;
  }

  equip(slot: number, index: number): boolean {
    if (!this.isSlotHandle(slot) || !this.isItemIndex(index)) {
      return false;
    }
    const item = this.catalog.getItem(index);
    if (this.counts[index] <= 0 || item.slot !== slot) {
      return false;
    }
    if (this.equipped[slot] === index) {
      return true;
    }
    this.equipped[slot] = index;
    this.equippedItems[slot] = item;
    this.bumpRevision();
    return true;
  }

  unequip(slot: number): void {
    if (!this.isSlotHandle(slot) || this.equipped[slot] === -1) {
      return;
    }
    this.equipped[slot] = -1;
    this.equippedItems[slot] = undefined;
    this.bumpRevision();
  }

  getEquippedIndex(slot: number): number {
    if (!this.isSlotHandle(slot)) {
      return -1;
    }
    return this.equipped[slot];
  }

  getEquipped(slot: number): TItem | undefined {
    if (!this.isSlotHandle(slot)) {
      return undefined;
    }
    return this.equippedItems[slot];
  }

  reset(): void {
    this.clearState();
    this.bumpRevision();
  }

  serialize(): GameInventorySave {
    const currencies: Record<string, number> = {};
    for (let i = 0; i < this.currencyKeys.length; i++) {
      if (this.currencies[i] > 0) {
        currencies[this.currencyKeys[i]] = this.currencies[i];
      }
    }
    const items: Record<string, number> = {};
    for (let i = 0; i < this.counts.length; i++) {
      if (this.counts[i] > 0) {
        items[this.catalog.getItem(i).key] = this.counts[i];
      }
    }
    const equipped: Record<string, string> = {};
    for (let i = 0; i < this.equipped.length; i++) {
      const index = this.equipped[i];
      if (index >= 0) {
        equipped[this.catalog.getSlotKey(i)] = this.catalog.getItem(index).key;
      }
    }
    return { currencies, items, equipped };
  }

  load(save: GameInventorySave): void {
    this.clearState();
    const raw = readRecord(save);
    const rawCurrencies = readRecord(raw.currencies);
    for (const key of Object.keys(rawCurrencies)) {
      const handle = this.getCurrencyHandle(key);
      if (handle < 0) {
        continue;
      }
      this.currencies[handle] = floorPositive(rawCurrencies[key]);
    }
    const rawItems = readRecord(raw.items);
    for (const key of Object.keys(rawItems)) {
      const index = this.catalog.getIndexForKey(key);
      if (index < 0) {
        continue;
      }
      const item = this.catalog.getItem(index);
      this.counts[index] = Math.min(floorPositive(rawItems[key]), floorPositive(item.maxCount));
    }
    const rawEquipped = readRecord(raw.equipped);
    for (const slotKey of Object.keys(rawEquipped)) {
      const slot = this.getSlotHandle(slotKey);
      if (slot < 0) {
        continue;
      }
      const itemKey = rawEquipped[slotKey];
      if (typeof itemKey !== 'string') {
        continue;
      }
      const index = this.catalog.getIndexForKey(itemKey);
      if (index < 0) {
        continue;
      }
      const item = this.catalog.getItem(index);
      if (this.counts[index] > 0 && item.slot === slot) {
        this.equipped[slot] = index;
        this.equippedItems[slot] = item;
      }
    }
    this.bumpRevision();
  }

  private clearState(): void {
    for (let i = 0; i < this.currencies.length; i++) {
      this.currencies[i] = 0;
    }
    for (let i = 0; i < this.counts.length; i++) {
      this.counts[i] = 0;
    }
    for (let i = 0; i < this.equipped.length; i++) {
      this.equipped[i] = -1;
      this.equippedItems[i] = undefined;
    }
  }

  private clearEquippedIndex(index: number): void {
    for (let i = 0; i < this.equipped.length; i++) {
      if (this.equipped[i] === index) {
        this.equipped[i] = -1;
        this.equippedItems[i] = undefined;
      }
    }
  }

  private getSlotHandle(key: string): number {
    for (let i = 0; i < this.catalog.slotCount; i++) {
      if (this.catalog.getSlotKey(i) === key) {
        return i;
      }
    }
    return -1;
  }

  private isCurrencyHandle(handle: number): boolean {
    return isWholeNumber(handle) && handle >= 0 && handle < this.currencies.length;
  }

  private isItemIndex(index: number): boolean {
    return isWholeNumber(index) && index >= 0 && index < this.counts.length;
  }

  private isSlotHandle(slot: number): boolean {
    return isWholeNumber(slot) && slot >= 0 && slot < this.equipped.length;
  }

  private bumpRevision(): void {
    this.snapshot.revision++;
  }
}

function floorPositive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.floor(value);
}

function isWholeNumber(value: number): boolean {
  return Number.isFinite(value) && Math.floor(value) === value;
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}
