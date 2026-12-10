import { describe, expect, it } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { GameBitmapCache, type GameBitmapLoader } from '../../assets/GameBitmapCache';
import type { GameBitmapSource } from '../../core/types';
import { Hs2dAssetGate } from './Hs2dAssetGate';

class FakeBitmapLoader implements GameBitmapLoader {
  readonly available: Record<string, GameBitmapSource> = {};
  loadCount = 0;

  getOrCreate(uri: string): GameBitmapSource | undefined {
    this.loadCount++;
    return this.available[uri];
  }

  preload(uri: string): HsPromise<GameBitmapSource> {
    return new HsPromise<GameBitmapSource>((resolve, reject) => {
      const bitmap = this.getOrCreate(uri);
      if (bitmap) resolve(bitmap);
      else reject(new Error('missing ' + uri));
    });
  }

  provide(uri: string): GameBitmapSource {
    const bitmap = { GetWidth: () => 16, GetHeight: () => 16 } as GameBitmapSource;
    this.available[uri] = bitmap;
    return bitmap;
  }
}

function createGate(): { gate: Hs2dAssetGate; loader: FakeBitmapLoader } {
  const loader = new FakeBitmapLoader();
  const gate = new Hs2dAssetGate({ bitmapCache: new GameBitmapCache(loader) });
  return { gate, loader };
}

describe('Hs2dAssetGate', () => {
  it('reports missing assets until every bitmap resolves', () => {
    const { gate, loader } = createGate();
    gate.add('ship', 'pkg:/ship.png').add('tiles', 'pkg:/tiles.png');

    expect(gate.poll()).toBe(false);
    expect(gate.isReady).toBe(false);
    expect(gate.getMissingNames()).toEqual(['ship', 'tiles']);
    expect(gate.getStatusText()).toBe('loading assets: ship, tiles');

    loader.provide('pkg:/ship.png');
    expect(gate.poll()).toBe(false);
    expect(gate.getMissingNames()).toEqual(['tiles']);
    expect(gate.getStatusText()).toBe('loading assets: tiles');

    loader.provide('pkg:/tiles.png');
    expect(gate.poll()).toBe(true);
    expect(gate.isReady).toBe(true);
    expect(gate.getMissingNames()).toEqual([]);
  });

  it('returns loaded bitmaps by name and throws for unready requires', () => {
    const { gate, loader } = createGate();
    gate.addAll({ ship: 'pkg:/ship.png', tiles: 'pkg:/tiles.png' });
    const ship = loader.provide('pkg:/ship.png');

    gate.poll();

    expect(gate.getBitmap('ship')).toBe(ship);
    expect(gate.requireBitmap('ship')).toBe(ship);
    expect(gate.getBitmap('tiles')).toBeUndefined();
    expect(() => gate.requireBitmap('tiles')).toThrow('Hs2dAssetGate asset not ready: tiles');
  });

  it('stops re-checking resolved assets and short-circuits once ready', () => {
    const { gate, loader } = createGate();
    gate.add('ship', 'pkg:/ship.png');
    loader.provide('pkg:/ship.png');

    expect(gate.poll()).toBe(true);
    const loadsAfterReady = loader.loadCount;
    expect(gate.poll()).toBe(true);
    expect(loader.loadCount).toBe(loadsAfterReady);
  });

  it('is ready immediately when no assets are registered', () => {
    const { gate } = createGate();

    expect(gate.poll()).toBe(true);
    expect(gate.getStatusText()).toBe('loading assets');
  });
});
