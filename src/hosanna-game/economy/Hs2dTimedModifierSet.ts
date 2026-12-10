/**
 * Fixed-slot set of timed modifiers (power-ups, potions). Re-applying an
 * active id refreshes its timer instead of stacking; expiry uses swap-remove
 * so the live prefix stays packed with zero per-frame allocation. `update()`
 * returns true when the set changed, signalling the owner to re-fold whatever
 * effective stats it derives from the active modifiers.
 *
 * Generalizes the activePowerUps slot logic previously inlined in the vertical
 * shooter logic core.
 */
export interface Hs2dTimedModifierSlot {
  id: string;
  remainingMs: number;
  permanent: boolean;
}

export class Hs2dTimedModifierSet {
  readonly slots: Hs2dTimedModifierSlot[] = [];
  count = 0;

  constructor(maxSlots: number) {
    for (let i = 0; i < maxSlots; i++) {
      this.slots.push({ id: '', remainingMs: 0, permanent: false });
    }
  }

  /** Apply or refresh a modifier. `durationMs === 0` means permanent (until clear/reset). */
  apply(id: string, durationMs: number): boolean {
    for (let i = 0; i < this.count; i++) {
      if (this.slots[i].id === id) {
        this.slots[i].remainingMs = durationMs;
        this.slots[i].permanent = durationMs === 0;
        return true;
      }
    }
    if (this.count >= this.slots.length) {
      return false;
    }
    const slot = this.slots[this.count];
    slot.id = id;
    slot.remainingMs = durationMs;
    slot.permanent = durationMs === 0;
    this.count++;
    return true;
  }

  /** Tick timers; returns true when a modifier expired (owner should re-fold stats). */
  update(deltaMs: number): boolean {
    let changed = false;
    for (let i = this.count - 1; i >= 0; i--) {
      const slot = this.slots[i];
      if (slot.permanent) {
        continue;
      }
      slot.remainingMs -= deltaMs;
      if (slot.remainingMs <= 0) {
        const last = this.slots[this.count - 1];
        slot.id = last.id;
        slot.remainingMs = last.remainingMs;
        slot.permanent = last.permanent;
        this.count--;
        changed = true;
      }
    }
    return changed;
  }

  has(id: string): boolean {
    for (let i = 0; i < this.count; i++) {
      if (this.slots[i].id === id) {
        return true;
      }
    }
    return false;
  }

  clear(): void {
    this.count = 0;
  }
}
