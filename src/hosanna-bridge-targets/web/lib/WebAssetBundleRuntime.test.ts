import { describe, expect, it, vi } from 'vitest';
import {
  createWebAssetBundleTaskDependencies,
  dispatchWebAssetBundleProgress,
  WEB_ASSET_BUNDLE_MAX_CONCURRENT,
  WEB_ASSET_BUNDLE_PROGRESS_EVENT,
} from './WebAssetBundleRuntime';

describe('WebAssetBundleRuntime', () => {
  it('waits for browser cache hydration and defaults to five transfers', async () => {
    let resolveHydration!: () => void;
    const whenReady = vi.fn(() => new Promise<void>((resolve) => {
      resolveHydration = resolve;
    }));
    const readFile = vi.fn(() => 'v1');
    const writeFile = vi.fn(() => true);
    let resolveWrites!: () => void;
    const whenWritesComplete = vi.fn(() => new Promise<void>(resolve => { resolveWrites = resolve; }));
    const dependencies = createWebAssetBundleTaskDependencies({ whenReady, readFile, writeFile, whenWritesComplete });
    let didBecomeReady = false;

    dependencies.waitUntilReady!().then(() => {
      didBecomeReady = true;
    });

    expect(dependencies.defaultMaxConcurrent).toBe(WEB_ASSET_BUNDLE_MAX_CONCURRENT);
    expect(WEB_ASSET_BUNDLE_MAX_CONCURRENT).toBe(5);
    expect(dependencies.readTextFile?.('cachefs:/theme/_version')).toBe('v1');
    expect(dependencies.writeTextFile?.('cachefs:/theme/_version', 'v2')).toBe(true);
    expect(writeFile).toHaveBeenCalledWith('cachefs:/theme/_version', 'v2');
    expect(didBecomeReady).toBe(false);

    resolveHydration();
    await Promise.resolve();

    expect(didBecomeReady).toBe(true);
    let stored = false;
    dependencies.waitUntilStored!().then(() => { stored = true; });
    expect(stored).toBe(false);
    resolveWrites();
    await Promise.resolve();
    expect(stored).toBe(true);
  });

  it('publishes bundle progress for the launch status UI', () => {
    const listener = vi.fn();
    window.addEventListener(WEB_ASSET_BUNDLE_PROGRESS_EVENT, listener);

    dispatchWebAssetBundleProgress({
      bundleId: 'theme',
      phase: 'downloading',
      total: 54,
      completed: 10,
      cached: 0,
      downloaded: 10,
      failed: 0,
      active: 5,
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toMatchObject({
      bundleId: 'theme',
      completed: 10,
      total: 54,
      active: 5,
    });

    window.removeEventListener(WEB_ASSET_BUNDLE_PROGRESS_EVENT, listener);
  });
});
