import { afterEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { GameInput } from '../core/GameInput';
import type { Hs2dGame } from '../hosanna2d/game/Hs2dGame';
import { Hs2dPurchaseMenuScene } from './Hs2dPurchaseMenuScene';
import type { Hs2dStorePackageView } from './Hs2dStoreTypes';

const packages: Hs2dStorePackageView[] = ['one', 'two', 'three'].map((id) => ({
  config: {
    id, productId: id, purchaseType: 'consumable', title: id, description: id,
    image: 'pkg:/' + id + '.png', grants: [{ type: 'currency', id: 'coins', amount: 1 }],
  },
  price: '$0.99',
  owned: false,
}));

function press(button: 'left' | 'right' | 'up' | 'down' | 'ok' | 'back'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

describe('Hs2dPurchaseMenuScene', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('moves horizontally between cards and purchases the selected card', () => {
    vi.stubGlobal('CreateObject', vi.fn(() => undefined));
    const purchase = vi.fn(() => HsPromise.resolve({ appliedCount: 1, skippedCount: 0, cancelled: false }));
    const scene = new Hs2dPurchaseMenuScene({ screenWidth: 1280, screenHeight: 720, store: fakeStore({ purchase }) });
    scene.onEnter({ popScene: vi.fn() } as unknown as Hs2dGame);
    scene.update(16, [press('right')]);
    scene.update(16, [press('ok')]);
    expect(purchase).toHaveBeenCalledWith('two');
  });

  it('moves down to the restore action and back up to the card rail', () => {
    vi.stubGlobal('CreateObject', vi.fn(() => undefined));
    const restorePurchases = vi.fn(() => HsPromise.resolve({ appliedCount: 0, skippedCount: 0, cancelled: false }));
    const scene = new Hs2dPurchaseMenuScene({ screenWidth: 1280, screenHeight: 720, store: fakeStore({ restorePurchases }) });
    scene.onEnter({ popScene: vi.fn() } as unknown as Hs2dGame);
    scene.update(16, [press('down')]);
    scene.update(16, [press('ok')]);
    expect(restorePurchases).toHaveBeenCalledTimes(1);
    scene.update(16, [press('up')]);
    scene.update(16, [press('right')]);
    scene.update(16, [press('ok')]);
    expect(scene['selectedIndex']).toBe(1);
  });
});

function fakeStore(overrides: Record<string, unknown> = {}) {
  return {
    config: { title: 'Store', restoreLabel: 'Restore purchases', packages: packages.map((item) => item.config) },
    isBusy: false,
    getPackages: () => packages,
    loadCatalog: () => HsPromise.resolve(packages),
    purchase: () => HsPromise.resolve({ appliedCount: 1, skippedCount: 0, cancelled: false }),
    restorePurchases: () => HsPromise.resolve({ appliedCount: 0, skippedCount: 0, cancelled: false }),
    ...overrides,
  } as unknown as import('./Hs2dStoreService').Hs2dStoreService;
}
