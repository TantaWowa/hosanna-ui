import { describe, expect, it } from 'vitest';
import { hs2dParseStoreConfig } from './Hs2dStoreConfig';

describe('hs2dParseStoreConfig', () => {
  it('parses direct and asset-bundle images with consumable grants', () => {
    const config = hs2dParseStoreConfig({
      title: 'Pit Stop',
      packages: [
        {
          id: 'coins', productId: 'coins_100', purchaseType: 'consumable',
          title: '100 Coins', description: 'A coin pack', image: 'pkg:/coins.png', emulatorPrice: '$0.99',
          grants: [{ type: 'currency', id: 'coins', amount: 100 }],
        },
        {
          id: 'pass', productId: 'pass_monthly', purchaseType: 'subscription',
          title: 'Pass', description: 'Monthly access',
          image: { assetBundleId: 'game', assetKey: 'store.pass' },
          grants: [{ type: 'entitlement', id: 'pass' }],
        },
      ],
    });
    expect(config.title).toBe('Pit Stop');
    expect(config.packages[0].grants[0]).toEqual({ type: 'currency', id: 'coins', amount: 100 });
    expect(config.packages[1].image).toEqual({ assetBundleId: 'game', assetKey: 'store.pass', fallback: undefined });
  });

  it('rejects duplicate platform product ids', () => {
    const item = {
      productId: 'same', purchaseType: 'nonConsumable', title: 'Title', description: 'Description',
      image: 'pkg:/image.png', grants: [{ type: 'entitlement', id: 'unlock' }],
    };
    expect(() => hs2dParseStoreConfig({ packages: [{ ...item, id: 'one' }, { ...item, id: 'two' }] }))
      .toThrow('Duplicate Hs2d store product id');
  });
});
