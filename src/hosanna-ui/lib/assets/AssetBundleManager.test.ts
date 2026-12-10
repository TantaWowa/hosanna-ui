/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AssetBundleManifest, DEFAULT_ASSET_BUNDLE_BASE_DIR } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';

const mockState = vi.hoisted(() => ({
  promise: undefined as HsPromise<any> | undefined,
  dispatch: vi.fn(),
}));

vi.mock('@hs-src/hosanna-ui/async/AsyncApi', () => ({
  AsyncCommand: class {
    promise?: HsPromise<unknown>;
    taskId = 'default';

    dispatch(command: string, args?: unknown) {
      this.promise = mockState.promise;
      mockState.dispatch(command, args, this.taskId);
    }
  },
}));

import { AssetBundleManager } from './AssetBundleManager';

function manifest(bundleId: string): AssetBundleManifest {
  return {
    bundleId,
    baseDir: 'tmp:/hosanna-assets',
    assets: {
      hero: {
        key: 'hero',
        url: 'https://example.com/hero.png',
        path: 'tmp:/hosanna-assets/' + bundleId + '/hero.png',
        state: 'ready',
        fromCache: false,
      },
    },
    readyKeys: ['hero'],
    downloadedKeys: ['hero'],
    failedKeys: [],
  };
}

