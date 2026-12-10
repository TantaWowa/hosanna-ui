/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';
vi.mock('./TabController-generated-struct', () => ({
  TabControllerViewStruct: {},
  TabController: {},
  TabControllerState: {},
}));
vi.mock('./NavController-generated-struct', () => ({
  NavControllerViewStruct: {},
  NavController: {},
  NavControllerState: {},
}));
import { TabControllerView } from './TabController';
import { NavControllerView } from './NavController';
import { describe, it, beforeEach, expect, beforeAll } from 'vitest';
import { ViewManager } from '../../lib/ViewManager';
import { prepareUITestEnv } from '../../lib/test-utils';
import { ITabControllerTab } from '../lib/view-api';
import { ViewPhase } from '../../lib/renderer-api';

function createMockNavController(overrides?: Partial<Record<string, unknown>>): NavControllerView {
  const mock = {
    id: 'mockNav',
    initialView: undefined,
    transitionStyleKey: '',
    onLastViewRemoved: vi.fn(),
    wakeView: vi.fn(),
    onDisappear: vi.fn(),
    onAppear: vi.fn(),
    isPresented: false,
    hibernateView: vi.fn(),
    removeSubView: vi.fn(),
    addSubView: vi.fn(),
    addChild: vi.fn(),
    release: vi.fn(),
    ...overrides,
  } as any;
  return mock as NavControllerView;
}

const MOCK_TAB: ITabControllerTab = {
  id: 'tab1',
  view: {} as any,
};

const MOCK_TAB_2: ITabControllerTab = {
  id: 'tab2',
  view: {} as any,
};

