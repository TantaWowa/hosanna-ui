import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import type { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { TabControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { hsChild } from './bindings';
import { boundary, bubble, createScreenController, ScreenControllerContext, useFocusActions } from './navigation';
import { hsInvoke, type Child } from './properties';
import { batch, contextValue, createMemo, createSignal, onCleanup, untrack, withContext } from './solid';

export interface SolidTabActions {
  selectedTab: () => string;
  selectTab: (id: string) => void;
}

export interface SolidTabOptions {
  tabs: { id: string; screen: (actions: SolidTabActions) => Child }[];
  initialTab?: string;
  tabBar?: (actions: SolidTabActions) => Child;
  /** Keep the bar focused across selection. Down enters the selected page. */
  skipFocusOnTabChange?: boolean;
  onTabSelected?: (id: string) => void;
}

/** Render a hosted tab set. Each screen receives the standard Roku ScreenControllerContext. */
export function mountSolidTabs(options: SolidTabOptions): Child {
  if (!contextValue('hosted-navigation')) throw new Error('Solid tabs require a hosted SolidScreen');
  const ids: string[] = [];
  for (const item of options.tabs) {
    if (!item.id || ids.includes(item.id)) throw new Error('Expected a unique, nonempty tab id');
    ids.push(item.id);
  }
  const initial = options.initialTab ?? ids[0];
  if (!ids.includes(initial)) throw new Error('Expected a declared initial tab');

  const pool = AppUtils.resolve<IInstancePool>('instancePool');
  const controller = pool.get<TabControllerView>('SolidTabController', TabControllerView);
  const [selectedTab, select] = createSignal(initial);
  const lifetime = { active: true };
  onCleanup(() => {
    lifetime.active = false;
    controller.release();
  });
  // The outer SolidScreen owns native focus. The SDK focus tree routes keys
  // between the tab bar, the active stack and any embedded Hosanna controls.
  controller.tabs = ids.map(id => ({ id }));
  controller.skipFocusOnTabChange = true;
  controller.applyStateChanges();
  const selectTab = (id: string) => {
    if (lifetime.active && id !== selectedTab() && ids.includes(id)) controller.selectTab(id);
  };
  const actions = { selectedTab, selectTab };
  const back = (pressed: boolean) => {
    const nav = controller.currentView as NavControllerView;
    if (nav.numberOfViews <= 1) return bubble;
    if (pressed) nav.pop(false);
    return undefined;
  };

  return boundary(contextValue('focus') ? 'FocusBoundary' : 'RootFocusBoundary',
    { navigation: 'vertical', onUnhandledKey: { back } }, () => {
      const shell = useFocusActions();
      const content = {};
      const bar = options.tabBar ? boundary('FocusBoundary', {}, () => hsInvoke<Child>(options.tabBar, [actions])) : undefined;
      const pages = boundary('FocusBoundary', { focusId: content }, () => {
        const focus = useFocusActions();
        controller.onTabSelected = id => batch(() => {
          select(id);
          focus.setFocus(id);
          if (!options.skipFocusOnTabChange) shell.setFocus(content);
          if (options.onTabSelected) hsInvoke(options.onTabSelected, [id]);
        });
        // A JSX expression mounts inside a reactive region. Its focus reads
        // must not subscribe that region and remount all tabs on a key press.
        untrack(() => controller.selectTab(initial));
        return options.tabs.map(item => {
          // Mount once, when TabController first creates this stack. Detaching
          // its rendered group leaves both the page roots and focus path alive.
          const assigned = createMemo<NavControllerView | undefined>(previous => {
            if (previous) return previous;
            return selectedTab() === item.id ? controller.currentView as NavControllerView : undefined;
          });
          const region = hsChild(() => {
            const nav = assigned();
            if (!nav) return undefined;
            return untrack(() => boundary('FocusBoundary', { focusId: item.id, canReceiveFocus: () => selectedTab() === item.id }, () => {
              const root = () => hsInvoke<Child>(item.screen, [actions]);
              const screens = createScreenController(root, nav);
              screens.setScreen(root);
              return withContext(ScreenControllerContext.key, screens, () => hsChild(screens.getScreen));
            }));
          });
          return hsChild(() => selectedTab() === item.id ? region : undefined);
        });
      });
      return [bar, pages];
    });
}
