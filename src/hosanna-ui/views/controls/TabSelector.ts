// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { TabSelectorViewStruct, TabSelector } from '@hs-generated/hosanna-ui/views/controls/TabSelector-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { TabSelectorState } from '@hs-generated/hosanna-ui/views/controls/TabSelector-generated-struct';
export { TabSelectorViewStruct, TabSelector };

import { HGroup } from '../groups/HGroup';
import { Button, ButtonEvent } from './Button';
import { view, state } from '../../lib/decorators';
 
import { ViewStruct, ViewState, ViewEvent, ViewEventHandler } from '../lib/view-api';

import { BaseView } from '../lib/BaseView';

/**
 * Tab item interface for {@link TabSelectorView}.
 */
export interface ITabItem {
  /** Tab title. */
  title: string;
  /** Tab value (any type). */
  value: unknown;
}

/**
 * Event type for tab selection in {@link TabSelectorView}.
 */
export interface TabSelectorEvent extends ViewEvent<TabSelectorView> {
  /** The selected tab index. */
  tabIndex: number;
}

/**
 * TabSelectorView is a composite view for displaying a horizontal group of selectable tabs.
 *
 * @remarks
 * - Renders a horizontal group of buttons from the provided tab items.
 * - Supports tab selection and focus management.
 *
 * @example
 * TabSelector({
 *   id: 'tabBar',
 *   tabs: this.tabs,
 *   buttonStyleKey: 'controls.Button.ProgramTabButton',
 *   selectedItem: this.selectedTab,
 * })
 *   .onTabSelected((event) => this.selectedTab = event.tab)
 *   .canReceiveFocus(this.tabs.length > 0)
 *   .onFocus(() => this.programSummaryCollapsed = true)
 *   .focusMap({
 *     up: 'programSummary',
 *     down: 'activeView',
 *   })
 */
@view('TabSelector')
export class TabSelectorView extends BaseView<TabSelectorState> {
  /** Array of tab items to display. */
  @state tabs: ITabItem[] = [];
  /** The currently selected tab index. */
  @state selectedItemIndex?: number | undefined;
  /** The style key for tab buttons. */
  @state buttonStyleKey = 'controls.Button.primary';
  /** Event handler called when a tab is selected. */
  @state onTabSelected?: ViewEventHandler<TabSelectorEvent>;

  /**
   * Returns the view structure for rendering the tab selector.
   * @returns An array containing an HGroup of Button views.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const numberOfTabs = this.tabs.length;
    return [
      HGroup(
        this.tabs.map((tabItem, tabIndex) => {
          const isSelected = this.selectedItemIndex === tabIndex;
          return (
          // Do NOT force `viewStatus` here. Focus/blur drive the focused-vs-resting
          // transition; forcing `Selected` on every render would overwrite the focused
          // status when the selected tab keeps focus after a switch. Pass only `isSelected`
          // and let the button (and its styleKey's `selected`/`normal`/`focused` blocks)
          // resolve the look.
          Button({
            text: tabItem.title,
            styleKey: this.buttonStyleKey,
            isSelected
          })
            .customData(tabIndex)
            .hidden(!tabItem.title)
            .audioGuideItem(`Tab ${tabItem.title}. Tab ${tabIndex + 1} of ${numberOfTabs}`)
            .onClick((event) => this.handleTabClick(event))
          );
        })
      )
        .itemSpacing(20)
        .isInitialFocus()
        .id('buttonGroup')
    ];
  }

  /**
   * Handles tab button click events and emits the onTabSelected event.
   * @param event The button event.
   */
  private handleTabClick(event: ButtonEvent) {
    if (this.onTabSelected) {
      const obj = {
        view: this,
        tabIndex: event.view.getCustomData<number>(),
        type: 'tabSelected'
      }
      this.onTabSelected(obj);
    }
  }

  /**
   * Returns the initial focus ID for the tab selector.
   * @returns The string ID of the initial focusable view.
   */
  protected override getInitialFocusId() {
    return 'buttonGroup';
  }
}
