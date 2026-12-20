import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { NotificationCenter } from '@hs-src/hosanna-ui/lib/NotificationCenter';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { hsChild, hsView, useLaunchConfig } from './bindings';
import { useService } from './host';
import { Application, Screen, onAppear, onDisappear, onResume, onSuspend, useApp, useScreen, useTimer } from './lifecycle';
import { createSignal, onCleanup, withContext } from './solid';
import { SolidScreenView } from './SolidScreen';

describe('hosted app and screen hooks', () => {
  let view: SolidScreenView;
  let app: BaseApp;
  let notifications: NotificationCenter;
  const scheduled: (() => void)[] = [];
  const timers = {
    setTimer: vi.fn((callback: () => void, _ms: number, _repeat: boolean) => scheduled.push(callback)),
    clearTimeout: vi.fn(),
  };
  const press = (key: Key) => {
    const event = { key, isKeyPress: true } as HsInputEvent;
    view.onInputEvent(event);
    return event.preventDefault;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    scheduled.length = 0;
    app = Object.create(BaseApp.prototype) as BaseApp;
    app.launchArgs = { contentId: 'coast' };
    notifications = new NotificationCenter();
    prepareUITestEnv({ __hs_container: {
      app, notificationCenter: notifications, timerService: timers,
      nodePool: { get: () => new WebSGGroup(), release: vi.fn() },
      viewManager: { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() },
    } });
    view = new SolidScreenView();
    view.renderer = new WebSGGroup();
    view.isFocused = true;
  });

  it('keeps the existing app, screen inputs and state across cover, suspension, wake and disposal', () => {
    const events: string[] = [];
    const unsubscribe = vi.spyOn(notifications, 'unsubscribe');
    const fallback = vi.fn(() => true);
    const dismiss = vi.spyOn(view, 'dismiss').mockImplementation(() => {});
    let screen!: ReturnType<typeof useScreen>;
    view.component = props => {
      props.onKey(fallback);
      return hsView(Application, {}, undefined, () => hsView(Screen, { id: 'home' }, undefined, () => {
        screen = useScreen();
        expect(screen.id).toBe('home');
        expect(useApp()).toBe(app);
        expect(screen.launchArgs).toBe(app.launchArgs);
        expect(useLaunchConfig().launchParams()).toBe(screen.launchArgs);
        expect(useService<typeof timers>('timerService')).toBe(timers);
        const [count, setCount] = createSignal(0);
        screen.onKey((key, pressed) => {
          if (key !== Key.Ok || !pressed) return false;
          setCount(count() + 1);
          return true;
        });
        events.push('mount');
        onAppear(() => { events.push('appear ' + count()); });
        onDisappear(() => {
          expect(screen.isVisible()).toBe(false);
          events.push('disappear');
        });
        onSuspend(() => { events.push('suspend'); });
        onResume(() => { events.push('resume'); });
        onCleanup(() => { events.push('dispose'); });
        return hsView('group', {});
      }));
    };
    view.onAppear();
    view.onAppear();
    expect(press(Key.Ok)).toBe(true);
    expect(press(Key.Left)).toBe(true);
    expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Left, true);
    view.onDisappear();
    view.onDisappear();
    view.hibernateView();
    expect(screen.isVisible()).toBe(false);
    expect(screen.isDisposed()).toBe(false);
    screen.dismiss();
    app.onRokuSuspend({});
    app.onRokuSuspend({});
    expect(screen.isSuspended()).toBe(true);
    app.onRokuResume({});
    app.onRokuResume({});
    view.onAppear();
    view.wakeView();
    app.onRokuSuspend({});
    expect(screen.isVisible()).toBe(true);
    expect(press(Key.Ok)).toBeFalsy();
    screen.dismiss();
    expect(dismiss).not.toHaveBeenCalled();
    app.onRokuResume({});
    screen.dismiss({ animated: false });
    expect(dismiss).toHaveBeenCalledExactlyOnceWith({ animated: false });
    view.onUnmount();
    view.onUnmount();
    screen.dismiss();
    expect(dismiss).toHaveBeenCalledOnce();
    expect(screen.isDisposed()).toBe(true);
    expect(screen.isVisible()).toBe(false);
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(events).toEqual(['mount', 'appear 0', 'disappear', 'suspend', 'resume', 'appear 1',
      'suspend', 'resume', 'disappear', 'dispose']);
  });

  it('routes keys and visibility to retained pages, then detaches a removed branch', () => {
    const [home, select] = createSignal(true);
    const [mounted, mount] = createSignal(true);
    const events: string[] = [];
    const dismiss = vi.spyOn(view, 'dismiss').mockImplementation(() => {});
    const page = (name: string, selected: () => boolean) => withContext('page-visible', selected, () =>
      hsView(Screen, { id: name, onKey: () => { events.push(name); return true; } }, undefined, () => {
        const handle = useScreen();
        onAppear(() => { events.push('show ' + handle.id); });
        onDisappear(() => { events.push('hide ' + handle.id); });
        onCleanup(() => { events.push('release ' + handle.id); });
        return hsView('group', {});
      }));
    let first!: ReturnType<typeof useScreen>;
    view.component = () => [
      withContext('page-visible', home, () => { first = useScreen(); return page('home', home); }),
      hsChild(() => mounted() ? page('details', () => !home()) : undefined),
    ];
    view.onAppear();
    press(Key.Ok);
    select(false);
    first.dismiss();
    expect(dismiss).not.toHaveBeenCalled();
    press(Key.Ok);
    mount(false);
    expect(press(Key.Ok)).toBeFalsy();
    select(true);
    press(Key.Ok);
    view.onDisappear();
    view.onUnmount();
    expect(events).toEqual(['show home', 'home', 'hide home', 'show details', 'details',
      'hide details', 'release details', 'show home', 'home', 'hide home', 'release home']);
  });

  it('leaves focus with the tab bar and handles removal while a key bubbles', () => {
    const [focused, focus] = createSignal(false);
    const [mounted, mount] = createSignal(true);
    const fallback = vi.fn(() => true);
    const detached = vi.fn(() => true);
    const appear = vi.fn();
    const close = vi.fn(() => { mount(false); return false; });
    view.component = props => {
      props.onKey(fallback);
      return withContext('page-active', focused, () => hsChild(() => {
        if (!mounted()) return undefined;
        onAppear(appear);
        useScreen().onKey(detached);
        useScreen().onKey(close);
        return hsView('group', {});
      }));
    };
    view.onAppear();
    press(Key.Ok);
    expect(close).not.toHaveBeenCalled();
    focus(true);
    press(Key.Ok);
    expect(close).toHaveBeenCalledOnce();
    expect(appear).toHaveBeenCalledOnce();
    expect(detached).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalledTimes(2);
    view.onUnmount();
  });

  it('clears only the borrowing owner’s pending timers and rejects late work after reopen', () => {
    const tick = vi.fn();
    const other = vi.fn();
    const appear = vi.fn();
    const suspend = vi.fn();
    let timer!: ReturnType<typeof useTimer>;
    view.component = () => {
      timer = useTimer();
      timer.setTimeout(tick, 20);
      onSuspend(suspend);
      onAppear(() => {
        appear();
        useTimer().setInterval(tick, 1000);
      });
      return hsView('group', {});
    };
    view.onAppear();
    const previous = timer;
    const borrowed = timers.setTimer(other, 10, true);
    timer.clearInterval(borrowed);
    scheduled[0]();
    scheduled[1]();
    view.onDisappear();
    scheduled[1]();
    expect(tick).toHaveBeenCalledTimes(2);
    expect(timers.clearTimeout.mock.calls).toEqual([[2]]);
    view.onAppear();
    const delayed = timer.setTimeout(tick, 10);
    timer.clearTimeout(delayed);
    timer.clearTimeout(delayed);
    timer.setInterval(tick, 20);
    const component = view.component;
    view.onUnmount();
    expect(timers.clearTimeout.mock.calls).toEqual([[2], [5], [4], [6]]);
    expect(previous.setTimeout(tick, 50)).toBe(-1);
    view.renderer = new WebSGGroup();
    view.component = component;
    view.onAppear();
    app.onRokuSuspend({});
    app.onRokuResume({});
    expect(suspend).toHaveBeenCalledOnce();
    expect(appear).toHaveBeenCalledTimes(3);
    for (const callback of scheduled) callback();
    expect(tick).toHaveBeenCalledTimes(4);
    expect(other).toHaveBeenCalledOnce();
    view.onUnmount();
  });

  it('identifies the unavailable hook or component outside a hosted owner', () => {
    for (const hook of [useApp, useScreen, useTimer, onAppear, onDisappear, onSuspend, onResume]) {
      expect(() => hook(vi.fn())).toThrow(new RegExp(hook.name + '.*hosted Solid screen'));
    }
    expect(() => Application({})).toThrow(/Application.*hosted Solid screen/);
    expect(() => Screen({})).toThrow(/Screen.*hosted Solid screen/);
  });
});
