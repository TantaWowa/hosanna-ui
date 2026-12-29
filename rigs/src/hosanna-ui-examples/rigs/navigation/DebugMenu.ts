// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DebugMenuViewStruct, DebugMenu } from '@hs-generated/hosanna-ui-examples/rigs/navigation/DebugMenu-generated-struct';

import { DialogRigView } from '../dialogs/DialogRigView';


export { DebugMenuViewStruct, DebugMenu }
import { StylesRigView } from '../styles/StylesRigView';
import { HosannaLabelsRigView } from '../views/HosannaLabelsRigView';
import { HosannaStyledLabelsRigView } from '../views/HosannaStyledLabelsRigView';
import { NavigationRigView } from './NavigationRigView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ITabControllerTab, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Button, ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { TabController } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface DebugMenuState extends ViewState {
  selectedButtonId: string;
}

@view('DebugMenu')
export class DebugMenuView extends BaseExampleScreenView<DebugMenuState> {

  focusId = 'home';
  @state selectedButtonId: string = 'home';

  private tabs: ITabControllerTab[] = [
    { id: 'simple', view: SimpleView() },
    { id: 'dialog', view: DialogRigView() },
    { id: 'test', view: TestTaskView() },
    { id: 'navigation', view: NavigationRigView() },
    { id: 'styles', view: StylesRigView() },
    { id: 'labels', view: HosannaLabelsRigView() },
    { id: 'styledLabels', view: HosannaStyledLabelsRigView() }
  ];

  constructor() {
    super();
  }

  protected getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ color: '#00ff00' }).size(1920, 1080),
        TabController({ id: 'tabController' })
          .tabs(this.tabs)
          .selectedTab(this.selectedButtonId)
          .onTabSelected((tabId: string) => {
            console.info(`Tab selected: ${tabId}`);
          })
          .onTabHidden((tabId: string) => {
            console.info(`Tab hidden: ${tabId}`);
            if (tabId === '') {
              this.selectedButtonId = 'home';
            }
          }),

        VGroup([
          ...this.tabs.map(tabItem => {
            const tabId: string = tabItem.id;
            return Button({ id: tabId, text: tabId.charAt(0).toUpperCase() + tabId.slice(1) })
              .styleKey('controls.Button.fontButton')
              .onClick(event => this.onMenuButtonClick(event))
              .viewStatus(tabItem.id === this.selectedButtonId ? ViewStatus.Selected : ViewStatus.Normal)
          }),
        ]).translation([700, 300]),

      ]),
    ];
  }


  protected override getInitialFocusId() {
    return this.selectedButtonId ?? 'home';
  }

  private onMenuButtonClick(event: ButtonEvent): void {
    const button = event.view;
    if (!button) {
      console.warn("Invalid button click.");
      return;
    }

    const selectedTab = this.tabs.find(selectedTab => selectedTab.id === button.id);
    if (!selectedTab) {
      console.warn(`Tab not found for button: ${button.id}`);
      return;
    }
    this.selectedButtonId = button.id;
    console.info(`Selected menu: ${this.selectedButtonId}`);
  }
}
function TestTaskView(): ViewStruct<ViewState> {
  throw new Error('Function not implemented.');
}

function SimpleView(): ViewStruct<ViewState> {
  throw new Error('Function not implemented.');
}
