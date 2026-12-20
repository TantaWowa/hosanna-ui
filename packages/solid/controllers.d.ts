import type { JSX } from '@roku-sdk/solid/jsx-runtime';

/** A page is created once on entry and retained until it leaves the stack. */
export type NavigationScreen = () => JSX.Element;

export interface NavigationActions {
  push(screen: NavigationScreen): void;
  replace(screen: NavigationScreen): void;
  /** The last page stays mounted. A remote Back at the root bubbles to the host. */
  pop(): void;
}

export interface TabActions {
  selectedTab(): string;
  selectTab(id: string): void;
}

/** Open one history. A Tab already supplies this controller. */
export declare function NavController(props: { screen: NavigationScreen }): JSX.Element;
/** Commands from a covered or disposed page have no effect. */
export declare function useNavigation(): NavigationActions;

/** Declare a fixed list of Tab children, each with a lazy, independent history. */
export declare function TabController(props: {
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
