import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import type { ViewJsonAnimator } from '@hs-src/hosanna-ui/lib/animation';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { TabControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { DialogManagerView } from '@hs-src/hosanna-ui/views/dialogs/DialogManager';
import type { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { SolidScreenView } from './SolidScreen';
import { mountSolidTabs, type SolidTabActions, type SolidTabOptions } from './SolidTabs';
import { hsChild, hsView, useContext } from './bindings';
import { NavController, SolidTab as Tab, TabController, useNavigation, useTabs } from './controllers';
import { useDialog } from './dialog';
import { currentSolidHost } from './host';
import { Application, onAppear, onDisappear, Screen, useScreen } from './lifecycle';
import { boundary, type createScreenController, onPress, ScreenControllerContext, useFocus, useFocusActions, useFocusable,
  useFocusManager, useFocusRestoration } from './navigation';
import type { Child } from './properties';
import { createResource } from './resources';
import { contextValue, createEffect, createSignal, onCleanup, withContext } from './solid';

type Screens = ReturnType<typeof createScreenController>;

describe('Hosted Solid tabs', () => {
  let pool: InstancePool;
  const timer = vi.fn((_callback: () => void) => 3);
  const nativeFocus = vi.fn();
  const animations = new Set<ViewJsonAnimator>();
  beforeEach(() => {
    vi.clearAllMocks();
    animations.clear();
    pool = new InstancePool();
    prepareUITestEnv({ __hs_container: {
      app: { launchArgs: {} },
      developerUtils: { getFlag: () => ({ GetUIResolution: { width: 1920, height: 1080 } }) },
      timerService: {
        setTimer: timer, clearTimeout: vi.fn(),
        registerTickable: (item: ViewJsonAnimator) => animations.add(item),
        unregisterTickable: (item: ViewJsonAnimator) => animations.delete(item),
      },
      nodePool: { get: () => new WebSGGroup(), release: vi.fn() },
      instancePool: pool,
      focusManager: { setFocus: nativeFocus, _setFocusLocked: vi.fn() },
      deviceLayout: { designWidth: 1920, designHeight: 1080 },
      viewBuilder: { release: (view: BaseView<ViewState>) => pool.release(view) },
      viewManager: {
        registerForCleanup: (view: BaseView<ViewState>) => view.release(),
        invalidateViewState: vi.fn(),
        invalidateViewLayout: vi.fn(),
      },
    } });
  });

  function mount(options: SolidTabOptions | (() => Child), inRoot = false) {
    const view = new SolidScreenView();
    const fallback = vi.fn(() => true);
    const select = vi.spyOn(TabControllerView.prototype, 'selectTab');
    view.renderer = new WebSGGroup();
    view.isFocused = true;
    view.component = screen => {
      screen.onKey(fallback);
      const tabs = () => hsChild(() => typeof options === 'function' ? options() : mountSolidTabs(options));
      return inRoot ? boundary('RootFocusBoundary', {}, tabs) : tabs();
    };
    onTestFinished(() => { view.onUnmount(); });
    let controller: TabControllerView;
    try {
      view.onAppear();
      controller = select.mock.contexts[0] as TabControllerView;
    } finally {
      select.mockRestore();
    }
    const press = (key: Key, down = true) => view.onInputEvent({ key, isKeyPress: down, isKeyRelease: !down } as HsInputEvent);
    const current = () => controller.currentView as NavControllerView;
    return { view, press, current, fallback, renderer: view.renderer, release: () => view.onUnmount() };
  }

  // Exercise the native manager's actual input route with a synchronous
  // stand-in for its rendered Dialog and private NavController.
  function dialogs() {
    type Popup = { state: { buttonCallbacks: (() => void)[]; onDismissed: () => void } };
    const manager = new DialogManagerView();
    const nav = {
      currentView: undefined as Popup | undefined, numberOfViews: 0,
      push(view: Popup) { this.currentView = view; this.numberOfViews++; },
      pop() {
        const view = this.currentView;
        this.currentView = undefined;
        this.numberOfViews--;
        view?.state.onDismissed();
        return view;
      },
    };
    vi.spyOn(manager, 'setShowOnScreen').mockImplementation(() => {});
    vi.spyOn(manager, 'getDialogNavController').mockReturnValue(nav as unknown as NavControllerView);
    Object.assign(AppUtils.resolve<object>('app'), {
      getAppDialogManager: () => manager, showDialog: manager.addDialog.bind(manager),
    });
    return { nav, back: () => manager.onInputEvent({ key: Key.Back, isKeyPress: true } as HsInputEvent) };
  }

  it('shares SDK focus, honors a delayed target and cancels stale requests on a move, hide or disposal', () => {
    const [late, show] = createSignal('');
    const [enabled, enable] = createSignal(true);
    const [waiting, wait] = createSignal(true);
    const sdkId = {};
    const called = vi.fn();
    let control!: ReturnType<typeof useFocus>;
    let sdk!: ReturnType<typeof useFocusable>;
    let focus!: ReturnType<typeof useFocusManager>;
    let temporary!: ReturnType<typeof useFocusManager>;
    let saved!: ReturnType<typeof useFocusRestoration>;
    const { press, view, release } = mount(() => hsView(NavController, { screen: () => {
      focus = useFocusManager();
      saved = useFocusRestoration(sdkId);
      control = useFocus({ focusId: 'first', onKey: { OK: onPress(called) } });
      sdk = useFocusable({ focusId: sdkId });
      return [
        hsChild(() => { if (waiting()) temporary = useFocusManager(); return undefined; }),
        hsChild(() => {
          if (late()) useFocus({ focusId: late(), canReceiveFocus: enabled });
          return undefined;
        }),
      ];
    } }));
    expect(control.isFocused()).toBe(true);
    press(Key.Ok);
    expect(called).toHaveBeenCalledOnce();
    expect(focus.requestFocus('later')).toBe(false);
    expect(focus.focusedId()).toBe('first');
    show('later');
    expect(focus.focusedId()).toBe('later');
    expect(saved.save()).toBe(true);
    control.requestFocus();
    expect(saved.restore()).toBe(true);
    expect(focus.focusedId()).toBe('later');
    enable(false);
    expect(focus.focusedId()).toBe(sdkId);
    expect(sdk.isFocused()).toBe(true);
    show('');
    enable(true);
    control.requestFocus();
    expect(saved.restore()).toBe(true);
    expect(focus.focusedId()).toBe(sdkId);
    focus.requestFocus('next');
    control.requestFocus();
    show('next');
    expect(control.isFocused()).toBe(true);
    temporary.requestFocus('disposed');
    wait(false);
    show('disposed');
    expect(temporary.requestFocus(sdkId)).toBe(false);
    expect(control.isFocused()).toBe(true);
    focus.requestFocus('hidden');
    view.onDisappear();
    expect(focus.isActive()).toBe(false);
    expect(focus.focusedId()).toBeUndefined();
    expect(control.isFocused()).toBe(false);
    expect(sdk.focus()).toBe(false);
    expect(saved.restore()).toBe(false);
    show('hidden');
    view.onAppear();
    expect(control.isFocused()).toBe(true);
    release();
    expect(control.requestFocus()).toBe(false);
    expect(focus.requestFocus(sdkId)).toBe(false);
    expect(saved.restore()).toBe(false);
  });

  it('pairs dialog Back with its release after a refresh removes the opener, then pops exactly one page', () => {
    const popup = dialogs();
    const [available, refresh] = createSignal(true);
    const onClose = vi.fn();
    const pageKey = vi.fn(() => false);
    let dialog!: ReturnType<typeof useDialog>;
    let focus!: ReturnType<typeof useFocusManager>;
    let sdk!: ReturnType<typeof useFocusActions>;
    let nav!: ReturnType<typeof useNavigation>;
    let handlers!: NonNullable<ReturnType<typeof currentSolidHost>>['keyHandlers'];
    const details = () => {
      handlers = currentSolidHost()!.keyHandlers;
      useScreen().onKey(pageKey);
      nav = useNavigation();
      dialog = useDialog();
      focus = useFocusManager();
      sdk = useFocusActions();
      useFocus({ focusId: 'fallback' });
      return hsChild(() => {
        if (available()) useFocus({ focusId: 'play' });
        return undefined;
      });
    };
    const { press, fallback, current } = mount({ tabs: [{ id: 'movies', screen: () => {
      const history = useNavigation();
      useFocus({ onKey: { OK: onPress(() => history.push(details)) } });
      return new WebSGGroup();
    } }] });
    press(Key.Ok);
    expect(current().numberOfViews).toBe(2);
    expect(handlers).toHaveLength(1);
    expect(focus.requestFocus('play')).toBe(true);
    expect(dialog.open({ title: 'Play?', onClose })).toBe(true);
    expect(handlers).toHaveLength(0);
    expect(dialog.isOpen()).toBe(true);
    expect(dialog.open({ title: 'Duplicate' })).toBe(false);
    expect(focus.isActive()).toBe(false);
    expect(focus.requestFocus('fallback')).toBe(false);
    expect(sdk.setFocus('fallback')).toBe(false);
    nav.pop();
    press(Key.Play);
    refresh(false);
    popup.back();
    press(Key.Back, false);
    expect(onClose).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(dialog.isOpen()).toBe(false);
    expect(handlers).toHaveLength(1);
    expect(current().numberOfViews).toBe(2);
    expect(focus.focusedId()).toBe('fallback');
    refresh(true);
    expect(focus.focusedId()).toBe('fallback');
    press(Key.Back);
    press(Key.Back, false);
    expect(current().numberOfViews).toBe(1);
    expect(handlers).toHaveLength(0);
    expect(pageKey).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
    expect(dialog.open({ title: 'Disposed' })).toBe(false);
  });

  it('restores the opener after OK and programmatic close, ignoring obsolete and disposed dialogs', () => {
    const popup = dialogs();
    const onClose = vi.fn();
    let dialog!: ReturnType<typeof useDialog>;
    let selected!: ReturnType<typeof useFocus>;
    const { view, press, fallback, release } = mount(() => hsView(NavController, { screen: () => {
      dialog = useDialog();
      useFocus();
      selected = useFocus({ focusId: 'selected' });
      return new WebSGGroup();
    } }));
    selected.requestFocus();
    const options = { title: 'Continue?', buttons: ['OK', 'Skip'], onClose };
    expect(dialog.open(options)).toBe(true);
    expect(selected.isFocused()).toBe(false);
    const first = popup.nav.currentView!.state;
    first.buttonCallbacks[1]();
    popup.nav.pop();
    press(Key.Ok, false);
    expect(fallback).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledExactlyOnceWith(1);
    expect(selected.isFocused()).toBe(true);
    expect(dialog.open(options)).toBe(true);
    first.onDismissed();
    expect(dialog.isOpen()).toBe(true);
    expect(dialog.close()).toBe(true);
    expect(dialog.close()).toBe(false);
    expect(selected.isFocused()).toBe(true);
    expect(onClose).toHaveBeenLastCalledWith(undefined);
    dialog.open(options);
    view.onDisappear();
    expect(popup.nav.numberOfViews).toBe(0);
    expect(dialog.open(options)).toBe(false);
    view.onAppear();
    expect(dialog.open(options)).toBe(true);
    release();
    expect(popup.nav.numberOfViews).toBe(0);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps input usable after a refused presentation and never closes another owner’s dialog', () => {
    const popup = dialogs();
    let first!: ReturnType<typeof useDialog>;
    let second!: ReturnType<typeof useDialog>;
    const received = vi.fn();
    const { press } = mount(() => hsView(NavController, { screen: () => {
      first = useDialog();
      second = useDialog();
      useFocus({ onKey: { play: onPress(received) } });
      return new WebSGGroup();
    } }));
    vi.spyOn(popup.nav, 'push').mockImplementationOnce(() => {});
    expect(first.open({ title: 'Ignored' })).toBe(false);
    expect(first.isOpen()).toBe(false);
    press(Key.Play);
    expect(received).toHaveBeenCalledOnce();
    expect(second.open({ title: 'Owned' })).toBe(true);
    expect(first.close()).toBe(false);
    expect(first.open({ title: 'Covered' })).toBe(false);
    expect(second.isOpen()).toBe(true);
    expect(second.close()).toBe(true);
  });

  describe('navigation transitions', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      onTestFinished(() => { vi.useRealTimers(); });
    });

    function advance(ms: number) {
      vi.setSystemTime(Date.now() + ms);
      for (const item of Array.from(animations)) item._tick(ms);
    }

    it('rejects late focus and dialog requests while a popped page is still visible in the slide', () => {
      dialogs();
      let manager!: ReturnType<typeof useFocusManager>;
      let control!: ReturnType<typeof useFocus>;
      let dialog!: ReturnType<typeof useDialog>;
      let home!: ReturnType<typeof useFocus>;
      const onKey = vi.fn(() => true);
      const { renderer, press } = mount(() => hsView(NavController, { transition: 'slide', screen: () => {
        const nav = useNavigation();
        home = useFocus({ onKey: { OK: onPress(() => nav.push(() => {
          useScreen().onKey(onKey);
          manager = useFocusManager();
          control = useFocus();
          dialog = useDialog();
          const node = new WebSGGroup();
          node.id = 'departing';
          return node;
        })) } });
        return new WebSGGroup();
      } }));
      press(Key.Ok);
      advance(350);
      press(Key.Back);
      expect(renderer.findNode('departing')).toBeDefined();
      expect(manager.requestFocus(control.focusId)).toBe(false);
      expect(control.requestFocus()).toBe(false);
      expect(dialog.open({ title: 'Late' })).toBe(false);
      press(Key.Play);
      expect(onKey).not.toHaveBeenCalled();
      expect(home.isFocused()).toBe(true);
      advance(350);
      expect(renderer.findNode('departing')).toBeUndefined();
    });

    function pages() {
      const events: string[] = [];
      const nav: Record<string, ReturnType<typeof useNavigation>> = {};
      const focus: Record<string, ReturnType<typeof useFocusable>> = {};
      const sdk: Screens[] = [];
      const page = (id: string) => () => {
        nav[id] = useNavigation();
        const screens = useContext(ScreenControllerContext) as Screens;
        sdk.push(screens);
        const visible = contextValue<() => boolean>('page-visible')!;
        createEffect(() => { events.push(id + ' ' + visible()); });
        screens.onScreenCovered(() => events.push('cover ' + id));
        screens.onScreenUncovered(() => events.push('reveal ' + id));
        onCleanup(() => events.push('release ' + id));
        focus[id] = useFocusable({ onKey: { OK: onPress(() => events.push('ok ' + id)) } });
        const group = new WebSGGroup();
        group.id = id;
        group.translation = [18, 24];
        return group;
      };
      return { nav, events, focus, page, sdk };
    }

    it.each(['slide', 'fade', 'crossfade'])('shows only the animated pair during %s and keeps input on the destination', type => {
      const { nav, events, focus, page } = pages();
      const { renderer, press } = mount(() => hsView(NavController, {
        screen: page('home'), transition: { type, duration: 400 },
      }));
      const home = renderer.findNode('home')!;
      expect(home).toBeDefined();
      expect(animations.size).toBe(0);
      nav.home.push(page('story'));
      expect(renderer.findNode('home')).toBe(home);
      const story = renderer.findNode('story')!;
      const source = home.getParent() as WebSGGroup;
      const target = story.getParent() as WebSGGroup;
      expect(animations.size).toBe(1);
      expect(focus.home.isFocused()).toBe(false);
      expect(focus.story.isFocused()).toBe(true);
      press(Key.Ok);
      expect(events).toContain('ok story');
      advance(100);
      if (type === 'slide') {
        expect(source.translation[0]).toBeLessThan(0);
        expect(target.translation[0]).toBeGreaterThan(0);
      } else {
        expect(source.opacity).toBe(type === 'fade' ? 0.5 : 0.75);
        expect(target.opacity).toBe(type === 'fade' ? 0 : 0.25);
      }
      advance(100);
      advance(200);
      expect(animations.size).toBe(0);
      expect(renderer.findNode('home')).toBeUndefined();
      expect(renderer.findNode('story')).toBe(story);
      expect((story as WebSGGroup).translation).toEqual([18, 24]);
      expect(target.opacity).toBe(1);
      expect(target.translation).toEqual([0, 0]);
      expect(events.filter(e => e === 'cover home')).toHaveLength(1);
    });

    it('reverses a custom push on Back, restores focus immediately and releases the departing page once', () => {
      const { nav, events, page, focus, sdk } = pages();
      const { renderer, press, fallback } = mount(() => hsView(NavController, { screen: page('home') }));
      nav.home.push(page('notes'), {
        type: 'custom', duration: 300, enter: { translation: [0, 240], opacity: 0 }, exit: { translation: [0, -80] },
      });
      const home = renderer.findNode('home')!.getParent() as WebSGGroup;
      const notes = renderer.findNode('notes')!.getParent() as WebSGGroup;
      advance(150);
      expect([home.translation, notes.translation, notes.opacity]).toEqual([[0, -40], [0, 120], 0.5]);
      advance(150);
      press(Key.Back);
      press(Key.Back, false);
      expect(focus.home.isFocused()).toBe(true);
      expect(focus.notes.isFocused()).toBe(false);
      expect(focus.notes.focus()).toBe(false);
      expect(fallback).not.toHaveBeenCalled();
      expect(new Set(sdk).size).toBe(1);
      expect(events).not.toContain('release notes');
      nav.notes.push(page('stale'));
      advance(150);
      expect([home.translation, notes.translation, notes.opacity]).toEqual([[0, -40], [0, 120], 0.5]);
      advance(150);
      expect(renderer.findNode('notes')).toBeUndefined();
      expect(renderer.findNode('stale')).toBeUndefined();
      expect(events.filter(e => e.endsWith('true') || e.endsWith('false'))).toEqual([
        'home true', 'home false', 'notes true', 'notes false', 'home true',
      ]);
      expect(events.filter(e => e === 'reveal home' || e === 'release notes')).toEqual(['reveal home', 'release notes']);
      expect(animations.size).toBe(0);
    });

    it('interrupts a push and a pop on repeated Back without leaking a stale frame or key release', () => {
      const { nav, events, page, focus } = pages();
      const { renderer, press, fallback, current } = mount(() => hsView(TabController, { transition: 'slide' }, undefined,
        () => hsView(Tab, { id: 'stories', screen: page('home') })));
      nav.home.push(page('story'));
      advance(60);
      const [stale] = animations;
      press(Key.Back);
      press(Key.Back, false);
      expect(current().numberOfViews).toBe(1);
      expect(animations.size).toBe(0);
      nav.home.push(page('detail'));
      advance(400);
      nav.detail.push(page('player'));
      advance(400);
      press(Key.Back);
      press(Key.Back, false);
      advance(70);
      expect(animations.size).toBe(1);
      press(Key.Back);
      press(Key.Back, false);
      stale._tick(1000);
      expect(current().numberOfViews).toBe(1);
      expect(animations.size).toBe(0);
      expect(fallback).not.toHaveBeenCalled();
      expect(events.filter(e => e.startsWith('release'))).toEqual(['release story', 'release player', 'release detail']);
      expect(renderer.findNode('detail')).toBeUndefined();
      expect(renderer.findNode('player')).toBeUndefined();
      expect(focus.home.isFocused()).toBe(true);
      press(Key.Ok);
      expect(events[events.length - 1]).toBe('ok home');
      press(Key.Back);
      expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Back, true);
    });

    it('keeps the newest push and stops the second half of a fade when changing tabs', () => {
      const { nav, events, page, focus, sdk } = pages();
      let storyTabs: SolidTabActions;
      let searchTabs: SolidTabActions;
      const { renderer, current } = mount(() => hsView(TabController, { transition: 'fade' }, undefined, () => [
        hsView(Tab, { id: 'a', screen: page('home') }),
        hsView(Tab, { id: 'b', screen: () => {
          searchTabs = useTabs();
          return page('search')();
        } }),
      ]));
      nav.home.push(() => {
        storyTabs = useTabs();
        return page('story')();
      });
      advance(50);
      nav.story.push(page('notes'));
      expect(current().numberOfViews).toBe(3);
      expect(animations.size).toBe(0);
      expect(focus.notes.isFocused()).toBe(true);
      nav.notes.pop();
      advance(165);
      const [fading] = animations;
      expect(fading).toBeDefined();
      storyTabs!.selectTab('b');
      expect(animations.size).toBe(0);
      expect(focus.search.isFocused()).toBe(true);
      searchTabs!.selectTab('a');
      fading._tick(500);
      expect(current().numberOfViews).toBe(2);
      expect(focus.story.isFocused()).toBe(true);
      expect((renderer.findNode('story')!.getParent() as WebSGGroup).opacity).toBe(1);
      sdk[0].setScreen(page('replacing'));
      advance(40);
      sdk[0].resetScreen(page('fresh'));
      expect(current().numberOfViews).toBe(1);
      expect(animations.size).toBe(0);
      expect(focus.fresh.isFocused()).toBe(true);
      expect(events.filter(e => e.startsWith('release')).sort()).toEqual([
        'release home', 'release notes', 'release replacing', 'release story',
      ]);
    });

    it('completes only once if visibility listeners disable motion while a replacement starts', () => {
      const [motion, enable] = createSignal(true);
      const { nav, events, page, focus } = pages();
      const home = () => {
        const visible = contextValue<() => boolean>('page-visible')!;
        createEffect(() => { if (!visible()) enable(false); });
        return page('home')();
      };
      const { renderer } = mount(() => hsView(NavController, { screen: home, transition: 'slide' }, { motion }));
      const complete = vi.spyOn(NavControllerView.prototype, 'onTransitionRemoveView');
      try {
        nav.home.replace(page('story'));
        expect(complete).toHaveBeenCalledTimes(1);
      } finally {
        complete.mockRestore();
      }
      expect(animations.size).toBe(0);
      expect(events.filter(event => event === 'release home')).toHaveLength(1);
      expect(renderer.findNode('home')).toBeUndefined();
      expect(focus.story.isFocused()).toBe(true);
    });

    it('settles a replacement once when motion is disabled and ignores late ticks after disposal', () => {
      const [motion, enable] = createSignal(true);
      const { nav, events, page, focus } = pages();
      const { renderer, release } = mount(() => hsView(NavController,
        { screen: page('home'), transition: 'fade' }, { motion }));
      nav.home.replace(page('story'));
      advance(50);
      const [old] = animations;
      expect(events).not.toContain('release home');
      enable(false);
      expect(animations.size).toBe(0);
      expect(renderer.findNode('home')).toBeUndefined();
      expect(focus.story.isFocused()).toBe(true);
      nav.story.push(page('detail'), 'slide');
      expect(animations.size).toBe(0);
      enable(true);
      nav.detail.pop('none');
      expect(animations.size).toBe(0);
      nav.story.push(page('player'), { type: 'slide', duration: 0 });
      expect(animations.size).toBe(0);
      nav.player.replace(page('poster'), { type: 'slide', duration: Infinity });
      expect(animations.size).toBe(0);
      nav.poster.pop('crossfade');
      const [last] = animations;
      advance(30);
      release();
      old._tick(1000);
      last._tick(1000);
      expect(animations.size).toBe(0);
      expect(events.filter(e => e.startsWith('release'))).toEqual([
        'release home', 'release detail', 'release player', 'release poster', 'release story',
      ]);
      expect(pool.getPoolCounts().SolidPage).toEqual({ free: 3, total: 3 });
    });
  });

  it('shares one NavController with SDK callers across push, replace, repeated Back and root Back', () => {
    const events: string[] = [];
    const labels = ['home', 'details', 'player'];
    const navigators: ReturnType<typeof useNavigation>[] = [];
    const contexts: Screens[] = [];
    const page = (index: number) => () => {
      const nav = useNavigation();
      const sdk = useContext(ScreenControllerContext) as Screens;
      contexts.push(sdk);
      navigators.push(nav);
      const name = labels[index];
      const visible = contextValue<() => boolean>('page-visible')!;
      createEffect(() => { events.push(name + ' ' + visible()); });
      onCleanup(() => events.push('release ' + name));
      useFocusable({ onKey: { OK: onPress(() => {
        if (!index) {
          nav.push(page(1));
          nav.push(page(1));
        } else nav.replace(page(2));
      }) } });
      const group = new WebSGGroup();
      group.id = name;
      return group;
    };
    const { press, fallback, release, renderer } = mount(() => hsView(NavController, {}, { screen: () => page(0) }), true);
    const home = renderer.findNode('home');
    expect(home).toBeDefined();
    press(Key.Ok);
    expect(renderer.findNode('home')).toBeUndefined();
    expect(renderer.findNode('details')).toBeDefined();
    navigators[0].pop();
    press(Key.Ok);
    navigators[1].push(page(1));
    expect(new Set(contexts).size).toBe(1);
    expect(events).toEqual(['home true', 'home false', 'details true', 'release details', 'player true']);
    press(Key.Back);
    press(Key.Back, false);
    expect(renderer.findNode('home')).toBe(home);
    expect(fallback).not.toHaveBeenCalled();
    expect(events.slice(-2)).toEqual(['release player', 'home true']);
    contexts[0].pushScreen(page(1));
    navigators[3].pop();
    navigators[3].pop();
    expect(events.slice(-4)).toEqual(['home false', 'details true', 'release details', 'home true']);
    navigators[0].pop();
    press(Key.Back);
    expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Back, true);
    release();
    navigators[0].replace(page(1));
    expect(events.slice(-1)).toEqual(['release home']);
    expect(pool.getPoolCounts().SolidNavController).toEqual({ free: 1, total: 1 });
  });

  it('retains two declarative histories, ignoring stale actions from hidden pages and a suspended host', () => {
    const [active, activate] = createSignal(true);
    const events: string[] = [];
    const selected: string[] = [];
    const actions: Record<string, { nav: ReturnType<typeof useNavigation>; tabs: SolidTabActions }> = {};
    const page = (id: string) => () => {
      const nav = useNavigation();
      const tabs = useTabs();
      actions[id] = { nav, tabs };
      const visible = contextValue<() => boolean>('page-visible')!;
      createEffect(() => { events.push(id + ' ' + visible()); });
      onCleanup(() => {
        events.push('release ' + id);
        if (id === 'a detail') tabs.selectTab('b');
      });
      useFocusable({ onKey: { OK: onPress(() => nav.push(page(id + ' detail'))), right: onPress(() => second.focus()) } });
      const second = useFocusable({ onKey: { OK: onPress(() => selected.push(id)) } });
      const group = new WebSGGroup();
      group.id = id;
      return group;
    };
    const bar = () => {
      const tabs = useTabs();
      useFocusable({ onKey: { right: onPress(() => tabs.selectTab('b')), left: onPress(() => tabs.selectTab('a')) } });
      return new WebSGGroup();
    };
    const render = () => withContext('host-active', active, () => hsView(TabController, { skipFocusOnTabChange: true },
      { tabBar: () => bar }, () => [
        hsView(Tab, { id: 'a' }, { screen: () => page('a') }),
        hsView(Tab, { id: 'b' }, { screen: () => () => hsView(NavController, { screen: page('b') }) }),
      ]));
    const { current, press, release, fallback, renderer } = mount(render);
    const a = current();
    expect(events).toEqual(['a true']);
    press(Key.Down);
    press(Key.Ok);
    press(Key.Right);
    press(Key.Up);
    expect(events).toEqual(['a true', 'a false', 'a detail true']);
    press(Key.Right);
    press(Key.Right);
    const b = current();
    press(Key.Down);
    press(Key.Ok);
    actions['a detail'].tabs.selectTab('a');
    actions['a detail'].nav.pop();
    actions.b.nav.replace(page('wrong'));
    expect(renderer.findNode('a detail')).toBeUndefined();
    expect(renderer.findNode('b')).toBeUndefined();
    expect(renderer.findNode('b detail')).toBeDefined();
    expect(current()).toBe(b);
    expect([a.numberOfViews, b.numberOfViews]).toEqual([2, 2]);
    activate(false);
    actions['b detail'].tabs.selectTab('a');
    actions['b detail'].nav.pop();
    expect(current()).toBe(b);
    expect(b.numberOfViews).toBe(2);
    activate(true);
    press(Key.Up);
    press(Key.Left);
    press(Key.Down);
    press(Key.Ok);
    expect(selected).toEqual(['a detail']);
    expect(events).toEqual(['a true', 'a false', 'a detail true', 'a detail false', 'b true', 'b false',
      'b detail true', 'b detail false', 'a detail true']);
    press(Key.Back);
    press(Key.Back, false);
    expect(fallback).not.toHaveBeenCalled();
    expect(actions.a.tabs.selectedTab()).toBe('a');
    expect([a.numberOfViews, b.numberOfViews]).toEqual([1, 2]);
    release();
    expect(events.filter(event => event.startsWith('release')).sort()).toEqual(['release a', 'release a detail', 'release b', 'release b detail']);
    expect(pool.getPoolCounts().NavControllerView).toEqual({ free: 2, total: 2 });
    expect(pool.getPoolCounts().SolidNavController).toBeUndefined();
  });

  it('tracks page visits through real tabs, Back and host cover independently of focus', () => {
    const events: string[] = [];
    const handles: Record<string, ReturnType<typeof useScreen>> = {};
    const leaving = vi.fn();
    const page = (name: string) => (): Child => hsView(Screen, { id: name }, undefined, () => {
      const screen = useScreen();
      const nav = useNavigation();
      handles[name] = screen;
      onAppear(() => { events.push('show ' + screen.id); });
      onDisappear(() => { events.push('hide ' + screen.id); });
      onCleanup(() => {
        events.push('release ' + screen.id);
        if (name === 'story') {
          leaving(screen.isVisible());
          screen.dismiss();
        }
      });
      useFocusable({ onKey: { OK: onPress(() => nav.push(page('story'))) } });
      return new WebSGGroup();
    });
    const bar = () => {
      const tabs = useTabs();
      useFocusable({ onKey: { right: onPress(() => tabs.selectTab('b')), left: onPress(() => tabs.selectTab('a')) } });
      return new WebSGGroup();
    };
    const { press, view, release } = mount(() => hsView(Application, {}, undefined, () =>
      hsView(TabController, { skipFocusOnTabChange: true }, { tabBar: () => bar }, () => [
        hsView(Tab, { id: 'a' }, { screen: () => page('a') }),
        hsView(Tab, { id: 'b' }, { screen: () => page('b') }),
      ])));
    const dismiss = vi.spyOn(view, 'dismiss').mockImplementation(() => {});
    press(Key.Down);
    press(Key.Ok);
    press(Key.Up);
    const story = handles.story;
    expect(story.isVisible()).toBe(true);
    expect(events).toEqual(['show a', 'hide a', 'show story']);
    press(Key.Right);
    expect(story.isVisible()).toBe(false);
    expect(story.isDisposed()).toBe(false);
    view.onDisappear();
    view.onAppear();
    press(Key.Left);
    expect(handles.story).toBe(story);
    expect(events.slice(3)).toEqual(['hide story', 'show b', 'hide b', 'show b', 'hide b', 'show story']);
    press(Key.Down);
    press(Key.Back);
    press(Key.Back, false);
    expect(story.isDisposed()).toBe(true);
    expect(leaving).toHaveBeenCalledExactlyOnceWith(false);
    expect(dismiss).not.toHaveBeenCalled();
    expect(events.slice(-3)).toEqual(['hide story', 'release story', 'show a']);
    release();
    expect(events.filter(e => e.startsWith('release')).sort()).toEqual(['release a', 'release b', 'release story']);
    expect(events.filter(e => e === 'hide a')).toHaveLength(2);
  });

  it('diagnoses missing providers, invalid tab ids and missing screen factories', () => {
    expect(useNavigation).toThrow(/useNavigation.*NavController/);
    expect(useTabs).toThrow(/useTabs.*TabController/);
    expect(() => Tab({})).toThrow(/Tab.*TabController/);
    expect(() => mount(() => hsView(NavController, {}))).toThrow(/NavController.*screen/);
    const child = () => hsView(Tab, { id: 'same', screen: () => undefined });
    expect(() => mount(() => hsView(TabController, {}, undefined, () => [child(), child()]))).toThrow(/unique/);
  });

  it('bubbles Back from a tab root to its enclosing controller, then to the hosted screen', () => {
    const item = () => {
      const nav = useNavigation();
      useFocusable({ onKey: { OK: onPress(() => nav.push(() => new WebSGGroup())) } });
      return new WebSGGroup();
    };
    const library = () => hsView(TabController, {}, undefined, () => hsView(Tab, { id: 'stories', screen: item }));
    const start = () => {
      const nav = useNavigation();
      useFocusable({ onKey: { OK: onPress(() => nav.push(library)) } });
      return new WebSGGroup();
    };
    const { press, fallback } = mount(() => hsView(NavController, { screen: start }));
    press(Key.Ok);
    press(Key.Ok);
    for (let depth = 2; depth > 0; depth--) {
      press(Key.Back);
      press(Key.Back, false);
      expect(fallback).not.toHaveBeenCalled();
    }
    press(Key.Back);
    expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Back, true);
  });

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
