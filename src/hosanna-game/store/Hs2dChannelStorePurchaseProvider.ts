import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type {
  ISGIChannelStore,
  ISGISetMessagePort,
  ISGROChannelStoreEvent,
  ISGROList,
  ISGROMessagePort,
} from '@hs-src/hosanna-bridge-core/brs-api';
import type {
  Hs2dStoreProduct,
  Hs2dStorePurchaseProvider,
  Hs2dStorePurchaseResult,
  Hs2dStorePurchaseType,
  Hs2dStoreTransaction,
} from './Hs2dStoreTypes';

type ChannelStore = ISGIChannelStore & ISGISetMessagePort;
type PendingOperation = {
  kind: 'catalog';
  resolve: (value: Hs2dStoreProduct[]) => void;
  reject: (reason?: unknown) => void;
} | {
  kind: 'purchase';
  resolve: (value: Hs2dStorePurchaseResult) => void;
  reject: (reason?: unknown) => void;
} | {
  kind: 'restore';
  resolve: (value: Hs2dStoreTransaction[]) => void;
  reject: (reason?: unknown) => void;
};

export class Hs2dChannelStorePurchaseProvider implements Hs2dStorePurchaseProvider {
  private readonly channelStore: ChannelStore;
  private readonly sourceIdentity: number;
  private pending?: PendingOperation;

  constructor(
    messagePort: ISGROMessagePort,
    channelStore = CreateObject<ChannelStore>('roChannelStore'),
  ) {
    if (!channelStore) throw new Error('roChannelStore is unavailable');
    this.channelStore = channelStore;
    this.channelStore.SetMessagePort(messagePort);
    this.sourceIdentity = this.channelStore.GetIdentity();
  }

  getCatalog(): HsPromise<Hs2dStoreProduct[]> {
    return new HsPromise<Hs2dStoreProduct[]>((resolve, reject) => {
      this.assertIdle();
      this.pending = { kind: 'catalog', resolve, reject };
      this.channelStore.GetCatalog();
    });
  }

  purchase(productId: string, quantity = 1): HsPromise<Hs2dStorePurchaseResult> {
    return new HsPromise<Hs2dStorePurchaseResult>((resolve, reject) => {
      this.assertIdle();
      const order = CreateObject<ISGROList>('roList');
      if (!order) throw new Error('roList is unavailable');
      order.AddTail({ code: productId, qty: Math.max(1, Math.floor(quantity)) });
      this.channelStore.ClearOrder();
      this.channelStore.SetOrder(order, {});
      this.pending = { kind: 'purchase', resolve, reject };
      if (!this.channelStore.DoOrder()) {
        this.pending = undefined;
        resolve({ status: 'cancelled', transactions: [] });
      }
    });
  }

  restorePurchases(): HsPromise<Hs2dStoreTransaction[]> {
    return new HsPromise<Hs2dStoreTransaction[]>((resolve, reject) => {
      this.assertIdle();
      this.pending = { kind: 'restore', resolve, reject };
      this.channelStore.GetPurchases();
    });
  }

  handleMessage(message: unknown): boolean {
    if (!this.isChannelStoreEvent(message)) return false;
    const event = message as ISGROChannelStoreEvent<unknown>;
    if (event.getSourceIdentity() !== this.sourceIdentity) return false;
    const pending = this.pending;
    if (!pending) return true;
    this.pending = undefined;
    const status = event.getStatus();
    if (event.isRequestFailed() && status !== -4) {
      pending.reject(new Error(event.getStatusMessage() || 'Channel Store request failed'));
      return true;
    }
    const response = event.getResponse();
    if (pending.kind === 'catalog') {
      pending.resolve(normalizeProducts(response));
    } else if (pending.kind === 'restore') {
      pending.resolve(normalizeTransactions(response));
    } else {
      pending.resolve({ status: 'purchased', transactions: normalizeTransactions(response) });
    }
    return true;
  }

  private assertIdle(): void {
    if (this.pending) throw new Error('A Channel Store operation is already in progress');
  }

  private isChannelStoreEvent(message: unknown): boolean {
    if (typeof message !== 'object' || message === null) return false;
    try {
      const event = message as ISGROChannelStoreEvent<unknown>;
      return typeof event.getSourceIdentity() === 'number';
    } catch {
      return false;
    }
  }
}

function normalizeProducts(value: unknown): Hs2dStoreProduct[] {
  const values = toArray(value);
  const result: Hs2dStoreProduct[] = [];
  for (let i = 0; i < values.length; i++) {
    const raw = readObject(values[i]);
    const productId = readString(raw.code) ?? readString(raw.productId);
    if (!productId) continue;
    result.push({
      productId,
      title: readString(raw.name) ?? readString(raw.title),
      description: readString(raw.description),
      price: readString(raw.cost) ?? readString(raw.price),
      purchaseType: normalizePurchaseType(readString(raw.productType) ?? readString(raw.purchaseType)),
    });
  }
  return result;
}

function normalizeTransactions(value: unknown): Hs2dStoreTransaction[] {
  const values = toArray(value);
  const result: Hs2dStoreTransaction[] = [];
  for (let i = 0; i < values.length; i++) {
    const raw = readObject(values[i]);
    const productId = readString(raw.code) ?? readString(raw.productId);
    const transactionId = readString(raw.purchaseId) ?? readString(raw.transactionId) ?? readString(raw.id);
    if (!productId || !transactionId) continue;
    result.push({
      productId,
      transactionId,
      quantity: readQuantity(raw.qty ?? raw.quantity),
    });
  }
  return result;
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'object' || value === null) return [];
  try {
    const values = (value as { ToArray(): unknown[] }).ToArray();
    if (Array.isArray(values)) return values;
  } catch {
    // Not an roList; try the roArray read interface below.
  }
  try {
    const list = value as { Count(): number; GetEntry(index: number): unknown };
    const result: unknown[] = [];
    for (let i = 0; i < list.Count(); i++) result.push(list.GetEntry(i));
    return result;
  } catch {
    return [];
  }
}

function readObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readQuantity(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
}

function normalizePurchaseType(value: string | undefined): Hs2dStorePurchaseType | undefined {
  const normalized = value?.toLowerCase();
  if (normalized === 'consumable') return 'consumable';
  if (normalized === 'nonconsumable' || normalized === 'non-consumable') return 'nonConsumable';
  if (normalized === 'subscription' || normalized === 'monthlysub' || normalized === 'annualsub') return 'subscription';
  return undefined;
}
