import { HsViewModel } from '@hs-src/hosanna-ui/hosanna-api';
import { observableField } from '@hs-src/hosanna-ui/lib/decorators';

/** The selected section is model state; TabController still owns navigation. */
export class AppShellViewModel extends HsViewModel {
  @observableField selectedTab = 'home';

  selectTab(tabId: string): void {
    if (tabId === 'home' || tabId === 'browse') this.selectedTab = tabId;
  }
}
