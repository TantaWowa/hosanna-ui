import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { Hs2dChannelStorePurchaseProvider } from './Hs2dChannelStorePurchaseProvider';

function event(identity: number, response: unknown, status = 1) {
  return {
    getSourceIdentity: () => identity,
    getResponse: () => response,
    getStatus: () => status,
    getStatusMessage: () => status < 0 ? 'failed' : 'ok',
    isRequestFailed: () => status < 0,
    isRequestInterrupted: () => false,
    isRequestSucceeded: () => status >= 0,
  };
}

describe('Hs2dChannelStorePurchaseProvider', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('normalizes catalog responses from the shared message port', () => {
    const store = fakeStore();
    const provider = new Hs2dChannelStorePurchaseProvider({} as ISGROMessagePort, store.value);
    let price = '';
    provider.getCatalog().then((products) => { price = products[0].price ?? ''; });
    expect(store.getCatalog).toHaveBeenCalled();
    expect(provider.handleMessage(event(9, [{ code: 'coins', name: '100 Coins', cost: '$0.99', productType: 'Consumable' }]))).toBe(true);
    expect(price).toBe('$0.99');
  });

  it('sets a classic roList order and resolves the purchase event', () => {
    const orderValues: unknown[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roList') return { AddTail: (value: unknown) => orderValues.push(value) };
      throw new Error('unexpected ' + type);
    }));
    const store = fakeStore(true);
    const provider = new Hs2dChannelStorePurchaseProvider({} as ISGROMessagePort, store.value);
    let transactionId = '';
    provider.purchase('coins', 3).then((result) => { transactionId = result.transactions[0].transactionId; });
    expect(orderValues).toEqual([{ code: 'coins', qty: 3 }]);
    provider.handleMessage(event(9, [{ code: 'coins', qty: 3, purchaseId: 'purchase-1' }]));
    expect(transactionId).toBe('purchase-1');
  });

  it('treats DoOrder false as a player cancellation', () => {
    vi.stubGlobal('CreateObject', vi.fn(() => ({ AddTail: vi.fn() })));
    const provider = new Hs2dChannelStorePurchaseProvider({} as ISGROMessagePort, fakeStore(false).value);
    let status = '';
    provider.purchase('full').then((result) => { status = result.status; });
    expect(status).toBe('cancelled');
  });
});

function fakeStore(doOrder = true) {
  const getCatalog = vi.fn();
  const value = {
    SetMessagePort: vi.fn(), GetIdentity: () => 9, GetCatalog: getCatalog,
    ClearOrder: vi.fn(), SetOrder: vi.fn(), DoOrder: () => doOrder, GetPurchases: vi.fn(),
  } as unknown as ConstructorParameters<typeof Hs2dChannelStorePurchaseProvider>[1];
  return { value, getCatalog };
}
