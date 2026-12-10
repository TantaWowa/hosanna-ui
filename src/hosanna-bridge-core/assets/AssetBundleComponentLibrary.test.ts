import { afterEach, describe, expect, it, vi } from 'vitest';
import * as promises from '@hs-src/hosanna-bridge-core/Promises';
import { extractAssetBundleComponentLibrary } from './AssetBundleComponentLibrary';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('asset library node ownership', () => {
  it('detaches both temporary nodes after extraction completes', () => {
    const parent = { removeChild: vi.fn() };
    const task = { result: { success: true }, observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    const library = { id: '', uri: '', loadStatus: 'ready', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    vi.stubGlobal('CreateObject', (_name: string, type: string) => type === 'ComponentLibrary' ? library : type === 'Theme:ExtractAssets' ? task : {});
    vi.spyOn(promises, 'createPortPromise').mockReturnValue(promises.HsPromise.resolve({}));
    const ready = vi.fn();
    extractAssetBundleComponentLibrary({ uri: 'pkg:/theme.zip', libraryName: 'Theme' }, { version: '1', files: [] }).then(ready);
    expect(ready).toHaveBeenCalledWith({ success: true, verifiedFiles: [], workerCount: 1 });
    expect(parent.removeChild.mock.calls).toEqual([[task], [library]]);
    expect(library.uri).toBe('');
    expect(library.unobserveField).toHaveBeenCalledWith('loadStatus');
    expect(task.unobserveField).toHaveBeenCalledWith('result');
  });

  it('balances files across five concurrently started extraction Tasks', () => {
    const parent = { removeChild: vi.fn() };
    const tasks: Array<Record<string, unknown>> = [];
    const workerResolvers: Array<(value?: unknown) => void> = [];
    const library = { id: '', uri: '', loadStatus: 'ready', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    vi.stubGlobal('CreateObject', (_name: string, type: string) => {
      if (type === 'ComponentLibrary') return library;
      if (type === 'roMessagePort') return {};
      if (type === 'Theme:ExtractAssets') {
        let control = 'stop';
        const transitions: string[] = [];
        const task = {
          result: { success: true }, transitions, observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent,
          get control() { return control; },
          set control(value: string) { control = value; transitions.push(value); },
        };
        tasks.push(task);
        return task;
      }
      return {};
    });
    vi.spyOn(promises, 'createPortPromise')
      .mockImplementationOnce(() => promises.HsPromise.resolve({}))
      .mockImplementation(() => new promises.HsPromise(resolve => workerResolvers.push(resolve)));
    const files = Array.from({ length: 12 }, (_, index) => ({
      source: `asset-${index}.png`, destination: `cachefs:/asset-${index}.png`, size: index === 0 ? 1000 : 10, crc32: index,
    }));
    const ready = vi.fn();
    const progress = vi.fn();

    extractAssetBundleComponentLibrary(
      { uri: 'pkg:/theme.zip', libraryName: 'Theme' },
      { version: '1', files },
      undefined,
      progress
    ).then(ready);

    expect(tasks).toHaveLength(5);
    expect(tasks.map(task => (task.request as { files: typeof files }).files.length).sort()).toEqual([1, 2, 3, 3, 3]);
    expect((tasks[0].request as { files: typeof files }).files.map(file => file.destination)).toEqual(['cachefs:/asset-0.png']);
    expect(tasks.map(task => (task.request as { files: typeof files }).files.reduce((total, file) => total + file.size, 0))).toEqual([1000, 30, 30, 30, 20]);
    expect(tasks.every(task => (task.transitions as string[]).includes('RUN'))).toBe(true);
    expect(progress).toHaveBeenCalledWith(5);
    expect(ready).not.toHaveBeenCalled();
    for (let index = 0; index < workerResolvers.length - 1; index++) workerResolvers[index]({});
    expect(ready).not.toHaveBeenCalled();
    workerResolvers[workerResolvers.length - 1]({});
    expect(tasks.every(task => task.control === 'STOP')).toBe(true);
    const assigned = tasks.flatMap(task => (task.request as { files: typeof files }).files.map(file => file.destination));
    expect(assigned.sort()).toEqual(files.map(file => file.destination).sort());
    const result = ready.mock.calls[0][0];
    expect(result.success).toBe(true);
    expect(result.workerCount).toBe(5);
    expect(result.verifiedFiles.slice().sort()).toEqual(files.map(file => file.destination).sort());
    expect(progress.mock.calls.map(([active]) => active)).toEqual([5, 4, 3, 2, 1, 0]);
    expect(parent.removeChild).toHaveBeenCalledTimes(6);
  });

  it('caps extraction at eight Tasks with complete disjoint coverage', () => {
    const parent = { removeChild: vi.fn() };
    const tasks: Array<Record<string, unknown>> = [];
    const library = { id: '', uri: '', loadStatus: 'ready', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    vi.stubGlobal('CreateObject', (_name: string, type: string) => {
      if (type === 'ComponentLibrary') return library;
      if (type === 'roMessagePort') return {};
      if (type === 'Theme:ExtractAssets') {
        const task = { result: { success: true }, control: 'stop', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
        tasks.push(task);
        return task;
      }
      return {};
    });
    vi.spyOn(promises, 'createPortPromise').mockReturnValue(promises.HsPromise.resolve({}));
    const files = Array.from({ length: 10 }, (_, index) => ({
      source: `asset-${index}.png`, destination: `cachefs:/asset-${index}.png`, size: 10 - index, crc32: index,
    }));

    extractAssetBundleComponentLibrary(
      { uri: 'pkg:/theme.zip', libraryName: 'Theme' },
      { version: '1', files },
      99
    );

    expect(tasks).toHaveLength(8);
    expect(tasks.map(task => (task.request as { files: unknown[] }).files.length).sort()).toEqual([1, 1, 1, 1, 1, 1, 2, 2]);
    const assigned = tasks.flatMap(task => (task.request as { files: typeof files }).files.map(file => file.destination));
    expect(new Set(assigned).size).toBe(files.length);
    expect(assigned.sort()).toEqual(files.map(file => file.destination).sort());
  });

  it('uses the default worker count for a non-finite override', () => {
    const parent = { removeChild: vi.fn() };
    const tasks: Array<Record<string, unknown>> = [];
    const library = { id: '', uri: '', loadStatus: 'ready', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    vi.stubGlobal('CreateObject', (_name: string, type: string) => {
      if (type === 'ComponentLibrary') return library;
      if (type === 'roMessagePort') return {};
      if (type === 'Theme:ExtractAssets') {
        const task = { result: { success: true }, control: 'stop', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
        tasks.push(task);
        return task;
      }
      return {};
    });
    vi.spyOn(promises, 'createPortPromise').mockReturnValue(promises.HsPromise.resolve({}));
    const files = Array.from({ length: 6 }, (_, index) => ({
      source: `asset-${index}.png`, destination: `cachefs:/asset-${index}.png`, size: 1, crc32: index,
    }));

    extractAssetBundleComponentLibrary(
      { uri: 'pkg:/theme.zip', libraryName: 'Theme' },
      { version: '1', files },
      Number.NaN
    );

    expect(tasks).toHaveLength(5);
  });

  it('waits for every worker to settle when one worker wait rejects', () => {
    const parent = { removeChild: vi.fn() };
    const tasks: Array<Record<string, unknown>> = [];
    const workerResolvers: Array<(value?: unknown) => void> = [];
    const workerRejecters: Array<(reason?: unknown) => void> = [];
    const library = { id: '', uri: '', loadStatus: 'ready', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    vi.stubGlobal('CreateObject', (_name: string, type: string) => {
      if (type === 'ComponentLibrary') return library;
      if (type === 'roMessagePort') return {};
      if (type === 'Theme:ExtractAssets') {
        const task = { result: { success: true }, control: 'stop', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
        tasks.push(task);
        return task;
      }
      return {};
    });
    vi.spyOn(promises, 'createPortPromise')
      .mockImplementationOnce(() => promises.HsPromise.resolve({}))
      .mockImplementation(() => new promises.HsPromise((resolve, reject) => {
        workerResolvers.push(resolve);
        workerRejecters.push(reject);
      }));
    const files = Array.from({ length: 3 }, (_, index) => ({
      source: `asset-${index}.png`, destination: `cachefs:/asset-${index}.png`, size: 1, crc32: index,
    }));
    const complete = vi.fn();

    extractAssetBundleComponentLibrary(
      { uri: 'pkg:/theme.zip', libraryName: 'Theme' },
      { version: '1', files },
      3
    ).then(complete);

    workerRejecters[0]('worker timeout');
    expect(complete).not.toHaveBeenCalled();
    expect(parent.removeChild).not.toHaveBeenCalled();
    workerResolvers[1]({});
    expect(complete).not.toHaveBeenCalled();
    workerResolvers[2]({});
    const verifiedFiles = tasks.slice(1).flatMap(task =>
      (task.request as { files: typeof files }).files.map(file => file.destination)
    );
    expect(complete).toHaveBeenCalledWith({
      success: false,
      error: 'worker timeout',
      verifiedFiles,
      workerCount: 3,
    });
    expect(parent.removeChild).toHaveBeenCalledTimes(4);
  });

  it('honors a lower concurrency override and returns a worker failure', () => {
    const parent = { removeChild: vi.fn() };
    const tasks: Array<Record<string, unknown>> = [];
    const library = { id: '', uri: '', loadStatus: 'ready', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent };
    vi.stubGlobal('CreateObject', (_name: string, type: string) => {
      if (type === 'ComponentLibrary') return library;
      if (type === 'roMessagePort') return {};
      if (type === 'Theme:ExtractAssets') {
        const task = {
          result: tasks.length === 1 ? { success: false, error: 'CRC mismatch' } : { success: true },
          control: 'stop', observeField: vi.fn(), unobserveField: vi.fn(), getParent: () => parent,
        };
        tasks.push(task);
        return task;
      }
      return {};
    });
    vi.spyOn(promises, 'createPortPromise').mockReturnValue(promises.HsPromise.resolve({}));
    const files = Array.from({ length: 8 }, (_, index) => ({
      source: `asset-${index}.png`, destination: `cachefs:/asset-${index}.png`, size: 1, crc32: index,
    }));
    const complete = vi.fn();

    extractAssetBundleComponentLibrary(
      { uri: 'pkg:/theme.zip', libraryName: 'Theme' },
      { version: '1', files },
      3
    ).then(complete);

    expect(tasks).toHaveLength(3);
    expect(tasks.map(task => (task.request as { files: unknown[] }).files.length)).toEqual([3, 3, 2]);
    const verifiedFiles = tasks.filter(task => (task.result as { success: boolean }).success).flatMap(task =>
      (task.request as { files: typeof files }).files.map(file => file.destination)
    );
    expect(complete).toHaveBeenCalledWith({
      success: false,
      error: 'CRC mismatch',
      verifiedFiles,
      workerCount: 3,
    });
    expect(parent.removeChild).toHaveBeenCalledTimes(4);
  });
});
