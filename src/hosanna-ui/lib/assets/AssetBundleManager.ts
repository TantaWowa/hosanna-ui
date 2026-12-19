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

function isFontAssetPath(path: string): boolean {
  return /\.(?:ttf|otf)$/i.test(path);
}

export class AssetBundleManager {
  private operationQueuesByDir: Record<string, HsPromise<void>> = {};
  private manifestsByBundleId: Record<string, AssetBundleManifest> = {};

  ensureBundle(args: AssetBundleEnsureArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    return this.queueOperation(args, () => this.dispatchEnsure(args, taskId));
  }

  private resolveFontManager(): IFontManager | undefined {
    return AppUtils.resolveOptional<IFontManager>('fontManager');
  }

  private markPendingFontsUnavailable(args: AssetBundleEnsureArgs): void {
    const fontManager = this.resolveFontManager();
    if (!fontManager?.setLocalFontAvailable) return;
    const existing = this.manifestsByBundleId[args.bundleId];
    const versionChanged = Boolean(args.version && existing && existing.version !== args.version);
    if (versionChanged && existing) {
      const existingKeys = Object.keys(existing.assets);
      for (let index = 0; index < existingKeys.length; index++) {
        const prev = existing.assets[existingKeys[index]];
        if (prev?.path && isFontAssetPath(prev.path)) {
          fontManager.setLocalFontAvailable(prev.path, false);
        }
      }
    }
    const canKeepReady = !args.forceDownload && !versionChanged;
    for (let index = 0; index < args.assets.length; index++) {
      const asset = args.assets[index];
      const destPath = getAssetBundlePath(args.bundleId, asset.key, asset.url, asset.fileName, args.baseDir);
      if (!isFontAssetPath(destPath)) continue;
      const cached = existing?.assets[asset.key];
      if (canKeepReady && cached?.state === 'ready' && cached.path === destPath) continue;
      fontManager.setLocalFontAvailable(destPath, false);
    }
  }

  private syncManifestFontAvailability(manifest: AssetBundleManifest): void {
    const fontManager = this.resolveFontManager();
    if (!fontManager?.setLocalFontAvailable) return;
    const keys = Object.keys(manifest.assets);
    for (let index = 0; index < keys.length; index++) {
      const asset = manifest.assets[keys[index]];
      if (asset?.path && isFontAssetPath(asset.path)) {
        fontManager.setLocalFontAvailable(asset.path, asset.state === 'ready');
      }
    }
  }

  private clearBundleFonts(bundleId: string): void {
    const fontManager = this.resolveFontManager();
    if (!fontManager?.setLocalFontAvailable) return;
    const previous = this.manifestsByBundleId[bundleId];
    if (!previous) return;
    const keys = Object.keys(previous.assets);
    for (let index = 0; index < keys.length; index++) {
      const asset = previous.assets[keys[index]];
      if (asset?.path && isFontAssetPath(asset.path)) {
        fontManager.setLocalFontAvailable(asset.path, false);
      }
    }
  }

  private dispatchEnsure(args: AssetBundleEnsureArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    if (args.compLib) delete this.manifestsByBundleId[args.bundleId];
    this.markPendingFontsUnavailable(args);
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch('AssetBundle.Ensure', args);
    return (asyncCommand.promise as HsPromise<AssetBundleManifest>).then((manifest) => {
      this.manifestsByBundleId[manifest.bundleId] = manifest;
      this.syncManifestFontAvailability(manifest);
      return manifest;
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
    this.clearBundleFonts(args.bundleId);
    delete this.manifestsByBundleId[args.bundleId];
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch('AssetBundle.Clear', args);
    return (asyncCommand.promise as HsPromise<AssetBundleManifest>).then((manifest) => {
      this.clearBundleFonts(manifest.bundleId);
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
