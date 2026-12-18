import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformAppInitializer } from '@hs-src/hosanna-ui/targets/roku/app/AppInitializer.roku';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import type { IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import type { ISGNTimer } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { RokuInputClock } from './RokuInputClock';
import { RokuRemoteInputAdapter } from './lib/input/RokuRemoteInputAdapter';
import { KeyState, type HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';

describe('Roku input-driven clock', () => {
  let now: number;
  let cached: number;
  let frames: number;
  let main: boolean[];
  let fire: () => void;
  let timers: TimerService;
  let clock: RokuInputClock;
  let timer: ISGNTimer;
  let work: () => void;
  const system = { now: () => cached, _tick: () => { cached = now; } };

  beforeEach(() => {
    now = cached = frames = 0;
    main = [];
    work = () => {};
    prepareUITestEnv({ __hs_container: { systemService: system } });
    timers = new TimerService();
    timer = {
      observeFieldScoped: vi.fn((_field, cb) => { fire = cb; }),
      unobserveFieldScoped: vi.fn(),
    } as unknown as ISGNTimer;
    class Clock extends RokuInputClock {
      protected override driveMain(active: boolean) {
        main.push(active);
      }

      protected override tick() {
        frames++;
        system._tick();
        timers._tick(16);
        work();
      }
    }
    clock = new Clock(timers, timer);
    timers.frameClock = clock;
    clock.start();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    [undefined, false, false, false],
    ['true', false, false, false],
    [true, true, false, false],
    [true, false, true, false],
    [true, false, false, true],
  ])('selects only an explicit scene-clock opt-in (%s, event %s, main %s)', (value, event, main, enabled) => {
    vi.stubGlobal('__ROKU__', true);
    vi.stubGlobal('__ROKU_RENDER_LOOP_EVENT__', event);
    vi.stubGlobal('__ROKU_RENDER_LOOP_MAIN_THREAD__', main);
    const scene = { mainCommand: undefined };
    const viewManager = new ViewManager();
    vi.stubGlobal('GetGlobalAA', () => ({ scene }));
    const create = vi.fn(() => timer);
    vi.stubGlobal('CreateObject', create);
    vi.spyOn(AppUtils, 'getBuildConfig').mockReturnValueOnce(value).mockReturnValue('');
    vi.spyOn(AppUtils, 'resolve').mockReturnValue(viewManager);
    const registerAdapter = vi.fn();
    const app = { timerService: timers } as BaseApp;
    clock.stop();
    timers.frameClock = undefined;
    new PlatformAppInitializer().registerInputAdapters({ registerAdapter } as unknown as IInputAdapterManager, app);
    expect(registerAdapter).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(scene.mainCommand).toEqual(enabled ? { command: 'UseSceneClock' } : undefined);
    expect(viewManager.frameClock).toBe(timers.frameClock);
    expect(registerAdapter.mock.calls[0][0].frameClock).toBe(timers.frameClock);
  });

  it.each(['Timer', 'Poster', 'missing'])('parks only a named host Timer and keeps its fire observer isolated (%s)', subtype => {
    vi.stubGlobal('__ROKU__', true);
    vi.stubGlobal('__ROKU_RENDER_LOOP_EVENT__', false);
    vi.stubGlobal('__ROKU_RENDER_LOOP_MAIN_THREAD__', false);
    const scene = { mainCommand: undefined };
    const existing = { control: 'start', subtype: () => subtype, unobserveField: vi.fn(), observeFieldScoped: vi.fn() };
    vi.stubGlobal('GetGlobalAA', () => ({ scene, myTimer: subtype === 'missing' ? undefined : existing }));
    const create = vi.fn(() => timer);
    vi.stubGlobal('CreateObject', create);
    vi.spyOn(AppUtils, 'getBuildConfig').mockReturnValueOnce(true).mockReturnValue('myTimer');
    vi.spyOn(AppUtils, 'resolve').mockReturnValue(new ViewManager());
    clock.stop();
    timers.frameClock = undefined;
    new PlatformAppInitializer().registerInputAdapters({ registerAdapter: vi.fn() } as unknown as IInputAdapterManager,
      { timerService: timers } as BaseApp);
    expect(existing.unobserveField).not.toHaveBeenCalled();
    expect(existing.observeFieldScoped).not.toHaveBeenCalled();
    if (subtype === 'Timer') {
      expect(create).toHaveBeenCalledExactlyOnceWith('roSGNode', 'Timer');
      expect(existing.control).toBe('stop');
      expect(timer.control).toBe('start');
      expect(timers.frameClock).toMatchObject({ running: true });
      expect(scene.mainCommand).toEqual({ command: 'UseSceneClock' });
    } else {
      expect(create).not.toHaveBeenCalled();
      expect(existing.control).toBe('start');
      expect(timers.frameClock).toBeUndefined();
      expect(scene.mainCommand).toBeUndefined();
    }
  });

  it('sleeps after the first pass, coalesces requests and never nests a tick', () => {
    fire();
    expect(timer.control).toBe('stop');
    fire();
    expect(frames).toBe(1);
    work = () => { clock.onInput(); clock.requestFrame(); };
    clock.onInput();
    expect(frames).toBe(1);
    fire();
    expect(frames).toBe(2);
    expect(timer.repeat).toBe(true);
    work = () => {};
    fire();
    expect(frames).toBe(3);
    expect(timer.control).toBe('stop');
  });

  it('preserves absolute deadlines across idle time, cancellation and repeating work', () => {
    fire();
    now = 4800;
    const task = vi.fn();
    const id = timers.setInterval(task, 1000);
    const early = timers.setTimeout(() => {}, 250);
    expect(timer.repeat).toBe(false);
    expect(timer.duration).toBeCloseTo(0.25);
    now = 4900;
    timers.clearTimeout(early);
    expect(timer.duration).toBeCloseTo(0.9);
    now = 5800;
    fire();
    expect(task).toHaveBeenCalledTimes(1);
    expect(timer.duration).toBeCloseTo(1);
    timers.clearInterval(id);
    expect(timer.control).toBe('stop');
  });

  it('replaces the repeat period with a one-shot rounded up to the next millisecond', () => {
    const callback = vi.fn();
    timers.setTimeout(callback, 51_587.25);
    expect(timer.repeat).toBe(true);
    fire();
    expect(timer.repeat).toBe(false);
    expect(timer.duration).toBe(51.588);
    now = 100;
    clock.onInput();
    fire();
    expect(timer.duration).toBe(51.488);
    expect(callback).not.toHaveBeenCalled();
    now = 51_588;
    fire();
    expect(callback).toHaveBeenCalledOnce();
    // The native one-shot ends by itself. Ignore any queued fire after that.
    const completedFrames = frames;
    fire();
    expect(frames).toBe(completedFrames);
  });

  it('retains continuous ticking for existing animations and lets passive views sleep', () => {
    const passive = { id: 'idle', ticksOnDemand: true, _tick: vi.fn() };
    const anim = { id: 'animation', _tick: vi.fn() };
    timers.registerTickable(passive);
    fire();
    expect(timer.control).toBe('stop');
    timers.registerTickable(anim);
    fire();
    expect(timer.control).toBe('start');
    expect(timer.repeat).toBe(true);
    expect(anim._tick).toHaveBeenCalledOnce();
    timers.unregisterTickable(anim);
    expect(timer.control).toBe('stop');
  });

  it('wakes for invalidation and processes work added during layout on the next pass', () => {
    const views = new ViewManager();
    views.frameClock = clock;
    work = () => views._tick();
    fire();
    const apply = vi.fn();
    const view = {
      _hid: 'view', onWillApplyStateChanges: () => {}, applyStateChanges: apply,
      performViewManagerLayoutChildren: () => views.invalidateViewState(view),
    } as unknown as Parameters<ViewManager['invalidateViewLayout']>[0];
    views.invalidateViewLayout(view);
    expect(timer.control).toBe('start');
    fire();
    expect(apply).not.toHaveBeenCalled();
    fire();
    expect(apply).toHaveBeenCalledOnce();
    expect(timer.control).toBe('stop');
  });

  it('refreshes the key epoch after sleep and dispatches one tap immediately or one held sequence', () => {
    const remote = new RokuRemoteInputAdapter();
    const events: KeyState[] = [];
    remote.attach({
      dispatchInputEvent: (event: HsInputEvent) => events.push(event.keyState),
    } as unknown as Parameters<RokuRemoteInputAdapter['attach']>[0]);
    remote.frameClock = clock;
    work = () => remote._tick(16);
    fire();
    now = 16000;
    remote.onKeyEvent('Right', true);
    expect(remote.getCurrentKeyEventInfo().timestamp).toBe(now);
    now += 30;
    remote.onKeyEvent('Right', false);
    expect(events).toEqual([KeyState.None, KeyState.Press, KeyState.Release]);
    fire();
    expect(timer.control).toBe('stop');
    now += 8000;
    remote.onKeyEvent('Right', true);
    now += 499;
    fire();
    expect(events.at(-1)).toBe(KeyState.None);
    now++;
    fire();
    now += 110;
    fire();
    remote.onKeyEvent('Right', false);
    expect(events.slice(3)).toEqual([KeyState.None, KeyState.LongPress, KeyState.LongPressUpdate, KeyState.LongPressEnd]);
    fire();
    expect(timer.control).toBe('stop');
    remote.detach();
  });

  function attachRemote(dispatchInputEvent: (event: HsInputEvent) => void = vi.fn()) {
    const remote = new RokuRemoteInputAdapter();
    remote.attach({ dispatchInputEvent } as unknown as IInputAdapterManager);
    remote.frameClock = clock;
    work = () => remote._tick(16);
    return remote;
  }

  it('keeps Main awake for one active burst and parks it before the next timer deadline', () => {
    const remote = attachRemote();
    const deadline = vi.fn();
    timers.setTimeout(deadline, 2000);
    fire();
    expect(timer.repeat).toBe(false);
    expect(main).toEqual([]);
    now = 250;
    remote.onKeyEvent('Down', true);
    expect(timer.repeat).toBe(true);
    expect(timer.duration).toBe(0.008);
    now = 850;
    fire();
    expect(main).toEqual([true]);
    now = 900;
    remote.onKeyEvent('Down', false);
    fire();
    expect(main).toEqual([true, false]);
    expect(timer.repeat).toBe(false);
    expect(timer.duration).toBeCloseTo(1.1);
    expect(deadline).not.toHaveBeenCalled();
    now = 2000;
    fire();
    expect(deadline).toHaveBeenCalledOnce();
    expect(main).toEqual([true, false]);
    remote.detach();
  });

  it('parks the active timer on shutdown even while input is held', () => {
    const remote = attachRemote();
    remote.onKeyEvent('Right', true);
    clock.stop();
    clock.stop();
    fire();
    expect(main).toEqual([true, false]);
    remote.detach();
  });

  it('lets the Scene timer service ongoing work alone once input and layout settle', () => {
    const animation = { id: 'animation', _tick: vi.fn() };
    timers.registerTickable(animation);
    fire();
    work = () => clock.requestFrame();
    clock.onInput();
    fire();
    expect(main).toEqual([true]);
    work = () => {};
    fire();
    expect(main).toEqual([true, false]);
    expect(timer.repeat).toBe(true);
    expect(timer.duration).toBeCloseTo(1 / 60, 5);
    timers.unregisterTickable(animation);
    expect(timer.control).toBe('stop');
  });

  it('delivers every press and release across rapid reversals between native frames', () => {
    const events: [string | undefined, KeyState][] = [];
    const remote = attachRemote(event => {
      if (event.keyState === KeyState.Press || event.keyState === KeyState.Release) {
        events.push([event.rawKey, event.keyState]);
      }
    });
    fire();
    const keys = ['Right', 'Right', 'Left', 'Left', 'Right', 'Left'];
    for (const key of keys) {
      remote.onKeyEvent(key, true);
      now++;
      remote.onKeyEvent(key, false);
    }
    fire();
    expect(events).toEqual(keys.flatMap(key => [[key, KeyState.Press], [key, KeyState.Release]]));
    expect(main).toEqual([true, false]);
    expect(timer.control).toBe('stop');
    remote.detach();
  });

  it('retains a pending layout wake when input switches the repeat cadence', () => {
    const layout = vi.fn();
    work = layout;
    clock.requestFrame();
    clock.onInput();
    fire();
    expect(layout).toHaveBeenCalledOnce();
    expect(main).toEqual([true, false]);
    expect(timer.control).toBe('stop');
  });

  it.each([false, true])('keeps nested taps in order with another key pending (%s)', pending => {
    const events: [string | undefined, KeyState][] = [];
    let injected = false;
    const remote = attachRemote(event => {
      events.push([event.rawKey, event.keyState]);
      if (!injected && event.keyState === KeyState.Press) {
        injected = true;
        remote.onKeyEvent('Left', true);
        remote.onKeyEvent('Left', false);
      }
    });
    remote.onKeyEvent('Right', true);
    remote.onKeyEvent('Right', false);
    if (pending) remote.onKeyEvent('Down', true);
    fire();
    if (pending) remote.onKeyEvent('Down', false);
    fire();
    const keys = pending ? ['Right', 'Left', 'Down'] : ['Right', 'Left'];
    expect(events).toEqual(keys.flatMap(key => [[key, KeyState.None], [key, KeyState.Press], [key, KeyState.Release]]));
    remote.detach();
  });

  it('does not re-enter an uncompleted one-shot from a Main-driven frame', () => {
    const remote = attachRemote();
    remote.onKeyEvent('Right', true);
    const inject = vi.fn(() => remote.onKeyEvent('Right', false));
    timers.setTimeout(inject, 100);
    now = 100;
    system._tick();
    timers._tick(16);
    fire();
    expect(inject).toHaveBeenCalledOnce();
    remote.detach();
  });

  it('cancels a pending wake on stop and resumes without accumulating subscriptions', () => {
    const callback = vi.fn();
    timers.setTimeout(callback, 1000);
    fire();
    clock.stop();
    clock.stop();
    now = 2000;
    fire();
    clock.onInput();
    expect(callback).not.toHaveBeenCalled();
    expect(timer.unobserveFieldScoped).toHaveBeenCalledExactlyOnceWith('fire');
    clock.start();
    clock.start();
    fire();
    expect(callback).toHaveBeenCalledOnce();
    expect(timer.observeFieldScoped).toHaveBeenCalledTimes(2);
    expect(timer.control).toBe('stop');
  });
});