describe('AssetBundleManager', () => {
  beforeEach(() => {
    mockState.promise = undefined;
    mockState.dispatch.mockClear();
  });

  it('dispatches ensure and caches a successful manifest', () => {
    const manager = new AssetBundleManager();
    const resolvedManifest = manifest('locale-en');
    mockState.promise = HsPromise.resolve(resolvedManifest);

    let result: AssetBundleManifest | undefined;
    manager.ensureBundle({ bundleId: 'locale-en', assets: [] }, 'asset-pool').then((value) => {
      result = value;
      return value;
    });

    expect(result).toBe(resolvedManifest);
    expect(mockState.dispatch).toHaveBeenCalledWith('AssetBundle.Ensure', { bundleId: 'locale-en', assets: [] }, 'asset-pool');
    expect(manager.getCachedManifest('locale-en')).toBe(resolvedManifest);
    expect(manager.resolve('locale-en', 'hero')).toBe('tmp:/hosanna-assets/locale-en/hero.png');
  });

  it('does not replace cached manifests after failed ensure', () => {
    const manager = new AssetBundleManager();
    const existingManifest = manifest('locale-en');
    mockState.promise = HsPromise.resolve(existingManifest);
    manager.ensureBundle({ bundleId: 'locale-en', assets: [] });

    mockState.promise = HsPromise.reject({ message: 'failed' });
    manager.ensureBundle({ bundleId: 'locale-en', assets: [] }).catch((reason) => reason);

    expect(manager.getCachedManifest('locale-en')).toBe(existingManifest);
  });


  it('serializes overlapping library ensures and permits retry after failure', () => {
    const manager = new AssetBundleManager();
    const args = { bundleId: 'theme', version: '1', assets: [], compLib: { uri: 'pkg:/library.zip', libraryName: 'Theme' } };
    let fail!: (reason: unknown) => void;
    mockState.promise = new HsPromise((_, reject) => { fail = reject; });
    const failed = vi.fn();
    manager.ensureBundle(args).catch(failed);
    const next = vi.fn();
    manager.ensureBundle({ ...args, version: '2' }).then(next);
    expect(mockState.dispatch).toHaveBeenCalledTimes(1);
    mockState.promise = HsPromise.resolve(manifest('theme'));
    fail('library failed');
    expect(failed).toHaveBeenCalledWith('library failed');
    expect(mockState.dispatch).toHaveBeenCalledTimes(2);
    expect(next).toHaveBeenCalledOnce();
    expect(manager.resolve('theme', 'hero')).toBeDefined();
  });

  it.each([
    { bundleId: 'locale-en' },
    { bundleId: 'theme', baseDir: 'cachefs:/another-root' },
  ])('allows independent bundle operations while another directory is loading (%j)', (other) => {
    const manager = new AssetBundleManager();
    let finishSlow!: (value: AssetBundleManifest) => void;
    mockState.promise = new HsPromise(resolve => { finishSlow = resolve; });
    manager.ensureBundle({ bundleId: 'theme', assets: [], compLib: { uri: 'pkg:/theme.zip', libraryName: 'Theme' } });

    mockState.promise = HsPromise.resolve(manifest(other.bundleId));
    const ready = vi.fn();
    const cleared = vi.fn();
    manager.ensureBundle({ ...other, assets: [] }, 'independent-task').then(ready);
    manager.clearBundle(other, 'independent-task').then(cleared);

    expect(mockState.dispatch).toHaveBeenCalledTimes(3);
    expect(ready).toHaveBeenCalledOnce();
    expect(cleared).toHaveBeenCalledOnce();
    finishSlow(manifest('theme'));
  });

  it('allows independent component libraries to start concurrently', () => {
    const manager = new AssetBundleManager();
    mockState.promise = new HsPromise<AssetBundleManifest>();
    manager.ensureBundle({ bundleId: 'theme', assets: [], compLib: { uri: 'pkg:/theme.zip', libraryName: 'Theme' } });
    const ready = vi.fn();
    mockState.promise = HsPromise.resolve(manifest('fonts'));
    manager.ensureBundle({ bundleId: 'fonts', assets: [], compLib: { uri: 'pkg:/fonts.zip', libraryName: 'Fonts' } }).then(ready);
    expect(mockState.dispatch).toHaveBeenCalledTimes(2);
    expect(ready).toHaveBeenCalledOnce();
  });

  it('orders aliases of the same normalized cache directory', () => {
    const manager = new AssetBundleManager();
    let finishEnsure!: (value: AssetBundleManifest) => void;
    let finishClear!: (value: AssetBundleManifest) => void;
    mockState.promise = new HsPromise(resolve => { finishEnsure = resolve; });
    manager.ensureBundle({ bundleId: 'theme/en', assets: [] });
    const clearArgs = { bundleId: 'theme-en', baseDir: DEFAULT_ASSET_BUNDLE_BASE_DIR + '///' };
    manager.clearBundle(clearArgs);
    manager.ensureBundle({ bundleId: 'theme-en', assets: [] });
    expect(mockState.dispatch).toHaveBeenCalledTimes(1);

    mockState.promise = new HsPromise(resolve => { finishClear = resolve; });
    finishEnsure(manifest('theme/en'));
    expect(mockState.dispatch).toHaveBeenCalledTimes(2);
    expect(mockState.dispatch).toHaveBeenLastCalledWith('AssetBundle.Clear', clearArgs, 'default');
    mockState.promise = HsPromise.resolve(manifest('theme-en'));
    finishClear(manifest('theme-en'));
    expect(mockState.dispatch).toHaveBeenCalledTimes(3);
  });

  it('clears cached manifests after clear succeeds', () => {
    const manager = new AssetBundleManager();
    mockState.promise = HsPromise.resolve(manifest('locale-en'));
    manager.ensureBundle({ bundleId: 'locale-en', assets: [] });

    mockState.promise = HsPromise.resolve({
      bundleId: 'locale-en',
      baseDir: 'tmp:/hosanna-assets',
      assets: {},
      readyKeys: [],
      downloadedKeys: [],
      failedKeys: [],
    });
    manager.clearBundle({ bundleId: 'locale-en' });

    expect(mockState.dispatch).toHaveBeenLastCalledWith('AssetBundle.Clear', { bundleId: 'locale-en' }, 'default');
    expect(manager.getCachedManifest('locale-en')).toBeUndefined();
  });

  it.each([undefined, { uri: 'pkg:/library.zip', libraryName: 'Theme' }])('orders a clear between ensures and invalidates paths during deletion (%j)', (compLib) => {
    const manager = new AssetBundleManager();
    const args = { bundleId: 'theme', version: '1', assets: [], compLib };
    let finishEnsure!: (value: AssetBundleManifest) => void;
    let finishClear!: (value: AssetBundleManifest) => void;
    mockState.promise = new HsPromise(resolve => { finishEnsure = resolve; });
    manager.ensureBundle(args);
    manager.clearBundle({ bundleId: 'theme' }, 'clear-task');
    manager.ensureBundle({ ...args, version: '2' });
    expect(mockState.dispatch).toHaveBeenCalledTimes(1);

    mockState.promise = new HsPromise(resolve => { finishClear = resolve; });
    finishEnsure(manifest('theme'));
    expect(mockState.dispatch).toHaveBeenCalledTimes(2);
    expect(mockState.dispatch).toHaveBeenLastCalledWith('AssetBundle.Clear', { bundleId: 'theme' }, 'clear-task');
    expect(manager.resolve('theme', 'hero')).toBeUndefined();

    mockState.promise = HsPromise.resolve(manifest('theme'));
    finishClear(manifest('theme'));
    expect(mockState.dispatch).toHaveBeenCalledTimes(3);
    expect(mockState.dispatch).toHaveBeenLastCalledWith('AssetBundle.Ensure', { ...args, version: '2' }, 'default');
    expect(manager.resolve('theme', 'hero')).toBeDefined();
  });

  it('allows a library ensure after a failed clear without advertising the old manifest', () => {
    const manager = new AssetBundleManager();
    mockState.promise = HsPromise.resolve(manifest('theme'));
    manager.ensureBundle({ bundleId: 'theme', assets: [] });
    mockState.promise = HsPromise.reject(new Error('clear failed'));
    manager.clearBundle({ bundleId: 'theme' }).catch(() => undefined);
    expect(manager.resolve('theme', 'hero')).toBeUndefined();
    mockState.promise = HsPromise.resolve(manifest('theme'));
    manager.ensureBundle({ bundleId: 'theme', assets: [], compLib: { uri: 'pkg:/library.zip', libraryName: 'Theme' } });
    expect(manager.resolve('theme', 'hero')).toBeDefined();
  });
});
