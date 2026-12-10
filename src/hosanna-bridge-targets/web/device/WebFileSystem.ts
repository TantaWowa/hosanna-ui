import { IHosannaFileSystem } from '@hs-src/hosanna-bridge-core/api';
interface WebTextFileEntry {
  data: string;
  contentType: string;
}

type WebFileEntry = WebTextFileEntry | Blob;

type PackageAssetManifest = Record<string, string>;

interface PersistedWebFileRecord {
  path: string;
  volume: string;
  kind: 'text' | 'blob';
  contentType: string;
  size: number;
  updatedAt: number;
  data: string | Blob;
}

const WEB_FILE_SYSTEM_DB_NAME = 'HosannaWebFileSystem';
const WEB_FILE_SYSTEM_DB_VERSION = 1;
const WEB_FILE_SYSTEM_STORE_NAME = 'files';
const WEB_FILE_SYSTEM_HTTP_PREFIX = '/__hosanna-files/';
const WEB_FILE_SYSTEM_GLOBAL_KEY = '__hosannaWebFileSystem';

const PACKAGE_ASSET_URLS = {
  ...import.meta.glob('/assets/**/*', { query: '?url', import: 'default', eager: true }),
} as PackageAssetManifest;

function toPackageAssetPath(sourcePath: string): string | undefined {
  if (sourcePath.startsWith('/assets/')) {
    return `pkg:${sourcePath}`;
  }
  return undefined;
}

function buildPackageAssetMap(): PackageAssetManifest {
  const result: PackageAssetManifest = {};
  for (const [sourcePath, url] of Object.entries(PACKAGE_ASSET_URLS)) {
    const packagePath = toPackageAssetPath(sourcePath);
    if (packagePath && typeof url === 'string') {
      result[packagePath] = url;
    }
  }
  return result;
}

function canCreateObjectUrl(): boolean {
  return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
}

function decodeDataUriBytes(uri: string): Uint8Array | undefined {
  if (!uri.startsWith('data:')) return undefined;
  const separatorIndex = uri.indexOf(',');
  if (separatorIndex < 0) return undefined;

  const metadata = uri.substring(5, separatorIndex);
  const payload = uri.substring(separatorIndex + 1);
  if (metadata.split(';').some((part) => part.toLowerCase() === 'base64')) {
    if (typeof globalThis.atob !== 'function') return undefined;
    const decoded = globalThis.atob(payload);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      bytes[i] = decoded.charCodeAt(i);
    }
    return bytes;
  }

  const bytes: number[] = [];
  for (let i = 0; i < payload.length;) {
    if (payload[i] === '%' && /^[0-9a-f]{2}$/i.test(payload.substring(i + 1, i + 3))) {
      bytes.push(parseInt(payload.substring(i + 1, i + 3), 16));
      i += 3;
      continue;
    }
    if (payload[i] === '%') {
      bytes.push(0x25);
      i++;
      continue;
    }
    const nextEscape = payload.indexOf('%', i);
    const end = nextEscape < 0 ? payload.length : nextEscape;
    bytes.push(...new TextEncoder().encode(payload.substring(i, end)));
    i = end;
  }
  return new Uint8Array(bytes);
}

export function getCurrentWebFileSystem(): WebFileSystem | undefined {
  if (typeof globalThis !== 'undefined') {
    const globalService = (globalThis as Record<string, unknown>)[WEB_FILE_SYSTEM_GLOBAL_KEY];
    if (isWebFileSystemService(globalService)) {
      return globalService;
    }
  }
  try {
    const service = (
      GetGlobalAA() as { __hs_container?: Record<string, unknown> }
    ).__hs_container?.fileSystem;
    if (isWebFileSystemService(service)) {
      return service;
    }
  } catch {
    // Early web bootstrap and isolated tests may not have GetGlobalAA yet.
  }
  if (typeof globalThis !== 'undefined') {
    const service = (globalThis as { __hs_container?: Record<string, unknown> }).__hs_container?.fileSystem;
    if (isWebFileSystemService(service)) {
      // Source-linked apps can load the WebFileSystem class through more than one
      // module identity. Use its stable capability surface instead of instanceof.
      return service;
    }
  }
  return WebFileSystem.current;
}

