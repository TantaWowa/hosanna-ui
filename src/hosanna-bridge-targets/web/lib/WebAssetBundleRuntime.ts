import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AssetBundleTaskManager } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTaskManager';
import {
  AssetBundleProgress,
  AssetBundleTaskDependencies,
  createDefaultAssetBundleTaskDependencies,
} from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';

export const WEB_ASSET_BUNDLE_MAX_CONCURRENT = 5;
export const WEB_ASSET_BUNDLE_PROGRESS_EVENT = 'hosanna:asset-bundle-progress';
export const WEB_APP_READY_EVENT = 'hosanna:app-ready';

export interface WebAssetBundleCache {
  whenReady(): Promise<void>;
  whenWritesComplete(): Promise<void>;
  readFile(path: string): string | null;
  writeFile(path: string, data: string, contentType?: string): boolean;
}

export function createWebAssetBundleTaskManager(fileSystem: WebAssetBundleCache): AssetBundleTaskManager {
  return new AssetBundleTaskManager(createWebAssetBundleTaskDependencies(fileSystem));
}

export function createWebAssetBundleTaskDependencies(fileSystem: WebAssetBundleCache): AssetBundleTaskDependencies {
  const defaults = createDefaultAssetBundleTaskDependencies();
  return {
    ...defaults,
    defaultMaxConcurrent: WEB_ASSET_BUNDLE_MAX_CONCURRENT,
    readTextFile: (path) => fileSystem.readFile(path) ?? undefined,
    writeTextFile: (path, value) => fileSystem.writeFile(path, value),
    waitUntilReady: () => waitForWebFileSystem(fileSystem),
    waitUntilStored: () => new HsPromise<void>((resolve, reject) => {
      fileSystem.whenWritesComplete().then(() => resolve(), reason => reject(reason));
    }),
    onProgress: dispatchWebAssetBundleProgress,
  };
}

export function dispatchWebAssetBundleProgress(progress: AssetBundleProgress): void {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent<AssetBundleProgress>(WEB_ASSET_BUNDLE_PROGRESS_EVENT, {
    detail: progress,
  }));
}

export function notifyWebAppReady(): void {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent(WEB_APP_READY_EVENT));
}

function waitForWebFileSystem(fileSystem: WebAssetBundleCache): HsPromise<void> {
  return new HsPromise<void>((resolve) => {
    fileSystem.whenReady().then(
      () => resolve(),
      () => resolve()
    );
  });
}
