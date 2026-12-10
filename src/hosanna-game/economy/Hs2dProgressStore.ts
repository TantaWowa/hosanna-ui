/**
 * The single money + upgrade authority for a game. Holds persistent currency
 * plus upgrade levels keyed by entity id — that entity key is what lets one
 * store serve multiple ships (or hero classes) without a redesign.
 *
 * Persistence goes through the narrow Hs2dProgressPersistence interface so the
 * engine never depends on any host/samples type. All writes persist a fresh,
 * JSON-safe plain object; the internal record is never handed out.
 */
import { Hs2dUpgradeCatalog, type Hs2dUpgradeTrackDef } from './Hs2dUpgradeCatalog';

export interface Hs2dProgressPersistence {
  /** Return the raw, untrusted stored payload for a game (or undefined). */
  readProgress(gameId: string): unknown;
  /** Persist a JSON-safe payload for a game. */
  writeProgress(gameId: string, data: unknown): void;
}

export interface Hs2dProgressData {
  currency: number;
  /** entityId -> (trackId -> level). */
  upgrades: Record<string, Record<string, number>>;
}

const MAX_CURRENCY = 999999;

export class Hs2dProgressStore {
  private currency = 0;
  /** entityId -> trackId -> level. */
  private readonly upgrades: Record<string, Record<string, number>> = {};

  constructor(
    private readonly gameId: string,
    private readonly catalog: Hs2dUpgradeCatalog,
    private readonly persistence: Hs2dProgressPersistence,
  ) {
    this.loadAndNormalize();
  }

  getCurrency(): number {
    return this.currency;
  }

  /** The upgrade tracks this store manages (for building store UI). */
  getCatalogTracks(): readonly Hs2dUpgradeTrackDef[] {
    return this.catalog.tracks;
  }

  getCatalogTrack(trackId: string): Hs2dUpgradeTrackDef | undefined {
    return this.catalog.getTrack(trackId);
  }

  getUpgradeLevel(entityId: string, trackId: string): number {
    const entity = this.upgrades[entityId];
    if (!entity) {
      return 0;
    }
    return this.catalog.clampLevel(trackId, entity[trackId]);
  }

  /** Fresh copy of an entity's levels, suitable to feed a loadout resolver. */
  getUpgradeLevels(entityId: string): Record<string, number> {
    const result: Record<string, number> = {};
    for (let i = 0; i < this.catalog.tracks.length; i++) {
      const track = this.catalog.tracks[i];
      result[track.id] = this.getUpgradeLevel(entityId, track.id);
    }
    return result;
  }

  /** Cost of the next level for an entity's track, or `-1` when maxed. */
  getNextCost(entityId: string, trackId: string): number {
    return this.catalog.getNextCost(trackId, this.getUpgradeLevel(entityId, trackId));
  }

  canPurchase(entityId: string, trackId: string): boolean {
    const cost = this.getNextCost(entityId, trackId);
    return cost >= 0 && this.currency >= cost;
  }

  /** Deduct the cost, raise the level, persist. False when maxed or broke. */
  purchaseUpgrade(entityId: string, trackId: string): boolean {
    const cost = this.getNextCost(entityId, trackId);
    if (cost < 0 || this.currency < cost) {
      return false;
    }
    this.currency -= cost;
    let entity = this.upgrades[entityId];
    if (!entity) {
      entity = {};
      this.upgrades[entityId] = entity;
    }
    entity[trackId] = this.getUpgradeLevel(entityId, trackId) + 1;
    this.persist();
    return true;
  }

  /** Bank currency earned in a run. Ignores non-positive amounts. */
  addCurrency(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }
    this.currency = Math.min(MAX_CURRENCY, this.currency + Math.floor(amount));
    this.persist();
  }

  private loadAndNormalize(): void {
    const raw = this.persistence.readProgress(this.gameId);
    const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const rawCurrency = source.currency;
    this.currency = typeof rawCurrency === 'number' && Number.isFinite(rawCurrency) && rawCurrency > 0
      ? Math.min(MAX_CURRENCY, Math.floor(rawCurrency))
      : 0;
    const rawUpgrades = (source.upgrades && typeof source.upgrades === 'object' ? source.upgrades : {}) as Record<string, unknown>;
    for (const entityId of Object.keys(rawUpgrades)) {
      const rawEntity = rawUpgrades[entityId];
      if (!rawEntity || typeof rawEntity !== 'object') {
        continue;
      }
      const entity: Record<string, number> = {};
      // Keep only known tracks, clamped to their valid range.
      for (let i = 0; i < this.catalog.tracks.length; i++) {
        const track = this.catalog.tracks[i];
        const level = this.catalog.clampLevel(track.id, (rawEntity as Record<string, unknown>)[track.id]);
        if (level > 0) {
          entity[track.id] = level;
        }
      }
      this.upgrades[entityId] = entity;
    }
  }

  private persist(): void {
    const upgrades: Record<string, Record<string, number>> = {};
    for (const entityId of Object.keys(this.upgrades)) {
      upgrades[entityId] = { ...this.upgrades[entityId] };
    }
    const data: Hs2dProgressData = { currency: this.currency, upgrades };
    this.persistence.writeProgress(this.gameId, data);
  }
}
