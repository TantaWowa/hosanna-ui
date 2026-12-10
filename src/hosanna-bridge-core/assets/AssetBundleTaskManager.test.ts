import { describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AssetBundleTaskManager } from './AssetBundleTaskManager';
import {
  AssetBundleFileSystem,
  AssetBundleManifest,
  AssetBundleTaskDependencies,
  AssetBundleUrlTransfer,
} from './AssetBundleTypes';

class FakeFileSystem implements AssetBundleFileSystem {
  files = new Set<string>();
  deleted: string[] = [];
  renamed: Array<{ from: string; to: string }> = [];
  createdDirectories: string[] = [];

  CreateDirectory(path: string): boolean {
    this.createdDirectories.push(path);
    return true;
  }

  Delete(path: string): boolean {
    this.deleted.push(path);
    this.files.delete(path);
    // Directory semantics: the real filesystems (web shim prefix-delete, Roku
    // recursive ifFileSystem.Delete) remove everything below the path too.
    const prefix = path.endsWith('/') ? path : path + '/';
    for (const file of [...this.files]) {
      if (file.startsWith(prefix)) {
        this.files.delete(file);
      }
    }
    return true;
  }

  Exists(path: string): boolean {
    return this.files.has(path);
  }

  Rename(fromPath: string, toPath: string): boolean {
    this.renamed.push({ from: fromPath, to: toPath });
    this.files.delete(fromPath);
    this.files.add(toPath);
    return true;
  }
}

class FakeTransfer implements AssetBundleUrlTransfer {
  AsyncCancel = vi.fn();
  headers: Record<string, string> = {};
  url = '';
  targetPath = '';

  constructor(private readonly identity = 1) {}

  AddHeader(name: string, value: string): boolean {
    this.headers[name] = value;
    return true;
  }

  AsyncGetToFile(filename: string): boolean {
    this.targetPath = filename;
    return true;
  }

  GetIdentity(): number {
    return this.identity;
  }

  SetCertificatesFile(_path: string): boolean {
    return true;
  }

  SetMessagePort(_port: unknown): unknown {
    return undefined;
  }

  SetUrl(url: string): unknown {
    this.url = url;
    return undefined;
  }
}

function createEvent(status: number, reason = '') {
  return {
    GetResponseCode: () => status,
    GetFailureReason: () => reason,
  } as never;
}

function createManager(fs: FakeFileSystem, statuses: number[]): AssetBundleTaskManager {
  const dependencies: AssetBundleTaskDependencies = {
    createFileSystem: () => fs,
    createMessagePort: () => ({}) as never,
    createUrlTransfer: () => new FakeTransfer(),
    createPortPromise: () => HsPromise.resolve(createEvent(statuses.shift() ?? 200)),
  };
  return new AssetBundleTaskManager(dependencies);
}

function expectResolved<T>(promise: HsPromise<T>): T {
  let result: T | undefined;
  let error: unknown;
  promise.then((value) => {
    result = value;
    return value;
  }).catch((reason) => {
    error = reason;
    return undefined as T;
  });
  if (error) throw error;
  return result as T;
}

function expectRejected<T>(promise: HsPromise<T>): unknown {
  let rejection: unknown;
  promise.catch((reason) => {
    rejection = reason;
    return undefined as T;
  });
  return rejection;
}

