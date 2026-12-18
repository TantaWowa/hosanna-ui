// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { TabControllerViewStruct, TabController } from '@hs-generated/hosanna-ui/views/aggregate-views/TabController-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { TabControllerState } from '@hs-generated/hosanna-ui/views/aggregate-views/TabController-generated-struct';
export { TabControllerViewStruct, TabController };

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseAggregateViewView } from './BaseAggregateView';
import { IAggregateView } from './IAggregateView';
import { NavControllerView } from './NavController';
import { BaseApp } from '../../lib/BaseApp';
import { ViewPhase } from '../../lib/renderer-api';
//FIXME - generator is not finding ViewStruct if not imported!
/* eslint-disable @typescript-eslint/no-unused-vars */

import { IHosannaView, ITabControllerTab, ViewState, ViewStruct } from '../lib/view-api';


export type onTabSelectedHandler = (tabId: string, view?: NavControllerView) => void;
export type onTabHiddenHandler = (tabId: string, view?: NavControllerView) => void;

/**
 * TabControllerView manages a set of tabs, each with its own navigation stack.
 *
 * @remarks
 * - Supports dynamic tab addition and removal.
 * - Each tab is backed by a NavControllerView for independent navigation.
 * - Handles tab selection, hiding, and view hibernation for performance.
 *
 * @example
 * TabController({ id: 'tabController' })
 *   .tabs(this.tabs)
 *   .selectedTab(this.selectedButtonId)
 *   .onTabSelected((tabId: string) => {
 *     console.info(`Tab selected: ${tabId}`);
 *   })
 *   .onTabHidden((tabId: string) => {
 *     console.info(`Tab hidden: ${tabId}`);
 *     if (tabId === '') {
 *       this.selectedButtonId = 'home';
 *     }
 *   })
 */
@view('TabController')
export class TabControllerView extends BaseAggregateViewView<TabControllerState> implements IAggregateView {
  /** Discriminant for transition hibernation policy (NavController under tabs is excluded). */
  isTabController = true as const;

  /** List of tab definitions for the controller. */
  @state tabs?: ITabControllerTab[];

  /** The currently selected tab ID. */
  @state selectedTab?: string;

  /** Internal state for the selected tab ID. */
  @state private selectedTabId?: string;

  /** Callback invoked when a tab is selected. */
  @state onTabSelected?: onTabSelectedHandler;

  /** Callback invoked when a tab is hidden. */
  @state onTabHidden?: onTabHiddenHandler;

  /**
   * Indicates whether to hibernate views when changing tabs.
   * Note - this is implemented, and has HUGE performance gains; BUT it's buggy
   * and needs to be fixed. It will cause random artifacts in the UI.
   * It is not recommended to use this flag until the bug is fixed.
   */
  @state hibernateViewsWhenChangingTabs = false;

  /**
   * When true, TabController does not call setFocus on the selected tab.
   * Use when another view (e.g. side menu) should retain focus.
   * @default false
   */
  @state skipFocusOnTabChange = false;

  /** Active NavControllerViews for each tab, keyed by tab ID. */
  private activeViews: Record<string, NavControllerView> = {};

  /** Internal cache of tab definitions. */
  private _tabs: { id: string; view?: ViewStruct<ViewState>; transitionStyleKey?: string }[] = [];

  /** @internal Initialize lazy stacks whose roots are supplied by the hosted renderer on selection. */
  initializeEmptyTabs(ids: string[]): void {
    this._tabs = ids.map(id => ({ id }));
  }

  /**
   * Constructs a new TabControllerView.
   */
  constructor() {
    super();
  }

  private applyPendingTabs(): void {
    if (this.pendingState.tabs !== undefined) {
      this._tabs = this.pendingState.tabs;
    }
  }

  protected override clearReleasedReferences(): void {
    this._tabs = [];
    this.selectedTabId = undefined;
    super.clearReleasedReferences();
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.activeViews = {};
    this._tabs = [];
    this.selectedTabId = undefined;
  }

  override release(): void {
    // selectTab() detaches hidden tabs' NavControllers from subViews, so the base
    // release() recursion cannot reach them. Release them explicitly or every hidden
    // tab's screen tree survives a root swap as a zombie — still subscribed to
    // notifications (e.g. a hidden HomeScreen reloading on ProfileChanged) and still
    // holding TimerService registrations that collide with the live instances.
    const currentViewHid = (this.currentView as NavControllerView | undefined)?._hid;
    for (const tabId in this.activeViews) {
      const navControllerView = this.activeViews[tabId];
      if (navControllerView && navControllerView._hid !== currentViewHid) {
        navControllerView.release();
      }
    }
    this.activeViews = {};
    super.release();
  }

  /**
   * Hibernates all initialized off-screen tab NavControllers (and their stacked
   * off-screen views), leaving the active tab untouched.
   */
  hibernateOffscreenViews(): number {
    const currentViewHid = (this.currentView as NavControllerView | undefined)?._hid;
    let count = 0;
    for (const tabId in this.activeViews) {
      const navControllerView = this.activeViews[tabId];
      if (!navControllerView || navControllerView._hid === currentViewHid) {
        continue;
      }
      count += navControllerView.hibernateOffscreenViews();
      if (navControllerView.viewPhase !== ViewPhase.Hibernating && navControllerView.viewPhase !== ViewPhase.Unmounted) {
        navControllerView.hibernateView();
        count++;
      }
    }
    return count;
  }