describe('TabControllerView', () => {
  let tabController: TabControllerView;
  let mockFocusManager: { setFocus: ReturnType<typeof vi.fn> };
  let mockInstancePool: { get: ReturnType<typeof vi.fn> };

  beforeAll(() => {
    mockFocusManager = { setFocus: vi.fn() };
    mockInstancePool = {
      get: vi.fn().mockImplementation(() => createMockNavController()),
    };

    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        instancePool: mockInstancePool,
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'instancePool') return mockInstancePool;
          if (key === 'focusManager') return mockFocusManager;
          if (key === 'viewManager') return new ViewManager();
          return undefined;
        }),
      },
    });
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => ({
      tagName,
      style: {},
      addSubView: vi.fn(),
      remove: vi.fn(),
      setAttribute: vi.fn(),
    }));
    global.confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  beforeEach(() => {
    tabController = new TabControllerView();
    (tabController as any).focusManager = mockFocusManager;
    (tabController as any).instancePool = mockInstancePool;
    (tabController as any).addSubView = vi.fn();
    (tabController as any).addChild = vi.fn();
    (tabController as any).removeSubView = vi.fn();
    (tabController as any)._tabs = [MOCK_TAB, MOCK_TAB_2];
    mockFocusManager.setFocus.mockClear();
    mockInstancePool.get.mockImplementation(() => createMockNavController());
  });

  describe('selectTab', () => {
    it('should call focusManager.setFocus on the selected tab by default', () => {
      tabController.selectTab('tab1');

      expect(mockFocusManager.setFocus).toHaveBeenCalledTimes(1);
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'tab1' })
      );
    });

    it('should not call focusManager.setFocus when skipFocusOnTabChange is true', () => {
      tabController.skipFocusOnTabChange = true;
      tabController.selectTab('tab1');

      expect(mockFocusManager.setFocus).not.toHaveBeenCalled();
    });

    it('should return early and warn when tab is not found', () => {
      const warnSpy = vi.spyOn(console, 'warn');
      (tabController as any)._tabs = [MOCK_TAB];
      mockInstancePool.get.mockClear();

      tabController.selectTab('nonexistent');

      expect(warnSpy).toHaveBeenCalledWith('Tab with ID nonexistent not found.');
      expect(mockInstancePool.get).not.toHaveBeenCalled();
      expect(mockFocusManager.setFocus).not.toHaveBeenCalled();
    });

    it('should call onTabSelected callback with tabId and navController', () => {
      const onTabSelected = vi.fn();
      tabController.onTabSelected = onTabSelected;

      tabController.selectTab('tab1');

      expect(onTabSelected).toHaveBeenCalledTimes(1);
      expect(onTabSelected).toHaveBeenCalledWith('tab1', expect.objectContaining({ id: 'tab1' }));
    });

    it('should notify tab selection before restoring focus', () => {
      const callOrder: string[] = [];
      tabController.onTabSelected = vi.fn(() => callOrder.push('selected'));
      mockFocusManager.setFocus.mockImplementation(() => {
        callOrder.push('focused');
      });

      tabController.selectTab('tab1');

      expect(callOrder).toEqual(['selected', 'focused']);
    });

    it('should call wakeView when switching to an already-initialized tab', () => {
      const nav1 = createMockNavController();
      const nav2 = createMockNavController();
      (tabController as any).activeViews = { tab1: nav1, tab2: nav2 };
      (tabController as any).selectedTabId = 'tab1';
      (tabController as any).currentView = nav1;
      mockInstancePool.get.mockClear();

      tabController.selectTab('tab2');

      expect(nav2.wakeView).toHaveBeenCalledTimes(1);
      expect(mockInstancePool.get).not.toHaveBeenCalled();
    });

    it('should call onTabHidden, onDisappear and removeSubView when changing tabs', () => {
      const nav1 = createMockNavController();
      const nav2 = createMockNavController();
      let getCallCount = 0;
      mockInstancePool.get.mockImplementation(() => {
        getCallCount++;
        return getCallCount === 1 ? nav1 : nav2;
      });

      tabController.selectTab('tab1');
      const onTabHidden = vi.fn();
      tabController.onTabHidden = onTabHidden;
      (tabController as any).removeSubView.mockClear();

      tabController.selectTab('tab2');

      expect(onTabHidden).toHaveBeenCalledWith('tab1', nav1);
      expect(nav1.onDisappear).toHaveBeenCalled();
      expect(nav1.isPresented).toBe(false);
      expect((tabController as any).removeSubView).toHaveBeenCalledWith(nav1);
    });

    it('should call hibernateView on previous tab when hibernateViewsWhenChangingTabs is true', () => {
      const nav1 = createMockNavController();
      const nav2 = createMockNavController();
      let getCallCount = 0;
      mockInstancePool.get.mockImplementation(() => {
        getCallCount++;
        return getCallCount === 1 ? nav1 : nav2;
      });

      tabController.selectTab('tab1');
      tabController.hibernateViewsWhenChangingTabs = true;

      tabController.selectTab('tab2');

      expect(nav1.hibernateView).toHaveBeenCalledTimes(1);
    });
  });

  describe('addTab', () => {
    it('should add a new tab to the tabs array', () => {
      tabController.tabs = [];

      const result = tabController.addTab(MOCK_TAB);

      expect(tabController.tabs).toEqual([MOCK_TAB]);
      expect(result).toBe(tabController);
    });

    it('should not add duplicate tab and should warn', () => {
      const warnSpy = vi.spyOn(console, 'warn');
      tabController.tabs = [MOCK_TAB];

      const result = tabController.addTab(MOCK_TAB);

      expect(tabController.tabs).toEqual([MOCK_TAB]);
      expect(warnSpy).toHaveBeenCalledWith('Tab with ID tab1 already exists.');
      expect(result).toBe(tabController);
    });

    it('should append to existing tabs', () => {
      tabController.tabs = [MOCK_TAB];

      tabController.addTab(MOCK_TAB_2);

      expect(tabController.tabs).toEqual([MOCK_TAB, MOCK_TAB_2]);
    });
  });

  describe('removeTab', () => {
    it('should remove tab from tabs and call release on active view', () => {
      const nav1 = createMockNavController();
      (tabController as any).activeViews = { tab1: nav1 };
      tabController.tabs = [MOCK_TAB, MOCK_TAB_2];

      tabController.removeTab('tab1');

      expect(tabController.tabs).toEqual([MOCK_TAB_2]);
      expect(nav1.release).toHaveBeenCalledTimes(1);
      expect((tabController as any).activeViews.tab1).toBeUndefined();
    });

    it('should not clear selectedTabId when removing a different tab', () => {
      const nav2 = createMockNavController();
      (tabController as any).activeViews = { tab2: nav2 };
      (tabController as any).selectedTabId = 'tab1';
      tabController.tabs = [MOCK_TAB, MOCK_TAB_2];

      tabController.removeTab('tab2');

      expect((tabController as any).selectedTabId).toBe('tab1');
    });
  });

  describe('release', () => {
    it('releases hidden tab NavControllers that selectTab detached from subViews', () => {
      // selectTab() keeps hidden tabs in activeViews but removes them from subViews,
      // so BaseView.release()'s subView recursion cannot reach them. Without the
      // release() override their screens leak notification subscriptions and timer
      // registrations (zombie HomeScreen reacting to ProfileChanged after a root swap).
      const hiddenNav = createMockNavController({ _hid: 'nav-hidden' });
      const currentNav = createMockNavController({ _hid: 'nav-current' });
      (tabController as any).activeViews = { home: hiddenNav, settings: currentNav };
      (tabController as any).currentView = currentNav;
      (tabController as any).viewBuilder = { release: vi.fn() };

      tabController.release();

      expect(hiddenNav.release).toHaveBeenCalledTimes(1);
      // The current tab's NavController is still attached as a subView — the base
      // release() recursion owns it, so the override must not release it directly.
      expect(currentNav.release).not.toHaveBeenCalled();
      expect((tabController as any).activeViews).toEqual({});
    });

    it('releases every active NavController when no tab is current', () => {
      const navA = createMockNavController({ _hid: 'nav-a' });
      const navB = createMockNavController({ _hid: 'nav-b' });
      (tabController as any).activeViews = { a: navA, b: navB };
      (tabController as any).currentView = undefined;
      (tabController as any).viewBuilder = { release: vi.fn() };

      tabController.release();

      expect(navA.release).toHaveBeenCalledTimes(1);
      expect(navB.release).toHaveBeenCalledTimes(1);
    });
  });

  describe('onViewPhaseChange', () => {
    it('should call selectTab when phase is Mounted and selectedTabId is set', () => {
      const selectTabSpy = vi.spyOn(tabController, 'selectTab');
      (tabController as any).selectedTabId = 'tab1';

      (tabController as any).onViewPhaseChange(ViewPhase.Mounted);

      expect(selectTabSpy).toHaveBeenCalledWith('tab1');
    });

    it('should not call selectTab when selectedTabId is undefined', () => {
      const selectTabSpy = vi.spyOn(tabController, 'selectTab');
      (tabController as any).selectedTabId = undefined;

      (tabController as any).onViewPhaseChange(ViewPhase.Mounted);

      expect(selectTabSpy).not.toHaveBeenCalled();
    });
  });

  describe('applyStateChanges', () => {
    it('should call selectTab with pendingState.selectedTab', () => {
      const selectTabSpy = vi.spyOn(tabController, 'selectTab');
      (tabController as any).pendingState = { selectedTab: 'tab2', tabs: [MOCK_TAB, MOCK_TAB_2] };

      tabController.applyStateChanges();

      expect(selectTabSpy).toHaveBeenCalledWith('tab2');
    });

    it('should use pending tabs before selecting the pending tab', () => {
      (tabController as any)._tabs = [MOCK_TAB];
      (tabController as any).pendingState = { selectedTab: 'tab2', tabs: [MOCK_TAB, MOCK_TAB_2] };

      tabController.applyStateChanges();

      expect((tabController as any)._tabs).toEqual([MOCK_TAB, MOCK_TAB_2]);
      expect((tabController as any).currentView).toEqual(expect.objectContaining({ id: 'tab2' }));
      expect(mockFocusManager.setFocus).toHaveBeenCalledWith(expect.objectContaining({ id: 'tab2' }));
    });

    it('should not call selectTab when pendingState has no selectedTab', () => {
      const selectTabSpy = vi.spyOn(tabController, 'selectTab');
      (tabController as any).pendingState = { tabs: [MOCK_TAB] };

      tabController.applyStateChanges();

      expect(selectTabSpy).not.toHaveBeenCalled();
      expect((tabController as any)._tabs).toEqual([MOCK_TAB]);
    });
  });
});
