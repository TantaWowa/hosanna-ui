import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { AppShell } from '@hs-src/app/AppShell';
import { StarterActionManager } from '@hs-src/app/StarterActionManager';

export class StarterApp extends BaseApp {
  protected override onLaunch(): void {
    const navigation = new NavControllerView();
    navigation.id = 'rootNav';
    navigation.transitionStyleKey = 'controls.NavController.transition.default';
    navigation.setState({ styleKey: 'starter.screen' });
    this.setRootView(navigation);
    const actions = new StarterActionManager();
    actions.navigation = navigation;
    AppUtils.register('actionManager', actions);
    navigation.push(AppShell({ id: 'appShell' }), false);
  }
}
