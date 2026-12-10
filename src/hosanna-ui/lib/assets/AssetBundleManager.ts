import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import { getAssetBundleDir } from '@hs-src/hosanna-bridge-core/assets/AssetBundlePathUtils';
import {
  AssetBundleClearArgs,
  AssetBundleEnsureArgs,
  AssetBundleManifest,
} from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';

export class AssetBundleManager {
  private operationQueuesByDir: Record<string, HsPromise<void>> = {};
  private manifestsByBundleId: Record<string, AssetBundleManifest> = {};

  ensureBundle(args: AssetBundleEnsureArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    return this.queueOperation(args, () => this.dispatchEnsure(args, taskId));
  }

  private dispatchEnsure(args: AssetBundleEnsureArgs, taskId?: string): HsPromise<AssetBundleManifest> {
    if (args.compLib) delete this.manifestsByBundleId[args.bundleId];
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch('AssetBundle.Ensure', args);
    return (asyncCommand.promise as HsPromise<AssetBundleManifest>).then((manifest) => {
      this.manifestsByBundleId[manifest.bundleId] = manifest;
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
    delete this.manifestsByBundleId[args.bundleId];
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch('AssetBundle.Clear', args);
    return (asyncCommand.promise as HsPromise<AssetBundleManifest>).then((manifest) => {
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
