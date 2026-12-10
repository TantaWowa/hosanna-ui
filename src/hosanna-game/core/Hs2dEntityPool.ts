export interface Hs2dEntity {
  readonly index: number;
  active: boolean;
}

export interface Hs2dEntityPoolOptions<T extends Hs2dEntity> {
  id: string;
  capacity: number;
  /** Build-time slot factory; runs exactly `capacity` times in the constructor. */
  create: (index: number) => T;
  /** Fires when a slot becomes active (acquire or reuse). */
  onActivate?: (item: T) => void;
  /** Fires when a slot is released — park sprites and disable collision here (C3). */
  onDeactivate?: (item: T) => void;
  /** When every slot is active, reuse the oldest activation instead of returning undefined. */
  reuseOldestWhenFull?: boolean;
}

export interface Hs2dEntityPoolStats {
  id: string;
  capacity: number;
  activeItems: number;
}

/**
 * Fixed-capacity pool of logical entities (Performance Covenant C3). All slots
 * are allocated in the constructor and never grow; activation flips a flag.
 *
 * C3 corollary: pools allocate, systems tick. This class owns allocation and
 * slot lifecycle only — per-frame behavior (velocity, lifetime, AI) belongs to
 * a system that runs a flat loop over `items`, skipping inactive slots.
 */
export class Hs2dEntityPool<T extends Hs2dEntity> {
  readonly id: string;
  readonly items: T[] = [];
  private readonly onActivate: ((item: T) => void) | undefined;
  private readonly onDeactivate: ((item: T) => void) | undefined;
  private readonly reuseOldestWhenFull: boolean;
  private sequence = 0;

  constructor(options: Hs2dEntityPoolOptions<T>) {
    this.id = options.id;
    this.onActivate = options.onActivate;
    this.onDeactivate = options.onDeactivate;
    this.reuseOldestWhenFull = options.reuseOldestWhenFull === true;
    const capacity = Math.max(0, Math.floor(options.capacity));
    for (let i = 0; i < capacity; i++) {
      const item = options.create(i);
      item.active = false;
      this.items.push(item);
    }
  }

  get capacity(): number {
    return this.items.length;
  }

  activate(): T | undefined {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (item.active) continue;
      item.active = true;
      if (this.onActivate) this.onActivate(item);
      return item;
    }
    if (!this.reuseOldestWhenFull || this.items.length === 0) {
      return undefined;
    }
    const item = this.items[this.sequence % this.items.length];
    this.sequence++;
    if (this.onDeactivate) this.onDeactivate(item);
    if (this.onActivate) this.onActivate(item);
    return item;
  }

  deactivate(item: T): void {
    if (!item.active) return;
    item.active = false;
    if (this.onDeactivate) this.onDeactivate(item);
  }

  deactivateAll(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.deactivate(this.items[i]);
    }
  }

  countActive(): number {
    let count = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) count++;
    }
    return count;
  }

  getStats(): Hs2dEntityPoolStats {
    return { id: this.id, capacity: this.items.length, activeItems: this.countActive() };
  }
}
