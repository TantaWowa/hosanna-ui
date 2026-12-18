// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidFlexGridRig, SolidFlexGridRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidFlexGridRig-generated-struct';
export { SolidFlexGridRig, SolidFlexGridRigViewStruct };

import { Shelves } from '@hs-generated/solid/Shelves';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('SolidFlexGridRig')
export class SolidFlexGridRigView extends BaseExampleScreenView<ViewState> {
  private timer?: number;

  override onFirstAppear(): void {
    super.onFirstAppear();
    this.timer = AppUtils.setTimer(() => { if (this.isPresented) this.openShelves(); }, 1);
  }

  override onUnmount(): void {
    if (this.timer !== undefined) AppUtils.clearInterval(this.timer);
    super.onUnmount();
  }

  private openShelves(): void {
    this.present(SolidScreen({
      id: 'shelves',
      component: () => Shelves({ report: event => console.info('[SolidFlexGrid]', event) }),
    }), { animated: false });
  }

  protected override getViews() {
    return [
      Button({ id: 'openShelves', text: 'Open shelves', width: 400, height: 76, onClick: () => this.openShelves() })
        .translation([760, 480]).isInitialFocus(),
    ];
  }
}
