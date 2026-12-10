import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getCurrentWebFileSystem, isSuccessfulWebFileRequest, WebFileSystem, resolveWebFileSystemUri, resolveWebPackageRelativeUri } from './WebFileSystem';
import { normalizePkgUri } from '@hs-src/hosanna-ui/lib/image-utils';

const NativeURL = globalThis.URL;

describe('WebFileSystem', () => {
  let fileSystem: WebFileSystem;

  beforeEach(() => {
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:test-url'),
      revokeObjectURL: vi.fn(),
    });
    fileSystem = new WebFileSystem();
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__hosannaWebFileSystem;
    vi.unstubAllGlobals();
  });

  it('stores text files for sync reads', () => {
    fileSystem.writeFile('tmp:/test.json', '{"ok":true}');

    expect(fileSystem.readFile('tmp:/test.json')).toBe('{"ok":true}');
    expect(Array.from(fileSystem.readBytes('tmp:/test.json') ?? [])).toEqual(Array.from(new TextEncoder().encode('{"ok":true}')));
    expect(fileSystem.fileExists('tmp:/test.json')).toBe(true);
  });

  it('accepts a source-linked filesystem service with a different class identity', () => {
    delete (globalThis as Record<string, unknown>).__hosannaWebFileSystem;
    const sourceLinkedService = {
      readBytes: vi.fn(),
      writeBytes: vi.fn(),
    };
    vi.stubGlobal('__hs_container', { fileSystem: sourceLinkedService });

    expect(getCurrentWebFileSystem()).toBe(sourceLinkedService);
  });

  it('publishes the active filesystem through a stable cross-module global', () => {
    expect(
      (globalThis as Record<string, unknown>).__hosannaWebFileSystem
    ).toBe(fileSystem);
    expect(getCurrentWebFileSystem()).toBe(fileSystem);
  });

  it('mirrors tmp writes to the Vite web filesystem endpoint', () => {
    const fetch = vi.fn(() => Promise.resolve({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('location', { origin: 'http://localhost:5170' });

    fileSystem.writeFile('tmp:/live-playlist/session.m3u8', '#EXTM3U\n', 'application/vnd.apple.mpegurl');

    expect(fetch).toHaveBeenCalledTimes(1);
    const fetchCalls = fetch.mock.calls as unknown as Array<[string, { method: string; body: unknown }]>;
    expect(fetchCalls[0][0]).toBe(
      'http://localhost:5170/__hosanna-files/tmp/live-playlist/session.m3u8?contentType=application%2Fvnd.apple.mpegurl'
    );
    expect(fetchCalls[0][1]).toMatchObject({ method: 'PUT' });
    expect(ArrayBuffer.isView(fetchCalls[0][1].body)).toBe(true);
  });

  it('does not mirror files when a packaged file URL has no HTTP origin', () => {
    const fetch = vi.fn(() => Promise.resolve({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('location', { origin: 'null', protocol: 'file:' });

    fileSystem.writeFile('tmp:/session.m3u8', '#EXTM3U\n');
    fileSystem.deleteFile('tmp:/session.m3u8');

    expect(fetch).not.toHaveBeenCalled();
  });

  it('resolves public Vite filesystem URLs for tmp files', () => {
    vi.stubGlobal('location', { origin: 'http://localhost:5170' });

    fileSystem.writeFile('tmp:/live-playlist/session.m3u8', '#EXTM3U\n');

    expect(fileSystem.resolveHttpUri('tmp:/live-playlist/session.m3u8')).toBe(
      'http://localhost:5170/__hosanna-files/tmp/live-playlist/session.m3u8'
    );
  });

  it('removes mirrored Vite filesystem entries when clearing all files', () => {
    const fetch = vi.fn(() => Promise.resolve({ ok: true }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('location', { origin: 'http://localhost:5170' });

    fileSystem.writeFile('tmp:/bundle/a.json', '{}');
    fileSystem.writeFile('tmp:/bundle/nested/b.json', '{}');
    fetch.mockClear();

    fileSystem.clear();

    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5170/__hosanna-files/tmp/bundle/a.json',
      { method: 'DELETE' }
    );
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:5170/__hosanna-files/tmp/bundle/nested/b.json',
      { method: 'DELETE' }
    );
  });

  it('preserves text file content types when resolving object URLs', () => {
    fileSystem.writeFile('tmp:/test.svg', '<svg></svg>', 'image/svg+xml');

    expect(resolveWebFileSystemUri('tmp:/test.svg')).toBe('blob:test-url');
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    expect(blob.type).toBe('image/svg+xml');
  });

  it('stores blob files and resolves them to object URLs', async () => {
    const blob = new Blob(['image'], { type: 'image/png' });
    Object.defineProperty(blob, 'arrayBuffer', {
      value: () => Promise.resolve(new TextEncoder().encode('image').buffer),
    });
    fileSystem.writeBlob('tmp:/test.png', blob);

    expect(fileSystem.readFile('tmp:/test.png')).toBeNull();
    expect(resolveWebFileSystemUri('tmp:/test.png')).toBe('blob:test-url');
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(Array.from(fileSystem.readBytes('tmp:/test.png') ?? [])).toEqual(Array.from(new TextEncoder().encode('image')));
    });
  });

  it('stores byte files for immediate sync reads and sizes', () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);

    fileSystem.writeBytes('tmp:/test.bin', bytes, 'application/octet-stream');

    expect(Array.from(fileSystem.readBytes('tmp:/test.bin') ?? [])).toEqual([1, 2, 3, 4]);
    expect(fileSystem.getFileSize('tmp:/test.bin')).toBe(4);
    expect(resolveWebFileSystemUri('tmp:/test.bin')).toBe('blob:test-url');
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/octet-stream');
  });

  it('reports text and blob file sizes synchronously', () => {
    fileSystem.writeFile('tmp:/text.txt', '£');
    fileSystem.writeBlob('tmp:/image.png', new Blob(['image'], { type: 'image/png' }));

    expect(fileSystem.getFileSize('tmp:/text.txt')).toBe(new TextEncoder().encode('£').length);
    expect(fileSystem.getFileSize('tmp:/image.png')).toBe(5);
  });

  it('normalizes web tmp paths to the same stored file as tmp volume paths', () => {
    fileSystem.writeBlob('tmp:/hs-image-cache/scope/image.jpg', new Blob(['image'], { type: 'image/jpeg' }));

    expect(fileSystem.fileExists('/tmp/hs-image-cache/scope/image.jpg')).toBe(true);
    expect(resolveWebFileSystemUri('/tmp/hs-image-cache/scope/image.jpg')).toBe('blob:test-url');
    expect(fileSystem.getAllFileNames()).toContain('tmp:/hs-image-cache/scope/image.jpg');
  });

  it('exposes bundled assets as pkg files when the web bundle can discover them', () => {
    expect(fileSystem.fileExists('pkg:/assets/images/circle_120.png')).toBe(true);
    expect(fileSystem.getAllFileNames()).toContain('pkg:/assets/images/circle_120.png');
    expect(resolveWebFileSystemUri('pkg:/assets/images/circle_120.png')).toContain('/assets/images/circle_120.png');
  });

  it('reads an inlined package config without requesting its data URI', () => {
    const path = 'pkg:/assets/meta/build-config.json';
    const config = '{"services":{"baseUrl":"https://example.com"}}';
    const xhr = vi.fn(() => {
      throw new Error('inlined package assets must not use XMLHttpRequest');
    });
    vi.stubGlobal('XMLHttpRequest', xhr);
    (fileSystem as unknown as { packageAssetUrlStore: Record<string, string> })
      .packageAssetUrlStore[path] = `data:application/json;base64,${btoa(config)}`;

    expect(fileSystem.readFile(path)).toBe(config);
    expect(Array.from(fileSystem.readBytes(path) ?? [])).toEqual(Array.from(new TextEncoder().encode(config)));
    expect(xhr).not.toHaveBeenCalled();
  });

  it('decodes percent-encoded inlined package text as UTF-8', () => {
    const path = 'pkg:/assets/meta/app-info.json';
    const content = '{"title":"Sample £"}';
    (fileSystem as unknown as { packageAssetUrlStore: Record<string, string> })
      .packageAssetUrlStore[path] = `data:application/json,${encodeURIComponent(content)}`;

    expect(fileSystem.readFile(path)).toBe(content);
  });

  it('treats a malformed percent escape in an inlined package asset as literal text', () => {
    const path = 'pkg:/assets/meta/app-info.json';
    (fileSystem as unknown as { packageAssetUrlStore: Record<string, string> })
      .packageAssetUrlStore[path] = 'data:text/plain,value%broken';

    expect(fileSystem.readFile(path)).toBe('value%broken');
  });

  it('resolves unknown pkg paths relative to the package instead of the filesystem root', () => {
    const resolved = fileSystem.resolveUri('pkg:/assets/config/runtime.json');

    expect(resolved).toBe('assets/config/runtime.json');
    expect(resolved.startsWith('/')).toBe(false);
  });

  it('resolves canonical pkg:/ paths during early bootstrap without an active filesystem', () => {
    delete (globalThis as Record<string, unknown>).__hosannaWebFileSystem;
    WebFileSystem.current = undefined;

    expect(resolveWebPackageRelativeUri('pkg:/assets/config/runtime.json')).toBe('assets/config/runtime.json');
    expect(resolveWebFileSystemUri('pkg:/assets/config/runtime.json')).toBe('assets/config/runtime.json');
    expect(normalizePkgUri('pkg:/assets/config/runtime.json')).toBe('assets/config/runtime.json');
  });

  it('accepts status zero only for non-empty local file responses', () => {
    vi.stubGlobal('URL', NativeURL);

    expect(isSuccessfulWebFileRequest({ status: 0, responseText: '{"ok":true}' }, 'file:///app/assets/config.json')).toBe(true);
    expect(isSuccessfulWebFileRequest({ status: 0, responseText: '' }, 'file:///app/assets/config.json')).toBe(false);
    expect(isSuccessfulWebFileRequest({ status: 0, responseText: '{"ok":true}' }, 'https://example.com/config.json')).toBe(false);
    expect(isSuccessfulWebFileRequest({ status: 204, responseText: '' }, 'https://example.com/config.json')).toBe(true);
  });

  it('renames across normalized tmp path forms', () => {
    fileSystem.writeBlob('/tmp/hs-image-cache/scope/image.jpg.partial', new Blob(['image'], { type: 'image/jpeg' }));

    expect(fileSystem.renameFile('/tmp/hs-image-cache/scope/image.jpg.partial', 'tmp:/hs-image-cache/scope/image.jpg')).toBe(true);
    expect(fileSystem.fileExists('tmp:/hs-image-cache/scope/image.jpg')).toBe(true);
    expect(fileSystem.fileExists('/tmp/hs-image-cache/scope/image.jpg.partial')).toBe(false);
  });

  it('revokes object URLs when deleting files', () => {
    fileSystem.writeBlob('tmp:/test.png', new Blob(['image'], { type: 'image/png' }));
    fileSystem.resolveUri('tmp:/test.png');

    expect(fileSystem.deleteFile('tmp:/test.png')).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
  });

  it('deletes directory descendants', () => {
    fileSystem.writeFile('tmp:/bundle/a.json', '{}');
    fileSystem.writeBlob('tmp:/bundle/nested/image.png', new Blob(['image'], { type: 'image/png' }));
    fileSystem.resolveUri('tmp:/bundle/nested/image.png');

    expect(fileSystem.deleteFile('tmp:/bundle')).toBe(true);
    expect(fileSystem.fileExists('tmp:/bundle/a.json')).toBe(false);
    expect(fileSystem.fileExists('tmp:/bundle/nested/image.png')).toBe(false);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
  });

  it('exposes a hydration-ready promise that settles', async () => {
    // Asset-bundle cache checks must be able to await hydration before reading
    // the store; whenReady() is the gate they use. It must always settle (here
    // IndexedDB is absent under jsdom, so it resolves via the no-db path).
    expect(typeof fileSystem.whenReady).toBe('function');
    await expect(fileSystem.whenReady()).resolves.toBeUndefined();
  });
  it('waits for persisted Blob bytes before cache checks can run', async () => {
    let finishBytes!: (buffer: ArrayBuffer) => void;
    const blob = new Blob(['font']);
    Object.defineProperty(blob, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>(resolve => { finishBytes = resolve; }) });
    const record = { path: 'cachefs:/theme/font.ttf', kind: 'blob', data: blob };
    const read = { result: [record], onsuccess: () => {} };
    const transaction = { objectStore: () => ({ getAll: () => read }), oncomplete: () => {}, onerror: () => {}, onabort: () => {} };
    const open = { result: { transaction: () => transaction }, onsuccess: () => {} };
    vi.stubGlobal('indexedDB', { open: () => open });
    const hydrated = new WebFileSystem();
    open.onsuccess();
    await Promise.resolve();
    read.onsuccess();
    transaction.oncomplete();
    const ready = vi.fn();
    void hydrated.whenReady().then(ready);
    await Promise.resolve();
    expect(ready).not.toHaveBeenCalled();
    finishBytes(new Uint8Array([1, 2, 3]).buffer);
    await hydrated.whenReady();
    expect(Array.from(hydrated.readBytes(record.path) ?? [])).toEqual([1, 2, 3]);
  });

});
