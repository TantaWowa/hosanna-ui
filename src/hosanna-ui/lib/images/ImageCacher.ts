import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { AsyncCommand } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HttpDownloadFileArgs, HttpDownloadFileResult } from '@hs-src/hosanna-ui/async/http-commands-api';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import {
  getImageCacheItemId,
  getImageCacheItemUrl,
  getImageCachePath,
  getImageCacheScopeDir,
  normalizeImageCacheBaseDir,
} from './ImageCachePathUtils';
import {
  DEFAULT_IMAGE_CACHE_PRELOAD_RADIUS,
  ImageCacheEntry,
  ImageCacheIndexResult,
  ImageCacherConfigureArgs,
  ImageCachePreloadWindow,
} from './ImageCacherTypes';

interface InFlightDownload<TItem> {
  promise: HsPromise<ImageCacheEntry<TItem>>;
  token: number;
}

export class ImageCacher {
  @inject({ eager: true }) private fileManager!: FileManager;

  private inFlightByKey: Record<string, InFlightDownload<unknown>> = {};
  private inFlightToken = 0;

  configure<TItem>(args: ImageCacherConfigureArgs<TItem>): ImageCacheSession<TItem> {
    return new ImageCacheSession<TItem>(this, this.fileManager, args);
  }

  getInFlight<TItem>(key: string): HsPromise<ImageCacheEntry<TItem>> | undefined {
    return this.inFlightByKey[key]?.promise as HsPromise<ImageCacheEntry<TItem>> | undefined;
  }

  setInFlight<TItem>(key: string, promise: HsPromise<ImageCacheEntry<TItem>>): void {
    this.inFlightToken++;
    const token = this.inFlightToken;
    this.inFlightByKey[key] = { promise: promise as HsPromise<ImageCacheEntry<unknown>>, token };
    promise.finally(() => {
      if (this.inFlightByKey[key]?.token === token) {
        delete this.inFlightByKey[key];
      }
    });
  }
}

export class ImageCacheSession<TItem = unknown> {
  private items: TItem[] = [];
  private entriesById: Record<string, ImageCacheEntry<TItem>> = {};
  private entryIdsByIndex: string[] = [];
  private entryIdByItemKey: Record<string, string> = {};
  private scope: string;
  private urlPath: string;
  private idPath: string;
  private baseDir: string;
  private preloadAhead: number;
  private preloadBehind: number;
  private wrapAroundPreload: boolean;
  private taskId?: string;

  constructor(
    private imageCacher: ImageCacher,
    private fileManager: FileManager,
    args: ImageCacherConfigureArgs<TItem>
  ) {
    this.scope = args.scope;
    this.urlPath = args.urlPath;
    this.idPath = args.idPath ?? 'id';
    this.baseDir = normalizeImageCacheBaseDir(args.baseDir);
    this.preloadAhead = args.preloadAhead ?? args.preloadRadius ?? DEFAULT_IMAGE_CACHE_PRELOAD_RADIUS;
    this.preloadBehind = args.preloadBehind ?? args.preloadRadius ?? DEFAULT_IMAGE_CACHE_PRELOAD_RADIUS;
    this.wrapAroundPreload = args.wrapAroundPreload ?? true;
    this.taskId = args.taskId;
    this.setItems(args.items ?? []);
  }