describe('AssetBundleTaskManager', () => {
  it('does not resolve readiness before the platform commits cached files', () => {
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/theme/hero.png');
    let commit!: () => void;
    const progress = vi.fn();
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => new FakeTransfer(),
      createPortPromise: () => HsPromise.resolve(createEvent(200)),
      waitUntilStored: () => new HsPromise<void>(resolve => { commit = resolve; }),
      onProgress: progress,
    });
    const ready = vi.fn();
    manager.ensureBundle({ bundleId: 'theme', assets: [
      { key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' },
    ] }).then(ready);
    expect(ready).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalledWith(expect.objectContaining({ phase: 'complete' }));
    commit();
    expect(ready).toHaveBeenCalledWith(expect.objectContaining({ readyKeys: ['hero'] }));
  });

  it('reports a cache commit failure through the existing bundle failure contract', () => {
    const fs = new FakeFileSystem();
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => new FakeTransfer(),
      createPortPromise: () => HsPromise.resolve(createEvent(200)),
      waitUntilStored: () => HsPromise.reject('storage unavailable'),
    });
    expect(expectRejected(manager.ensureBundle({ bundleId: 'theme', assets: [] })))
      .toMatchObject({ message: 'Asset bundle cache persistence failed: storage unavailable' });
  });

  it('skips existing files and records them as cached', () => {
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/locale-en/hero.png');
    const manager = createManager(fs, []);

    const manifest = expectResolved(manager.ensureBundle({
      bundleId: 'locale-en',
      assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
    }));

    expect(manifest.readyKeys).toEqual(['hero']);
    expect(manifest.downloadedKeys).toEqual([]);
    expect(manifest.assets.hero.fromCache).toBe(true);
    expect(fs.renamed).toEqual([]);
  });

  it('cancels a timed-out transfer before deleting its partial file or allowing a retry', () => {
    const fs = new FakeFileSystem();
    const transfer = new FakeTransfer();
    let fail!: (reason: unknown) => void;
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs, createMessagePort: () => ({}) as never,
      createUrlTransfer: () => transfer,
      createPortPromise: () => new HsPromise((_, reject) => { fail = reject; }),
    });
    const result = vi.fn();
    const deletion = vi.spyOn(fs, 'Delete');
    manager.ensureBundle({ bundleId: 'theme', assets: [{ key: 'hero', url: 'https://assets.test/hero.png', fileName: 'hero.png' }] }).catch(result);
    fail('timeout');
    expect(transfer.AsyncCancel).toHaveBeenCalledOnce();
    expect(transfer.AsyncCancel.mock.invocationCallOrder[0]).toBeLessThan(deletion.mock.invocationCallOrder.at(-1)!);
    expect(result).toHaveBeenCalledWith(expect.objectContaining({ message: 'Asset bundle has failed required assets' }));
  });

  it('downloads missing files through partial files and renames after success', () => {
    const fs = new FakeFileSystem();
    const manager = createManager(fs, [200]);

    const manifest = expectResolved(manager.ensureBundle({
      bundleId: 'locale-en',
      assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
    }));

    expect(manifest.readyKeys).toEqual(['hero']);
    expect(manifest.downloadedKeys).toEqual(['hero']);
    expect(manifest.assets.hero.path).toBe('cachefs:/hosanna-assets/locale-en/hero.png');
    expect(fs.renamed).toEqual([
      { from: 'cachefs:/hosanna-assets/locale-en/hero.png.partial', to: 'cachefs:/hosanna-assets/locale-en/hero.png' },
    ]);
  });

  it('clears the bundle dir and re-downloads when the version changes', () => {
    const versionFiles: Record<string, string> = { 'cachefs:/hosanna-assets/locale-en/_version': 'v1' };
    vi.stubGlobal('ReadAsciiFile', (path: string) => versionFiles[path] ?? '');
    vi.stubGlobal('WriteAsciiFile', (path: string, value: string) => {
      versionFiles[path] = value;
      return true;
    });
    try {
      const fs = new FakeFileSystem();
      fs.files.add('cachefs:/hosanna-assets/locale-en/hero.png');
      const manager = createManager(fs, [200]);

      const manifest = expectResolved(manager.ensureBundle({
        bundleId: 'locale-en',
        version: 'v2',
        assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
      }));

      expect(fs.deleted).toContain('cachefs:/hosanna-assets/locale-en');
      expect(manifest.downloadedKeys).toEqual(['hero']);
      expect(manifest.assets.hero.fromCache).toBe(false);
      expect(versionFiles['cachefs:/hosanna-assets/locale-en/_version']).toBe('v2');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses platform version storage hooks instead of global file helpers', () => {
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/locale-en/hero.png');
    const readTextFile = vi.fn(() => 'v1');
    const writeTextFile = vi.fn(() => true);
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => new FakeTransfer(),
      createPortPromise: () => HsPromise.resolve(createEvent(200)),
      readTextFile,
      writeTextFile,
    });

    const manifest = expectResolved(manager.ensureBundle({
      bundleId: 'locale-en',
      version: 'v2',
      assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
    }));

    expect(readTextFile).toHaveBeenCalledWith('cachefs:/hosanna-assets/locale-en/_version');
    expect(writeTextFile).toHaveBeenCalledWith('cachefs:/hosanna-assets/locale-en/_version', 'v2');
    expect(manifest.downloadedKeys).toEqual(['hero']);
  });

  it('does not re-wipe within a session when the version marker cannot be persisted', () => {
    // WriteAsciiFile returning false must not cause a wipe on every ensure:
    // the manager remembers the version in-memory for the session.
    vi.stubGlobal('ReadAsciiFile', () => '');
    vi.stubGlobal('WriteAsciiFile', () => false);
    try {
      const fs = new FakeFileSystem();
      const manager = createManager(fs, [200, 200]);

      expectResolved(manager.ensureBundle({
        bundleId: 'locale-en',
        version: 'v2',
        assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
      }));
      const wipesAfterFirst = fs.deleted.filter((path) => path === 'cachefs:/hosanna-assets/locale-en').length;

      const manifest = expectResolved(manager.ensureBundle({
        bundleId: 'locale-en',
        version: 'v2',
        assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
      }));
      const wipesAfterSecond = fs.deleted.filter((path) => path === 'cachefs:/hosanna-assets/locale-en').length;

      expect(wipesAfterFirst).toBe(1);
      expect(wipesAfterSecond).toBe(1);
      expect(manifest.assets.hero.fromCache).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps cached files when the version is unchanged', () => {
    vi.stubGlobal('ReadAsciiFile', () => 'v2');
    vi.stubGlobal('WriteAsciiFile', () => true);
    try {
      const fs = new FakeFileSystem();
      fs.files.add('cachefs:/hosanna-assets/locale-en/hero.png');
      fs.files.add('cachefs:/hosanna-assets/locale-en/_version');
      const manager = createManager(fs, []);

      const manifest = expectResolved(manager.ensureBundle({
        bundleId: 'locale-en',
        version: 'v2',
        assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
      }));

      expect(fs.deleted).not.toContain('cachefs:/hosanna-assets/locale-en');
      expect(manifest.assets.hero.fromCache).toBe(true);
      expect(manifest.downloadedKeys).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not attempt to read a missing version marker on cold load', () => {
    const read = vi.fn();
    vi.stubGlobal('ReadAsciiFile', read);
    vi.stubGlobal('WriteAsciiFile', () => true);
    try {
      const manifest = expectResolved(createManager(new FakeFileSystem(), []).ensureBundle({
        bundleId: 'locale-en', version: 'v2', assets: [],
      }));
      expect(manifest.version).toBe('v2');
      expect(read).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('waits for cache readiness before checking persisted files', () => {
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/locale-en/hero.png');
    const readiness = new HsPromise<void>();
    const exists = vi.spyOn(fs, 'Exists');
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => new FakeTransfer(),
      createPortPromise: () => HsPromise.resolve(createEvent(200)),
      waitUntilReady: () => readiness,
    });
    let manifest: AssetBundleManifest | undefined;

    manager.ensureBundle({
      bundleId: 'locale-en',
      assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
    }).then((value) => {
      manifest = value;
      return value;
    });

    expect(exists).not.toHaveBeenCalled();

    readiness.resolve();

    expect(exists).toHaveBeenCalled();
    expect(manifest?.assets.hero.fromCache).toBe(true);
    expect(manifest?.downloadedKeys).toEqual([]);
  });

  it('downloads existing files when forceDownload is set', () => {
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/locale-en/hero.png');
    const manager = createManager(fs, [200]);

    const manifest = expectResolved(manager.ensureBundle({
      bundleId: 'locale-en',
      forceDownload: true,
      assets: [{ key: 'hero', url: 'https://example.com/hero.png', fileName: 'hero.png' }],
    }));

    expect(manifest.readyKeys).toEqual(['hero']);
    expect(manifest.downloadedKeys).toEqual(['hero']);
    expect(manifest.assets.hero.fromCache).toBe(false);
    expect(fs.renamed).toEqual([
      { from: 'cachefs:/hosanna-assets/locale-en/hero.png.partial', to: 'cachefs:/hosanna-assets/locale-en/hero.png' },
    ]);
  });

  it('downloads nested fileName paths by creating parent directories', () => {
    const fs = new FakeFileSystem();
    const manager = createManager(fs, [200]);

    const manifest = expectResolved(manager.ensureBundle({
      bundleId: 'core',
      assets: [{ key: 'menu.screenshot.hero', url: 'https://example.com/hero.png', fileName: 'menu/screenshots/hero.png' }],
    }));

    expect(manifest.readyKeys).toEqual(['menu.screenshot.hero']);
    expect(manifest.assets['menu.screenshot.hero'].path).toBe('cachefs:/hosanna-assets/core/menu/screenshots/hero.png');
    expect(fs.createdDirectories).toContain('cachefs:/hosanna-assets/core/menu');
    expect(fs.createdDirectories).toContain('cachefs:/hosanna-assets/core/menu/screenshots');
    expect(fs.renamed).toContainEqual({
      from: 'cachefs:/hosanna-assets/core/menu/screenshots/hero.png.partial',
      to: 'cachefs:/hosanna-assets/core/menu/screenshots/hero.png',
    });
  });

  it('rejects when a required asset fails and cleans up partial files', () => {
    const fs = new FakeFileSystem();
    const manager = createManager(fs, [404]);

    const rejection = expectRejected(manager.ensureBundle({
      bundleId: 'locale-en',
      assets: [{ key: 'hero', url: 'https://example.com/missing.png', fileName: 'hero.png' }],
    })) as { manifest: AssetBundleManifest };

    expect(rejection.manifest.failedKeys).toEqual(['hero']);
    expect(rejection.manifest.assets.hero.status).toBe(404);
    expect(fs.deleted).toContain('cachefs:/hosanna-assets/locale-en/hero.png.partial');
  });

  it('resolves when only optional assets fail', () => {
    const fs = new FakeFileSystem();
    const manager = createManager(fs, [500]);

    const manifest = expectResolved(manager.ensureBundle({
      bundleId: 'locale-en',
      assets: [{ key: 'optional', url: 'https://example.com/optional.png', fileName: 'optional.png', required: false }],
    }));

    expect(manifest.failedKeys).toEqual(['optional']);
    expect(manifest.assets.optional.state).toBe('failed');
  });

  it('clears a bundle directory', () => {
    const fs = new FakeFileSystem();
    const manager = createManager(fs, []);

    const manifest = manager.clearBundle('locale-en');

    expect(manifest.bundleId).toBe('locale-en');
    expect(fs.deleted).toEqual(['cachefs:/hosanna-assets/locale-en']);
  });

  it('continues downloading after individual failures', () => {
    const fs = new FakeFileSystem();
    const manager = createManager(fs, [500, 200]);
    const completeSpy = vi.fn();

    manager.ensureBundle({
      bundleId: 'locale-en',
      assets: [
        { key: 'optional', url: 'https://example.com/optional.png', fileName: 'optional.png', required: false },
        { key: 'required', url: 'https://example.com/required.png', fileName: 'required.png' },
      ],
    }).then(completeSpy);

    const manifest = completeSpy.mock.calls[0][0] as AssetBundleManifest;
    expect(manifest.failedKeys).toEqual(['optional']);
    expect(manifest.readyKeys).toEqual(['required']);
  });

  it('prepares restricted transfer components only as concurrency slots open', () => {
    const fs = new FakeFileSystem();
    const pendingResolvers: Array<(event: ReturnType<typeof createEvent>) => void> = [];
    let nextIdentity = 0;
    const createUrlTransfer = vi.fn(() => new FakeTransfer(++nextIdentity));
    const createMessagePort = vi.fn(() => ({ id: nextIdentity }) as never);
    const createPortPromise = vi.fn(() => new HsPromise<ReturnType<typeof createEvent>>((resolve) => {
      pendingResolvers.push(resolve);
    }));
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort,
      createUrlTransfer,
      createPortPromise: createPortPromise as AssetBundleTaskDependencies['createPortPromise'],
    });
    let manifest: AssetBundleManifest | undefined;

    manager.ensureBundle({
      bundleId: 'lumen-wow',
      maxConcurrent: 2,
      assets: [
        { key: 'one', url: 'https://example.com/one.png' },
        { key: 'two', url: 'https://example.com/two.png' },
        { key: 'three', url: 'https://example.com/three.png' },
        { key: 'four', url: 'https://example.com/four.png' },
      ],
    }).then((value) => {
      manifest = value;
      return value;
    });

    expect(createUrlTransfer).toHaveBeenCalledTimes(2);
    expect(createMessagePort).toHaveBeenCalledTimes(2);
    expect(createPortPromise).toHaveBeenCalledTimes(2);

    pendingResolvers.shift()!(createEvent(200));
    expect(createPortPromise).toHaveBeenCalledTimes(3);
    expect(createUrlTransfer).toHaveBeenCalledTimes(3);
    expect(createMessagePort).toHaveBeenCalledTimes(3);

    pendingResolvers.shift()!(createEvent(200));
    expect(createPortPromise).toHaveBeenCalledTimes(4);
    expect(createUrlTransfer).toHaveBeenCalledTimes(4);
    expect(createMessagePort).toHaveBeenCalledTimes(4);

    pendingResolvers.shift()!(createEvent(200));
    pendingResolvers.shift()!(createEvent(200));

    expect(manifest?.readyKeys).toEqual(['one', 'two', 'three', 'four']);
  });

  it('uses the platform default concurrency when the descriptor has no override', () => {
    const fs = new FakeFileSystem();
    const pendingResolvers: Array<(event: ReturnType<typeof createEvent>) => void> = [];
    const createPortPromise = vi.fn(() => new HsPromise<ReturnType<typeof createEvent>>((resolve) => {
      pendingResolvers.push(resolve);
    }));
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => new FakeTransfer(),
      createPortPromise: createPortPromise as AssetBundleTaskDependencies['createPortPromise'],
      defaultMaxConcurrent: 5,
    });

    manager.ensureBundle({
      bundleId: 'theme',
      assets: ['one', 'two', 'three', 'four', 'five', 'six'].map((key) => ({
        key,
        url: `https://example.com/${key}.png`,
      })),
    });

    expect(createPortPromise).toHaveBeenCalledTimes(5);

    pendingResolvers.shift()!(createEvent(200));

    expect(createPortPromise).toHaveBeenCalledTimes(6);
  });

  it('reports cache and download progress without per-asset polling logs', () => {
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/theme/cached.png');
    const onProgress = vi.fn();
    const manager = new AssetBundleTaskManager({
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => new FakeTransfer(),
      createPortPromise: () => HsPromise.resolve(createEvent(200)),
      onProgress,
    });

    expectResolved(manager.ensureBundle({
      bundleId: 'theme',
      assets: [
        { key: 'cached', url: 'https://example.com/cached.png', fileName: 'cached.png' },
        { key: 'fresh', url: 'https://example.com/fresh.png', fileName: 'fresh.png' },
      ],
    }));

    expect(onProgress.mock.calls.map(([progress]) => progress.phase)).toEqual([
      'checking',
      'downloading',
      'complete',
    ]);
    expect(onProgress).toHaveBeenLastCalledWith({
      bundleId: 'theme',
      phase: 'complete',
      total: 2,
      completed: 2,
      cached: 1,
      downloaded: 1,
      failed: 0,
      active: 0,
    });
  });
});

