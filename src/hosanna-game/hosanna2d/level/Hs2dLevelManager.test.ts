import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hs2dLevelManager } from './Hs2dLevelManager';

const levelJson = JSON.stringify({
  type: 'map',
  orientation: 'orthogonal',
  infinite: false,
  width: 1,
  height: 1,
  tilewidth: 8,
  tileheight: 8,
  layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 1, height: 1, data: [1] }],
});

describe('Hs2dLevelManager', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps configured level numbers to bundled URIs and caches repeat loads', () => {
    const readAsciiFile = vi.fn(() => levelJson);
    vi.stubGlobal('ReadAsciiFile', readAsciiFile);
    const manager = new Hs2dLevelManager({
      bundleId: 'native-shoot-em-up',
      levels: { 1: { uri: 'pkg:/asset-bundles/native-shoot-em-up/levels/level-1.json' } },
    });

    const first = manager.loadLevel(1);
    const second = manager.loadLevel(1);

    expect(first).toBe(second);
    expect(readAsciiFile).toHaveBeenCalledTimes(1);
    expect(readAsciiFile).toHaveBeenCalledWith('pkg:/asset-bundles/native-shoot-em-up/levels/level-1.json');
  });

  it('throws a clear error for an unconfigured level number', () => {
    const manager = new Hs2dLevelManager({ bundleId: 'game', levels: {} });

    expect(() => manager.loadLevel(99)).toThrow('Hs2d level 99 is not configured for bundle game');
  });

  it('resolves level URIs through the provided asset resolver callback', () => {
    const readAsciiFile = vi.fn(() => levelJson);
    const resolveAssetUri = vi.fn((_bundleId: string, assetKey: string, fallbackUri: string) => `resolved:${assetKey}:${fallbackUri}`);
    vi.stubGlobal('ReadAsciiFile', readAsciiFile);
    const manager = new Hs2dLevelManager({
      bundleId: 'native-shoot-em-up',
      levels: { 1: { assetKey: 'native-shoot-em-up.levels.level-1', fallbackUri: 'pkg:/level-1.json' } },
      resolveAssetUri,
    });

    manager.loadLevel(1);

    expect(resolveAssetUri).toHaveBeenCalledWith('native-shoot-em-up', 'native-shoot-em-up.levels.level-1', 'pkg:/level-1.json');
    expect(readAsciiFile).toHaveBeenCalledWith('resolved:native-shoot-em-up.levels.level-1:pkg:/level-1.json');
  });
});
