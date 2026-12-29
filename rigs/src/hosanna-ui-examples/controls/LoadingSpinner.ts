// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LoadingSpinnerViewStruct, LoadingSpinner } from '@hs-generated/hosanna-ui-examples/controls/LoadingSpinner-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LoadingSpinnerState } from '@hs-generated/hosanna-ui-examples/controls/LoadingSpinner-generated-struct';
export { LoadingSpinnerViewStruct, LoadingSpinner };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Spinner } from '@hs-src/hosanna-ui/views/controls/Spinner';

@view('LoadingSpinner')
export class LoadingSpinnerView extends BaseView<LoadingSpinnerState> {
  @state active = true;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [Spinner({
      id: 'loadingSpinner',
      imageUri: 'pkg:/assets/images/loading-spinner@res.png',
      active: this.active,
      width: 70,
      height: 70,
    })];
  }
}
