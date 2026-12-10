import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketMessageEnum } from '../types';
import { useFileSystemStore, requestDeleteFileSystemEntry, requestRenameFileSystemEntry } from './file-system-store';
import { sendMessageToServer } from '../utils/socketUtils';
import type { FileSystemNode } from '../types/store';

vi.mock('../utils/socketUtils', () => ({
  sendMessageToServer: vi.fn(),
}));

const tmpFile: FileSystemNode = {
  id: 'tmp:/a.json',
  path: 'tmp:/a.json',
  name: 'a.json',
  kind: 'file',
  mutable: true,
  stat: { size: 2 },
};

const root: FileSystemNode = {
  id: 'device:/',
  path: 'device:/',
  name: 'Device',
  kind: 'device',
  mutable: false,
  children: [
    {
      id: 'tmp:/',
      path: 'tmp:/',
      name: 'tmp:/',
      kind: 'volume',
      mutable: true,
      children: [tmpFile],
    },
    {
      id: 'pkg:/',
      path: 'pkg:/',
      name: 'pkg:/',
      kind: 'volume',
      mutable: false,
      children: [],
    },
  ],
};

describe('file-system-store', () => {
  beforeEach(() => {
    vi.mocked(sendMessageToServer).mockClear();
    useFileSystemStore.getState().clear();
  });

  it('stores tree responses and selection', () => {
    useFileSystemStore.getState().setTreeResponse({ root });
    useFileSystemStore.getState().selectNode(tmpFile);

    expect(useFileSystemStore.getState().tree?.children?.[0].path).toBe('tmp:/');
    expect(useFileSystemStore.getState().selectedPath).toBe('tmp:/a.json');
  });

  it('stores preview success and preview errors', () => {
    useFileSystemStore.getState().setPreviewResponse({
      path: 'tmp:/a.json',
      text: '{}',
      truncated: false,
      size: 2,
      encoding: 'text',
    });
    expect(useFileSystemStore.getState().preview?.text).toBe('{}');

    useFileSystemStore.getState().setPreviewResponse({
      path: 'tmp:/missing.txt',
      truncated: false,
      size: 0,
      encoding: 'text',
      error: 'missing',
    });
    expect(useFileSystemStore.getState().error).toBe('missing');
  });

  it('sends rename and delete requests', () => {
    requestRenameFileSystemEntry('tmp:/a.json', 'tmp:/b.json');
    expect(sendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.RenameFileSystemEntry, {
      fromPath: 'tmp:/a.json',
      toPath: 'tmp:/b.json',
    });

    requestDeleteFileSystemEntry('tmp:/b.json', false);
    expect(sendMessageToServer).toHaveBeenCalledWith(WebSocketMessageEnum.DeleteFileSystemEntry, {
      path: 'tmp:/b.json',
      recursive: false,
    });
  });

  it('removes deleted selected nodes and records failed mutations', () => {
    useFileSystemStore.getState().setTreeResponse({ root });
    useFileSystemStore.getState().selectNode(tmpFile);
    requestDeleteFileSystemEntry('tmp:/a.json');

    useFileSystemStore.getState().setMutationResponse({ path: 'tmp:/a.json', success: true });

    expect(useFileSystemStore.getState().selectedPath).toBeNull();
    expect(useFileSystemStore.getState().tree?.children?.[0].children).toEqual([]);

    useFileSystemStore.getState().setMutationResponse({ path: 'tmp:/missing.json', success: false, error: 'nope' });
    expect(useFileSystemStore.getState().error).toBe('nope');
  });
});
