import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { Hs2dStoreFulfillment } from './Hs2dStoreFulfillment';
import type {
  Hs2dStoreConfig,
  Hs2dStorePackageConfig,
  Hs2dStorePackageView,
  Hs2dStoreProduct,
  Hs2dStorePurchaseProvider,
  Hs2dStoreTransaction,
} from './Hs2dStoreTypes';

export interface Hs2dStoreOperationSummary {
  appliedCount: number;
  skippedCount: number;
  cancelled: boolean;
}

export class Hs2dStoreService {
  private products: Record<string, Hs2dStoreProduct> = {};
  private busy = false;

  constructor(
    readonly config: Hs2dStoreConfig,
    private readonly provider: Hs2dStorePurchaseProvider,
    private readonly fulfillment: Hs2dStoreFulfillment,
  ) {}

  get isBusy(): boolean {
    return this.busy;
  }

  loadCatalog(): HsPromise<Hs2dStorePackageView[]> {
    if (this.busy) return HsPromise.reject(new Error('Store is busy'));
    this.busy = true;
    return this.provider.getCatalog().then((products) => {
      this.products = {};
      for (let i = 0; i < products.length; i++) {
        this.products[products[i].productId] = products[i];
      }
      this.busy = false;
      return this.getPackages();
    }).catch((error) => {
      this.busy = false;
      throw error;
    });
  }

  getPackages(): Hs2dStorePackageView[] {
    const result: Hs2dStorePackageView[] = [];
    for (let i = 0; i < this.config.packages.length; i++) {
      const config = this.config.packages[i];
      const product = this.products[config.productId];
      result.push({
        config,
        product,
        price: product?.price ?? '',
        owned: this.isPackageOwned(config),
      });
    }
    return result;
  }

  hasEntitlement(id: string): boolean {
    return this.fulfillment.hasEntitlement(id);
  }

  purchase(packageId: string, quantity = 1): HsPromise<Hs2dStoreOperationSummary> {
    if (this.busy) return HsPromise.reject(new Error('Store is busy'));
    const packageConfig = this.findPackage(packageId);
    if (!packageConfig) return HsPromise.reject(new Error('Unknown store package: ' + packageId));
    this.busy = true;
    return this.provider.purchase(packageConfig.productId, quantity).then((result) => {
      if (result.status === 'cancelled') {
        this.busy = false;
        return { appliedCount: 0, skippedCount: 0, cancelled: true };
      }
      return this.fulfillTransactions(result.transactions, false).then((summary) => {
        this.busy = false;
        return { ...summary, cancelled: false };
      });
    }).catch((error) => {
      this.busy = false;
      throw error;
    });
  }

  restorePurchases(): HsPromise<Hs2dStoreOperationSummary> {
    if (this.busy) return HsPromise.reject(new Error('Store is busy'));
    this.busy = true;
    return this.provider.restorePurchases().then((transactions) => {
      this.fulfillment.reconcileSubscriptions(this.config.packages, transactions);
      return this.fulfillTransactions(transactions, true).then((summary) => {
        this.busy = false;
        return { ...summary, cancelled: false };
      });
    }).catch((error) => {
      this.busy = false;
      throw error;
    });
  }

  handleMessage(message: unknown): boolean {
    return this.provider.handleMessage(message);
  }

  private fulfillTransactions(transactions: Hs2dStoreTransaction[], restored: boolean): HsPromise<{ appliedCount: number; skippedCount: number }> {
    const summary = { appliedCount: 0, skippedCount: 0 };
    let chain = HsPromise.resolve<void>();
    for (let i = 0; i < transactions.length; i++) {
      const transaction = transactions[i];
      const packageConfig = this.findPackageByProductId(transaction.productId);
      if (!packageConfig) {
        summary.skippedCount++;
        continue;
      }
      chain = chain.then(() => this.fulfillment.fulfill(packageConfig, transaction, restored).then((result) => {
        if (result.applied) summary.appliedCount++;
        else summary.skippedCount++;
      }));
    }
    return chain.then(() => summary);
  }

  private findPackage(id: string): Hs2dStorePackageConfig | undefined {
    for (let i = 0; i < this.config.packages.length; i++) {
      if (this.config.packages[i].id === id) return this.config.packages[i];
    }
    return undefined;
  }

  private findPackageByProductId(productId: string): Hs2dStorePackageConfig | undefined {
    for (let i = 0; i < this.config.packages.length; i++) {
      if (this.config.packages[i].productId === productId) return this.config.packages[i];
    }
    return undefined;
  }

  private isPackageOwned(packageConfig: Hs2dStorePackageConfig): boolean {
    if (packageConfig.purchaseType === 'consumable') return false;
    for (let i = 0; i < packageConfig.grants.length; i++) {
      const grant = packageConfig.grants[i];
      if (grant.type === 'entitlement' && this.fulfillment.hasEntitlement(grant.id)) return true;
    }
    return false;
  }
}
