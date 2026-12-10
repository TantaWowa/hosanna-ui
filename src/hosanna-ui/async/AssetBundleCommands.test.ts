/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommandState, IAsyncEvent } from './AsyncApi';
import { AssetBundleCommands } from './AssetBundleCommands';
import { IAsyncManager } from './AbstractAsyncHandler';
import { AssetBundleManifest } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';

function createCommandHarness() {
  new IoCContainer([
    { key: 'hsFetch', value: {} },
    { key: 'developerUtils', value: { getFlag: () => undefined } },
  ]);
  const events: IAsyncEvent<unknown>[] = [];
  const asyncManager = {
    taskId: 'default-0',
    taskNode: { id: 'default-0' },
    completeCommandWithEvent(event: IAsyncEvent<unknown>) {
      events.push(event);
    },
    cancelCommand() {
      return undefined;
    },
  } as unknown as IAsyncManager;
  const commands = new AssetBundleCommands(asyncManager, {});
  return { commands, events };
}

function manifest(): AssetBundleManifest {
  return {
    bundleId: 'locale-en',
    baseDir: 'tmp:/hosanna-assets',
    assets: {},
    readyKeys: [],
    downloadedKeys: [],
    failedKeys: [],
  };
}

describe('AssetBundleCommands', () => {
  it('uses a lazily registered platform bundle manager', () => {
    const { commands, events } = createCommandHarness();
    const result = manifest();
    new IoCContainer([{ key: 'assetBundleTaskManager', func: () => ({ ensureBundle: () => HsPromise.resolve(result) }) }]);

    commands.ensure({ id: 'native', scope: 'AssetBundle', handler: 'Ensure', args: { bundleId: 'locale-en', assets: [] } });

    expect(events).toEqual([{ id: 'native', data: result, state: AsyncCommandState.Completed }]);
  });
  it('completes ensure commands with a manifest', () => {
    const { commands, events } = createCommandHarness();
    const result = manifest();
    (commands as any).managerInstance = {
      ensureBundle: () => HsPromise.resolve(result),
    };

    commands.ensure({ id: 'cmd-1', scope: 'AssetBundle', handler: 'Ensure', args: { bundleId: 'locale-en', assets: [] } });

    expect(events).toEqual([{ id: 'cmd-1', data: result, state: AsyncCommandState.Completed }]);
  });

  it('fails ensure commands with the rejection payload', () => {
    const { commands, events } = createCommandHarness();
    const reason = { message: 'failed', manifest: manifest() };
    (commands as any).managerInstance = {
      ensureBundle: () => HsPromise.reject(reason),
    };

    commands.ensure({ id: 'cmd-1', scope: 'AssetBundle', handler: 'Ensure', args: { bundleId: 'locale-en', assets: [] } });

    expect(events).toEqual([{ id: 'cmd-1', data: reason, state: AsyncCommandState.Failed }]);
  });

  it('completes clear commands with an empty manifest', () => {
    const { commands, events } = createCommandHarness();
    const result = manifest();
    (commands as any).managerInstance = {
      clearBundle: () => result,
    };

    commands.clear({ id: 'cmd-1', scope: 'AssetBundle', handler: 'Clear', args: { bundleId: 'locale-en' } });

    expect(events).toEqual([{ id: 'cmd-1', data: result, state: AsyncCommandState.Completed }]);
  });
});
