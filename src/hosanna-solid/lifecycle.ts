import type { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import type { IScreenDismissOptions } from '@hs-src/hosanna-ui/views/lib/view-api';
import { currentSolidHost, useService, type HostedSolidContext, type SolidKeyHandler } from './host';
import { hsInvoke, hsRead, type Child, type Props } from './properties';
import { contextValue, createEffect, createMemo, createSignal, onCleanup, solidValueEqual, untrack, withContext } from './solid';

function requireHost(name: string): HostedSolidContext {
  const host = currentSolidHost();
  if (!host) throw new Error(name + ' requires a hosted Solid screen');
  return host;
}

export function useApp<T = BaseApp>(): T {
  requireHost('useApp');
  return contextValue<T>('solid-app') ?? useService<T>('app');
}

export function Application(props: Props): Child {
  requireHost('Application');
  return withContext('solid-app', useApp(), () => hsRead<Child>(props, 'children'));
}

// A retained tab can still be visible while the tab bar owns focus. Only
// changes to the selected page or the enclosing view end a visible interval.
function visibility(host: HostedSolidContext) {
  const visible = host.visible;
  const page = contextValue<() => boolean>('page-visible');
  // A pop removes its page before the stack publishes a revision. Handles
  // must read the live page guard even during that page's cleanup.
  return () => (!visible || visible()) && (!page || page());
}

export function useScreen() {
  const host = requireHost('useScreen');
  const id = contextValue<string>('screen-id') ?? host.owner.id ?? '';
  const visible = visibility(host);
  const suspended = host.suspended;
  const focused = contextValue<() => boolean>('page-active');
  const hostActive = contextValue<() => boolean>('host-active');
  const handlers = host.keyHandlers;
  const state: { disposed: boolean; key?: SolidKeyHandler } = { disposed: false };
  const isVisible = () => !state.disposed && visible();
  const isSuspended = () => !state.disposed && !!suspended && suspended();
  const active = () => isVisible() && (!hostActive || hostActive()) && (!focused || focused());
  const handle: SolidKeyHandler = (key, pressed) =>
    active() && hsInvoke<boolean>(state.key, [key, pressed]);
  const [listening, listen] = createSignal(false);
  createEffect(() => {
    if (!listening() || !handlers || !active()) return;
    handlers.push(handle);
    onCleanup(() => {
      for (let i = 0; i < handlers.length; i++) {
        if (solidValueEqual(handlers[i], handle)) {
          handlers.splice(i, 1);
          break;
        }
      }
    });
  });
  const onKey = (handler: SolidKeyHandler) => {
    if (state.disposed) return;
    state.key = handler;
    listen(true);
  };
  onCleanup(() => {
    state.disposed = true;
    state.key = undefined;
  });
  const dismissScreen = host.screen.dismiss;
  const dismiss = (options?: IScreenDismissOptions) => {
    if (untrack(active)) dismissScreen(options);
  };
  return { id, launchArgs: host.screen.launchArgs, isVisible, isSuspended, isDisposed: () => state.disposed, onKey, dismiss };
}

export function Screen(props: Props): Child {
  requireHost('Screen');
  if (props.onKey || props.hsBindings?.onKey) {
    useScreen().onKey((key, pressed) => hsInvoke<boolean>(hsRead(props, 'onKey'), [key, pressed]));
  }
  return withContext('screen-id', hsRead(props, 'id'), () => hsRead<Child>(props, 'children'));
}

export function onAppear(callback: () => void): void {
  const visible = createMemo(visibility(requireHost('onAppear')));
  createEffect(() => { if (visible()) untrack(callback); });
}

export function onDisappear(callback: () => void): void {
  const visible = createMemo(visibility(requireHost('onDisappear')));
  // Effect cleanup runs both on the falling edge and on direct disposal.
  createEffect(() => { if (visible()) onCleanup(callback); });
}

export function onSuspend(callback: () => void): void {
  const suspended = requireHost('onSuspend').suspended;
  createEffect(() => { if (suspended && suspended()) untrack(callback); });
}

export function onResume(callback: () => void): void {
  const suspended = requireHost('onResume').suspended;
  createEffect(wasSuspended => {
    const current = !!suspended && suspended();
    if (wasSuspended && !current) untrack(callback);
    return current;
  }, false);
}

/** Bind each handle to the owner that borrowed the clock, even for timers started later by input. */
export function useTimer() {
  requireHost('useTimer');
  const clock = useService<TimerService>('timerService');
  const pending: number[] = [];
  const state = { disposed: false };
  const schedule = (callback: () => void, ms: number, repeat: boolean) => {
    if (state.disposed) return -1;
    const handle = { id: -1 };
    handle.id = clock.setTimer(() => {
      const index = pending.indexOf(handle.id);
      if (index < 0) return;
      if (!repeat) pending.splice(index, 1);
      callback();
    }, ms, repeat);
    pending.push(handle.id);
    return handle.id;
  };
  const clear = (id: number) => {
    const index = pending.indexOf(id);
    if (index < 0) return;
    pending.splice(index, 1);
    clock.clearTimeout(id);
  };
  onCleanup(() => {
    state.disposed = true;
    while (pending.length) clock.clearTimeout(pending.pop()!);
  });
  return {
    setTimeout: (callback: () => void, ms: number) => schedule(callback, ms, false),
    setInterval: (callback: () => void, ms: number) => schedule(callback, ms, true),
    clearTimeout: clear,
    clearInterval: clear,
  };
}
