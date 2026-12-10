import type {
  AssetBundleEnsureArgs,
  AssetBundleComponentLibrary,
  AssetBundleManifest,
} from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { AssetBundleTaskManager } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTaskManager';
import { getAssetBundleDir } from '@hs-src/hosanna-bridge-core/assets/AssetBundlePathUtils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { GameHttpClient } from '../GameHttpClient';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

interface HydratableFileSystem {
  whenReady?: () => Promise<void>;
}

export interface GameAssetBundleDescriptor {
  bundleId: string;
  /** Bump to invalidate cached copies: the task manager wipes the bundle dir when this changes. */
  version?: string;
  appConfig?: string;
  compLib?: AssetBundleComponentLibrary;
  assets: Array<{
    key: string;
    url: string;
    fileName?: string;
    required?: boolean;
    headers?: Record<string, string>;
    size?: number;
    crc32?: number;
  }>;
}

export interface GameAssetBundleState {
  bundleId: string;
  manifestUrl: string;
  state: 'not-loaded' | 'loading' | 'ready' | 'failed';
  manifest?: AssetBundleManifest | GameAssetBundleDescriptor;
  error?: string;
}

const statesByBundleId: Record<string, GameAssetBundleState> = {};

// Drive downloads through AssetBundleTaskManager directly, exactly like Roku's
// GameAssetBundleManager. The previous web path dispatched through the
// async-command AssetBundleManager, whose handler is never initialized in the
// game runtime, so the command queued forever and the cache was bypassed in
// favour of remote URLs — diverging from Roku. The task manager uses the web
// CreateObject shims (roFileSystem/roUrlTransfer over WebFileSystem/IndexedDB)
// and resolves via the runtime-ticked port promises, so it caches to
// cachefs:/hosanna-assets exactly as Roku does.
let taskManager: AssetBundleTaskManager | undefined;
function getAssetBundleTaskManager(): AssetBundleTaskManager {
  if (!taskManager) {
    taskManager = new AssetBundleTaskManager();
  }
  return taskManager;
}

export function getGameAssetBundleManifestUrl(bundleId: string): string {
  return `/asset-bundles/${bundleId}/asset-bundle.json`;
}

export function getCachedGameAssetBundleStates(): GameAssetBundleState[] {
  return Object.values(statesByBundleId);
}

export function loadGameAssetBundle(bundleId: string): HsPromise<GameAssetBundleState> {
  const manifestUrl = getGameAssetBundleManifestUrl(bundleId);
  statesByBundleId[bundleId] = { bundleId, manifestUrl, state: 'loading' };

  // Wait for the IndexedDB-backed cache to hydrate before reading the cached
  // descriptor or running per-asset existence checks (see whenWebFileSystemReady).
  return whenWebFileSystemReady()
    .then(() => {
      // Fetch the descriptor fresh first so version bumps are seen (the task
      // manager wipes the bundle dir on a version change). The cached
      // descriptor is only an offline/network-failure fallback — otherwise a
      // stale cached copy would pin the old version forever. If the cached
      // ensure also fails (e.g. evicted assets), retry the fresh fetch+ensure
      // once so a transient descriptor-fetch blip stays recoverable.
      return fetchEnsureAndCacheDescriptor(bundleId, manifestUrl).catch((error) => {
        const cached = readCachedDescriptor(bundleId);
        if (cached) {
          console.warn('[GameAssetBundleBootstrap] descriptor fetch failed, using cached copy', bundleId, String(error));
          return ensureFromDescriptor(bundleId, manifestUrl, cached).catch(() =>
            fetchEnsureAndCacheDescriptor(bundleId, manifestUrl)
          );
        }
        throw error;
      });
    })
    .catch((error) => {
      statesByBundleId[bundleId] = {
        bundleId,
        manifestUrl,
        state: 'failed',
        error: error instanceof Error ? error.message : String(error),
      };
      return statesByBundleId[bundleId];
    });
}

function fetchEnsureAndCacheDescriptor(bundleId: string, manifestUrl: string): HsPromise<GameAssetBundleState> {
  return new GameHttpClient().getJson<GameAssetBundleDescriptor>(manifestUrl).then((descriptor) =>
    ensureFromDescriptor(bundleId, manifestUrl, descriptor).then((state) => {
      // Persist the raw descriptor so subsequent loads skip the network fetch,
      // mirroring Roku's _bundle.json cache at the same cachefs path.
      writeCachedDescriptor(bundleId, descriptor);
      return state;
    })
  );
}

