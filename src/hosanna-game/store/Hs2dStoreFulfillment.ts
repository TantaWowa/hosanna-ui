import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { Hs2dSettingsStore } from '../settings/Hs2dSettingsStore';
import type {
  Hs2dStoreFulfillmentResult,
  Hs2dStoreGrant,
  Hs2dStoreGrantContext,
  Hs2dStoreGrantHandler,
  Hs2dStoreLedgerData,
  Hs2dStoreLedgerPersistence,
  Hs2dStorePackageConfig,
  Hs2dStoreTransaction,
} from './Hs2dStoreTypes';

export class Hs2dSettingsStoreLedgerPersistence implements Hs2dStoreLedgerPersistence {
  private readonly key: string;

  constructor(gameId: string, private readonly settings = new Hs2dSettingsStore()) {
    this.key = 'store_' + gameId;
  }

  load(): Hs2dStoreLedgerData | undefined {
    return normalizeLedger(this.settings.loadKey(this.key));
  }

  save(data: Hs2dStoreLedgerData): void {
    this.settings.saveKey(this.key, data);
  }
}

export class Hs2dMemoryStoreLedgerPersistence implements Hs2dStoreLedgerPersistence {
  data?: Hs2dStoreLedgerData;

  load(): Hs2dStoreLedgerData | undefined {
    return this.data ? cloneLedger(this.data) : undefined;
  }

  save(data: Hs2dStoreLedgerData): void {
    this.data = cloneLedger(data);
  }
}

export class Hs2dStoreFulfillment {
  private readonly ledger: Hs2dStoreLedgerData;

  constructor(
    private readonly persistence: Hs2dStoreLedgerPersistence,
    private readonly grantHandler: Hs2dStoreGrantHandler | undefined = undefined,
  ) {
    const storedLedger = persistence.load();
    let initialLedger = emptyLedger();
    if (storedLedger) initialLedger = storedLedger;
    this.ledger = initialLedger;
  }

  hasEntitlement(id: string): boolean {
    return this.ledger.entitlements[id] === true;
  }

  /** Rebuild subscription entitlement flags from Roku's currently-active purchases. */
  reconcileSubscriptions(packages: Hs2dStorePackageConfig[], transactions: Hs2dStoreTransaction[]): void {
    const activeProducts: Record<string, boolean> = {};
    for (let i = 0; i < transactions.length; i++) activeProducts[transactions[i].productId] = true;
    for (let i = 0; i < packages.length; i++) {
      const packageConfig = packages[i];
      if (packageConfig.purchaseType !== 'subscription') continue;
      for (let j = 0; j < packageConfig.grants.length; j++) {
        const grant = packageConfig.grants[j];
        if (grant.type === 'entitlement') {
          if (activeProducts[packageConfig.productId]) this.ledger.entitlements[grant.id] = true;
          else delete this.ledger.entitlements[grant.id];
        }
      }
    }
    this.persistence.save(this.ledger);
  }

  fulfill(
    packageConfig: Hs2dStorePackageConfig,
    transaction: Hs2dStoreTransaction,
    restored: boolean,
  ): HsPromise<Hs2dStoreFulfillmentResult> {
    if (this.ledger.processedTransactions[transaction.transactionId]) {
      return HsPromise.resolve<Hs2dStoreFulfillmentResult>({ applied: false, skippedConsumableRestore: false });
    }
    if (restored && packageConfig.purchaseType === 'consumable') {
      return HsPromise.resolve<Hs2dStoreFulfillmentResult>({ applied: false, skippedConsumableRestore: true });
    }
    const quantity = Math.max(1, Math.floor(transaction.quantity));
    const externalGrants: Hs2dStoreGrant[] = [];
    const entitlementIds: string[] = [];
    for (let i = 0; i < packageConfig.grants.length; i++) {
      const grant = packageConfig.grants[i];
      if (grant.type === 'entitlement') {
        entitlementIds.push(grant.id);
      } else {
        externalGrants.push(scaleGrant(grant, quantity));
      }
    }
    const context: Hs2dStoreGrantContext = {
      packageId: packageConfig.id,
      productId: packageConfig.productId,
      purchaseType: packageConfig.purchaseType,
      transactionId: transaction.transactionId,
      quantity,
      restored,
    };
    if (externalGrants.length > 0 && !this.grantHandler) {
      return HsPromise.reject(new Error('Store package ' + packageConfig.id + ' requires a grant handler'));
    }
    let applied: void | HsPromise<void>;
    try {
      applied = this.grantHandler?.apply(externalGrants, context);
    } catch (error) {
      return HsPromise.reject(error);
    }
    return HsPromise.resolve(applied).then<Hs2dStoreFulfillmentResult>(() => {
      for (let i = 0; i < entitlementIds.length; i++) this.ledger.entitlements[entitlementIds[i]] = true;
      this.ledger.processedTransactions[transaction.transactionId] = true;
      this.persistence.save(this.ledger);
      return { applied: true, skippedConsumableRestore: false };
    });
  }
}

function scaleGrant(grant: Hs2dStoreGrant, quantity: number): Hs2dStoreGrant {
  if (grant.type === 'currency') {
    return { ...grant, amount: grant.amount * quantity };
  }
  if (grant.type === 'inventory') {
    return { ...grant, quantity: grant.quantity * quantity };
  }
  if (grant.type === 'custom' && grant.quantity !== undefined) {
    return { ...grant, quantity: grant.quantity * quantity };
  }
  return grant;
}

function emptyLedger(): Hs2dStoreLedgerData {
  return { processedTransactions: {}, entitlements: {} };
}

function cloneLedger(data: Hs2dStoreLedgerData): Hs2dStoreLedgerData {
  return {
    processedTransactions: { ...data.processedTransactions },
    entitlements: { ...data.entitlements },
  };
}

function normalizeLedger(value: unknown): Hs2dStoreLedgerData | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  return {
    processedTransactions: readFlags(raw.processedTransactions),
    entitlements: readFlags(raw.entitlements),
  };
}

function readFlags(value: unknown): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return result;
  }
  const raw = value as Record<string, unknown>;
  const keys = Object.keys(raw);
  for (let i = 0; i < keys.length; i++) {
    if (raw[keys[i]] === true) result[keys[i]] = true;
  }
  return result;
}
