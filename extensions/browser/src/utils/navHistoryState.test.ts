import { describe, it, expect } from 'vitest';
import { NavTab } from '../types/store';
import { isNavHistoryState, NAV_HISTORY_STATE_V } from './navHistoryState';

describe('navHistoryState', () => {
  it('isNavHistoryState accepts valid state', () => {
    expect(
      isNavHistoryState({ v: NAV_HISTORY_STATE_V, tab: NavTab.Hosanna, idx: 0 })
    ).toBe(true);
  });

  it('isNavHistoryState rejects invalid shapes', () => {
    expect(isNavHistoryState(null)).toBe(false);
    expect(isNavHistoryState({})).toBe(false);
    expect(isNavHistoryState({ v: 2, tab: NavTab.Hosanna, idx: 0 })).toBe(false);
  });
});
