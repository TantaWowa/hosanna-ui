import type { JSX } from '@roku-sdk/solid/jsx-runtime';

export interface HostedApp {
  readonly launchArgs: Readonly<{ contentId?: string; mediaType?: string; [name: string]: unknown }>;
}

export type ScreenKeyHandler = (key: string, pressed: boolean) => boolean;

export interface ScreenHandle {
  readonly id: string;
  readonly launchArgs: HostedApp['launchArgs'];
  /** Visibility follows the hosted screen and the selected page independently of focus. */
  isVisible(): boolean;
  isSuspended(): boolean;
  isDisposed(): boolean;
  /** Replace this handle's key handler. Return false to let the key bubble. */
  onKey(handler: ScreenKeyHandler): void;
  /** Dismiss the enclosing Hosanna screen while this page is active. */
  dismiss(options?: { animated?: boolean }): void;
}

export interface ScreenTimer {
  setTimeout(callback: () => void, ms: number): number;
  setInterval(callback: () => void, ms: number): number;
  clearTimeout(id: number): void;
  clearInterval(id: number): void;
}

/** Provide the existing Hosanna application to the hosted subtree. */
export declare function Application(props: { children: JSX.Element }): JSX.Element;
export declare function Screen(props: { id?: string; onKey?: ScreenKeyHandler; children: JSX.Element }): JSX.Element;
/** An app may supply its own type to expose additional services or launch arguments. */
export declare function useApp<T = HostedApp>(): T;
export declare function useScreen(): ScreenHandle;
/** Borrow the app clock. Outstanding timers are cleared with this Solid owner. */
export declare function useTimer(): ScreenTimer;
/** Runs on the first appearance and each reveal. Its Solid cleanups run on hide. */
export declare function onAppear(callback: () => void): void;
/** Runs once per visible interval, including final removal while visible. */
export declare function onDisappear(callback: () => void): void;
/** Roku Instant Resume events reach mounted screens, including retained pages. */
export declare function onSuspend(callback: () => void): void;
export declare function onResume(callback: () => void): void;
