/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';

const asyncState = vi.hoisted(() => ({
  downloadPromise: undefined as HsPromise<any> | undefined,
  dispatches: [] as Array<{ command: string; args: any; taskId: string }>,
  http: {
    DownloadFile: 'Http.DownloadFile' as string | undefined,
  },
}));

vi.mock('@hs-generated-async/AsyncManagerCommands', () => ({
  Http: asyncState.http,
}));

vi.mock('@hs-src/hosanna-ui/async/AsyncApi', () => ({
  AsyncCommand: class {
    promise?: HsPromise<unknown>;
    taskId = 'default';

    dispatch(command: string, args?: unknown) {
      this.promise = asyncState.downloadPromise;
      asyncState.dispatches.push({ command, args, taskId: this.taskId });
    }
  },
}));

import { ImageCacher } from './ImageCacher';
import { FileManager } from '../files/FileManager';
import { getImageCachePath } from './ImageCachePathUtils';

interface Item {
  id?: string;
  images: {
    poster: string;
  };
}

const items: Item[] = [
  { id: 'one', images: { poster: 'https://example.com/one.jpg' } },
  { id: 'two', images: { poster: 'https://example.com/two.png' } },
  { id: 'three', images: { poster: 'https://example.com/three.webp' } },
];

describe('ImageCacher', () => {
  let fileManager: {
    statMany: ReturnType<typeof vi.fn>;
    clearDirectory: ReturnType<typeof vi.fn>;
  };
  let imageCacher: ImageCacher;

  beforeEach(() => {
    asyncState.downloadPromise = HsPromise.resolve({ success: true, path: '', url: '' });
    asyncState.dispatches = [];
    asyncState.http.DownloadFile = 'Http.DownloadFile';
    fileManager = {
      statMany: vi.fn().mockReturnValue(HsPromise.resolve({ files: [] })),
      clearDirectory: vi.fn().mockReturnValue(HsPromise.resolve({ success: true })),
    };
    new IoCContainer([{ key: 'fileManager', value: fileManager }]);
    imageCacher = new ImageCacher();
    (imageCacher as any).fileManager = fileManager as unknown as FileManager;
  });

  it('requests current, previous, and next images for the active index', () => {
    const session = imageCacher.configure({ scope: 'scope', items, idPath: 'id', urlPath: 'images.poster' });

    session.setIndex(1);

    expect(fileManager.statMany).toHaveBeenCalledWith({
      paths: [
        getImageCachePath('scope', 'one', 'https://example.com/one.jpg'),
        getImageCachePath('scope', 'two', 'https://example.com/two.png'),
        getImageCachePath('scope', 'three', 'https://example.com/three.webp'),
      ],
    }, undefined);
    expect(asyncState.dispatches).toHaveLength(3);
    expect(asyncState.dispatches[1]).toMatchObject({
      command: 'Http.DownloadFile',
      args: {
        url: 'https://example.com/two.png',
        path: getImageCachePath('scope', 'two', 'https://example.com/two.png'),
      },
    });
  });

  it('marks existing files ready without dispatching downloads', () => {
    fileManager.statMany.mockReturnValue(HsPromise.resolve({
      files: [
        { path: getImageCachePath('scope', 'one', 'https://example.com/one.jpg'), exists: true, success: true },
        { path: getImageCachePath('scope', 'two', 'https://example.com/two.png'), exists: true, success: true },
        { path: getImageCachePath('scope', 'three', 'https://example.com/three.webp'), exists: true, success: true },
      ],
    }));
    const session = imageCacher.configure({ scope: 'scope', items, idPath: 'id', urlPath: 'images.poster' });

    session.setIndex(0);

    expect(asyncState.dispatches).toHaveLength(0);
    expect(session.isReady('one')).toBe(true);
    expect(session.getReadyUri('two')).toBe(getImageCachePath('scope', 'two', 'https://example.com/two.png'));
  });

  it('downloads again when the same item id points at a different source url', () => {
    const originalUrl = 'https://example.com/one.jpg';
    const changedUrl = 'https://cdn.example.com/one.jpg';
    const originalPath = getImageCachePath('scope', 'one', originalUrl);
    const changedPath = getImageCachePath('scope', 'one', changedUrl);
    fileManager.statMany.mockImplementation(({ paths }: { paths: string[] }) => HsPromise.resolve({
      files: paths.map((path) => ({ path, exists: path === originalPath, success: true })),
    }));
    const session = imageCacher.configure({
      scope: 'scope',
      items: [{ id: 'one', images: { poster: originalUrl } }],
      idPath: 'id',
      urlPath: 'images.poster',
    });

    session.setItems([{ id: 'one', images: { poster: changedUrl } }]);
    session.setIndex(0);

    expect(asyncState.dispatches).toHaveLength(1);
    expect(asyncState.dispatches[0]).toMatchObject({
      args: {
        url: changedUrl,
        path: changedPath,
      },
    });
  });

  it('coalesces duplicate pending downloads by cache path', () => {
    asyncState.downloadPromise = new HsPromise();
    const session = imageCacher.configure({ scope: 'scope', items, idPath: 'id', urlPath: 'images.poster' });

    session.setIndex(0);
    session.setIndex(0);

    expect(asyncState.dispatches).toHaveLength(3);
    expect(session.isPending('one')).toBe(true);
    expect(session.isPending('two')).toBe(true);
  });

  it('does not attach refreshed item urls to stale in-flight downloads with the same id', () => {
    asyncState.downloadPromise = new HsPromise();
    const session = imageCacher.configure({ scope: 'scope', items: [items[0]], idPath: 'id', urlPath: 'images.poster' });

    session.setIndex(0);
    session.setItems([{ id: 'one', images: { poster: 'https://example.com/one-v2.jpg' } }]);
    session.setIndex(0);

    expect(asyncState.dispatches).toHaveLength(2);
    expect(asyncState.dispatches[1].args).toEqual({
      url: 'https://example.com/one-v2.jpg',
      path: getImageCachePath('scope', 'one', 'https://example.com/one-v2.jpg'),
    });
  });

  it('supports id-less immutable items without mutating caller data', () => {
    const idlessItem = Object.freeze({ images: { poster: 'https://example.com/no-id.jpg' } });
    const expectedPath = getImageCachePath('scope', 'item-0', 'https://example.com/no-id.jpg');
    fileManager.statMany.mockReturnValue(HsPromise.resolve({
      files: [{ path: expectedPath, exists: true, success: true }],
    }));
    const session = imageCacher.configure({ scope: 'scope', items: [idlessItem], idPath: 'id', urlPath: 'images.poster' });

    session.setIndex(0);

    expect(session.getEntryAt(0)?.storagePath).toBe(expectedPath);
    expect(session.getEntryAt(0)?.uri).toBe(expectedPath);
    expect(session.getEntryAt(0)?.state).toBe('ready');
  });

  it('supports asymmetric preload windows', () => {
    const session = imageCacher.configure({
      scope: 'scope',
      items,
      idPath: 'id',
      urlPath: 'images.poster',
      preloadBehind: 1,
      preloadAhead: 2,
    });

    session.setIndex(0);

    expect(fileManager.statMany).toHaveBeenCalledWith({
      paths: [
        getImageCachePath('scope', 'three', 'https://example.com/three.webp'),
        getImageCachePath('scope', 'one', 'https://example.com/one.jpg'),
        getImageCachePath('scope', 'two', 'https://example.com/two.png'),
      ],
    }, undefined);
  });

  it('wraps preload windows around list boundaries by default', () => {
    const session = imageCacher.configure({
      scope: 'scope',
      items,
      idPath: 'id',
      urlPath: 'images.poster',
      preloadRadius: 1,
    });

    session.setIndex(0);

    expect(fileManager.statMany).toHaveBeenCalledWith({
      paths: [
        getImageCachePath('scope', 'three', 'https://example.com/three.webp'),
        getImageCachePath('scope', 'one', 'https://example.com/one.jpg'),
        getImageCachePath('scope', 'two', 'https://example.com/two.png'),
      ],
    }, undefined);
  });

  it('can disable preload window wrapping', () => {
    const session = imageCacher.configure({
      scope: 'scope',
      items,
      idPath: 'id',
      urlPath: 'images.poster',
      preloadRadius: 1,
      wrapAroundPreload: false,
    });

    session.setIndex(0);

    expect(fileManager.statMany).toHaveBeenCalledWith({
      paths: [
        getImageCachePath('scope', 'one', 'https://example.com/one.jpg'),
        getImageCachePath('scope', 'two', 'https://example.com/two.png'),
      ],
    }, undefined);
  });

  it('flushes only the configured scope directory', () => {
    const session = imageCacher.configure({ scope: 'scope', items, idPath: 'id', urlPath: 'images.poster' });

    session.flush();

    expect(fileManager.clearDirectory).toHaveBeenCalledWith({ path: 'tmp:/hs-image-cache/scope' }, undefined);
  });

  it('fails clearly when generated Http.DownloadFile is stale or missing', () => {
    asyncState.http.DownloadFile = undefined;
    const session = imageCacher.configure({ scope: 'scope', items, idPath: 'id', urlPath: 'images.poster' });

    session.setIndex(0);

    expect(asyncState.dispatches).toHaveLength(0);
    expect(session.getEntryById('one')?.state).toBe('failed');
    expect(session.getEntryById('one')?.error).toContain('Http.DownloadFile is missing');
  });
});
