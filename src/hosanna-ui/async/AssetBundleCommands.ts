import { AbstractAsyncHandler, command, commandCategory } from './AbstractAsyncHandler';
import { AsyncCommandState, IAsyncCommand } from './AsyncApi';
import { AssetBundleClearArgs, AssetBundleEnsureArgs } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { AssetBundleTaskManager } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTaskManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

@commandCategory('AssetBundle')
export class AssetBundleCommands extends AbstractAsyncHandler {
  private managerInstance?: AssetBundleTaskManager;

  @command('Ensure')
  ensure(command: IAsyncCommand<AssetBundleEnsureArgs>) {
    this.assetBundleTaskManager()
      .ensureBundle(command.args ?? { bundleId: '', assets: [] })
      .then((manifest) => {
        this.complete({
          id: command.id,
          data: manifest,
          state: AsyncCommandState.Completed,
        });
      })
      .catch((reason) => {
        this.complete({
          id: command.id,
          data: reason,
          state: AsyncCommandState.Failed,
        });
      });
  }

  @command('Clear')
  clear(command: IAsyncCommand<AssetBundleClearArgs>) {
    const args = command.args ?? { bundleId: '' };
    this.complete({
      id: command.id,
      data: this.assetBundleTaskManager().clearBundle(args.bundleId, args.baseDir),
      state: AsyncCommandState.Completed,
    });
  }

  private assetBundleTaskManager(): AssetBundleTaskManager {
    if (!this.managerInstance) {
      this.managerInstance =
        AppUtils.resolveOptional<AssetBundleTaskManager>('assetBundleTaskManager') ??
        new AssetBundleTaskManager();
    }
    return this.managerInstance;
  }
}
