import type { JSX } from '@roku-sdk/solid/jsx-runtime';

/** A page is created once on entry and retained until it leaves the stack. */
export type NavigationScreen = () => JSX.Element;

/** A page's offset in pixels and opacity from 0 to 1, relative to its own layout. */
export interface TransitionTransform {
  translation?: [number, number];
  opacity?: number;
}

/** Duration is in milliseconds. Zero or 'none' changes pages immediately. */
export type NavigationTransition =
  | 'none' | 'slide' | 'fade' | 'crossfade'
  | { type: 'slide' | 'fade' | 'crossfade'; duration?: number }
  | { type: 'custom'; enter: TransitionTransform; exit?: TransitionTransform; duration?: number };

export interface NavigationOptions {
  /** Default for page changes. Omit for synchronous navigation. */
  transition?: NavigationTransition;
  /** Setting this to false also completes a running transition immediately. */
  motion?: boolean;
}

export interface NavigationActions {
  /** An explicit transition also runs in reverse when Back removes this page. */
  push(screen: NavigationScreen, transition?: NavigationTransition): void;
  replace(screen: NavigationScreen, transition?: NavigationTransition): void;
  /** The last page stays mounted. A remote Back at the root bubbles to the host. */
  pop(transition?: NavigationTransition): void;
}

export interface TabActions {
  selectedTab(): string;
  selectTab(id: string): void;
}

/** Open one history. A Tab already supplies this controller. */
export declare function NavController(props: NavigationOptions & { screen: NavigationScreen }): JSX.Element;
/** Commands from a covered or disposed page have no effect. */
export declare function useNavigation(): NavigationActions;

/** Declare a fixed list of Tab children, each with a lazy, independent history. */
export declare function TabController(props: NavigationOptions & {
  children: JSX.Element;
  initialTab?: string;
  tabBar?: NavigationScreen;
  /** Keep focus on the bar when switching. Down enters the selected page. */
  skipFocusOnTabChange?: boolean;
  onTabSelected?: (id: string) => void;
}): JSX.Element;
export declare function Tab(props: { id: string; screen: NavigationScreen }): JSX.Element;
/** Available in the tab bar and all pages, including pushed screens. */
export declare function useTabs(): TabActions;