function isWebFileSystemService(service: unknown): service is WebFileSystem {
  return (
    !!service &&
    typeof (service as { readBytes?: unknown }).readBytes === 'function' &&
    typeof (service as { writeBytes?: unknown }).writeBytes === 'function'
  );
}

export function resolveWebFileSystemUri(path?: string): string {
  if (!path) return '';
  return getCurrentWebFileSystem()?.resolveUri(path) ?? resolveWebPackageRelativeUri(path);
}

export function resolveWebFileSystemHttpUri(path?: string): string {
  if (!path) return '';
  return getCurrentWebFileSystem()?.resolveHttpUri(path) ?? path;
}

export function isSuccessfulWebFileRequest(xhr: Pick<XMLHttpRequest, 'status' | 'responseText'>, requestUrl: string): boolean {
  if (xhr.status >= 200 && xhr.status < 300) return true;
  if (xhr.status !== 0 || xhr.responseText.length === 0) return false;
  try {
    return new URL(requestUrl, typeof document !== 'undefined' ? document.baseURI : undefined).protocol === 'file:';
  } catch {
    return false;
  }
}

if (typeof globalThis !== 'undefined') {
  const target = globalThis as {
    __hosannaResolveWebFileSystemUri?: (path?: string) => string;
    __hosannaResolveWebFileSystemHttpUri?: (path?: string) => string;
  };
  target.__hosannaResolveWebFileSystemUri = resolveWebFileSystemUri;
  target.__hosannaResolveWebFileSystemHttpUri = resolveWebFileSystemHttpUri;
}

export class WebFileSystem implements IHosannaFileSystem {
  static current: WebFileSystem | undefined;

  private fileStore: { [path: string]: WebFileEntry } = {};
  private byteStore: { [path: string]: Uint8Array } = {};
  private objectUrlStore: { [path: string]: string } = {};
  private packageAssetUrlStore: PackageAssetManifest = buildPackageAssetMap();
  private dbPromise?: Promise<IDBDatabase | undefined>;
  private hydrationPromise: Promise<void>;
  private pathsDeletedDuringHydration: Set<string> | undefined = new Set();
  private pendingPersistPaths = new Set<string>();
  private persistScheduled = false;

  constructor() {
    WebFileSystem.current = this;
    if (typeof globalThis !== 'undefined') {
      (globalThis as Record<string, unknown>)[WEB_FILE_SYSTEM_GLOBAL_KEY] = this;
    }
    this.hydrationPromise = this.hydrateFromBrowserStorage().finally(() => {
      this.pathsDeletedDuringHydration = undefined;
    });
  }

  /**
   * Resolves once the in-memory file store has been hydrated from IndexedDB.
   * Callers that rely on `fileExists`/`readFile` reflecting previously persisted
   * files (e.g. asset-bundle cache checks) must await this first; otherwise the
   * checks race ahead of hydration and every lookup misses.
   */
  whenReady(): Promise<void> {
    return this.hydrationPromise;
  }

