import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import { getAssetBundleDir, getAssetBundlePath } from '@hs-src/hosanna-bridge-core/assets/AssetBundlePathUtils';
import {
  AssetBundleClearArgs,
  AssetBundleEnsureArgs,
  AssetBundleManifest,
} from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import type { IFontManager } from '@hs-src/hosanna-bridge-lib/FontManager';

interface BundleFontState {
  version?: string;
  paths: Record<string, boolean>;
}

function isFontAssetPath(path: string): boolean {
  return /\.(?:ttf|otf)$/i.test(path);
}

function extractRejectionManifest(reason: unknown): AssetBundleManifest | undefined {
  if (!reason || typeof reason !== 'object') return undefined;
  const candidate = (reason as { manifest?: unknown }).manifest;
  if (!candidate || typeof candidate !== 'object') return undefined;
  const assets = (candidate as { assets?: unknown }).assets;
  if (!assets || typeof assets !== 'object') return undefined;
  return candidate as AssetBundleManifest;
}

export class AssetBundleManager {
  private operationQueuesByDir: Record<string, HsPromise<void>> = {};
  private manifestsByBundleId: Record<string, AssetBundleManifest> = {};
  private fontsByDir: Record<string, BundleFontState> = {};

  ensureBundle(args: AssetBundleEnsureArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    return this.queueOperation(args, () => this.dispatchEnsure(args, taskId));
  }

  private resolveFontManager(): IFontManager | undefined {
    return AppUtils.resolveOptional<IFontManager>('fontManager');
  }

  private getOrCreateDirFontState(bundleDir: string): BundleFontState {
    let state = this.fontsByDir[bundleDir];
    if (!state) {
      state = { paths: {} };
      this.fontsByDir[bundleDir] = state;
    }
    return state;
  }

  private invalidateTrackedDirFonts(bundleDir: string, clearVersion: boolean): void {
    const dirState = this.fontsByDir[bundleDir];
    if (!dirState) return;
    if (clearVersion) {
      dirState.version = undefined;
    }
    const fontManager = this.resolveFontManager();
    const paths = Object.keys(dirState.paths);
    for (let index = 0; index < paths.length; index++) {
      const path = paths[index];
      dirState.paths[path] = false;
      fontManager?.setLocalFontAvailable?.(path, false);
    }
  }

  private markPendingFontsUnavailable(bundleDir: string, args: AssetBundleEnsureArgs): void {
    const dirState = this.fontsByDir[bundleDir];
    const versionChanged = Boolean(args.version && args.version.length > 0 && dirState && dirState.version !== args.version);
    if (versionChanged) {
      this.invalidateTrackedDirFonts(bundleDir, true);
    }
    const fontManager = this.resolveFontManager();
    const canKeepReady = !args.forceDownload && !versionChanged;
    for (let index = 0; index < args.assets.length; index++) {
      const asset = args.assets[index];
      const destPath = getAssetBundlePath(args.bundleId, asset.key, asset.url, asset.fileName, args.baseDir);
      if (!isFontAssetPath(destPath)) continue;
      const state = this.getOrCreateDirFontState(bundleDir);
      if (canKeepReady && state.paths[destPath] === true) continue;
      state.paths[destPath] = false;
      fontManager?.setLocalFontAvailable?.(destPath, false);
    }
  }

  private syncManifestFontAvailability(
    bundleDir: string,
    manifest: AssetBundleManifest,
    args: AssetBundleEnsureArgs,
    succeeded: boolean,
  ): void {
    const fontManager = this.resolveFontManager();
    const keys = Object.keys(manifest.assets);
    let state = this.fontsByDir[bundleDir];
    for (let index = 0; index < keys.length; index++) {
      const asset = manifest.assets[keys[index]];
      if (!asset?.path || !isFontAssetPath(asset.path)) continue;
      if (!state) {
        state = this.getOrCreateDirFontState(bundleDir);
      }
      const ready = asset.state === 'ready';
      state.paths[asset.path] = ready;
      fontManager?.setLocalFontAvailable?.(asset.path, ready);
    }
    if (state && args.version && args.version.length > 0) {
      const versionCommitted = succeeded || (!args.compLib && manifest.failedKeys.length > 0);
      if (versionCommitted) {
        state.version = args.version;
      }
    }
  }

  private dispatchEnsure(args: AssetBundleEnsureArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    const bundleDir = getAssetBundleDir(args.bundleId, args.baseDir);
    this.markPendingFontsUnavailable(bundleDir, args);
    if (args.compLib) delete this.manifestsByBundleId[args.bundleId];
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch('AssetBundle.Ensure', args);
    return (asyncCommand.promise as HsPromise<AssetBundleManifest>).then((manifest) => {
      this.manifestsByBundleId[manifest.bundleId] = manifest;
      this.syncManifestFontAvailability(bundleDir, manifest, args, true);
      return manifest;
    }, (reason) => {
      const partialManifest = extractRejectionManifest(reason);
      if (partialManifest) {
        this.syncManifestFontAvailability(bundleDir, partialManifest, args, false);
      }
      return HsPromise.reject<AssetBundleManifest>(reason);
    });
  }

  clearBundle(args: AssetBundleClearArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    return this.queueOperation(args, () => this.dispatchClear(args, taskId));
  }

  private queueOperation(args: AssetBundleClearArgs, operation: () => HsPromise<AssetBundleManifest>): HsPromise<AssetBundleManifest> {
    // Both transports share ensure/clear ordering only when their actual cache
    // directory matches. Independent bundles must not wait for one another.
    const bundleDir = getAssetBundleDir(args.bundleId, args.baseDir);
    const previous = this.operationQueuesByDir[bundleDir] ?? HsPromise.resolve<void>();
    const pending = previous.then(operation);
    this.operationQueuesByDir[bundleDir] = pending.then<void>(() => undefined, () => undefined);
    return pending;
  }

  private dispatchClear(args: AssetBundleClearArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    const bundleDir = getAssetBundleDir(args.bundleId, args.baseDir);
    this.invalidateTrackedDirFonts(bundleDir, true);
    delete this.manifestsByBundleId[args.bundleId];
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch('AssetBundle.Clear', args);
    return (asyncCommand.promise as HsPromise<AssetBundleManifest>).then((manifest) => {
      this.invalidateTrackedDirFonts(bundleDir, true);
      delete this.manifestsByBundleId[manifest.bundleId];
      return manifest;
    });
  }

  getCachedManifest(bundleId: string): AssetBundleManifest | undefined {
    return this.manifestsByBundleId[bundleId];
  }

  resolve(bundleId: string, key: string): string | undefined {
    const manifest = this.manifestsByBundleId[bundleId];
    if (!manifest) {
      return undefined;
    }
    const asset = manifest.assets[key];
    if (!asset || asset.state !== 'ready') {
      return undefined;
    }
    return asset.path;
  }
}
