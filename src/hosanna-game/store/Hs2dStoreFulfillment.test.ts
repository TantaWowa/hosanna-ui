import { describe, expect, it, vi } from 'vitest';
import { Hs2dMemoryStoreLedgerPersistence, Hs2dStoreFulfillment } from './Hs2dStoreFulfillment';
import type { Hs2dStorePackageConfig } from './Hs2dStoreTypes';

const consumable: Hs2dStorePackageConfig = {
  id: 'coins', productId: 'coins_100', purchaseType: 'consumable', title: 'Coins', description: 'Coins',
  image: 'pkg:/coins.png', grants: [{ type: 'currency', id: 'coins', amount: 100 }],
};
const unlock: Hs2dStorePackageConfig = {
  id: 'full', productId: 'full_game', purchaseType: 'nonConsumable', title: 'Full', description: 'Full',
  image: 'pkg:/full.png', grants: [{ type: 'entitlement', id: 'full-game' }],
};

describe('Hs2dStoreFulfillment', () => {
  it('applies each transaction once and scales consumable grants by order quantity', () => {
    const apply = vi.fn();
    const persistence = new Hs2dMemoryStoreLedgerPersistence();
    const fulfillment = new Hs2dStoreFulfillment(persistence, { apply });
    let firstApplied = false;
    fulfillment.fulfill(consumable, { transactionId: 'tx-1', productId: 'coins_100', quantity: 2 }, false)
      .then((result) => { firstApplied = result.applied; });
    fulfillment.fulfill(consumable, { transactionId: 'tx-1', productId: 'coins_100', quantity: 2 }, false);
    expect(firstApplied).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0]).toEqual([{ type: 'currency', id: 'coins', amount: 200 }]);
  });

  it('never replays consumables during restore', () => {
    const apply = vi.fn();
    const fulfillment = new Hs2dStoreFulfillment(new Hs2dMemoryStoreLedgerPersistence(), { apply });
    let skipped = false;
    fulfillment.fulfill(consumable, { transactionId: 'old-tx', productId: 'coins_100', quantity: 1 }, true)
      .then((result) => { skipped = result.skippedConsumableRestore; });
    expect(skipped).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });

  it('restores durable entitlements and persists the transaction ledger', () => {
    const persistence = new Hs2dMemoryStoreLedgerPersistence();
    const fulfillment = new Hs2dStoreFulfillment(persistence);
    fulfillment.fulfill(unlock, { transactionId: 'unlock-tx', productId: 'full_game', quantity: 1 }, true);
    expect(fulfillment.hasEntitlement('full-game')).toBe(true);
    expect(persistence.data?.processedTransactions['unlock-tx']).toBe(true);
  });
});