describe('component-library bundle cache contract', () => {
  function libraryFixture() {
    const fs = new FakeFileSystem();
    const markers: Record<string, string> = {};
    const valid = new Set<string>();
    const extract = vi.fn((_library, request) => {
      for (const file of request.files) { fs.files.add(file.destination); valid.add(file.destination); }
      return HsPromise.resolve<{ success: boolean }>({ success: true });
    });
    const dependencies: AssetBundleTaskDependencies = {
      createFileSystem: () => fs,
      createMessagePort: () => ({}) as never,
      createUrlTransfer: () => { throw new Error('Individual HTTP transport must not run'); },
      createPortPromise: () => { throw new Error('Individual HTTP transport must not run'); },
      readTextFile: path => markers[path],
      writeTextFile: (path, text) => { markers[path] = text; return true; },
      verifyFile: path => fs.files.has(path) && valid.has(path),
      extractComponentLibrary: extract,
    };
    const args = {
      bundleId: 'library-proof', version: 'v1',
      compLib: { uri: 'https://example.com/library.zip', libraryName: 'Proof' },
      assets: [{ key: 'image', url: 'https://example.com/image.png', fileName: 'image.png', size: 4, crc32: 123 },
        { key: 'font', url: 'https://example.com/font.ttf', fileName: 'font.ttf', size: 8, crc32: 456 }],
    };
    return { fs, valid, markers, extract, dependencies, args };
  }

  it('cold extracts once, a fresh manager uses complete warm cache, and missing/corrupt files recover', () => {
    const f = libraryFixture();
    const cold = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args));
    expect(cold.downloadedKeys).toEqual(['image', 'font']);
    const manager = new AssetBundleTaskManager(f.dependencies);
    const warm = expectResolved(manager.ensureBundle(f.args));
    expect(warm.downloadedKeys).toEqual([]);
    expect(warm.workerCount).toBe(0);
    expect(f.extract).toHaveBeenCalledTimes(1);
    f.fs.files.delete(cold.assets.image.path);
    expect(expectResolved(manager.ensureBundle(f.args)).downloadedKeys).toEqual(['image']);
    f.valid.delete(cold.assets.font.path);
    expect(expectResolved(manager.ensureBundle(f.args)).downloadedKeys).toEqual(['font']);
    expect(f.extract).toHaveBeenCalledTimes(3);
  });

  it('restores a committed library from one marker read without scanning, writing or extracting', () => {
    const f = libraryFixture();
    expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args));
    const read = vi.spyOn(f.dependencies, 'readTextFile');
    const write = vi.spyOn(f.dependencies, 'writeTextFile');
    const verify = vi.spyOn(f.dependencies, 'verifyFile');
    const exists = vi.spyOn(f.fs, 'Exists');
    const create = vi.spyOn(f.fs, 'CreateDirectory');
    const remove = vi.spyOn(f.fs, 'Delete');
    const stored = vi.fn(() => HsPromise.resolve<void>());
    f.dependencies.waitUntilStored = stored;
    f.extract.mockClear();

    const restored = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({
      ...f.args, reuseInstalled: true,
    }));

    expect(read).toHaveBeenCalledExactlyOnceWith('cachefs:/hosanna-assets/library-proof/_version');
    expect(restored).toMatchObject({
      version: 'v1', workerCount: 0, readyKeys: ['image', 'font'], downloadedKeys: [], failedKeys: [],
      assets: {
        image: { path: 'cachefs:/hosanna-assets/library-proof/image.png', state: 'ready', fromCache: true },
        font: { path: 'cachefs:/hosanna-assets/library-proof/font.ttf', state: 'ready', fromCache: true },
      },
    });
    for (const operation of [write, verify, exists, create, remove, stored, f.extract]) {
      expect(operation).not.toHaveBeenCalled();
    }
  });

  it.each(['missing', 'changed'] as const)('repairs a %s persisted marker despite a remembered version', markerState => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    expectResolved(manager.ensureBundle(f.args));
    const marker = 'cachefs:/hosanna-assets/library-proof/_version';
    if (markerState === 'missing') delete f.markers[marker];
    else f.markers[marker] = 'v2';
    f.extract.mockClear();

    const repaired = expectResolved(manager.ensureBundle({ ...f.args, reuseInstalled: true }));

    expect(repaired.downloadedKeys).toEqual(['image', 'font']);
    expect(f.extract).toHaveBeenCalledOnce();
    expect(f.markers[marker]).toBe('v1');
  });

  it('does not let installed reuse override a forced library download', () => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    expectResolved(manager.ensureBundle(f.args));
    f.extract.mockClear();

    const forced = expectResolved(manager.ensureBundle({ ...f.args, reuseInstalled: true, forceDownload: true }));

    expect(forced.downloadedKeys).toEqual(['image', 'font']);
    expect(f.extract).toHaveBeenCalledOnce();
  });

  it.each([false, true])('invalidates a failed same-version repair before installed reuse (forced=%s)', forceDownload => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    const installed = expectResolved(manager.ensureBundle(f.args));
    f.fs.files.delete(installed.assets.image.path);
    f.extract.mockImplementationOnce(() => HsPromise.resolve({ success: false }));
    expectRejected(manager.ensureBundle({ ...f.args, forceDownload }));
    expect(f.markers['cachefs:/hosanna-assets/library-proof/_version']).toBe('');
    f.extract.mockClear();
    const repaired = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({ ...f.args, reuseInstalled: true }));
    expect(f.extract).toHaveBeenCalledOnce();
    expect(repaired.downloadedKeys).toEqual(['image', 'font']);
    expect(f.markers['cachefs:/hosanna-assets/library-proof/_version']).toBe('v1');
  });

  it.each([false, true])('invalidates unreadable receipts before a failed same-version repair (forced=%s)', forceDownload => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    const installed = expectResolved(manager.ensureBundle(f.args));
    f.fs.files.delete(installed.assets.image.path);
    const read = vi.spyOn(f.dependencies, 'readTextFile').mockImplementation(() => { throw new Error('Temporary read failure'); });
    f.extract.mockImplementationOnce(() => HsPromise.resolve({ success: false }));

    expectRejected(manager.ensureBundle({ ...f.args, forceDownload }));
    expect(f.markers['cachefs:/hosanna-assets/library-proof/_version']).toBe('');
    read.mockRestore();
    f.extract.mockClear();

    const repaired = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({ ...f.args, reuseInstalled: true }));
    expect(f.extract).toHaveBeenCalledOnce();
    expect(repaired.downloadedKeys).toEqual(['image', 'font']);
    expect(f.markers['cachefs:/hosanna-assets/library-proof/_version']).toBe('v1');
  });

  it.each(['false', 'throw', 'unreadable-false', 'unreadable-throw'] as const)('stops repair when marker invalidation fails (%s)', mode => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    const installed = expectResolved(manager.ensureBundle(f.args));
    f.fs.files.delete(installed.assets.image.path);
    if (mode.startsWith('unreadable')) f.dependencies.readTextFile = () => { throw new Error('Temporary read failure'); };
    f.dependencies.writeTextFile = () => {
      if (mode.endsWith('throw')) throw new Error('Read-only cache');
      return false;
    };
    f.extract.mockClear();
    expect(expectRejected(manager.ensureBundle(f.args))).toMatchObject({ message: expect.stringContaining('Failed to invalidate') });
    expect(expectRejected(manager.ensureBundle({ ...f.args, reuseInstalled: true }))).toMatchObject({ message: expect.stringContaining('Failed to invalidate') });
    expect(f.extract).not.toHaveBeenCalled();
  });

  it('keeps per-file checks for non-library bundles even with installed reuse', () => {
    const f = libraryFixture();
    expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args));
    const exists = vi.spyOn(f.fs, 'Exists');

    const restored = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({
      ...f.args, compLib: undefined, reuseInstalled: true,
    }));

    expect(exists).toHaveBeenCalledWith(restored.assets.image.path);
    expect(exists).toHaveBeenCalledWith(restored.assets.font.path);
  });

  it('keeps per-file verification for unversioned libraries even with installed reuse', () => {
    const f = libraryFixture();
    expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args));
    const verify = vi.spyOn(f.dependencies, 'verifyFile');

    expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({
      ...f.args, version: undefined, reuseInstalled: true,
    }));

    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('preserves actionable extraction Error messages', () => {
    const f = libraryFixture();
    f.dependencies.extractComponentLibrary = () => HsPromise.reject(new Error('Font checksum mismatch'));
    expect(expectRejected(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args))).toMatchObject({
      manifest: { assets: { font: { error: 'Error: Font checksum mismatch' } } },
    });
  });

  it('changed version extracts all files and commits the marker only after successful verification', () => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    expectResolved(manager.ensureBundle(f.args));
    const marker = 'cachefs:/hosanna-assets/library-proof/_version';
    f.extract.mockImplementationOnce(() => {
      expect(f.markers[marker]).toBe('');
      return HsPromise.resolve<{ success: boolean }>({ success: false });
    });
    expect(expectRejected(manager.ensureBundle({ ...f.args, version: 'v2' }))).toMatchObject({ manifest: { failedKeys: ['image', 'font'] } });
    expect(f.markers[marker]).toBe('');
    expect(expectResolved(manager.ensureBundle({ ...f.args, version: 'v2' })).downloadedKeys).toEqual(['image', 'font']);
    expect(f.markers[marker]).toBe('v2');
  });

  it('never reports ready when extraction claims success but required files are incomplete', () => {
    const f = libraryFixture();
    f.extract.mockImplementationOnce(() => HsPromise.resolve<{ success: boolean }>({ success: true }));
    expect(expectRejected(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args))).toMatchObject({ message: 'Asset bundle has failed required assets', manifest: { failedKeys: ['image', 'font'] } });
    expect(f.markers).toEqual({ 'cachefs:/hosanna-assets/library-proof/_version': '' });
  });

  it('accepts worker-attested destinations without repeating CRC reads', () => {
    const f = libraryFixture();
    const verify = vi.fn(() => true);
    const progress = vi.fn();
    f.dependencies.verifyFile = verify;
    f.dependencies.onProgress = progress;
    f.dependencies.extractComponentLibrary = (_library, request, maxConcurrent, onWorkerProgress) => {
      expect(maxConcurrent).toBe(5);
      onWorkerProgress?.(2);
      onWorkerProgress?.(1);
      onWorkerProgress?.(0);
      for (const file of request.files) f.fs.files.add(file.destination);
      return HsPromise.resolve({
        success: true,
        verifiedFiles: request.files.map(file => file.destination),
        workerCount: 2,
      });
    };

    const manifest = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({ ...f.args, maxConcurrent: 5 }));

    expect(manifest.downloadedKeys).toEqual(['image', 'font']);
    expect(manifest.workerCount).toBe(2);
    expect(verify).not.toHaveBeenCalled();
    expect(progress.mock.calls
      .map(([entry]) => entry)
      .filter(entry => entry.phase === 'downloading')
      .map(entry => entry.active)).toEqual([1, 2, 1, 0]);
  });

  it('preserves successful worker attestations when an optional partition fails', () => {
    const f = libraryFixture();
    const verify = vi.fn(() => true);
    f.dependencies.verifyFile = verify;
    f.dependencies.extractComponentLibrary = (_library, request) => {
      f.fs.files.add(request.files[0].destination);
      return HsPromise.resolve({
        success: false,
        error: 'Optional font checksum mismatch',
        verifiedFiles: [request.files[0].destination],
        workerCount: 2,
      });
    };

    const manifest = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({
      ...f.args,
      assets: [f.args.assets[0], { ...f.args.assets[1], required: false }],
    }));

    expect(manifest.readyKeys).toEqual(['image']);
    expect(manifest.downloadedKeys).toEqual(['image']);
    expect(manifest.failedKeys).toEqual(['font']);
    expect(manifest.assets.font.error).toBe('Optional font checksum mismatch');
    expect(manifest.workerCount).toBe(2);
    expect(verify).not.toHaveBeenCalled();
  });

  it('rejects a worker-attested destination that is absent after extraction', () => {
    const f = libraryFixture();
    f.dependencies.extractComponentLibrary = (_library, request) => HsPromise.resolve({
      success: true,
      verifiedFiles: request.files.map(file => file.destination),
      workerCount: 2,
    });

    expect(expectRejected(new AssetBundleTaskManager(f.dependencies).ensureBundle(f.args))).toMatchObject({
      message: 'Asset bundle has failed required assets',
      manifest: { failedKeys: ['image', 'font'] },
    });
  });

  it('rejects duplicate ComponentLibrary destinations before extraction starts', () => {
    const f = libraryFixture();
    const duplicateArgs = {
      ...f.args,
      assets: [
        { key: 'image', url: 'https://example.com/image.png', fileName: 'shared.bin', size: 4, crc32: 123 },
        { key: 'font', url: 'https://example.com/font.ttf', fileName: 'shared.bin', size: 8, crc32: 456 },
      ],
    };

    expect(expectRejected(new AssetBundleTaskManager(f.dependencies).ensureBundle(duplicateArgs))).toMatchObject({
      message: 'Asset bundle has failed required assets',
      manifest: {
        failedKeys: ['image', 'font'],
        assets: {
          image: { error: 'ComponentLibrary asset destinations must not overlap extraction paths' },
          font: { error: 'ComponentLibrary asset destinations must not overlap extraction paths' },
        },
      },
    });
    expect(f.extract).not.toHaveBeenCalled();
  });

  it('rejects ComponentLibrary destinations that collide with another extraction partial path', () => {
    const f = libraryFixture();
    const collisionArgs = {
      ...f.args,
      assets: [
        { key: 'image', url: 'https://example.com/image.png', fileName: 'shared.bin', size: 4, crc32: 123 },
        { key: 'font', url: 'https://example.com/font.ttf', fileName: 'shared.bin.partial', size: 8, crc32: 456 },
      ],
    };

    expect(expectRejected(new AssetBundleTaskManager(f.dependencies).ensureBundle(collisionArgs))).toMatchObject({
      message: 'Asset bundle has failed required assets',
      manifest: {
        failedKeys: ['image', 'font'],
        assets: {
          image: { error: 'ComponentLibrary asset destinations must not overlap extraction paths' },
          font: { error: 'ComponentLibrary asset destinations must not overlap extraction paths' },
        },
      },
    });
    expect(f.extract).not.toHaveBeenCalled();
  });

  it('rejects nested ComponentLibrary destinations that collide as files and directories', () => {
    const f = libraryFixture();
    const collisionArgs = {
      ...f.args,
      assets: [
        { key: 'image', url: 'https://example.com/image.png', fileName: 'shared/child.bin', size: 4, crc32: 123 },
        { key: 'font', url: 'https://example.com/font.ttf', fileName: 'shared', size: 8, crc32: 456 },
      ],
    };

    expect(expectRejected(new AssetBundleTaskManager(f.dependencies).ensureBundle(collisionArgs))).toMatchObject({
      message: 'Asset bundle has failed required assets',
      manifest: {
        failedKeys: ['image', 'font'],
        assets: {
          image: { error: 'ComponentLibrary asset destinations must not overlap extraction paths' },
          font: { error: 'ComponentLibrary asset destinations must not overlap extraction paths' },
        },
      },
    });
    expect(f.extract).not.toHaveBeenCalled();
  });

  it.each(['false', 'throw'] as const)('preserves the old installation when receipt invalidation before deletion fails (%s)', mode => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    const installed = expectResolved(manager.ensureBundle(f.args));
    const remove = vi.spyOn(f.fs, 'Delete').mockImplementation(() => {
      // A failing recursive delete can remove assets while leaving the receipt.
      f.fs.files.delete(installed.assets.image.path);
      return false;
    });
    f.dependencies.writeTextFile = () => {
      if (mode === 'throw') throw new Error('Read-only receipt');
      return false;
    };
    f.extract.mockClear();

    expect(expectRejected(manager.ensureBundle({ ...f.args, version: 'v2' }))).toMatchObject({ message: expect.stringContaining('Failed to invalidate') });
    expect(remove).not.toHaveBeenCalled();
    expect(f.extract).not.toHaveBeenCalled();
    expect(f.fs.files.has(installed.assets.image.path)).toBe(true);
    expect(f.fs.files.has(installed.assets.font.path)).toBe(true);
    expect(f.markers['cachefs:/hosanna-assets/library-proof/_version']).toBe('v1');
    const restored = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({ ...f.args, reuseInstalled: true }));
    expect(restored.readyKeys).toEqual(['image', 'font']);
    expect(f.extract).not.toHaveBeenCalled();
  });

  it('leaves no completed receipt after partial deletion and a later invalidation failure', () => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    const installed = expectResolved(manager.ensureBundle(f.args));
    const marker = 'cachefs:/hosanna-assets/library-proof/_version';
    const remove = vi.spyOn(f.fs, 'Delete').mockImplementation(() => {
      expect(f.markers[marker]).toBe('');
      f.fs.files.delete(installed.assets.image.path);
      return false;
    });
    vi.spyOn(f.dependencies, 'writeTextFile')
      .mockImplementationOnce((path, value) => { f.markers[path] = value; return true; })
      .mockReturnValueOnce(false);
    f.extract.mockClear();

    expect(expectRejected(manager.ensureBundle({ ...f.args, version: 'v2' }))).toMatchObject({ message: expect.stringContaining('Failed to invalidate') });
    expect(remove).toHaveBeenCalledOnce();
    expect(f.markers[marker]).toBe('');
    expect(f.extract).not.toHaveBeenCalled();
    const repaired = expectResolved(new AssetBundleTaskManager(f.dependencies).ensureBundle({ ...f.args, reuseInstalled: true }));
    expect(repaired.downloadedKeys).toEqual(['image', 'font']);
    expect(f.extract).toHaveBeenCalledOnce();
    expect(f.markers[marker]).toBe('v1');
  });

  it('re-extracts a changed version even when the filesystem fails to delete old files', () => {
    const f = libraryFixture();
    const manager = new AssetBundleTaskManager(f.dependencies);
    expectResolved(manager.ensureBundle(f.args));
    vi.spyOn(f.fs, 'Delete').mockReturnValue(false);
    const manifest = expectResolved(manager.ensureBundle({ ...f.args, version: 'v2' }));
    expect(manifest.downloadedKeys).toEqual(['image', 'font']);
    expect(f.extract).toHaveBeenCalledTimes(2);
  });
});
