/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommandState, IAsyncEvent } from './AsyncApi';
import { IAsyncManager } from './AbstractAsyncHandler';
import { FileCommands } from './FileCommands';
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
  const commands = new FileCommands(asyncManager, {});
  return { commands, events };
}

describe('FileCommands', () => {
  it('uses a lazily registered platform file manager', () => {
    const { commands, events } = createCommandHarness();
    const result = { path: 'cachefs:/a', success: true };
    new IoCContainer([{ key: 'fileTaskManager', func: () => ({ extractZip: () => HsPromise.resolve(result) }) }]);

    commands.extractZip({ id: 'native', scope: 'File', handler: 'ExtractZip', args: { fromPath: 'pkg:/a.zip', toPath: 'cachefs:/a' } });

    expect(events).toEqual([{ id: 'native', data: result, state: AsyncCommandState.Completed }]);
  });
  it('completes extraction only after native work settles', () => {
    const { commands, events } = createCommandHarness();
    let finish!: (result: { path: string; success: boolean }) => void;
    (commands as any).managerInstance = {
      extractZip: () => new HsPromise(resolve => { finish = resolve; }),
    };
    commands.extractZip({ id: 'zip', scope: 'File', handler: 'ExtractZip', args: { fromPath: 'tmp:/a.zip', toPath: 'cachefs:/a' } });
    expect(events).toEqual([]);
    const result = { path: 'cachefs:/a', success: true };
    finish(result);
    expect(events).toEqual([{ id: 'zip', data: result, state: AsyncCommandState.Completed }]);
  });
  it('completes statMany commands', () => {
    const { commands, events } = createCommandHarness();
    const result = { files: [{ path: 'tmp:/a.json', exists: true, success: true }] };
    (commands as any).managerInstance = {
      statMany: () => result,
    };

    commands.statMany({ id: 'cmd-1', scope: 'File', handler: 'StatMany', args: { paths: ['tmp:/a.json'] } });

    expect(events).toEqual([{ id: 'cmd-1', data: result, state: AsyncCommandState.Completed }]);
  });

  it('completes delete file commands', () => {
    const { commands, events } = createCommandHarness();
    const result = { path: 'tmp:/a.json', success: true };
    (commands as any).managerInstance = {
      deleteFile: () => result,
    };

    commands.deleteFile({ id: 'cmd-1', scope: 'File', handler: 'DeleteFile', args: { path: 'tmp:/a.json' } });

    expect(events).toEqual([{ id: 'cmd-1', data: result, state: AsyncCommandState.Completed }]);
  });

  it('completes read and rename commands', () => {
    const { commands, events } = createCommandHarness();
    const readResult = { path: 'tmp:/a.json', text: '{}', truncated: false, size: 2, encoding: 'text', success: true };
    const bytesResult = { path: 'tmp:/image.jpg', base64: '/9j/', truncated: false, size: 3, encoding: 'base64', success: true };
    const renameResult = { path: 'tmp:/a.json', success: true };
    (commands as any).managerInstance = {
      readFile: () => readResult,
      getFileContentBytes: () => bytesResult,
      rename: () => renameResult,
    };

    commands.readFile({ id: 'cmd-1', scope: 'File', handler: 'ReadFile', args: { path: 'tmp:/a.json' } });
    commands.getFileContentBytes({ id: 'cmd-2', scope: 'File', handler: 'GetFileContentBytes', args: { path: 'tmp:/image.jpg' } });
    commands.rename({ id: 'cmd-3', scope: 'File', handler: 'Rename', args: { fromPath: 'tmp:/a.json', toPath: 'tmp:/b.json' } });

    expect(events).toEqual([
      { id: 'cmd-1', data: readResult, state: AsyncCommandState.Completed },
      { id: 'cmd-2', data: bytesResult, state: AsyncCommandState.Completed },
      { id: 'cmd-3', data: renameResult, state: AsyncCommandState.Completed },
    ]);
  });
});