  /** Wait for queued cache writes before reporting an asset bundle ready. */
  whenWritesComplete(): Promise<void> {
    return this.openDatabase().then(db => {
      if (!db) return;
      return new Promise<void>((resolve, reject) => {
        // IndexedDB serializes transactions for the same store. This transaction
        // follows the batches queued by writes made before this call.
        const transaction = db.transaction(WEB_FILE_SYSTEM_STORE_NAME, 'readwrite');
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    });
  }

  readFile(path: string): string | null {
    const normalizedPath = this.normalizePath(path);
    const file = this.fileStore[normalizedPath];
    if (!file && this.isPackageAsset(normalizedPath)) {
      return this.readPackageAssetText(normalizedPath);
    }
    return this.isTextEntry(file) ? file.data : null;
  }

  writeFile(path: string, data: string, contentType = 'text/plain'): boolean {
    const normalizedPath = this.normalizePath(path);
    this.revokeObjectUrl(normalizedPath);
    this.fileStore[normalizedPath] = { data, contentType };
    this.byteStore[normalizedPath] = new TextEncoder().encode(data);
    this.persistEntry(normalizedPath, this.fileStore[normalizedPath]);
    this.mirrorEntryToDevServer(normalizedPath, this.fileStore[normalizedPath]);
    return true;
  }

  writeBlob(path: string, data: Blob): void {
    const normalizedPath = this.normalizePath(path);
    this.revokeObjectUrl(normalizedPath);
    this.fileStore[normalizedPath] = data;
    this.cacheBlobBytes(normalizedPath, data);
    this.persistEntry(normalizedPath, data);
    this.mirrorEntryToDevServer(normalizedPath, data);
  }

  writeBytes(path: string, data: Uint8Array, contentType = 'application/octet-stream'): boolean {
    const normalizedPath = this.normalizePath(path);
    const bytes = new Uint8Array(data);
    this.revokeObjectUrl(normalizedPath);
    this.byteStore[normalizedPath] = bytes;
    this.fileStore[normalizedPath] = new Blob([bytes], { type: contentType });
    this.persistEntry(normalizedPath, this.fileStore[normalizedPath]);
    this.mirrorEntryToDevServer(normalizedPath, this.fileStore[normalizedPath]);
    return true;
  }

  deleteFile(path: string): boolean {
    const normalizedPath = this.normalizePath(path);
    this.pathsDeletedDuringHydration?.add(normalizedPath);
    if (this.deleteExactPath(normalizedPath)) {
      return true;
    }

    const directoryPrefix = normalizedPath.endsWith('/') ? normalizedPath : normalizedPath + '/';
    let didDelete = false;
    for (const filePath of Object.keys(this.fileStore)) {
      if (filePath.startsWith(directoryPrefix)) {
        this.deleteExactPath(filePath);
        didDelete = true;
      }
    }
    this.deletePersistedDirectory(normalizedPath);
    return didDelete;
  }

  private deleteExactPath(path: string): boolean {
    if (path in this.fileStore) {
      this.revokeObjectUrl(path);
      delete this.fileStore[path];
      delete this.byteStore[path];
      this.deletePersistedEntry(path);
      this.deleteDevServerMirror(path);
      return true;
    }
    return false;
  }

  fileExists(path: string): boolean {
    const normalizedPath = this.normalizePath(path);
    return normalizedPath in this.fileStore || this.isPackageAsset(normalizedPath);
  }

  renameFile(oldPath: string, newPath: string): boolean {
    const normalizedOldPath = this.normalizePath(oldPath);
    const normalizedNewPath = this.normalizePath(newPath);
    if (normalizedOldPath in this.fileStore && !(normalizedNewPath in this.fileStore)) {
      this.revokeObjectUrl(normalizedNewPath);
      this.fileStore[normalizedNewPath] = this.fileStore[normalizedOldPath];
      if (this.byteStore[normalizedOldPath]) {
        this.byteStore[normalizedNewPath] = this.byteStore[normalizedOldPath];
      }
      if (this.objectUrlStore[normalizedOldPath]) {
        this.objectUrlStore[normalizedNewPath] = this.objectUrlStore[normalizedOldPath];
        delete this.objectUrlStore[normalizedOldPath];
      }
      delete this.fileStore[normalizedOldPath];
      delete this.byteStore[normalizedOldPath];
      this.deletePersistedEntry(normalizedOldPath);
      this.persistEntry(normalizedNewPath, this.fileStore[normalizedNewPath]);
      this.mirrorEntryToDevServer(normalizedNewPath, this.fileStore[normalizedNewPath]);
      this.deleteDevServerMirror(normalizedOldPath);
      return true;
    }
    return false;
  }

  getAllFileNames(): string[] {
    return [...new Set([...Object.keys(this.fileStore), ...Object.keys(this.packageAssetUrlStore)])];
  }

  clear(): void {
    this.pathsDeletedDuringHydration?.add('');
    const paths = Object.keys(this.fileStore);
    Object.keys(this.objectUrlStore).forEach((path) => this.revokeObjectUrl(path));
    paths.forEach((path) => this.deleteDevServerMirror(path));
    this.fileStore = {};
    this.byteStore = {};
    this.clearPersistedEntries();
  }

  resolveUri(path: string): string {
    const normalizedPath = this.normalizePath(path);
    const file = this.fileStore[normalizedPath];
    if (!file) return this.packageAssetUrlStore[normalizedPath] ?? this.resolvePackageRelativeUri(normalizedPath);

    if (!this.objectUrlStore[normalizedPath] && canCreateObjectUrl()) {
      const blob = this.isTextEntry(file) ? new Blob([file.data], { type: file.contentType }) : file;
      this.objectUrlStore[normalizedPath] = URL.createObjectURL(blob);
    }

    return this.objectUrlStore[normalizedPath] ?? path;
  }

  resolveHttpUri(path: string): string {
    const httpPath = this.toHttpPath(this.normalizePath(path));
    if (!httpPath) return path;
    const origin = this.getOrigin();
    return origin ? origin + httpPath : this.resolveUri(path);
  }

  readBytes(path: string): Uint8Array | null {
    const normalizedPath = this.normalizePath(path);
    const cached = this.byteStore[normalizedPath];
    if (cached) return cached;

    const file = this.fileStore[normalizedPath];
    if (this.isTextEntry(file)) {
      const bytes = new TextEncoder().encode(file.data);
      this.byteStore[normalizedPath] = bytes;
      return bytes;
    }
    if (!file && this.isPackageAsset(normalizedPath)) {
      const bytes = this.readPackageAssetBytes(normalizedPath);
      if (bytes) {
        this.byteStore[normalizedPath] = bytes;
      }
      return bytes;
    }
    return null;
  }

  getFileSize(path: string): number | undefined {
    const normalizedPath = this.normalizePath(path);
    const cached = this.byteStore[normalizedPath];
    if (cached) return cached.length;

    const file = this.fileStore[normalizedPath];
    if (this.isTextEntry(file)) {
      const bytes = new TextEncoder().encode(file.data);
      this.byteStore[normalizedPath] = bytes;
      return bytes.length;
    }
    if (file instanceof Blob) {
      return file.size;
    }
    if (this.isPackageAsset(normalizedPath)) {
      const bytes = this.readPackageAssetBytes(normalizedPath);
      if (bytes) {
        this.byteStore[normalizedPath] = bytes;
        return bytes.length;
      }
    }
    return undefined;
  }

  private revokeObjectUrl(path: string): void {
    const objectUrl = this.objectUrlStore[path];
    if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
    delete this.objectUrlStore[path];
  }

  private isTextEntry(file: WebFileEntry | undefined): file is WebTextFileEntry {
    return !!file && !(file instanceof Blob);
  }

  private mirrorEntryToDevServer(path: string, entry: WebFileEntry): void {
    const httpPath = this.toHttpPath(path);
    const origin = this.getOrigin();
    if (!httpPath || !origin || typeof fetch !== 'function') return;
    const contentType = this.getEntryContentType(path, entry);
    const url = origin + httpPath + '?contentType=' + encodeURIComponent(contentType);

    fetch(url, {
      method: 'PUT',
      body: this.isTextEntry(entry) ? new TextEncoder().encode(entry.data) : entry,
    }).catch(() => {
      // Dev HTTP mirroring is best-effort; runtime reads still use the browser filesystem.
    });
  }

  private deleteDevServerMirror(path: string): void {
    const httpPath = this.toHttpPath(path);
    const origin = this.getOrigin();
    if (!httpPath || !origin || typeof fetch !== 'function') return;
    fetch(origin + httpPath, { method: 'DELETE' }).catch(() => undefined);
  }

  private toHttpPath(path: string): string | undefined {
    if (!this.isHttpExposedVolume(path)) return undefined;
    const volumeIndex = path.indexOf(':/');
    const volume = path.substring(0, volumeIndex);
    const filePath = path.substring(volumeIndex + 2).split('/').map(encodeURIComponent).join('/');
    return WEB_FILE_SYSTEM_HTTP_PREFIX + volume + '/' + filePath;
  }

  private isHttpExposedVolume(path: string): boolean {
    return path.startsWith('tmp:/') || path.startsWith('cachefs:/') || path.startsWith('common:/');
  }

  private getOrigin(): string {
    if (typeof location !== 'undefined' && location.origin && location.origin !== 'null' && location.protocol !== 'file:') {
      return location.origin;
    }
    return '';
  }

  private getEntryContentType(path: string, entry: WebFileEntry): string {
    if (path.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
    return this.isTextEntry(entry) ? entry.contentType : entry.type || 'application/octet-stream';
  }

  private normalizePath(path: string): string {
    if (path.startsWith('/tmp/')) return 'tmp:/' + path.substring('/tmp/'.length);
    if (path.startsWith('/cachefs/')) return 'cachefs:/' + path.substring('/cachefs/'.length);
    if (path.startsWith('/common/')) return 'common:/' + path.substring('/common/'.length);
    return path;
  }

  private isPackageAsset(path: string): boolean {
    return path in this.packageAssetUrlStore;
  }

  private resolvePackageRelativeUri(path: string): string {
    return resolveWebPackageRelativeUri(path);
  }

  private readPackageAssetText(path: string): string | null {
    try {
      const requestUrl = this.packageAssetUrlStore[path] ?? this.resolvePackageRelativeUri(path);
      const inlinedBytes = decodeDataUriBytes(requestUrl);
      if (inlinedBytes) {
        return new TextDecoder().decode(inlinedBytes);
      }
      const xhr = new XMLHttpRequest();
      xhr.open('GET', requestUrl, false);
      xhr.overrideMimeType('text/plain; charset=utf-8');
      xhr.send(null);
      return isSuccessfulWebFileRequest(xhr, requestUrl) ? xhr.responseText : null;
    } catch {
      return null;
    }
  }

  private readPackageAssetBytes(path: string): Uint8Array | null {
    try {
      const requestUrl = this.packageAssetUrlStore[path] ?? this.resolvePackageRelativeUri(path);
      const inlinedBytes = decodeDataUriBytes(requestUrl);
      if (inlinedBytes) {
        return inlinedBytes;
      }
      const xhr = new XMLHttpRequest();
      xhr.open('GET', requestUrl, false);
      xhr.overrideMimeType('text/plain; charset=x-user-defined');
      xhr.send(null);
      if (!isSuccessfulWebFileRequest(xhr, requestUrl)) return null;
      const bytes = new Uint8Array(xhr.responseText.length);
      for (let i = 0; i < xhr.responseText.length; i++) {
        bytes[i] = xhr.responseText.charCodeAt(i) & 0xff;
      }
      return bytes;
    } catch {
      return null;
    }
  }

  private hydrateFromBrowserStorage(): Promise<void> {
    return this.openDatabase()
      .then((db) => {
        if (!db) return;
        return new Promise<void>((resolve) => {
          const transaction = db.transaction(WEB_FILE_SYSTEM_STORE_NAME, 'readonly');
          const byteReads: Promise<void>[] = [];
          const request = transaction.objectStore(WEB_FILE_SYSTEM_STORE_NAME).getAll();
          request.onsuccess = () => {
            const records = Array.isArray(request.result) ? request.result as PersistedWebFileRecord[] : [];
            const deletedPaths = [...(this.pathsDeletedDuringHydration ?? [])];
            for (const record of records) {
              if (!record.path || record.path in this.fileStore) continue;
              if (deletedPaths.some(path => !path || record.path === path || record.path.startsWith(path.endsWith('/') ? path : path + '/'))) continue;
              if (record.kind === 'text' && typeof record.data === 'string') {
                this.fileStore[record.path] = { data: record.data, contentType: record.contentType || 'text/plain' };
                this.byteStore[record.path] = new TextEncoder().encode(record.data);
                this.mirrorEntryToDevServer(record.path, this.fileStore[record.path]);
              } else if (record.kind === 'blob' && record.data instanceof Blob) {
                this.fileStore[record.path] = record.data;
                byteReads.push(this.cacheBlobBytes(record.path, record.data));
                this.mirrorEntryToDevServer(record.path, record.data);
              }
            }
          };
          transaction.oncomplete = () => { void Promise.all(byteReads).then(() => resolve()); };
          transaction.onerror = () => resolve();
          transaction.onabort = () => resolve();
        });
      })
      .catch(() => {
        // Browser storage is best-effort; the in-memory filesystem remains authoritative for runtime calls.
      });
  }

  private persistEntry(path: string, _entry: WebFileEntry): void {
    this.queuePersistPath(path);
  }

  private deletePersistedEntry(path: string): void {
    this.pathsDeletedDuringHydration?.add(path);
    this.queuePersistPath(path);
  }

  private queuePersistPath(path: string): void {
    this.pendingPersistPaths.add(path);
    if (this.persistScheduled) return;
    this.persistScheduled = true;
    const pendingPaths = this.pendingPersistPaths;
    this.openDatabase().then(db => {
      const paths = [...pendingPaths];
      pendingPaths.clear();
      if (pendingPaths === this.pendingPersistPaths) this.persistScheduled = false;
      if (!db) return;
      const transaction = db.transaction(WEB_FILE_SYSTEM_STORE_NAME, 'readwrite');
      const store = transaction.objectStore(WEB_FILE_SYSTEM_STORE_NAME);
      for (const pendingPath of paths) {
        const entry = this.fileStore[pendingPath];
        if (entry) store.put(this.toPersistedRecord(pendingPath, entry));
        else store.delete(pendingPath);
      }
    }).catch(() => {
      this.persistScheduled = false;
      // Browser storage is best-effort; runtime still uses fileStore.
    });
  }

  private clearPersistedEntries(): void {
    // A clear separates batches so writes made afterwards remain after it.
    this.pendingPersistPaths = new Set<string>();
    this.persistScheduled = false;
    this.openDatabase()
      .then((db) => {
        if (!db) return;
        const transaction = db.transaction(WEB_FILE_SYSTEM_STORE_NAME, 'readwrite');
        transaction.objectStore(WEB_FILE_SYSTEM_STORE_NAME).clear();
      })
      .catch(() => {
        // Persistence is best-effort.
      });
  }

  private deletePersistedDirectory(path: string): void {
    this.openDatabase()
      .then((db) => {
        if (!db) return;
        const directoryPrefix = path.endsWith('/') ? path : path + '/';
        const transaction = db.transaction(WEB_FILE_SYSTEM_STORE_NAME, 'readwrite');
        const store = transaction.objectStore(WEB_FILE_SYSTEM_STORE_NAME);
        const request = store.openCursor(IDBKeyRange.bound(path, path + '\uffff'));
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          const record = cursor.value as PersistedWebFileRecord;
          if (record.path === path || record.path.startsWith(directoryPrefix)) {
            if (!(record.path in this.fileStore)) {
              cursor.delete();
            }
          }
          cursor.continue();
        };
      })
      .catch(() => {
        // Persistence is best-effort.
      });
  }

  private toPersistedRecord(path: string, entry: WebFileEntry): PersistedWebFileRecord {
    const volume = path.includes(':/') ? path.substring(0, path.indexOf(':/') + 1) : '';
    if (this.isTextEntry(entry)) {
      return {
        path,
        volume,
        kind: 'text',
        contentType: entry.contentType,
        size: new TextEncoder().encode(entry.data).length,
        updatedAt: Date.now(),
        data: entry.data,
      };
    }
    return {
      path,
      volume,
      kind: 'blob',
      contentType: entry.type,
      size: entry.size,
      updatedAt: Date.now(),
      data: entry,
    };
  }

  private cacheBlobBytes(path: string, blob: Blob): Promise<void> {
    if (typeof blob.arrayBuffer !== 'function') {
      return Promise.resolve();
    }
    return blob.arrayBuffer()
      .then((buffer) => {
        if (this.fileStore[path] === blob) this.byteStore[path] = new Uint8Array(buffer);
      })
      .catch(() => {
        // Byte preview is best-effort; object URL resolution still works without this cache.
      });
  }

  private openDatabase(): Promise<IDBDatabase | undefined> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(undefined);
        return;
      }

      const request = indexedDB.open(WEB_FILE_SYSTEM_DB_NAME, WEB_FILE_SYSTEM_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(WEB_FILE_SYSTEM_STORE_NAME)) {
          const store = db.createObjectStore(WEB_FILE_SYSTEM_STORE_NAME, { keyPath: 'path' });
          store.createIndex('volume', 'volume');
          store.createIndex('kind', 'kind');
          store.createIndex('updatedAt', 'updatedAt');
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
      request.onblocked = () => resolve(undefined);
    });
    return this.dbPromise;
  }
}

export function resolveWebPackageRelativeUri(path: string): string {
  if (!path.startsWith('pkg:/')) return path;
  const relativePath = path.substring('pkg:/'.length).replace(/^\/+/, '');
  const baseUri = typeof document !== 'undefined' ? document.baseURI : undefined;
  if (!baseUri) return relativePath;
  try {
    return new URL(relativePath, baseUri).href;
  } catch {
    return relativePath;
  }
}