  setItems(items: TItem[]): void {
    this.items = items ?? [];
    this.entriesById = {};
    this.entryIdsByIndex = [];
    this.entryIdByItemKey = {};
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const id = this.resolveId(item, i);
      const sourceUrl = this.resolveUrl(item);
      const storagePath = getImageCachePath(this.scope, id, sourceUrl, this.baseDir);
      this.entriesById[id] = {
        id,
        scope: this.scope,
        item,
        sourceUrl,
        storagePath,
        uri: '',
        state: 'idle',
      };
      this.entryIdsByIndex[i] = id;
      const itemKey = this.getItemLookupKey(item);
      if (itemKey) {
        this.entryIdByItemKey[itemKey] = id;
      }
    }
  }

  setIndex(index: number): HsPromise<ImageCacheIndexResult<TItem>> {
    return this.ensureAround(index);
  }

  ensureAround(index: number, window?: ImageCachePreloadWindow | number): HsPromise<ImageCacheIndexResult<TItem>> {
    const requested = this.getWindowEntries(index, this.resolvePreloadWindow(window));
    if (requested.length === 0) {
      return HsPromise.resolve(this.toIndexResult(index, []));
    }

    return this.fileManager.statMany({ paths: requested.map((entry) => entry.storagePath) }, this.taskId)
      .then((statResult) => {
        const existingByPath: Record<string, boolean> = {};
        for (const file of statResult.files) {
          existingByPath[file.path] = file.exists === true;
        }

        const promises: HsPromise<ImageCacheEntry<TItem>>[] = [];
        for (const entry of requested) {
          if (existingByPath[entry.storagePath]) {
            entry.state = 'ready';
            entry.error = undefined;
            entry.uri = this.toPosterUri(entry.storagePath);
            promises.push(HsPromise.resolve(entry));
          } else {
            promises.push(this.ensureEntry(entry));
          }
        }
        return HsPromise.all(promises as unknown as readonly HsPromise<ImageCacheEntry<TItem>>[])
          .then(() => this.toIndexResult(index, requested));
      });
  }

  getEntryAt(index: number): ImageCacheEntry<TItem> | undefined {
    const id = this.entryIdsByIndex[index];
    return id ? this.entriesById[id] : undefined;
  }

  getEntryById(id: string): ImageCacheEntry<TItem> | undefined {
    return this.entriesById[id];
  }

  getExpectedPath(itemOrId: TItem | string): string | undefined {
    return this.getEntry(itemOrId)?.storagePath;
  }

  getReadyUri(itemOrId: TItem | string): string | undefined {
    const entry = this.getEntry(itemOrId);
    return entry?.state === 'ready' ? entry.uri : undefined;
  }

  isReady(itemOrId: TItem | string): boolean {
    return this.getEntry(itemOrId)?.state === 'ready';
  }

  isPending(itemOrId: TItem | string): boolean {
    return this.getEntry(itemOrId)?.state === 'pending';
  }

  flush(): HsPromise<void> {
    return this.fileManager.clearDirectory({ path: getImageCacheScopeDir(this.scope, this.baseDir) }, this.taskId)
      .then(() => {
        for (const entry of Object.values(this.entriesById)) {
          entry.state = 'idle';
          entry.error = undefined;
          entry.uri = '';
        }
      });
  }

  dispose(): void {
    this.items = [];
    this.entriesById = {};
    this.entryIdsByIndex = [];
    this.entryIdByItemKey = {};
  }

  private ensureEntry(entry: ImageCacheEntry<TItem>): HsPromise<ImageCacheEntry<TItem>> {
    if (!entry.sourceUrl) {
      entry.state = 'failed';
      entry.error = 'Image url is required';
      entry.uri = '';
      return HsPromise.resolve(entry);
    }

    const key = this.getInFlightKey(entry);
    const inFlight = this.imageCacher.getInFlight<TItem>(key);
    if (inFlight) {
      entry.state = 'pending';
      return inFlight.then((result) => {
        this.copyEntryState(result, entry);
        return entry;
      });
    }

    entry.state = 'pending';
    entry.error = undefined;
    const promise = this.dispatchDownload(entry)
      .then((result) => {
        if (result.success) {
          entry.state = 'ready';
          entry.error = undefined;
          entry.uri = this.toPosterUri(entry.storagePath);
        } else {
          entry.state = 'failed';
          entry.error = result.error ?? 'Image download failed';
          entry.uri = '';
        }
        return entry;
      })
      .catch((reason) => {
        entry.state = 'failed';
        entry.error = this.getErrorMessage(reason);
        entry.uri = '';
        return entry;
      });
    this.imageCacher.setInFlight(key, promise);
    return promise;
  }

  private dispatchDownload(entry: ImageCacheEntry<TItem>): HsPromise<HttpDownloadFileResult> {
    if (!Http.DownloadFile) {
      return HsPromise.reject({
        url: entry.sourceUrl,
        path: entry.storagePath,
        success: false,
        error: 'Http.DownloadFile is missing from generated async commands. Regenerate async command metadata and reload the app.',
      } as HttpDownloadFileResult);
    }
    const asyncCommand = new AsyncCommand();
    if (this.taskId) {
      asyncCommand.taskId = this.taskId;
    }
    asyncCommand.dispatch(Http.DownloadFile, {
      url: entry.sourceUrl,
      path: entry.storagePath,
    } as HttpDownloadFileArgs);
    return asyncCommand.promise as HsPromise<HttpDownloadFileResult>;
  }

  private toIndexResult(index: number, requested: ImageCacheEntry<TItem>[]): ImageCacheIndexResult<TItem> {
    return {
      index,
      current: this.getEntryAt(index),
      requested,
      ready: requested.filter((entry) => entry.state === 'ready'),
      pending: requested.filter((entry) => entry.state === 'pending'),
      failed: requested.filter((entry) => entry.state === 'failed'),
    };
  }

  private getWindowEntries(index: number, window: Required<ImageCachePreloadWindow>): ImageCacheEntry<TItem>[] {
    if (this.wrapAroundPreload) {
      return this.getWrappedWindowEntries(index, window);
    }
    const start = Math.max(0, index - Math.max(0, window.behind));
    const endIndex = Math.min(this.items.length - 1, index + Math.max(0, window.ahead));
    const entries: ImageCacheEntry<TItem>[] = [];
    for (let i = start; i <= endIndex; i++) {
      const entry = this.getEntryAt(i);
      if (entry) {
        entries.push(entry);
      }
    }
    return entries;
  }

  private getWrappedWindowEntries(index: number, window: Required<ImageCachePreloadWindow>): ImageCacheEntry<TItem>[] {
    const itemCount = this.items.length;
    if (itemCount === 0) {
      return [];
    }
    const entries: ImageCacheEntry<TItem>[] = [];
    const seenIndexes: Record<number, boolean> = {};
    const startOffset = -Math.max(0, window.behind);
    const endOffset = Math.max(0, window.ahead);
    for (let offset = startOffset; offset <= endOffset; offset++) {
      const wrappedIndex = ((index + offset) % itemCount + itemCount) % itemCount;
      if (seenIndexes[wrappedIndex]) {
        continue;
      }
      const entry = this.getEntryAt(wrappedIndex);
      if (entry) {
        entries.push(entry);
        seenIndexes[wrappedIndex] = true;
      }
    }
    return entries;
  }

  private getEntry(itemOrId: TItem | string): ImageCacheEntry<TItem> | undefined {
    if (typeof itemOrId === 'string') {
      return this.entriesById[itemOrId];
    }
    const itemKey = this.getItemLookupKey(itemOrId);
    if (itemKey) {
      const id = this.entryIdByItemKey[itemKey];
      if (id) return this.entriesById[id];
    }
    const id = this.resolveId(itemOrId, -1);
    return this.entriesById[id];
  }

  private getItemLookupKey(item: TItem): string {
    if (item && typeof item === 'object') {
      const keyedItem = item as { _hid?: unknown };
      const hid = keyedItem._hid;
      if (typeof hid === 'string' && hid.length > 0) {
        return hid;
      }
    }
    const id = getImageCacheItemId(item, this.idPath);
    if (id.length > 0) {
      return id;
    }
    return '';
  }

  private resolveId(item: TItem, index: number): string {
    const id = getImageCacheItemId(item, this.idPath);
    if (id.length > 0) {
      return id;
    }
    return index >= 0 ? 'item-' + index : '';
  }

  private resolveUrl(item: TItem): string {
    return getImageCacheItemUrl(item, this.urlPath);
  }

  private toPosterUri(path: string): string {
    return path;
  }

  private getInFlightKey(entry: ImageCacheEntry<TItem>): string {
    return entry.storagePath;
  }

  private copyEntryState(from: ImageCacheEntry<TItem>, target: ImageCacheEntry<TItem>): void {
    target.state = from.state;
    target.error = from.error;
    target.uri = from.uri;
  }

  private getErrorMessage(reason: unknown): string {
    if (reason && typeof reason === 'object' && 'error' in reason) {
      return String((reason as { error?: unknown }).error);
    }
    return String(reason);
  }

  private resolvePreloadWindow(window?: ImageCachePreloadWindow | number): Required<ImageCachePreloadWindow> {
    if (typeof window === 'number') {
      return { behind: window, ahead: window };
    }
    return {
      behind: window?.behind ?? this.preloadBehind,
      ahead: window?.ahead ?? this.preloadAhead,
    };
  }
}
