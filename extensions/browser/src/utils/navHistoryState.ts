import { NavTab } from '../types/store';

export const NAV_HISTORY_STATE_V = 1 as const;

export type NavHistoryState = {
  v: typeof NAV_HISTORY_STATE_V;
  tab: NavTab;
  idx: number;
};

export function isNavHistoryState(s: unknown): s is NavHistoryState {
  if (s == null || typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  return (
    o.v === NAV_HISTORY_STATE_V &&
    typeof o.idx === 'number' &&
    typeof o.tab === 'string' &&
    Object.values(NavTab).includes(o.tab as NavTab)
  );
}

/**
 * After programmatic tab changes, keep the current history entry's tab in sync so
 * Back/Forward reflects the real panel stack (same idx, updated tab).
 */
export function syncHistoryStateAfterProgrammaticTabChange(tab: NavTab): void {
  const raw = window.history.state;
  if (!isNavHistoryState(raw)) return;
  const state: NavHistoryState = { ...raw, tab };
  window.history.replaceState(state, '', window.location.href);
}
