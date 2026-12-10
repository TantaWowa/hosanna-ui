/**
 * Weighted loot roll shared by every game that drops items. Entries plus a
 * "no drop" weight; rolling returns an entry index or `-1` for no drop. The
 * caller supplies the Hs2dLcg so drops stay deterministic with the rest of the
 * simulation.
 */
import type { Hs2dLcg } from '../core/Hs2dLcg';

export interface Hs2dDropEntry {
  /** Game-defined token identifying what dropped. */
  token: string;
  weight: number;
}

export class Hs2dDropTable {
  private readonly entries: readonly Hs2dDropEntry[];
  private readonly noDropWeight: number;
  private readonly totalWeight: number;

  constructor(entries: Hs2dDropEntry[], noDropWeight: number) {
    this.entries = entries;
    this.noDropWeight = Math.max(0, noDropWeight);
    let total = this.noDropWeight;
    for (let i = 0; i < entries.length; i++) {
      total += Math.max(0, entries[i].weight);
    }
    this.totalWeight = total;
  }

  /** Entry index in `[0, entries.length)`, or `-1` for no drop. */
  roll(lcg: Hs2dLcg): number {
    if (this.totalWeight <= 0) {
      return -1;
    }
    let ticket = lcg.nextFloat() * this.totalWeight;
    for (let i = 0; i < this.entries.length; i++) {
      const weight = Math.max(0, this.entries[i].weight);
      if (ticket < weight) {
        return i;
      }
      ticket -= weight;
    }
    return -1;
  }

  getEntry(index: number): Hs2dDropEntry {
    return this.entries[index];
  }
}
