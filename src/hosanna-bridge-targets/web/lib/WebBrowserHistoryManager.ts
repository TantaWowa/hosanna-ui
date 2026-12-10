// hs:exclude-from-platform roku
import type {
  BrowserHistoryAction,
  BrowserHistoryEntry,
  BrowserHistoryListener,
  BrowserHistorySnapshot,
  IBrowserHistoryManager,
} from '@hs-src/hosanna-bridge-lib/browser-history';
import { createServiceFailure, createServiceSuccess, type ServiceResult } from '@hs-src/hosanna-bridge-lib/system-services';

const STATE_KEY = '__hosannaBrowserHistory';

interface HistoryRecord {
  version: 1;
  session: string;
  index: number;
  entry: BrowserHistoryEntry;
}

/** One app-owned session, shared by native browser controls and development UI. */
export class WebBrowserHistoryManager implements IBrowserHistoryManager {
  private readonly host?: Window;
  private readonly session = `${Date.now()}-${Math.random()}`;
  private index = -1;
  private length = 0;
  private highestIndex = -1;
  private entry?: BrowserHistoryEntry;
  private pending = false;
  private action: BrowserHistoryAction = 'unavailable';
  private listening = false;
  private disposed = false;
  private readonly listeners = new Set<BrowserHistoryListener>();

  constructor(host?: Window) {
    this.host = host ?? (typeof window === 'undefined' ? undefined : window);
  }

