/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

const mockState = vi.hoisted(() => ({
  promise: undefined as HsPromise<any> | undefined,
  dispatch: vi.fn(),
}));

vi.mock('@hs-src/hosanna-ui/async/AsyncApi', () => ({
  AsyncCommand: class {
    promise?: HsPromise<unknown>;
    taskId = 'default';

    dispatch(command: string, args?: unknown) {
      this.promise = mockState.promise;
      mockState.dispatch(command, args, this.taskId);
    }
  },
}));

import { FileManager } from './FileManager';

describe('FileManager', () => {
  beforeEach(() => {
    mockState.promise = HsPromise.resolve({ success: true });
    mockState.dispatch.mockClear();
  });

  it('dispatches statMany with task ids', () => {
    const manager = new FileManager();

    manager.statMany({ paths: ['tmp:/a.json'] }, 'files');

    expect(mockState.dispatch).toHaveBeenCalledWith('File.StatMany', { paths: ['tmp:/a.json'] }, 'files');
  });

  it('dispatches delete file', () => {
    const manager = new FileManager();

    manager.deleteFile({ path: 'tmp:/a.json' });

    expect(mockState.dispatch).toHaveBeenCalledWith('File.DeleteFile', { path: 'tmp:/a.json' }, 'default');
  });

  it('dispatches native ZIP extraction through the file command API', () => {
    const result = new FileManager().extractZip({ fromPath: 'pkg:/assets/theme.zip', toPath: 'cachefs:/theme-v1' }, 'files');
    expect(result).toBe(mockState.promise);
    expect(mockState.dispatch).toHaveBeenCalledWith('File.ExtractZip', {
      fromPath: 'pkg:/assets/theme.zip', toPath: 'cachefs:/theme-v1',
    }, 'files');
  });

  it('dispatches read and rename commands', () => {
    const manager = new FileManager();

    manager.readFile({ path: 'tmp:/a.json', maxBytes: 4 });
    manager.getFileContentBytes({ path: 'tmp:/image.jpg', maxBytes: 4 });
    manager.rename({ fromPath: 'tmp:/a.json', toPath: 'tmp:/b.json' });

    expect(mockState.dispatch).toHaveBeenCalledWith('File.ReadFile', { path: 'tmp:/a.json', maxBytes: 4 }, 'default');
    expect(mockState.dispatch).toHaveBeenCalledWith('File.GetFileContentBytes', { path: 'tmp:/image.jpg', maxBytes: 4 }, 'default');
    expect(mockState.dispatch).toHaveBeenCalledWith('File.Rename', { fromPath: 'tmp:/a.json', toPath: 'tmp:/b.json' }, 'default');
  });
});
