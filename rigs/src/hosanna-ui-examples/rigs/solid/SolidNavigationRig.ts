// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidNavigationRig, SolidNavigationRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidNavigationRig-generated-struct';
export { SolidNavigationRig, SolidNavigationRigViewStruct };

import { Navigation } from '@hs-generated/solid/Navigation';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Dialog } from '@hs-src/hosanna-ui/views/dialogs/Dialog';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SolidNavigationRig')
export class SolidNavigationRigView extends BaseExampleScreenView<ViewState> {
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
    const totals = { root: 0, panel: 0, home: 0 };
    const report = (event: string) => {
      if (event === 'panel cleanup') totals.panel++;
      if (event === 'home cleanup') totals.home++;
      if (event === 'root back') totals.root++;
      this.summary = `Root Back ${totals.root}   Panels released ${totals.panel}   Home released ${totals.home}`;
      console.info('[SolidNavigation]', event, this.summary);
    };
    const nav = this.getNavController();
    this.present(SolidScreen({
      id: 'solidNavigation',
      component: () => Navigation({
        report,
        dialog: () => this.showDialog(Dialog({
          title: 'Hosanna dialog',
          message: 'Back returns to Details',
          buttonTexts: ['Close'],
        }), { animated: false }),
      }),
    }).onInputEvent(event => {
      if (event.key !== Key.Back || !event.isKeyPress) return;
      event.preventDefault = true;
      report('root back');
      nav?.pop(false);
    }), { animated: false });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({ id: 'navigationSummary', text: this.summary }).translation([360, 414]),
      Button({ id: 'navigationReturn', text: 'Open navigation', width: 460, height: 76, onClick: () => this.open() })
        .translation([360, 520]).isInitialFocus(),
    ];
  }
}
