// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidTabsRig, SolidTabsRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidTabsRig-generated-struct';
export { SolidTabsRig, SolidTabsRigViewStruct };

import { Tabs } from '@hs-generated/solid/Tabs';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { mountSolidTabs } from '@hs-src/hosanna-solid/SolidTabs';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SolidTabsRig')
export class SolidTabsRigView extends BaseExampleScreenView<ViewState> {
  @state summary = '';
  private timer?: number;

  override onFirstAppear(): void {
    super.onFirstAppear();
    this.timer = AppUtils.setTimer(() => { if (this.isPresented) this.open(); }, 1);
  }

  override onUnmount(): void {
    if (this.timer !== undefined) AppUtils.clearInterval(this.timer);
    super.onUnmount();
  }

  private open(): void {
    const totals = { back: 0, home: 0, search: 0, details: 0, result: 0 };
    const report = (event: string) => {
      if (event === 'root back') totals.back++;
      if (event === 'release Home') totals.home++;
      if (event === 'release Search') totals.search++;
      if (event === 'release Details') totals.details++;
      if (event === 'release Result') totals.result++;
      this.summary = `Root Back ${totals.back}   Released   Home ${totals.home}   Details ${totals.details}   Search ${totals.search}   Result ${totals.result}`;
      console.info('[SolidTabs]', event, this.summary);
    };
    const pending: { resolve?: (value: string) => void } = {};
    this.present(SolidScreen({
      id: 'solidTabs',
      component: ({ onKey, dismiss }) => {
        onKey((key, pressed) => {
          if (!pressed || (key !== Key.Back && key !== Key.Play)) return false;
          report(key === Key.Back ? 'root back' : 'close both');
          dismiss({ animated: false });
          return true;
        });
        return Tabs({
          mount: mountSolidTabs,
          report,
          load: () => new Promise<string>((resolve: (value: string) => void) => { pending.resolve = resolve; }),
          // The Search result settles a request made by the hidden Home page.
          settle: () => {
            const resolve = pending.resolve;
            pending.resolve = undefined;
            resolve?.('Updated while away');
          },
        });
      },
    }), { animated: false });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({ id: 'tabsSummary', text: this.summary }).translation([258, 424]),
      Button({ id: 'tabsReturn', text: 'Reopen tabs', width: 432, height: 80, onClick: () => this.open() })
        .translation([258, 530]).isInitialFocus(),
    ];
  }
}
