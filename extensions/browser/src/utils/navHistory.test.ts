import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NavTab } from '../types/store';

const { navStoreMock } = vi.hoisted(() => ({
  navStoreMock: {
    getState: vi.fn(),
    setState: vi.fn(),
  },
}));

vi.mock('../store/nav-store', () => ({
  useNavStore: navStoreMock,
}));

import {
  __getNavHistoryIdxForTests,
  __resetNavHistoryForTests,
  getNavHistorySnapshot,
  handleNavPopState,
  initNavHistory,
  navigateToTab,
} from './navHistory';
import { NAV_HISTORY_STATE_V } from './navHistoryState';

describe('navHistory', () => {
  let pushState: ReturnType<typeof vi.fn>;
  let replaceState: ReturnType<typeof vi.fn>;
  let historyState: unknown;

  beforeEach(() => {
    __resetNavHistoryForTests();
    navStoreMock.getState.mockReturnValue({ activeTab: NavTab.Hosanna });
    navStoreMock.setState.mockClear();
    historyState = null;
    pushState = vi.fn((data: unknown) => {
      historyState = data;
    });
    replaceState = vi.fn((data: unknown) => {
      historyState = data;
    });
    vi.stubGlobal('history', {
      get state() {
        return historyState;
      },
      pushState,
      replaceState,
      back: vi.fn(),
      forward: vi.fn(),
    });
  });

  it('initNavHistory seeds replaceState and idx 0', () => {
    initNavHistory();
    expect(replaceState).toHaveBeenCalled();
    expect(historyState).toEqual({
      v: NAV_HISTORY_STATE_V,
      tab: NavTab.Hosanna,
      idx: 0,
    });
    expect(__getNavHistoryIdxForTests()).toEqual({ currentIdx: 0, maxIdx: 0 });
    expect(getNavHistorySnapshot()).toEqual({ canGoBack: false, canGoForward: false });
  });

  it('navigateToTab pushes a new entry and updates maxIdx', () => {
    initNavHistory();
    pushState.mockClear();
    navigateToTab(NavTab.SGNode);
    expect(navStoreMock.setState).toHaveBeenCalledWith({ activeTab: NavTab.SGNode });
    expect(pushState).toHaveBeenCalled();
    expect(historyState).toEqual({
      v: NAV_HISTORY_STATE_V,
      tab: NavTab.SGNode,
      idx: 1,
    });
    expect(__getNavHistoryIdxForTests()).toEqual({ currentIdx: 1, maxIdx: 1 });
    expect(getNavHistorySnapshot()).toEqual({ canGoBack: true, canGoForward: false });
  });

  it('handleNavPopState restores tab and enables forward', () => {
    initNavHistory();
    navigateToTab(NavTab.SGNode);
    navStoreMock.setState.mockClear();
    handleNavPopState({
      state: { v: NAV_HISTORY_STATE_V, tab: NavTab.Hosanna, idx: 0 },
    } as PopStateEvent);
    expect(navStoreMock.setState).toHaveBeenCalledWith({ activeTab: NavTab.Hosanna });
    expect(__getNavHistoryIdxForTests()).toEqual({ currentIdx: 0, maxIdx: 1 });
    expect(getNavHistorySnapshot()).toEqual({ canGoBack: false, canGoForward: true });
  });

  it('navigateToTab after going back truncates forward (new branch)', () => {
    initNavHistory();
    navigateToTab(NavTab.SGNode);
    handleNavPopState({
      state: { v: NAV_HISTORY_STATE_V, tab: NavTab.Hosanna, idx: 0 },
    } as PopStateEvent);
    pushState.mockClear();
    navigateToTab(NavTab.CollectionView);
    expect(__getNavHistoryIdxForTests()).toEqual({ currentIdx: 1, maxIdx: 1 });
    expect(getNavHistorySnapshot()).toEqual({ canGoBack: true, canGoForward: false });
  });

  it('navigateToTab is a no-op when tab unchanged', () => {
    initNavHistory();
    pushState.mockClear();
    navigateToTab(NavTab.Hosanna);
    expect(pushState).not.toHaveBeenCalled();
  });
});
