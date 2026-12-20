import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { hsChild, hsView, useInput, useLaunchConfig } from './bindings';
import { currentSolidHost, hsSetInterval, useService, type SolidScreenProps } from './host';
import { onPress, useFocusable } from './navigation';
import { createResource } from './resources';
import { createEffect, createSignal, onCleanup } from './solid';
import { SolidScreenView } from './SolidScreen';

describe('SolidScreen under BaseApp', () => {
  const launchArgs = { contentId: 'Lakeside' };
  const timers = {
    setTimer: vi.fn((_callback: () => void, _delay: number, _repeat: boolean) => 7),
    clearTimeout: vi.fn(),
  };
  const setFocus = vi.fn();
  const release = vi.fn();
  let view: SolidScreenView;
  beforeEach(() => {
    vi.clearAllMocks();
    prepareUITestEnv({ __hs_container: {
      app: { launchArgs, timerService: timers },
      focusManager: { setFocus }, instancePool: { release },
      timerService: timers,
      nodePool: { get: () => new WebSGGroup(), release: vi.fn() },
      viewManager: { invalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() },
    } });
    view = new SolidScreenView();
    view.renderer = new WebSGGroup();
    view.isFocused = true;
  });

  it('uses one launch and input owner, retains the root across hibernation and releases it once', () => {
    const pressed = vi.fn((key: Key, down: boolean) => down && key === Key.Ok);
    const cleanup = vi.fn();
    const component = vi.fn((props: SolidScreenProps) => {
      expect(currentSolidHost()?.owner).toBe(view);
      expect(currentSolidHost()?.screen).toBe(props);
      expect(props.launchArgs).toEqual(launchArgs);
      expect(useInput().inputParams()).toEqual(launchArgs);
      props.onKey(pressed);
      hsSetInterval(() => {}, 30);
      onCleanup(cleanup);
      return hsView('group', {});
    });
    view.component = component;
    view.onAppear();
    expect(currentSolidHost()).toBeUndefined();
    const first = view.renderer!;
    const tree = first.getChild(0);
    const event = { key: Key.Ok, isKeyPress: true } as HsInputEvent;
    view.onInputEvent(event);
    expect(event.preventDefault).toBe(true);
    view.onDisappear();
    view.onInputEvent(event);
    view.hibernateView();
    expect(first.getChildCount()).toBe(0);
    expect(cleanup).not.toHaveBeenCalled();
    view.onAppear();
    view.wakeView();
    expect(view.renderer!.getChild(0)).toBe(tree);
    expect(component).toHaveBeenCalledTimes(1);
    expect(pressed).toHaveBeenCalledExactlyOnceWith(Key.Ok, true);
    expect(timers.setTimer).toHaveBeenCalledExactlyOnceWith(expect.any(Function), 30, true);
    view.onUnmount();
    view.onUnmount();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(timers.clearTimeout).toHaveBeenCalledExactlyOnceWith(7);
  });

  it('resolves required extension services in the host and releases each subscription with its screen', () => {
    expect(() => useService('timerService')).toThrow(/timerService.*hosted Solid/);
    view.component = () => {
      expect(() => useService('missingClock')).toThrow(/missingClock.*not found/);
      const clock = useService<typeof timers>('timerService');
      const handle = clock.setTimer(() => {}, 100, true);
      onCleanup(() => clock.clearTimeout(handle));
      return hsView('group', {});
    };
    view.onAppear();
    view.onDisappear();
    view.onAppear();
    expect(timers.setTimer).toHaveBeenCalledTimes(1);
    expect(timers.clearTimeout).not.toHaveBeenCalled();
    view.onUnmount();
    expect(timers.clearTimeout).toHaveBeenCalledExactlyOnceWith(7);
    expect(() => useService('timerService')).toThrow(/hosted Solid/);
  });

  it('dispatches to the attached focus boundary first and bubbles one unhandled Back', () => {
    const [present, show] = createSignal(true);
    const action = vi.fn();
    const fallback = vi.fn(() => false);
    const parent = vi.fn();
    view.eventHandlers.onInputEvent = parent;
    view.component = props => {
      props.onKey(fallback);
      return hsChild(() => present() ? hsView('RootFocusBoundary', {}, undefined, () => {
        useFocusable({ onKey: { OK: onPress(action) } });
        return hsView('group', {});
      }) : undefined);
    };
    view.onAppear();
    const press = (key: Key) => view.onInputEvent({ key, isKeyPress: true } as HsInputEvent);
    press(Key.Ok);
    expect(action).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
    expect(parent).not.toHaveBeenCalled();
    press(Key.Back);
    expect(parent).toHaveBeenCalledOnce();
    expect(fallback).toHaveBeenCalledExactlyOnceWith(Key.Back, true);
    show(false);
    press(Key.Ok);
    expect(action).toHaveBeenCalledOnce();
    expect(fallback).toHaveBeenLastCalledWith(Key.Ok, true);
    show(true);
    press(Key.Ok);
    expect(action).toHaveBeenCalledTimes(2);
    view.onUnmount();
    press(Key.Ok);
    expect(action).toHaveBeenCalledTimes(2);
  });

  it('routes child keys through the active branch and restores the JSX slot on wake', () => {
    const [active, select] = createSignal(true);
    const child = new SolidScreenView();
    child.renderer = new WebSGGroup();
    const free = vi.spyOn(child, 'release').mockImplementation(() => {});
    vi.spyOn(view, 'buildView').mockReturnValue(child);
    vi.spyOn(view, 'isInFocusChain').mockReturnValue(true);
    vi.spyOn(child, 'isInFocusChain').mockImplementation(active);
    const dismiss = vi.spyOn(view, 'dismiss').mockImplementation(() => {});
    const struct = {} as ViewStruct<ViewState>;
    const handler = vi.fn(() => true);
    let screen!: SolidScreenProps;
    view.component = props => {
      screen = props;
      props.onKey(handler);
      return hsView('RootFocusBoundary', {}, { focusActive: active }, () => {
        const owner = useFocusable({ focusId: 'places' });
        return currentSolidHost()!.mountView!(struct, owner.isFocused);
      });
    };
    view.onAppear();
    expect(view.buildView).toHaveBeenCalledWith(struct, view);
    expect(release).toHaveBeenCalledExactlyOnceWith(struct);
    expect(setFocus).toHaveBeenCalledExactlyOnceWith(child);
    const slot = view.renderer!.getChild(0)!.getChild(0)!;
    expect(slot.getChild(0)).toBe(child.renderer);
    view.isFocused = false;
    const event = { key: Key.Back, isKeyPress: true } as HsInputEvent;
    view.onInputEvent(event);
    expect(event.preventDefault).toBe(true);
    screen.dismiss();
    expect(dismiss).toHaveBeenCalledOnce();
    vi.mocked(child.isInFocusChain).mockReturnValue(true);
    select(false);
    expect(setFocus).toHaveBeenLastCalledWith(view);
    view.onDisappear();
    select(true);
    screen.dismiss();
    view.onInputEvent(event);
    expect(setFocus).toHaveBeenCalledTimes(2);
    expect(dismiss).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledOnce();
    view.hibernateView();
    slot.removeChild(child.renderer);
    child.renderer = new WebSGGroup();
    view.onAppear();
    view.wakeView();
    expect(slot.getChild(0)).toBe(child.renderer);
    view.onUnmount();
    select(false);
    view.onUnmount();
    expect(free).toHaveBeenCalledOnce();
    expect(setFocus).toHaveBeenCalledTimes(2);
  });

  it('drops stale focus, dismiss and resource callbacks even when the same view instance returns', () => {
    const pending = new HsPromise<string>();
    const [visible, show] = createSignal(false);
    const updates: unknown[] = [];
    const dismiss = vi.spyOn(view, 'dismiss').mockImplementation(() => {});
    let initial!: SolidScreenProps;
    let focus!: ReturnType<typeof vi.fn>;
    view.component = props => {
      initial = props;
      const [value] = createResource(() => pending);
      createEffect(() => { updates.push(value()); });
      createEffect(() => {
        if (!visible()) return;
        expect(currentSolidHost()?.owner).toBe(view);
        expect(useLaunchConfig().launchParams()).toEqual(launchArgs);
        const child = hsView('group', { gainFocus: true }) as WebSGGroup;
        focus = vi.fn();
        child.setFocus = focus;
      });
      return hsView('group', {});
    };
    view.onAppear();
    show(true);
    const delayed = timers.setTimer.mock.calls[0][0];
    view.onDisappear();
    view.onAppear();
    delayed();
    expect(focus).not.toHaveBeenCalled();
    show(false);
    show(true);
    timers.setTimer.mock.calls[1][0]();
    expect(focus).toHaveBeenCalledExactlyOnceWith(true);
    initial.dismiss({ animated: false });
    expect(dismiss).toHaveBeenCalledExactlyOnceWith({ animated: false });
    dismiss.mockClear();
    show(false);
    show(true);
    const last = timers.setTimer.mock.calls[2][0];
    view.onUnmount();
    view.renderer = new WebSGGroup();
    view.component = () => hsView('group', {});
    view.onAppear();
    pending.resolve('stale');
    last();
    initial.dismiss();
    expect(updates).toEqual([undefined]);
    expect(focus).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(view.renderer.getChildCount()).toBe(1);
    view.onUnmount();
  });
});
