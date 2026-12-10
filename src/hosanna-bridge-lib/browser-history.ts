import type { JsonData } from '@hs-src/hosanna-bridge-core/brs-api';
import { createServiceFailure, ServiceResult } from './system-services';

/** Application route and JSON-serializable state, independent of a view instance. */
export interface BrowserHistoryEntry {
  route: string;
  state?: JsonData;
}

export type BrowserHistoryAction = 'start' | 'push' | 'replace' | 'back' | 'forward' | 'pending' | 'unavailable';

export interface BrowserHistorySnapshot {
  started: boolean;
  entry?: BrowserHistoryEntry;
  /** Zero-based position in the app-owned session; -1 before start or outside it. */
  index: number;
  length: number;
  canGoBack: boolean;
  canGoForward: boolean;
  pending: boolean;
  action: BrowserHistoryAction;
}

export type BrowserHistoryListener = (snapshot: BrowserHistorySnapshot) => void;

/**
 * Opt-in, same-document browser history. Resolve the `browserHistoryManager`
 * service. Render `snapshot.entry` from a listener; never push from that listener.
 * Routes are app identifiers, not URLs, so preview/deep-link launch URLs survive.
 * NavController remains independent: an app chooses how a route becomes views.
 */
export interface IBrowserHistoryManager {
  /** Idempotent for this application session; preserves an existing current entry. */
  start(initial: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot>;
  getSnapshot(): ServiceResult<BrowserHistorySnapshot>;
  push(entry: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot>;
  replace(entry: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot>;
  /** Accepted traversal completes asynchronously through the listener. */
  back(): ServiceResult;
  forward(): ServiceResult;
  /** Immediately receives the current snapshot; call the returned remover on release. */
  addListener(listener: BrowserHistoryListener): ServiceResult<() => void>;
}

export class UnsupportedBrowserHistoryManager implements IBrowserHistoryManager {
  start(_initial: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot> {
    return createServiceFailure('unsupported');
  }
  getSnapshot(): ServiceResult<BrowserHistorySnapshot> {
    return createServiceFailure('unsupported');
  }
  push(_entry: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot> {
    return createServiceFailure('unsupported');
  }
  replace(_entry: BrowserHistoryEntry): ServiceResult<BrowserHistorySnapshot> {
    return createServiceFailure('unsupported');
  }
  back(): ServiceResult {
    return createServiceFailure('unsupported');
  }
  forward(): ServiceResult {
    return createServiceFailure('unsupported');
  }
  addListener(_listener: BrowserHistoryListener): ServiceResult<() => void> {
    return createServiceFailure('unsupported');
  }
}
