import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { TabControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import type { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { SolidScreenView } from './SolidScreen';
import { mountSolidTabs, type SolidTabActions, type SolidTabOptions } from './SolidTabs';
import { hsChild, hsView, useContext } from './bindings';
import { boundary, type createScreenController, onPress, ScreenControllerContext, useFocusActions, useFocusable } from './navigation';
import { createResource } from './resources';
import { createEffect, onCleanup } from './solid';

type Screens = ReturnType<typeof createScreenController>;

describe('Hosted Solid tabs', () => {
  let pool: InstancePool;
  const timer = vi.fn((_callback: () => void) => 3);
  const nativeFocus = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    pool = new InstancePool();
    prepareUITestEnv({ __hs_container: {
      app: { launchArgs: {} },
      timerService: { setTimer: timer, clearTimeout: vi.fn() },
      nodePool: { get: () => new WebSGGroup(), release: vi.fn() },
      instancePool: pool,
      focusManager: { setFocus: nativeFocus },
      viewBuilder: { release: (view: BaseView<ViewState>) => pool.release(view) },
      viewManager: {
        registerForCleanup: (view: BaseView<ViewState>) => view.release(),
        invalidateViewState: vi.fn(),
        invalidateViewLayout: vi.fn(),
      },
    } });
  });

  function mount(options: SolidTabOptions, inRoot = false) {
    const view = new SolidScreenView();
    const fallback = vi.fn(() => true);
    const select = vi.spyOn(TabControllerView.prototype, 'selectTab');
    view.renderer = new WebSGGroup();
    view.isFocused = true;
    view.component = screen => {
      screen.onKey(fallback);
      const tabs = () => hsChild(() => mountSolidTabs(options));
      return inRoot ? boundary('RootFocusBoundary', {}, tabs) : tabs();
    };
    view.onAppear();
    const controller = select.mock.contexts[0] as TabControllerView;
    select.mockRestore();
    onTestFinished(() => { view.onUnmount(); });
    const press = (key: Key) => view.onInputEvent({ key, isKeyPress: true } as HsInputEvent);
    const current = () => controller.currentView as NavControllerView;
    return { press, current, fallback, release: () => view.onUnmount() };
  }

  it('uses the actual selected NavController for Back and direct pops and keeps both focus paths', () => {
    let bar!: ReturnType<typeof useFocusable>;
    const mounted: string[] = [];
    const seen: string[] = [];
    const selections: string[] = [];
    const root = (id: string) => () => {
      const screens = useContext(ScreenControllerContext) as Screens;
      mounted.push(id);
      useFocusable({ onKey: { OK: onPress(() => screens.pushScreen(() => {
        mounted.push(id + ' details');
        useFocusable({ onKey: { right: onPress(() => second.focus()), OK: onPress(() => seen.push(id + ' first')) } });
        const second = useFocusable({ onKey: { OK: onPress(() => seen.push(id + ' second')) } });
        return new WebSGGroup();
      })) } });
      return new WebSGGroup();
    };
    const { press, current, fallback } = mount({
      tabs: [{ id: 'home', screen: root('home') }, { id: 'search', screen: root('search') }],
      tabBar: ({ selectTab, selectedTab }) => {
        createEffect(() => { selections.push(selectedTab()); });
        bar = useFocusable({ onKey: {
          right: onPress(() => selectTab('search')),
          left: onPress(() => selectTab('home')),
        } });
        return new WebSGGroup();
      },
      skipFocusOnTabChange: true,
    });
    const home = current();
    expect(mounted).toEqual(['home']);
    expect(bar.isFocused()).toBe(true);
    press(Key.Down);
    press(Key.Ok);
    press(Key.Right);
    const panel = home.currentView;
    expect(home.numberOfViews).toBe(2);
    press(Key.Up);
    press(Key.Right);
    expect(bar.isFocused()).toBe(true);
    const search = current();
    expect(search).not.toBe(home);
    press(Key.Down);
    press(Key.Ok);
    press(Key.Up);
    press(Key.Left);
    press(Key.Down);
    expect(current().currentView).toBe(panel);
    press(Key.Ok);
    press(Key.Back);
    expect(home.numberOfViews).toBe(1);
    expect(search.numberOfViews).toBe(2);
    press(Key.Up);
    press(Key.Right);
    press(Key.Down);
    press(Key.Ok);
    expect(seen).toEqual(['home second', 'search first']);
    expect(mounted).toEqual(['home', 'home details', 'search', 'search details']);
    expect(selections).toEqual(['home', 'search', 'home', 'search']);
    search.pop(false);
    expect(search.numberOfViews).toBe(1);
    expect(fallback).not.toHaveBeenCalled();
    press(Key.Back);
    expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Back, true);
    expect(nativeFocus).not.toHaveBeenCalled();
  });

  it('joins an existing focus root and enters the selected page by default', () => {
    const selections: string[] = [];
    const { press, fallback } = mount({
      tabs: ['home', 'search'].map(id => ({
        id,
        screen: () => {
          useFocusable({ onKey: { OK: onPress(() => selections.push(id)) } });
          return new WebSGGroup();
        },
      })),
      tabBar: ({ selectTab }) => {
        useFocusable({ onKey: { right: onPress(() => selectTab('search')) } });
        return new WebSGGroup();
      },
    }, true);
    press(Key.Ok);
    press(Key.Up);
    press(Key.Right);
    press(Key.Ok);
    expect(selections).toEqual(['home', 'search']);
    expect(fallback).not.toHaveBeenCalled();
    press(Key.Back);
    expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Back, true);
  });

  it('drops virtual and deferred native focus requests from a hidden page and preserves its return control', () => {
    const request = new HsPromise<string>();
    const called: string[] = [];
    let tabs!: SolidTabActions;
    const native = vi.fn();
    const { press } = mount({ tabs: [
      { id: 'home', screen: actions => {
        tabs = actions;
        const [value] = createResource(() => request);
        const focus = useFocusActions();
        useFocusable({ onKey: { OK: onPress(() => called.push('home')) } });
        const other = useFocusable({ focusId: 'other', onKey: { OK: onPress(() => called.push('other')) } });
        const node = hsView('group', { gainFocus: true }) as WebSGGroup;
        node.setFocus = native;
        createEffect(() => {
          if (value()) {
            called.push('resolved');
            other.focus();
            focus.setFocus('other');
            hsView('group', { gainFocus: true });
          }
        });
        return node;
      } },
      { id: 'search', screen: () => {
        useFocusable({ onKey: { OK: onPress(() => called.push('search')) } });
        return new WebSGGroup();
      } },
    ] });
    tabs.selectTab('search');
    timer.mock.calls[0][0]();
    request.resolve('late');
    press(Key.Ok);
    tabs.selectTab('home');
    press(Key.Ok);
    expect(called).toEqual(['resolved', 'search', 'home']);
    expect(native).not.toHaveBeenCalled();
    expect(timer).toHaveBeenCalledOnce();
  });

  it.each(['a', 'b'])('releases both histories once from %s and ignores commands after reuse', active => {
    const events: string[] = [];
    const released: string[] = [];
    const gained = vi.fn();
    const release = vi.spyOn(NavControllerView.prototype, 'release');
    onTestFinished(() => { release.mockRestore(); });
    let actions!: SolidTabActions;
    let old!: Screens;
    const screens = (id: string) => (tabs: SolidTabActions) => {
      actions = tabs;
      const stack = useContext(ScreenControllerContext) as Screens;
      old = stack;
      onCleanup(() => released.push(id));
      useFocusable({ onFocusGained: gained, onKey: { OK: onPress(() => stack.pushScreen(() => {
        useFocusable({ onFocusGained: gained });
        onCleanup(() => released.push(id + ' detail'));
        return new WebSGGroup();
      })) } });
      return new WebSGGroup();
    };
    const options = {
      tabs: [{ id: 'a', screen: screens('a') }, { id: 'b', screen: screens('b') }],
      onTabSelected: (id: string) => events.push(id),
      initialTab: 'b',
    };
    const first = mount(options);
    actions.selectTab('missing');
    actions.selectTab('b');
    old.popScreen();
    first.press(Key.Ok);
    actions.selectTab('a');
    first.press(Key.Ok);
    actions.selectTab(active);
    const expected = active === 'a' ? ['b', 'a'] : ['b', 'a', 'b'];
    const stale = actions;
    const stack = old;
    gained.mockClear();
    first.release();
    expect(gained).not.toHaveBeenCalled();
    expect(events).toEqual(expected);
    expect(released.sort()).toEqual(['a', 'a detail', 'b', 'b detail']);
    expect(release).toHaveBeenCalledTimes(2);
    expect(pool.getPoolCounts().NavControllerView).toEqual({ free: 2, total: 2 });
    const next = mount(options);
    stale.selectTab('a');
    stack.pushScreen(() => new WebSGGroup());
    expect(next.current().numberOfViews).toBe(1);
    expect(events).toEqual([...expected, 'b']);
  });
});
