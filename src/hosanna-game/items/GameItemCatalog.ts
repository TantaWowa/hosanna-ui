export const GAME_ITEM_NO_SLOT = -1;

export interface GameItem {
  readonly key: string;
  readonly name: string;
  readonly slot: number;
  readonly maxCount: number;
}

const EMPTY_SLOT_ITEMS: readonly number[] = [];

export class GameItemCatalog<TItem extends GameItem> {
  private readonly items: TItem[] = [];
  private readonly slotKeys: string[] = [];
  private slotItems: readonly (readonly number[])[] = [];
  private sealed = false;

  defineSlot(key: string): number {
    if (this.sealed) {
      throw new Error('GameItemCatalog is sealed');
    }
    for (let i = 0; i < this.slotKeys.length; i++) {
      if (this.slotKeys[i] === key) {
        throw new Error('Duplicate game item slot key: ' + key);
      }
    }
    const index = this.slotKeys.length;
    this.slotKeys.push(key);
    return index;
  }

  register(item: TItem): number {
    if (this.sealed) {
      throw new Error('GameItemCatalog is sealed');
    }
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].key === item.key) {
        throw new Error('Duplicate game item key: ' + item.key);
      }
    }
    if (item.slot !== GAME_ITEM_NO_SLOT && !this.isKnownSlot(item.slot)) {
      throw new Error('Unknown game item slot for ' + item.key + ': ' + item.slot);
    }
    const index = this.items.length;
    this.items.push(item);
    return index;
  }

  seal(): void {
    if (this.sealed) {
      return;
    }
    const slotItems: (readonly number[])[] = [];
    for (let i = 0; i < this.slotKeys.length; i++) {
      slotItems.push([]);
    }
    for (let i = 0; i < this.items.length; i++) {
      const slot = this.items[i].slot;
      if (slot !== GAME_ITEM_NO_SLOT) {
        (slotItems[slot] as number[]).push(i);
      }
    }
    for (let i = 0; i < slotItems.length; i++) {
      slotItems[i] = slotItems[i].length > 0 ? slotItems[i] : EMPTY_SLOT_ITEMS;
    }
    // Immutability is enforced by the readonly types and the `sealed` guard;
    // Object.freeze is unsupported on Roku/BrightScript (HS-1051).
    this.slotItems = slotItems;
    this.sealed = true;
  }

  get isSealed(): boolean {
    return this.sealed;
  }

  get size(): number {
    return this.items.length;
  }

  get slotCount(): number {
    return this.slotKeys.length;
  }

  getItem(index: number): TItem {
    return this.items[index];
  }

  getSlotKey(slot: number): string {
    return this.slotKeys[slot];
  }

  getIndexForKey(key: string): number {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].key === key) {
        return i;
      }
    }
    return -1;
  }

  getItemsForSlot(slot: number): readonly number[] {
    if (!this.isKnownSlot(slot)) {
      return EMPTY_SLOT_ITEMS;
    }
    return this.slotItems[slot] ?? EMPTY_SLOT_ITEMS;
  }

  private isKnownSlot(slot: number): boolean {
    return Number.isFinite(slot) && Math.floor(slot) === slot && slot >= 0 && slot < this.slotKeys.length;
  }
}
