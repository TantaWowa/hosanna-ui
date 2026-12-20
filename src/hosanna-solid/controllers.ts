import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { controllerBack, mountSolidStack, mountSolidTabs, type SolidTabActions, type SolidTabOptions } from './SolidTabs';
import { boundary, type createScreenController, type NavigationTransition, ScreenControllerContext } from './navigation';
import { hsInvoke, hsRead, type Child, type Props, type Read } from './properties';
import { contextValue, onCleanup, untrack, withContext } from './solid';

function readScreen(props: Props, name: string) {
  const screen = hsRead<Read<Child>>(props, 'screen');
  if (typeof screen !== 'function') throw new Error(name + ' requires a screen factory');
  return screen;
}

export function NavController(props: Props): Child {
  if (!contextValue('hosted-navigation')) throw new Error('NavController requires a hosted SolidScreen');
  const screen = readScreen(props, 'NavController');
  // A Tab already provides a managed stack. An explicit wrapper uses that same history.
  if (contextValue('page-active')) return hsInvoke<Child>(screen, []);
  const controller = AppUtils.resolve<IInstancePool>('instancePool').get<NavControllerView>('SolidNavController', NavControllerView);
  onCleanup(() => controller.release());
  const back = controllerBack(() => controller);
  return boundary(contextValue('focus') ? 'FocusBoundary' : 'RootFocusBoundary', { onUnhandledKey: { back } },
    () => mountSolidStack(screen, controller, undefined, true, props));
}

type TabList = SolidTabOptions['tabs'];

// The public TSX name Tab is a keyword in BrightScript.
export function SolidTab(props: Props): Child {
  const tabs = contextValue<TabList>('tab-list');
  if (!tabs) throw new Error('Tab requires a TabController');
  const screen = readScreen(props, 'Tab');
  tabs.push({ id: hsRead<string>(props, 'id'), screen: () => hsInvoke<Child>(screen, []) });
  return undefined;
}

export function TabController(props: Props): Child {
  const tabs: TabList = [];
  withContext('tab-list', tabs, () => hsRead(props, 'children'));
  const bar = hsRead<Read<Child>>(props, 'tabBar');
  return mountSolidTabs({
    tabs,
    initialTab: hsRead(props, 'initialTab'),
    tabBar: bar ? () => hsInvoke<Child>(bar, []) : undefined,
    skipFocusOnTabChange: hsRead(props, 'skipFocusOnTabChange'),
    onTabSelected: hsRead(props, 'onTabSelected'),
  }, true, props);
}

// Delayed results must not navigate away from the page that replaced their owner.
function canNavigate() {
  const visible = contextValue<Read<boolean>>('page-visible');
  const active = contextValue<Read<boolean>>('host-active');
  const owner = { live: true };
  onCleanup(() => { owner.live = false; });
  return () => owner.live && (!visible || untrack(visible)) && (!active || untrack(active));
}

export function useNavigation() {
  const screens = contextValue<ReturnType<typeof createScreenController>>(ScreenControllerContext.key);
  if (!screens) throw new Error('useNavigation requires a NavController, Tab or ScreenControllerProvider');
  const allowed = canNavigate();
  const { pushScreen, setScreen, popScreen } = screens;
  return {
    push: (screen: Read<Child>, transition?: NavigationTransition) => { if (allowed()) pushScreen(screen, transition); },
    replace: (screen: Read<Child>, transition?: NavigationTransition) => { if (allowed()) setScreen(screen, transition); },
    pop: (transition?: NavigationTransition) => { if (allowed()) popScreen(transition); },
  };
}

export function useTabs(): SolidTabActions {
  const tabs = contextValue<SolidTabActions>('solid-tabs');
  if (!tabs) throw new Error('useTabs requires a TabController');
  const allowed = canNavigate();
  const { selectedTab, selectTab } = tabs;
  return { selectedTab, selectTab: id => { if (allowed()) selectTab(id); } };
}