  /**
   * Switches to the specified tab. Lazily initializes the tab's NavController if needed.
   * @param tabId The ID of the tab to select.
   */
  selectTab(tabId: string): void {
    const selectedTab = this._tabs?.find((tabItem) => tabItem.id === tabId);
    let nextNavControllerView: NavControllerView | undefined;
    if (!selectedTab) {
      console.warn(`Tab with ID ${tabId} not found.`);
      return;
    }

    const isNewNavcontroller = !this.activeViews[tabId];
    if (isNewNavcontroller) {
      console.info(`getting NavController for tab: ${tabId} from instance pool`);
      const navController = this.instancePool.get<NavControllerView>('NavControllerView', NavControllerView);
      navController.initialView = selectedTab.view;
      navController.id = tabId;
      navController.transitionStyleKey = selectedTab.transitionStyleKey ?? '';
      this.activeViews[tabId] = navController;
      nextNavControllerView = this.activeViews[tabId];
      this.removeSubView(nextNavControllerView);

      navController.onLastViewRemoved = () => {
        this.handleNavControllerLastViewRemoved(tabId);
      };
    } else {
      nextNavControllerView = this.activeViews[tabId];
      //TO DO - wake view based on a config flag
      nextNavControllerView.wakeView();
    }

    //FIXMETRANSPILER: This should have transpiled fine
    //this.selectedTabId && this.selectedTabId !== tabId;
    const isChanged = this.selectedTabId !== undefined && this.selectedTabId !== tabId;
    if (isChanged) {
      const previousNavController = this.activeViews[this.selectedTabId!];
      if (previousNavController) {
        if (this.onTabHidden) {
          this.onTabHidden(this.selectedTabId!, previousNavController);
        }

        if (previousNavController) {
          previousNavController.onDisappear();
          previousNavController.isPresented = false;
        }

        this.removeSubView(previousNavController);
        if (this.hibernateViewsWhenChangingTabs) {
          //TO DO - hibernate view based on a config flag
          previousNavController.hibernateView();
        }
      }
    }

    this.selectedTabId = tabId;

    this.currentView = nextNavControllerView;

    this.addSubView(nextNavControllerView);
    this.addChild(nextNavControllerView, this);

    if (isChanged) {
      //this would have been called for a new NavControllerView

      nextNavControllerView.isPresented = true;
      nextNavControllerView.onAppear();
    }
    if (this.onTabSelected) {
      this.onTabSelected(tabId, nextNavControllerView);
    }

    const skipFocus = this.skipFocusOnTabChange;
    if (!skipFocus) {
      this.focusManager.setFocus(nextNavControllerView);
    }

    //no transitoins on a tab controller, yet!
    // this.transitionToView(currentView, animated, true);
  }

  private handleNavControllerLastViewRemoved(tabId: string): void {
    const activeNavController = this.activeViews[tabId];
    if (this.onTabHidden) {
      this.onTabHidden('');
    }
    delete this.activeViews[tabId];
    this.focusManager.setFocus(this.viewOwner);
    if (activeNavController) {
      activeNavController.removeSubView(activeNavController);
      this.removeSubView(activeNavController);
    }
  }

  /**
   * Adds a new tab to the TabController.
   * @param newTab The tab definition to add.
   * @returns This TabControllerView instance.
   */
  addTab(newTab: ITabControllerTab): this {
    if (this.tabs?.some((existingTab) => existingTab.id === newTab.id)) {
      console.warn(`Tab with ID ${newTab.id} already exists.`);
      return this;
    }
    this.tabs = [...(this.tabs ?? []), newTab];
    return this;
  }

  /**
   * Removes a tab from the TabController.
   * @param tabId The ID of the tab to remove.
   */
  removeTab(tabId: string): void {
    this.tabs = this.tabs?.filter((tabItem) => tabItem.id !== tabId);
    const removedView = this.activeViews[tabId];
    if (removedView) {
      removedView.release(); // Cleanup resources for the NavControllerView
      delete this.activeViews[tabId];
    }
    if (this.selectedTabId === tabId) {
      this.selectedTabId = undefined;
    }
  }

  /**
   * Called when the TabController is mounted.
   * @param parent The parent view or app.
   * @param childIndex The index at which to mount.
   */
  onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    this.applyPendingTabs();
  }

  /**
   * Handles view phase changes (e.g., when mounted).
   * @param phase The new view phase.
   */
  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted && !this.isWaking) {
      if (this.selectedTabId) {
        this.selectTab(this.selectedTabId);
      }
    }
  }

  /**
   * Applies pending state changes to the TabController.
   * @param nextState The next state to apply.
   */
  override applyStateChanges(nextState?: ViewState): void {
    this.applyPendingTabs();
    if (this.pendingState.selectedTab) {
      this.selectTab(this.pendingState.selectedTab);
    }
    super.applyStateChanges(nextState);
  }
}
