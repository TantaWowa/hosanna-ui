import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ensureAppConfigAssetBundles, resolveAssetBundleUrl } from './AppConfigAssetBundles';

describe('AppConfigAssetBundles', () => {
  const previousManager = AppUtils.resolve('assetBundleManager', false);
  const previousBuildConfig = AppUtils.resolve('buildConfig', false);

  afterEach(() => {
    AppUtils.register('assetBundleManager', previousManager);
    AppUtils.register('buildConfig', previousBuildConfig);
    vi.restoreAllMocks();
  });

  it('resolves URLs from the remote AppConfig origin before the configured asset server', () => {
    expect(resolveAssetBundleUrl('/asset-bundles/theme/card.png', {
      appConfigSource: 'https://config.example.com/releases/app.config.tv.json',
      assetServerBaseUrl: 'http://192.0.2.5:5170',
    })).toBe('https://config.example.com/asset-bundles/theme/card.png');
  });

  it('uses assetServer.baseUrl for packaged device AppConfig URLs', () => {
    expect(resolveAssetBundleUrl('/asset-bundles/theme/card.png', {
      appConfigSource: 'pkg:/assets/meta/app.config.tv.json',
      assetServerBaseUrl: 'http://192.0.2.5:5170/',
    })).toBe('http://192.0.2.5:5170/asset-bundles/theme/card.png');
  });

  it('ensures every bundle with absolute URLs before resolving', async () => {
    const ensureBundle = vi.fn().mockImplementation(args => HsPromise.resolve({ bundleId: args.bundleId }));
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn().mockReturnValue('http://192.0.2.5:5170') });

    await ensureAppConfigAssetBundles({
      __appConfigSourcePath: 'pkg:/assets/meta/app.config.tv.json',
      assetBundles: {
        compiledTheme: {
          bundleId: 'theme',
          version: 'sha256:abc',
          assets: [{ key: 'card', url: '/asset-bundles/theme/card.9.png', fileName: 'shapes/card.9.png', required: true }],
        },
      },
    });

    expect(ensureBundle).toHaveBeenCalledWith({
      bundleId: 'theme',
      version: 'sha256:abc',
      reuseInstalled: false,
      assets: [{ key: 'card', url: 'http://192.0.2.5:5170/asset-bundles/theme/card.9.png', fileName: 'shapes/card.9.png', required: true }],
    });
  });

  it('rejects when a required bundle fails', async () => {
    AppUtils.register('assetBundleManager', { ensureBundle: vi.fn(() => HsPromise.reject(new Error('download failed'))) });
    AppUtils.register('buildConfig', { getConfig: vi.fn().mockReturnValue('http://192.0.2.5:5170') });
    await expect(ensureAppConfigAssetBundles({
      assetBundles: {
        compiledTheme: {
          bundleId: 'theme',
          assets: [{ key: 'card', url: '/asset-bundles/theme/card.9.png' }],
        },
      },
    })).rejects.toThrow('download failed');
  });

  it('resolves the library transport and preserves integrity metadata from compiled AppConfig', async () => {
    const ensureBundle = vi.fn().mockImplementation(args => HsPromise.resolve({ bundleId: args.bundleId }));
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn().mockReturnValue('https://assets.example.com') });
    await ensureAppConfigAssetBundles({
      assetBundles: {
        theme: {
          bundleId: 'theme', version: 'v1',
          compLib: { uri: '/asset-bundles/theme/library.zip', libraryName: 'Theme' },
          assets: [{ key: 'font', url: '/asset-bundles/theme/font.ttf', fileName: 'font.ttf', size: 42, crc32: 123 }],
        },
      },
    });
    expect(ensureBundle).toHaveBeenCalledWith(expect.objectContaining({
      compLib: { uri: 'https://assets.example.com/asset-bundles/theme/library.zip', libraryName: 'Theme' },
      assets: [expect.objectContaining({ size: 42, crc32: 123 })],
    }));
  });

  it('starts independent installed bundle restores together and waits for all of them', async () => {
    const first = new HsPromise<void>();
    const second = new HsPromise<void>();
    const ensureBundle = vi.fn((args: { bundleId: string }) => args.bundleId === 'one' ? first : second);
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn() });
    const ready = vi.fn();
    const request = ensureAppConfigAssetBundles({ assetBundles: {
      one: { bundleId: 'one', assets: [] },
      two: { bundleId: 'two', assets: [] },
    } }, true);
    request.then(ready);

    expect(ensureBundle).toHaveBeenCalledTimes(2);
    expect(ensureBundle.mock.calls.map(([args]) => args)).toEqual([
      expect.objectContaining({ bundleId: 'one', reuseInstalled: true }),
      expect.objectContaining({ bundleId: 'two', reuseInstalled: true }),
    ]);
    second.resolve();
    expect(ready).not.toHaveBeenCalled();
    first.resolve();
    await request;
    expect(ready).toHaveBeenCalledOnce();
  });

  it('propagates a failed installed bundle restore while another remains pending', async () => {
    const first = new HsPromise<void>();
    const second = new HsPromise<void>();
    const ensureBundle = vi.fn((args: { bundleId: string }) => args.bundleId === 'one' ? first : second);
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn() });
    const request = ensureAppConfigAssetBundles({ assetBundles: {
      one: { bundleId: 'one', assets: [] },
      two: { bundleId: 'two', assets: [] },
    } }, true);

    second.reject(new Error('cache repair failed'));

    await expect(request).rejects.toThrow('cache repair failed');
    expect(ensureBundle).toHaveBeenCalledTimes(2);
    first.resolve();
  });

  it('limits concurrent cache repairs to two until every bundle is ready', async () => {
    const repairs = Array.from({ length: 6 }, () => new HsPromise<void>());
    let active = 0;
    let peakActive = 0;
    const ensureBundle = vi.fn((args: { bundleId: string }) => {
      active++;
      peakActive = Math.max(peakActive, active);
      return repairs[Number(args.bundleId)].then(() => { active--; });
    });
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn() });
    const ready = vi.fn();
    const request = ensureAppConfigAssetBundles({ assetBundles: Object.fromEntries(
      repairs.map((_, index) => [String(index), { bundleId: String(index), assets: [] }]),
    ) }, true);
    request.then(ready);

    expect(ensureBundle).toHaveBeenCalledTimes(2);
    for (const index of [1, 0, 3, 2]) {
      repairs[index].resolve();
      expect(active).toBe(2);
      expect(ready).not.toHaveBeenCalled();
    }
    expect(ensureBundle).toHaveBeenCalledTimes(6);
    repairs[4].resolve();
    expect(active).toBe(1);
    expect(ready).not.toHaveBeenCalled();
    repairs[5].resolve();
    await request;
    expect(active).toBe(0);
    expect(peakActive).toBe(2);
    expect(ready).toHaveBeenCalledOnce();
  });

  it('rejects queued repairs after their preceding bundle fails', async () => {
    const first = new HsPromise<void>();
    const second = new HsPromise<void>();
    const ensureBundle = vi.fn((args: { bundleId: string }) => args.bundleId === '0' ? first : second);
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn() });
    const request = ensureAppConfigAssetBundles({ assetBundles: {
      0: { bundleId: '0', assets: [] },
      1: { bundleId: '1', assets: [] },
      2: { bundleId: '2', assets: [] },
    } }, true);

    first.reject(new Error('cache repair failed'));
    await expect(request).rejects.toThrow('cache repair failed');
    second.resolve();
    expect(ensureBundle).toHaveBeenCalledTimes(2);
  });

  it('keeps default ensures serial and prevents configuration from enabling installed reuse', async () => {
    const first = new HsPromise<void>();
    const ensureBundle = vi.fn((args: { bundleId: string }) => args.bundleId === 'one' ? first : HsPromise.resolve<void>());
    AppUtils.register('assetBundleManager', { ensureBundle });
    AppUtils.register('buildConfig', { getConfig: vi.fn() });
    const request = ensureAppConfigAssetBundles({ assetBundles: {
      one: { bundleId: 'one', assets: [], reuseInstalled: true },
      two: { bundleId: 'two', assets: [], reuseInstalled: true },
    } });

    expect(ensureBundle).toHaveBeenCalledTimes(1);
    expect(ensureBundle).toHaveBeenLastCalledWith(expect.objectContaining({ reuseInstalled: false }));
    first.resolve();
    await request;
    expect(ensureBundle).toHaveBeenCalledTimes(2);
    expect(ensureBundle).toHaveBeenLastCalledWith(expect.objectContaining({ reuseInstalled: false }));
  });
});
