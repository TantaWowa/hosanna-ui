// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TabSelectorRigViewStruct, TabSelectorRig } from '@hs-generated/hosanna-ui-examples/controls/TabSelectorRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { TabSelectorRigState } from '@hs-generated/hosanna-ui-examples/controls/TabSelectorRig-generated-struct';
export { TabSelectorRigViewStruct, TabSelectorRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ITabItem, TabSelector, TabSelectorEvent } from '@hs-src/hosanna-ui/views/controls/TabSelector';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

@view('TabSelectorRig')
export class TabSelectorRigView extends BaseExampleScreenView<TabSelectorRigState> {
  /** Populated before first paint; previously only set in onFocus, which ran after getViews. */
  @state tabs: ITabItem[] = TabSelectorRigView.createTabs();
  @state selectedTabIndex = 0;
  @state update = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    const left = 300;
    const top = 300;
    return [
      TabSelector({
        id: 'tabBar',
        tabs: this.tabs,
        selectedItemIndex: this.selectedTabIndex,
      })
        .onTabSelected((event: TabSelectorEvent) => this.selectedTabIndex = event.tabIndex)
        .canReceiveFocus(true)
        .translation([left, top]),

      Label({
        id: 'tabSelectionStatus',
        text: `Selected tab index: ${this.tabs[this.selectedTabIndex]?.value ?? ''}`,
      })
        .translation([left, top + 100]),
    ];
  }

  override onFocus(): void {
    super.onFocus();
    console.info('TabSelectorRigView onFocus');
    this.tabs = TabSelectorRigView.createTabs();
  }

  private static createTabs(): ITabItem[] {
    const tabs = [] as ITabItem[];
    for (let i = 0; i < 2; i++) {
      tabs.push({
        title: `Tab ${i + 1}`,
        value: i,
      })
    }
    return tabs;
  }

}
