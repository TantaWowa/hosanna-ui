// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ProfileScreenViewStruct, ProfileScreen } from '@hs-generated/hosanna-ui-examples/rigs/collections/ProfileScreen-generated-struct';

export { ProfileScreenViewStruct, ProfileScreen };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { LoginScreenView } from '../views/LoginScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';


@view('ProfileScreen')
export class ProfileScreenView extends LoginScreenView {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [];
  }
}