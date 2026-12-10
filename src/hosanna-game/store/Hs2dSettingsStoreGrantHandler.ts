import type { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { Hs2dSettingsStore } from '../settings/Hs2dSettingsStore';
import type { Hs2dStoreGrant, Hs2dStoreGrantContext, Hs2dStoreGrantHandler } from './Hs2dStoreTypes';

export interface Hs2dSettingsStoreGrantData {
  currencies: Record<string, number>;
  inventory: Record<string, number>;
}

export interface Hs2dSettingsStoreGrantHandlerOptions {
  gameId: string;
  settingsStore?: Hs2dSettingsStore;
  onChanged?: (data: Hs2dSettingsStoreGrantData, context: Hs2dStoreGrantContext) => void | HsPromise<void>;
  onCustomGrant?: (grant: Extract<Hs2dStoreGrant, { type: 'custom' }>, context: Hs2dStoreGrantContext) => void;
}

/** A ready-to-use wallet/inventory target for games that do not own a GameInventory. */
export class Hs2dSettingsStoreGrantHandler implements Hs2dStoreGrantHandler {
  private readonly settings: Hs2dSettingsStore;
  private readonly key: string;
  private readonly data: Hs2dSettingsStoreGrantData;

  constructor(private readonly options: Hs2dSettingsStoreGrantHandlerOptions) {
    this.settings = options.settingsStore ?? new Hs2dSettingsStore();
    this.key = 'store_grants_' + options.gameId;
    this.data = normalizeData(this.settings.loadKey(this.key));
  }

  getCurrency(id: string): number {
    return this.data.currencies[id] ?? 0;
  }

  getInventoryCount(id: string): number {
    return this.data.inventory[id] ?? 0;
  }

  consumeInventory(id: string, quantity = 1): boolean {
    const count = Math.max(1, Math.floor(quantity));
    if (this.getInventoryCount(id) < count) return false;
    this.data.inventory[id] -= count;
    this.settings.saveKey(this.key, this.data);
    return true;
  }

  apply(grants: Hs2dStoreGrant[], context: Hs2dStoreGrantContext): void | HsPromise<void> {
    for (let i = 0; i < grants.length; i++) {
      const grant = grants[i];
      if (grant.type === 'currency') {
        this.data.currencies[grant.id] = this.getCurrency(grant.id) + grant.amount;
      } else if (grant.type === 'inventory') {
        this.data.inventory[grant.id] = this.getInventoryCount(grant.id) + grant.quantity;
      } else if (grant.type === 'custom') {
        this.options.onCustomGrant?.(grant, context);
      }
    }
    this.settings.saveKey(this.key, this.data);
    return this.options.onChanged?.(this.data, context);
  }
}

function normalizeData(value: unknown): Hs2dSettingsStoreGrantData {
  const raw = typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return { currencies: readNumbers(raw.currencies), inventory: readNumbers(raw.inventory) };
}

function readNumbers(value: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return result;
  const raw = value as Record<string, unknown>;
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    const item = raw[keys[i]];
    if (typeof item === 'number' && Number.isFinite(item) && item >= 0) result[keys[i]] = Math.floor(item);
  }
  return result;
}
