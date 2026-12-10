import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebFileSystem } from './WebFileSystem';

function createStorage(deferHydration = false) {
  const records = new Map<string, unknown>();
  const transactions: IDBTransaction[] = [];
  let supplyHydration!: (complete: () => void) => void;
  let nextHydration = new Promise<() => void>(resolve => { supplyHydration = resolve; });
  vi.stubGlobal('IDBKeyRange', { bound: (lower: string, upper: string) => ({ lower, upper }) });
  const store = {
    put: vi.fn((record: { path: string }) => { records.set(record.path, record); return {} as IDBRequest<IDBValidKey>; }),
    delete: vi.fn((path: IDBValidKey) => { records.delete(String(path)); return {} as IDBRequest<undefined>; }),
    clear: vi.fn(() => { records.clear(); return {} as IDBRequest<undefined>; }),
    getAll: () => {
      const transaction = transactions[transactions.length - 1];
      const request = { result: [...records.values()] } as IDBRequest<unknown[]>;
      const complete = () => {
        request.onsuccess?.call(request, new Event('success'));
        transaction.oncomplete?.call(transaction, new Event('complete'));
      };
      if (deferHydration) supplyHydration(complete);
      else queueMicrotask(complete);
      return request;
    },
    openCursor: (range: { lower: string; upper: string }) => {
      const keys = [...records.keys()].filter(key => key >= range.lower && key <= range.upper).sort();
      const request = {} as IDBRequest<IDBCursorWithValue | null>;
      let index = 0;
      const advance = () => {
        const key = keys[index++];
        Object.defineProperty(request, 'result', { configurable: true, value: key === undefined ? null : {
          value: records.get(key),
          delete: () => records.delete(key),
          continue: () => queueMicrotask(advance),
        } });
        request.onsuccess?.call(request, new Event('success'));
      };
      queueMicrotask(advance);
      return request;
    },
  } as unknown as IDBObjectStore;
  const db = {
    transaction: () => {
      const transaction = { objectStore: () => store } as IDBTransaction;
      transactions.push(transaction);
      return transaction;
    },
  } as unknown as IDBDatabase;
  vi.stubGlobal('indexedDB', {
    open: () => {
      const request = { result: db } as IDBOpenDBRequest;
      queueMicrotask(() => request.onsuccess?.call(request, new Event('success')));
      return request;
    },
  });
  return {
    transactions, records, store,
    whenHydrationRequested: () => nextHydration.then(() => undefined),
    finishHydration: async () => {
      const complete = await nextHydration;
      nextHydration = new Promise<() => void>(resolve => { supplyHydration = resolve; });
      complete();
    },
  };
}

describe('browser asset cache persistence', () => {
  it.each(['file', 'directory', 'clear', 'rename'])('does not resurrect persisted files after an early %s', async (operation) => {
    const storage = createStorage(true);
    const oldPath = 'cachefs:/theme/old.txt';
    storage.records.set(oldPath, { path: oldPath, kind: 'text', data: 'old' });
    const files = new WebFileSystem();
    await storage.whenHydrationRequested();
    if (operation === 'file') files.deleteFile(oldPath);
    if (operation === 'directory') files.deleteFile('cachefs:/theme');
    if (operation === 'clear') files.clear();
    if (operation === 'rename') {
      files.writeFile(oldPath, 'replacement');
      files.renameFile(oldPath, 'cachefs:/theme/renamed.txt');
    }
    files.writeFile('cachefs:/theme/new.txt', 'new');
    await storage.finishHydration();
    await files.whenReady();
    expect(files.fileExists(oldPath)).toBe(false);
    expect(storage.records.has(oldPath)).toBe(false);
    expect(files.readFile('cachefs:/theme/new.txt')).toBe('new');

    const reloaded = new WebFileSystem();
    await storage.finishHydration();
    await reloaded.whenReady();
    expect(reloaded.fileExists(oldPath)).toBe(false);
    expect(reloaded.readFile('cachefs:/theme/new.txt')).toBe('new');
    if (operation === 'rename') expect(reloaded.readFile('cachefs:/theme/renamed.txt')).toBe('replacement');
  });

  it('keeps writes made after a clear in their original persistence order', async () => {
    const { records } = createStorage();
    const files = new WebFileSystem();
    await files.whenReady();
    files.writeFile('cachefs:/old', 'old');
    files.clear();
    files.writeFile('cachefs:/new', 'new');
    await Promise.resolve();
    expect(records.has('cachefs:/old')).toBe(false);
    expect(records.get('cachefs:/new')).toMatchObject({ data: 'new' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as Record<string, unknown>).__hosannaWebFileSystem;
  });

  it('batches extracted files and their marker, and waits for storage completion', async () => {
    const { transactions, records, store } = createStorage();
    const files = new WebFileSystem();
    await files.whenReady();
    files.writeBytes('cachefs:/theme/font.ttf.partial', new Uint8Array([1, 2, 3]));
    files.renameFile('cachefs:/theme/font.ttf.partial', 'cachefs:/theme/font.ttf');
    files.writeFile('cachefs:/theme/_version', 'v1');
    let committed = false;
    const completion = files.whenWritesComplete().then(() => { committed = true; });
    await Promise.resolve();
    expect(transactions).toHaveLength(3); // hydration, one batch, completion fence
    expect(store.put).toHaveBeenCalledTimes(2);
    expect(records.has('cachefs:/theme/font.ttf.partial')).toBe(false);
    expect(records.get('cachefs:/theme/_version')).toMatchObject({ data: 'v1' });
    expect(committed).toBe(false);
    const fence = transactions[2];
    fence.oncomplete?.call(fence, new Event('complete'));
    await completion;
    expect(committed).toBe(true);
  });
});
