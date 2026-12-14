// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AggregateTransitionRigViewStruct, AggregateTransitionRig } from '@hs-generated/hosanna-ui-examples/rigs/navigation/AggregateTransitionRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AggregateTransitionRigState } from '@hs-generated/hosanna-ui-examples/rigs/navigation/AggregateTransitionRig-generated-struct';
export { AggregateTransitionRigViewStruct, AggregateTransitionRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState, ITabControllerTab } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ExampleSideMenu } from './ExampleSideMenu';
import { TabController } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { SimpleTabChildView } from './SimpleTabChildView';
import { ScreenPusher } from './AggregateTransitionRigViews/ScreenPusher';

@view('AggregateTransitionRig')
export class AggregateTransitionRigView extends BaseExampleScreenView<AggregateTransitionRigState> {
  @state selectedButtonId: string = 'home';

  private tabs: ITabControllerTab[] = [
    {
      id: 'home',
      title: 'Home',
      view: SimpleTabChildView({ id: 'Home', title: 'Home' }),
    },
    {
      id: 'screenPusher1',
      title: 'Pusher 1',
      view: ScreenPusher({ id: 'ScreenPusher1', title: 'ScreenPusher 1' }),
      transitionStyleKey: 'controls.NavController.transition.fadeSlowGreen',
    },
    {
      id: 'nestedPop',
      title: 'Nested Pop',
      view: ScreenPusher({ id: 'nestedPopRoot', title: 'Nested Pop', nestedPop: true }),
    },
    {
      id: 'screenPusher2',
      title: 'Pusher 2',
      view: ScreenPusher({ id: 'ScreenPusher2', title: 'ScreenPusher 2' }),
      transitionStyleKey: 'controls.NavController.transition.fadeSlowYellow',
    },
  ];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({
        id: 'background',
        width: 1920,
        height: 1080,
        color: '#f0f0f0',
      }),

      TabController({
        id: 'tabController',
        tabs: this.tabs,
        selectedTab: this.selectedButtonId,
      })
        .onTabSelected((tabId: string) => {
          console.info(`Tab selected: ${tabId}`);
        })
        .onTabHidden((tabId: string) => {
          console.info(`Tab hidden: ${tabId}`);
          if (tabId === '') {
            this.selectedButtonId = 'home';
          }
        })
        .nextFocusMap({
          left: 'sideMenu',
        }),

      ExampleSideMenu({
        id: 'sideMenu',
        tabs: this.tabs,
        selectedButtonId: this.selectedButtonId,
      })
        .isInitialFocus()
        .onSelectTab((tabId: string) => {
          console.info(`Tab selected: ${tabId}`);
          this.selectedButtonId = tabId;
        })
        .nextFocusMap({
          right: 'tabController',
        }),
    ];
  }
}