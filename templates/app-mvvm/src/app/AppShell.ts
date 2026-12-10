// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AppShell, AppShellViewStruct } from '@hs-generated/app/AppShell-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AppShellState } from '@hs-generated/app/AppShell-generated-struct';
export { AppShell, AppShellViewStruct };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { TabController } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import type { ITabControllerTab, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { HomeScreen } from '@hs-src/app/HomeScreen';
import { BrowseScreen } from '@hs-src/app/BrowseScreen';
import { AppShellViewModel } from '@hs-src/app/models/AppShellViewModel';

@view('AppShell')
export class AppShellView extends BaseView<AppShellState> {
  override viewModel = this.createViewModel();

  protected override createViewModel(): AppShellViewModel {
    return new AppShellViewModel();
  }

  private tabs: ITabControllerTab[] = [
    { id: 'home', title: 'Home', transitionStyleKey: 'controls.NavController.transition.default', view: HomeScreen({ id: 'homeScreen' }) },
    { id: 'browse', title: 'Browse', transitionStyleKey: 'controls.NavController.transition.default', view: BrowseScreen({ id: 'browseScreen' }) },
  ];

  protected override getViews(): ViewStruct<ViewState>[] {
    const vm = this.viewModel;
    return [
      Rectangle({ styleKey: 'starter.background' }),
      Label({ id: 'appTitle', text: '__APP_DISPLAY_NAME__', styleKey: 'starter.brand' }),
      Label({ text: 'STORIES WORTH A CLOSER LOOK', styleKey: 'starter.tagline' }),
      HGroup([
        Button({ id: 'menuHome', text: 'Home', styleKey: vm.selectedTab === 'home' ? 'starter.menuSelected' : 'starter.menuButton' })
          .onClick(() => vm.selectTab('home')).isInitialFocus(),
        Button({ id: 'menuBrowse', text: 'Browse', styleKey: vm.selectedTab === 'browse' ? 'starter.menuSelected' : 'starter.menuButton' })
          .onClick(() => vm.selectTab('browse')),
      ]).id('mainMenu').styleKey('starter.menu').nextFocusMap({ down: 'contentTabs' }),
      TabController({
        id: 'contentTabs', tabs: this.tabs, selectedTab: vm.selectedTab,
        skipFocusOnTabChange: true, styleKey: 'starter.tabs',
      }).nextFocusMap({ up: 'mainMenu' }).isInitialFocus(),
      Label({ text: 'ARROWS  Explore     OK  Open     BACK  Return', styleKey: 'starter.footer' }),
    ];
  }
}