  start(initial: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot> {
    if (!this.host || this.disposed) return createServiceFailure('unsupported');
    if (this.index >= 0) return this.getSnapshot();
    if (this.listening) return createServiceFailure('unavailable', 'The browser is outside this app history session.');
    try {
      // A document reload restores its route, but starts fresh toolbar bounds.
      // We cannot discover another document's forward entries from History.
      const restored = readRecord(this.host.history.state);
      const entry = cloneEntry(restored?.entry ?? initial);
      this.writeRecord(entry, 0, false);
      this.index = 0;
      this.length = 1;
      this.highestIndex = 0;
      this.entry = entry;
      this.action = 'start';
      this.host.addEventListener('popstate', this.onPopState);
      this.host.addEventListener('pagehide', this.onPageHide);
      this.listening = true;
      this.publish();
      return this.getSnapshot();
    } catch (error) {
      return createServiceFailure('nativeError', String(error));
    }
  }

  getSnapshot(): ServiceResult<BrowserHistorySnapshot> {
    if (!this.host || this.disposed) return createServiceFailure('unsupported');
    return createServiceSuccess(this.snapshot());
  }

  push(entry: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot> {
    return this.write(entry, true);
  }

  replace(entry: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot> {
    return this.write(entry, false);
  }

  back(): ServiceResult {
    return this.traverse(-1);
  }

  forward(): ServiceResult {
    return this.traverse(1);
  }

  addListener(listener: BrowserHistoryListener): ServiceResult<() => void> {
    if (!this.host || this.disposed) return createServiceFailure('unsupported');
    this.listeners.add(listener);
    try {
      listener(this.snapshot());
    } catch (error) {
      this.listeners.delete(listener);
      return createServiceFailure('nativeError', String(error));
    }
    return createServiceSuccess(() => { this.listeners.delete(listener); });
  }

  dispose(): void {
    this.host?.removeEventListener('popstate', this.onPopState);
    this.host?.removeEventListener('pagehide', this.onPageHide);
    this.listeners.clear();
    this.disposed = true;
  }

  private write(value: BrowserHistoryEntry, push: boolean): ServiceResult<BrowserHistorySnapshot> {
    if (!this.host || this.disposed) return createServiceFailure('unsupported');
    if (this.index < 0 || this.pending || !this.ownsCurrentEntry()) {
      return createServiceFailure('unavailable', 'Start app history and wait for any pending traversal before navigating.');
    }
    try {
      const entry = cloneEntry(value);
      const index = this.index + (push ? 1 : 0);
      this.writeRecord(entry, index, push);
      this.index = index;
      if (push) {
        this.length = index + 1;
        this.highestIndex = index;
      }
      this.entry = entry;
      this.action = push ? 'push' : 'replace';
      this.publish();
      return this.getSnapshot();
    } catch (error) {
      return createServiceFailure('nativeError', String(error));
    }
  }

  private traverse(delta: number): ServiceResult {
    if (!this.host || this.disposed) return createServiceFailure('unsupported');
    const destination = this.index + delta;
    if (this.pending || this.index < 0 || destination < 0 || destination >= this.length || !this.ownsCurrentEntry()) {
      return createServiceFailure('unavailable', 'No app history entry is available in that direction.');
    }
    this.pending = true;
    this.action = 'pending';
    this.publish();
    if (this.disposed || !this.pending || !this.ownsCurrentEntry()) {
      return createServiceFailure('unavailable', 'App history changed before traversal.');
    }
    try {
      this.host.history.go(delta);
      return createServiceSuccess();
    } catch (error) {
      this.pending = false;
      this.action = 'unavailable';
      this.publish();
      return createServiceFailure('nativeError', String(error));
    }
  }

  private readonly onPopState = (event: PopStateEvent): void => {
    const record = readRecord(event.state);
    this.pending = false;
    if (!record || record.session !== this.session || record.index > this.highestIndex) {
      // Never trap the browser's own Back button at the app boundary or render
      // state belonging to another history owner.
      if (this.index >= 0) this.length = this.index + 1;
      this.index = -1;
      this.entry = undefined;
      this.action = 'unavailable';
    } else {
      this.action = record.index < this.index ? 'back' : 'forward';
      this.index = record.index;
      this.length = Math.max(this.length, this.index + 1);
      this.entry = cloneEntry(record.entry);
    }
    this.publish();
  };

  private readonly onPageHide = (): void => {
    // A document navigation may truncate forward entries. On BFCache return
    // only the managed prefix is known safe; native Forward remains browser-owned.
    if (this.index >= 0) this.length = this.index + 1;
    this.pending = false;
    this.publish();
  };

  private ownsCurrentEntry(): boolean {
    const record = readRecord(this.host?.history.state);
    return record?.session === this.session && record.index === this.index;
  }

  private writeRecord(entry: BrowserHistoryEntry, index: number, push: boolean): void {
    const history = this.host!.history;
    const previous: unknown = history.state;
    const state = previous && typeof previous === 'object' && !Array.isArray(previous)
      ? { ...previous } : {};
    const record: HistoryRecord = { version: 1, session: this.session, index, entry };
    // Preserve other state owners, and keep path, query and hash untouched.
    const next = { ...state, [STATE_KEY]: record };
    if (push) history.pushState(next, '');
    else history.replaceState(next, '');
  }

  private snapshot(): BrowserHistorySnapshot {
    const active = this.index >= 0 && this.ownsCurrentEntry();
    return {
      started: active,
      entry: active && this.entry ? cloneEntry(this.entry) : undefined,
      index: active ? this.index : -1,
      length: this.length,
      canGoBack: active && !this.pending && this.index > 0,
      canGoForward: active && !this.pending && this.index + 1 < this.length,
      pending: this.pending,
      action: this.action,
    };
  }

  private publish(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(this.snapshot());
      } catch (error) {
        console.warn('[WebBrowserHistoryManager] Listener failed:', error);
      }
    }
  }
}

function cloneEntry(entry: BrowserHistoryEntry): BrowserHistoryEntry {
  if (typeof entry?.route !== 'string' || entry.route.trim() === '') {
    throw new Error('Browser history entries require a non-empty route.');
  }
  // JSON is the shared bridge contract; copying prevents callers/listeners from
  // changing an entry after it has been recorded in browser history.
  return JSON.parse(JSON.stringify({ route: entry.route, state: entry.state })) as BrowserHistoryEntry;
}

function readRecord(state: unknown): HistoryRecord | undefined {
  if (!state || typeof state !== 'object') return undefined;
  const record = (state as Record<string, unknown>)[STATE_KEY] as Partial<HistoryRecord> | undefined;
  if (!record || record.version !== 1 || typeof record.session !== 'string' ||
      typeof record.index !== 'number' || !Number.isInteger(record.index) || record.index < 0 ||
      typeof record.entry?.route !== 'string' || record.entry.route.trim() === '') return undefined;
  return record as HistoryRecord;
}
