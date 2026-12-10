/**
 * Data-query layer over a game's upgrade-track definitions. Pure lookups —
 * clamping, next-cost, and maxed-out checks — with no stat resolution. Each
 * game folds owned levels into its own flat numeric loadout struct so hot
 * paths stay numeric-only (a generic `Record<string, number[]>` stat bag would
 * push string lookups into per-frame code, against the Roku covenant).
 *
 * Track definitions are data-only records supplied by the game; behavior lives
 * on this class.
 */
export interface Hs2dUpgradeTrackDef {
  /** Stable id the game chooses (e.g. 'strength', 'speed'). */
  id: string;
  /** Display name for the store row (e.g. 'Hull'). */
  name: string;
  /** One-line store blurb. */
  description: string;
  /** Levels run `0..maxLevel`; level 0 is the stock/unbought state. */
  maxLevel: number;
  /** `costs[i]` buys level `i + 1`; length must equal `maxLevel`. */
  costs: number[];
}

export class Hs2dUpgradeCatalog {
  readonly tracks: readonly Hs2dUpgradeTrackDef[];

  constructor(tracks: Hs2dUpgradeTrackDef[]) {
    this.tracks = tracks;
  }

  getTrack(id: string): Hs2dUpgradeTrackDef | undefined {
    for (let i = 0; i < this.tracks.length; i++) {
      if (this.tracks[i].id === id) {
        return this.tracks[i];
      }
    }
    return undefined;
  }

  /** Coerce an untrusted level into a valid integer in `0..maxLevel`. */
  clampLevel(id: string, level: unknown): number {
    const track = this.getTrack(id);
    const max = track ? track.maxLevel : 0;
    if (typeof level !== 'number' || !Number.isFinite(level) || level < 0) {
      return 0;
    }
    return Math.min(max, Math.floor(level));
  }

  /** Cost of the level after `currentLevel`, or `-1` when the track is maxed. */
  getNextCost(id: string, currentLevel: number): number {
    const track = this.getTrack(id);
    if (!track) {
      return -1;
    }
    const level = this.clampLevel(id, currentLevel);
    if (level >= track.maxLevel) {
      return -1;
    }
    return track.costs[level];
  }
}
