// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RegressionDetailsScreen, RegressionDetailsScreenViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/RegressionDetailsScreen-generated-struct';

export { RegressionDetailsScreen, RegressionDetailsScreenViewStruct };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/** Nested proof screen used only to exercise collection hibernation and reuse. */
@view('RegressionDetailsScreen')
export class RegressionDetailsScreenView extends BaseExampleScreenView<ViewState> {
  protected override getViews(): ViewStruct<ViewState>[] {

    return [
      VGroup([
        Label({ id: 'regressionDetailsTitle', text: 'Collection hibernation detail' }),
        Button({ id: 'regressionDetailsBack', text: 'Back' })
          .isInitialFocus()
          .onClick(() => this.dismiss()),
      ]).translation([120, 90]).itemSpacing(24),
    ];
  }
}
