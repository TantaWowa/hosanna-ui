import type { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ISGNGroup, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ILaunchArgs } from '@hs-src/hosanna-ui/hosanna-api';
import type { IHosannaView, IScreenDismissOptions, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { hsMount } from './bindings';
import type { Child } from './properties';
import { contextValue, onCleanup, withContext } from './solid';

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
  requestFocus: (node: ISGNNode) => void;
  /** Render a real Hosanna control in this JSX branch, with its own input and recycling. */
  mountView?: (struct: ViewStruct<ViewState>, active: () => boolean) => ISGNGroup;
}

/** Available to hosted providers during render, including deferred JSX branches. */
export function currentSolidHost(): HostedSolidContext | undefined {
  return contextValue<HostedSolidContext>('hosanna');
}

export function mountHostedSolid(host: ISGNNode, component: SolidScreenComponent, context: HostedSolidContext): () => void {
  // withContext must run inside the reactive owner created by hsMount.
  return hsMount(host, () => withContext('hosanna', context, () => component(context.screen)), [], []);
}
