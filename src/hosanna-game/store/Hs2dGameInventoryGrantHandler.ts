import type { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { GameInventory } from '../items/GameInventory';
import type { GameItem, GameItemCatalog } from '../items/GameItemCatalog';
import type { Hs2dStoreGrant, Hs2dStoreGrantContext, Hs2dStoreGrantHandler } from './Hs2dStoreTypes';

export interface Hs2dGameInventoryGrantHandlerOptions<TItem extends GameItem> {
  inventory: GameInventory<TItem>;
  catalog: GameItemCatalog<TItem>;
  onChanged?: (context: Hs2dStoreGrantContext) => void | HsPromise<void>;
  onCustomGrant?: (grant: Extract<Hs2dStoreGrant, { type: 'custom' }>, context: Hs2dStoreGrantContext) => void;
}

export class Hs2dGameInventoryGrantHandler<TItem extends GameItem> implements Hs2dStoreGrantHandler {
  constructor(private readonly options: Hs2dGameInventoryGrantHandlerOptions<TItem>) {}

  apply(grants: Hs2dStoreGrant[], context: Hs2dStoreGrantContext): void | HsPromise<void> {
    this.validate(grants);
    for (let i = 0; i < grants.length; i++) {
      const grant = grants[i];
      if (grant.type === 'currency') {
        this.options.inventory.addCurrency(this.options.inventory.getCurrencyHandle(grant.id), grant.amount);
      } else if (grant.type === 'inventory') {
        this.options.inventory.add(this.options.catalog.getIndexForKey(grant.id), grant.quantity);
      } else if (grant.type === 'custom') {
        this.options.onCustomGrant?.(grant, context);
      }
    }
    return this.options.onChanged?.(context);
  }

  private validate(grants: Hs2dStoreGrant[]): void {
    for (let i = 0; i < grants.length; i++) {
      const grant = grants[i];
      if (grant.type === 'currency' && this.options.inventory.getCurrencyHandle(grant.id) < 0) {
        throw new Error('Unknown game inventory currency: ' + grant.id);
      }
      if (grant.type === 'inventory' && this.options.catalog.getIndexForKey(grant.id) < 0) {
        throw new Error('Unknown game inventory item: ' + grant.id);
      }
    }
  }
}
