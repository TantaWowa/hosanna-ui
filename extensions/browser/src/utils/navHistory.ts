import { useNavStore } from '../store/nav-store';
import { NavTab } from '../types/store';
import { isNavHistoryState, NAV_HISTORY_STATE_V, type NavHistoryState } from './navHistoryState';

export { NAV_HISTORY_STATE_V, type NavHistoryState };

let currentIdx = 0;
let maxIdx = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

export function getNavHistorySnapshot(): { canGoBack: boolean; canGoForward: boolean } {
  return {
    canGoBack: currentIdx > 0,
    canGoForward: currentIdx < maxIdx,
  };
}

export function subscribeNavHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let navHistoryInitialized = false;

/** Call once on app mount: seeds browser history so Back/Forward and idx tracking work. Idempotent (React StrictMode safe). */
export function initNavHistory(): void {
  if (navHistoryInitialized) return;
  navHistoryInitialized = true;
  const tab = useNavStore.getState().activeTab;
  currentIdx = 0;
  maxIdx = 0;
  const state: NavHistoryState = { v: NAV_HISTORY_STATE_V, tab, idx: 0 };
  window.history.replaceState(state, '', window.location.href);
  notify();
}

/**
 * User-driven tab change: pushes a new history entry and updates the nav store.
 * Do not use for programmatic jumps (use store setActiveTab instead).
 */
export function navigateToTab(tab: NavTab): void {
  if (tab === useNavStore.getState().activeTab) return;
  const newIdx = currentIdx + 1;
  const state: NavHistoryState = { v: NAV_HISTORY_STATE_V, tab, idx: newIdx };
  window.history.pushState(state, '', window.location.href);
  currentIdx = newIdx;
  maxIdx = newIdx;
  useNavStore.setState({ activeTab: tab });
  notify();
}

export function handleNavPopState(event: PopStateEvent): void {
  const s = event.state;
  if (!isNavHistoryState(s)) return;
  currentIdx = s.idx;
  useNavStore.setState({ activeTab: s.tab });
  notify();
}

/** Test-only: reset module counters and listeners (does not touch window.history). */
export function __resetNavHistoryForTests(): void {
  navHistoryInitialized = false;
  currentIdx = 0;
  maxIdx = 0;
  listeners.clear();
}

/** Test-only: read internal idx (for unit tests). */
export function __getNavHistoryIdxForTests(): { currentIdx: number; maxIdx: number } {
  return { currentIdx, maxIdx };
}

/** Test-only: set idx (for simulating popstate without full history). */
export function __setNavHistoryIdxForTests(c: number, m: number): void {
  currentIdx = c;
  maxIdx = m;
  notify();
}
