import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import type { Hs2dGame } from '../hosanna2d/game/Hs2dGame';
import { Hs2dUpgradeCatalog, type Hs2dUpgradeTrackDef } from './Hs2dUpgradeCatalog';
import { Hs2dProgressStore, type Hs2dProgressPersistence } from './Hs2dProgressStore';
import { Hs2dShopScene } from './Hs2dShopScene';

const TRACKS: Hs2dUpgradeTrackDef[] = [
  { id: 'power', name: 'Power', description: 'more power', maxLevel: 3, costs: [10, 20, 40] },
  { id: 'speed', name: 'Speed', description: 'faster', maxLevel: 2, costs: [15, 30] },
];

class FakePersistence implements Hs2dProgressPersistence {
  store: Record<string, unknown> = {};
  readProgress(gameId: string): unknown { return this.store[gameId]; }
  writeProgress(gameId: string, data: unknown): void { this.store[gameId] = data; }
}

function fakeSurface(width: number, height: number) {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function screen(): GameScreen & { DrawText: ReturnType<typeof vi.fn> } {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  } as unknown as GameScreen & { DrawText: ReturnType<typeof vi.fn> };
}

function press(button: 'up' | 'down' | 'ok' | 'back'): GameInput {
  return new GameInput({ buttonCode: -1, button, press: true });
}

function makeStore(coins: number): Hs2dProgressStore {
  const store = new Hs2dProgressStore('game', new Hs2dUpgradeCatalog(TRACKS), new FakePersistence());
  store.addCurrency(coins);
  return store;
}

describe('Hs2dShopScene', () => {
  beforeEach(() => {
    vi.stubGlobal('CreateObject', vi.fn((kind: string, options: { width: number; height: number }) => {
      if (kind === 'roBitmap') return fakeSurface(options.width, options.height);
      throw new Error('no platform objects in tests: ' + kind);
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('purchases the focused track, updating its row text and the balance', () => {
    const store = makeStore(100);
    const shop = new Hs2dShopScene({ screenWidth: 1280, screenHeight: 720, title: 'STORE', store, entityId: 'ship' });
    // First focusable row is the 'power' track.
    expect(shop['menu'].getFocusedId()).toBe('power');
    const setItemText = vi.spyOn(shop['menu'], 'setItemText');
    shop.update(16, [press('ok')]);
    expect(store.getUpgradeLevel('ship', 'power')).toBe(1);
    expect(store.getCurrency()).toBe(90);
    expect(setItemText).toHaveBeenCalledWith('power', expect.stringContaining('Lv 1/3'));
  });

  it('does not buy when the wallet is short', () => {
    const store = makeStore(5);
    const shop = new Hs2dShopScene({ screenWidth: 1280, screenHeight: 720, title: 'STORE', store, entityId: 'ship' });
    shop.update(16, [press('ok')]);
    expect(store.getUpgradeLevel('ship', 'power')).toBe(0);
    expect(store.getCurrency()).toBe(5);
  });

  it('closes on back and fires onClose', () => {
    const store = makeStore(0);
    let closed = false;
    const popScene = vi.fn();
    const shop = new Hs2dShopScene({ screenWidth: 1280, screenHeight: 720, title: 'STORE', store, entityId: 'ship', onClose: () => { closed = true; } });
    shop.onEnter({ popScene } as unknown as Hs2dGame);
    shop.update(16, [press('back')]);
    expect(popScene).toHaveBeenCalled();
    expect(closed).toBe(true);
  });

  it('renders without throwing and draws the balance', () => {
    const store = makeStore(42);
    const shop = new Hs2dShopScene({ screenWidth: 1280, screenHeight: 720, title: 'STORE', store, entityId: 'ship' });
    const target = screen();
    shop.render(target);
    const drewBalance = target.DrawText.mock.calls.some((call) => String(call[0]).includes('42'));
    expect(drewBalance).toBe(true);
  });
});
