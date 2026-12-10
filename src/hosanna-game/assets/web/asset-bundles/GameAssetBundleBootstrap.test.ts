import { afterEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AssetBundleTaskManager } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTaskManager';
import { GameHttpClient } from '../GameHttpClient';
import { loadGameAssetBundle } from './GameAssetBundleBootstrap';

vi.mock('@hs-src/hosanna-bridge-core/AppUtils', () => ({ AppUtils: { resolve: () => undefined } }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('browser game ComponentLibrary delivery', () => {
  it.each(['library.zip', 'pkg:/default-library'])('preserves the library URI %s and integrity through the public loader', uri => {
    const descriptor = { bundleId: 'game-theme', version: '1', compLib: { uri, libraryName: 'GameTheme' },
      assets: [{ key: 'font', url: 'font.ttf', fileName: 'font.ttf', size: 42, crc32: -123 }] };
    vi.spyOn(GameHttpClient.prototype, 'getJson').mockReturnValue(HsPromise.resolve(descriptor));
    const ensure = vi.spyOn(AssetBundleTaskManager.prototype, 'ensureBundle').mockReturnValue(HsPromise.resolve({
      bundleId: 'game-theme', baseDir: 'cachefs:/hosanna-assets', assets: {}, readyKeys: ['font'], downloadedKeys: ['font'], failedKeys: [],
    }));
    vi.stubGlobal('WriteAsciiFile', vi.fn());
    const result = vi.fn();
    loadGameAssetBundle('game-theme').then(result);
    expect(ensure).toHaveBeenCalledWith(expect.objectContaining({
      compLib: { libraryName: 'GameTheme', uri: uri.startsWith('pkg:/') ? uri : new URL('/asset-bundles/game-theme/library.zip', location.origin).toString() },
      assets: [expect.objectContaining({ size: 42, crc32: -123 })],
    }));
    expect(result).toHaveBeenCalledWith(expect.objectContaining({ state: 'ready' }));
  });
});
