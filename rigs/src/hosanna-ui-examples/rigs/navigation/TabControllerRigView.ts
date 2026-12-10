// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TabControllerRigViewViewStruct, TabControllerRigView } from '@hs-generated/hosanna-ui-examples/rigs/navigation/TabControllerRigView-generated-struct';

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';


export { TabControllerRigViewViewStruct, TabControllerRigView }
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ITabControllerTab, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { TabController, TabControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { SimpleTabChildView } from './SimpleTabChildView';
import { ExampleSideMenu } from './ExampleSideMenu';
import { NavigationChildView } from './NavigationChildView';

export interface TabControllerRigViewState extends ViewState {
  selectedButtonId: string;
}

@view('TabControllerRigView')
export class TabControllerRigViewView extends BaseView<TabControllerRigViewState> {

  @state selectedButtonId: string = 'home';

  private tabs: ITabControllerTab[] = [
    {
      id: 'home',
      title: 'Home',
      view: SimpleTabChildView({ id: 'Home', title: 'Home' })
    },
    {
      id: 'simple',
      title: 'simple2',
      view: SimpleTabChildView({ id: 'Simple2', title: 'Simple2' })
    },
    {
      id: 'test',
      title: 'Test',
      view: NavigationChildView({ id: 'Test' })
    },
    {
      id: 'navigation',
      title: 'Navigation',
      view: SimpleTabChildView({ id: 'Navigation', title: 'Navigation' })
    },
    {
      id: 'styles',
      title: 'Styles',
      view: SimpleTabChildView({ id: 'Styles', title: 'Styles' })
    },
    {
      id: 'labels',
      title: 'Labels',
      view: SimpleTabChildView({ id: 'Labels', title: 'Labels' })
    },
    {
      id: 'styledLabels',
      title: 'StyledLabels',
      view: SimpleTabChildView({ id: 'Styled Labels', title: 'Styled Labels' })
    },
  ];

  override onInputEvent(event: HsInputEvent): void {
    if (event.key !== Key.Options || !event.isKeyPress) {
      super.onInputEvent(event);
      return;
    }

    event.preventDefault = true;
    const tabs = this.getSubView<TabControllerView>('tabController', true);
    if (!tabs) return;
    tabs.selectTab('test');
    const nav = tabs.currentView as NavControllerView;
    const covered = nav.currentView;
    const oldRenderer = nav.renderer;
    if (!covered?.renderer || !oldRenderer) return;

    nav.push(NavigationChildView({ id: 'hibernateDetail', viewIndex: 1 }), false);
    tabs.hibernateView();
    const parentDuringHibernation = covered.renderer?.getParent();
    const leaked = !!parentDuringHibernation && oldRenderer.isSameNode(parentDuringHibernation);
    tabs.wakeView();
    nav.pop(false);
    const parentAfterPop = covered.renderer?.getParent();
    const restored = !!parentAfterPop && !!nav.renderer && nav.renderer.isSameNode(parentAfterPop);
    tabs.selectTab('home');
    const attachment = leaked ? 'Still attached to pooled group' : 'Detached from pooled group';
    const restoration = restored ? 'Restored to active group' : 'Missing from active group';
    AppUtils.resolve<BaseApp>('app').showDialog(Group([
      Rectangle({ color: '#152132' }).size(1360, 320),
      Label({ text: 'Navigation hibernation', fontKey: '~theme.fonts.heading-40' }).translation([56, 38]),
      Label({ text: `During hibernation: ${attachment}`, width: 1240 }).translation([56, 132]),
      Label({ text: `After Back: ${restoration}`, width: 1240 }).translation([56, 210]),
    ]).translation([280, 380]));
    console.warn('[Navigation hibernation] covered screen stayed in pooled group:', leaked, 'restored on pop:', restored);
  }

  protected getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ id: 'rect', color: '#00ff00' }).size(1920, 1080),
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
        ExampleSideMenu({ id: 'sideMenu', tabs: this.tabs })
          .isInitialFocus()
          .selectedButtonId(this.selectedButtonId)
          .onSelectTab((tabId: string) => {
            console.info(`Tab selected: ${tabId}`);
            this.selectedButtonId = tabId;
          }),
        Rectangle({ color: '#152132' }).translation([0, 904]).size(1920, 176),
        Label({ text: 'Navigation hibernation', fontKey: '~theme.fonts.heading-40' }).translation([64, 918]),
        Label({ text: 'Press Options to check the covered screen', width: 1720, height: 60 })
          .translation([64, 986]),
      ]),
    ];
  }
}
