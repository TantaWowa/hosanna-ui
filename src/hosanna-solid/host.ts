import type { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ILaunchArgs } from '@hs-src/hosanna-ui/hosanna-api';
import type { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { HOSANNA_ROKU_SUSPENSION_CHANGED, type INotificationCenter } from '@hs-src/hosanna-ui/lib/notification-api';
import type { IHosannaView, IScreenDismissOptions, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { hsMount } from './bindings';
import type { Child } from './properties';
import type { HostedNavigation } from './navigation';
import { createHostedStack } from './hosted-navigation';
import { contextValue, createSignal, onCleanup, withContext } from './solid';

export type SolidKeyHandler = (key: Key, pressed: boolean) => boolean;
export interface SolidScreenProps {
  readonly launchArgs: Readonly<ILaunchArgs>;
  /** Replace the screen's key handler. Return false to let the event bubble. */
  onKey: (handler: SolidKeyHandler) => void;
  dismiss: (options?: IScreenDismissOptions) => void;
}
export type SolidScreenComponent = (props: SolidScreenProps) => Child;

// Hosted TSX uses the app clock. Timers created by an effect end with that effect.
function schedule(callback: () => void, ms: number, repeat: boolean): number {
  const service = AppUtils.getTimerService();
  const id = service.setTimer(callback, ms, repeat);
  onCleanup(() => { service.clearTimeout(id); });
  return id;
}

export function hsSetTimeout(callback: () => void, ms = 0): number {
  return schedule(callback, ms, false);
}

export function hsSetInterval(callback: () => void, ms = 0): number {
  return schedule(callback, ms, true);
}

export function hsClearTimeout(id: number): void {
  AppUtils.getTimerService().clearTimeout(id);
}

export function hsClearInterval(id: number): void {
  AppUtils.getTimerService().clearInterval(id);
}

export interface HostedSolidContext {
  owner: IHosannaView<ViewState>;
  screen: SolidScreenProps;
  visible?: () => boolean;
  suspended?: () => boolean;
  keyHandlers?: SolidKeyHandler[];
  setDialogOpen?: (open: boolean) => void;
  requestFocus: (node: ISGNNode) => void;
  /** Render a real Hosanna control in this JSX branch, with its own input and recycling. */
  mountView?: (struct: ViewStruct<ViewState>, active: () => boolean, mounted?: (view: IHosannaView<ViewState>) => void) => ISGNGroup;
}

/** Available to hosted providers during render, including deferred JSX branches. */
export function currentSolidHost(): HostedSolidContext | undefined {
  return contextValue<HostedSolidContext>('hosanna');
}

/** Borrow the application's registered service. The Solid owner releases only work it starts. */
export function useService<T>(name: string): T {
  if (!currentSolidHost()) throw new Error('useService("' + name + '") requires a hosted Solid screen');
  return AppUtils.resolve<T>(name);
}

export function mountHostedSolid(host: ISGNNode, component: SolidScreenComponent, context: HostedSolidContext): () => void {
  // withContext must run inside the reactive owner created by hsMount.
  return hsMount(host, () => {
    const navigation: HostedNavigation = { createStack: createHostedStack };
    const fallback: { handler?: SolidKeyHandler } = {};
    const screen = { ...context.screen, onKey: (handler: SolidKeyHandler) => { fallback.handler = handler; } };
    const keyHandlers: SolidKeyHandler[] = [];
    const [suspended, setSuspended] = createSignal(AppUtils.resolveOptional<BaseApp>('app')?.isRokuSuspended ?? false);
    const notifications = AppUtils.resolveOptional<INotificationCenter>('notificationCenter');
    if (notifications) {
      const subscription = notifications.subscribe(HOSANNA_ROKU_SUSPENSION_CHANGED, event => setSuspended(event.data));
      onCleanup(() => notifications.unsubscribe(HOSANNA_ROKU_SUSPENSION_CHANGED, subscription));
    }
    const visible = context.visible;
    const [dialogOpen, setOpen] = createSignal(false);
    const input = { awaitingRelease: false };
    const setDialogOpen = (open: boolean) => {
      input.awaitingRelease = !open;
      setOpen(open);
    };
    const active = () => !dialogOpen() && !suspended() && (!visible || visible());
    // A virtual focus boundary handles the key first. Only unhandled keys
    // continue to the screen and then to the surrounding Hosanna view.
    const onKey = context.screen.onKey;
    onKey((key, pressed) => {
      if (dialogOpen()) return true;
      // The native dialog can finish on the press. Its release belongs to
      // that dialog, even when the page regained focus synchronously.
      if (input.awaitingRelease) {
        input.awaitingRelease = false;
        if (!pressed && (key === 'back' || key === 'ok')) return true;
      }
      if (!active()) return false;
      const dispatch = navigation.root;
      if (dispatch && dispatch(key === 'ok' ? 'OK' : key, pressed)) return true;
      // A handler can unmount its whole subtree and still let this key bubble.
      const handlers = keyHandlers.length > 1 ? keyHandlers.slice() : keyHandlers;
      for (let i = handlers.length - 1; i >= 0; i--) {
        const handle = handlers[i];
        if (handle(key, pressed)) return true;
      }
      const handler = fallback.handler;
      return handler ? handler(key, pressed) : false;
    });
    return withContext('hosanna', { ...context, screen, keyHandlers, suspended, setDialogOpen }, () =>
      withContext('host-active', active, () =>
        withContext('hosted-navigation', navigation, () => component(screen))));
  }, [], []);
}
