import type { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

export type Hs2dStorePurchaseType = 'consumable' | 'nonConsumable' | 'subscription';

export type Hs2dStoreImage = string | {
  assetBundleId: string;
  assetKey: string;
  fallback?: string;
};

export type Hs2dStoreGrant =
  | { type: 'entitlement'; id: string }
  | { type: 'currency'; id: string; amount: number }
  | { type: 'inventory'; id: string; quantity: number }
  | { type: 'custom'; id: string; quantity?: number; data?: unknown };

export interface Hs2dStorePackageConfig {
  id: string;
  productId: string;
  purchaseType: Hs2dStorePurchaseType;
  title: string;
  description: string;
  image: Hs2dStoreImage;
  grants: Hs2dStoreGrant[];
  badge?: string;
  emulatorPrice?: string;
}

export interface Hs2dStoreConfig {
  title: string;
  restoreLabel: string;
  packages: Hs2dStorePackageConfig[];
}

export interface Hs2dStoreProduct {
  productId: string;
  title?: string;
  description?: string;
  price?: string;
  purchaseType?: Hs2dStorePurchaseType;
}

export interface Hs2dStoreTransaction {
  transactionId: string;
  productId: string;
  quantity: number;
}

export interface Hs2dStorePurchaseResult {
  status: 'purchased' | 'cancelled';
  transactions: Hs2dStoreTransaction[];
}

export interface Hs2dStorePurchaseProvider {
  getCatalog(): HsPromise<Hs2dStoreProduct[]>;
  purchase(productId: string, quantity?: number): HsPromise<Hs2dStorePurchaseResult>;
  restorePurchases(): HsPromise<Hs2dStoreTransaction[]>;
  /** Give a shared-port message to the provider before the input adapter sees it. */
  handleMessage(message: unknown): boolean;
}

export interface Hs2dStoreGrantContext {
  packageId: string;
  productId: string;
  purchaseType: Hs2dStorePurchaseType;
  transactionId: string;
  quantity: number;
  restored: boolean;
}

export interface Hs2dStoreGrantHandler {
  apply(grants: Hs2dStoreGrant[], context: Hs2dStoreGrantContext): void | HsPromise<void>;
}

export interface Hs2dStoreLedgerData {
  processedTransactions: Record<string, boolean>;
  entitlements: Record<string, boolean>;
}

export interface Hs2dStoreLedgerPersistence {
  load(): Hs2dStoreLedgerData | undefined;
  save(data: Hs2dStoreLedgerData): void;
}

export interface Hs2dStorePackageView {
  config: Hs2dStorePackageConfig;
  product?: Hs2dStoreProduct;
  price: string;
  owned: boolean;
}

export interface Hs2dStoreFulfillmentResult {
  applied: boolean;
  skippedConsumableRestore: boolean;
}