function ensureFromDescriptor(
  bundleId: string,
  manifestUrl: string,
  descriptor: GameAssetBundleDescriptor
): HsPromise<GameAssetBundleState> {
  const ensureArgs = createAssetBundleEnsureArgs(descriptor, manifestUrl);
  if (ensureArgs.assets.length === 0) {
    statesByBundleId[bundleId] = { bundleId, manifestUrl, state: 'ready', manifest: descriptor };
    return HsPromise.resolve<GameAssetBundleState>(statesByBundleId[bundleId]);
  }
  return getAssetBundleTaskManager().ensureBundle(ensureArgs).then((manifest) => {
    statesByBundleId[bundleId] = { bundleId, manifestUrl, state: 'ready', manifest };
    return statesByBundleId[bundleId];
  });
}

function getCachedDescriptorPath(bundleId: string): string {
  return getAssetBundleDir(bundleId) + '/_bundle.json';
}

function readCachedDescriptor(bundleId: string): GameAssetBundleDescriptor | undefined {
  try {
    const path = getCachedDescriptorPath(bundleId);
    const fs = CreateObject<{ Exists(path: string): boolean }>('roFileSystem');
    if (fs.Exists(path) !== true) {
      return undefined;
    }
    const raw = ReadAsciiFile(path);
    if (!raw || raw.length === 0) {
      return undefined;
    }
    const descriptor = JSON.parse(raw) as GameAssetBundleDescriptor;
    if (descriptor.bundleId !== undefined && descriptor.bundleId !== bundleId) {
      return undefined;
    }
    return descriptor;
  } catch {
    return undefined;
  }
}

function writeCachedDescriptor(bundleId: string, descriptor: GameAssetBundleDescriptor): void {
  try {
    const path = getCachedDescriptorPath(bundleId);
    const persisted = {
      ...descriptor,
      bundleId: descriptor.bundleId === undefined ? bundleId : descriptor.bundleId,
    };
    WriteAsciiFile(path, JSON.stringify(persisted));
  } catch (error) {
    console.warn('[GameAssetBundleBootstrap] failed to write cached descriptor ' + bundleId + ' ' + String(error));
  }
}

function whenWebFileSystemReady(): HsPromise<void> {
  // Resolve the filesystem from the IoC so we wait on the exact singleton the
  // task manager's roFileSystem shim uses. Do NOT use a module-level accessor
  // (WebFileSystem.current): Vite can serve the module under multiple instances
  // so that static may be undefined here, which silently skips the wait and
  // lets the per-asset existence checks race ahead of IndexedDB hydration —
  // every asset then misses the cache and the bundle re-downloads every reload.
  let fileSystem: HydratableFileSystem | undefined;
  try {
    fileSystem = AppUtils.resolve<HydratableFileSystem>('fileSystem');
  } catch {
    fileSystem = undefined;
  }
  if (!fileSystem || typeof fileSystem.whenReady !== 'function') {
    return HsPromise.resolve<void>(undefined);
  }
  // Bridge the native hydration promise into an HsPromise; HsPromise.then only
  // adopts results that are HsPromise instances, so a raw thenable would not be
  // awaited. Hydration is best-effort, so settle either way.
  const ready = fileSystem.whenReady;
  return new HsPromise<void>((resolve) => {
    ready.call(fileSystem).then(() => resolve(undefined), () => resolve(undefined));
  });
}

function createAssetBundleEnsureArgs(
  descriptor: GameAssetBundleDescriptor,
  manifestUrl: string
): AssetBundleEnsureArgs {
  return {
    bundleId: descriptor.bundleId,
    version: descriptor.version,
    compLib: descriptor.compLib ? { ...descriptor.compLib, uri: resolveAssetUrl(descriptor.compLib.uri, manifestUrl) } : undefined,
    assets: descriptor.assets.map((asset) => ({
      ...asset,
      url: resolveAssetUrl(asset.url, manifestUrl),
    })),
  };
}

function resolveAssetUrl(url: string, manifestUrl: string): string {
  if (/^(?:https?|pkg|tmp|cachefs):\//.test(url)) return url;
  return new URL(url, globalThis.location.origin + manifestUrl).toString();
}
