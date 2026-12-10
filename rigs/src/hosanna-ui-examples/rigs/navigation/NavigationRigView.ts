// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NavigationRigViewViewStruct, NavigationRigView } from '@hs-generated/hosanna-ui-examples/rigs/navigation/NavigationRigView-generated-struct';

import { view } from '@hs-src/hosanna-ui/lib/decorators';


export { NavigationRigViewViewStruct, NavigationRigView }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { NavigationChildView } from './NavigationChildView';
import { NavController } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface NavigationRigViewState extends ViewState {
  name?: string;
  isActive?: boolean;
  showFirstLabel?: boolean;
  count?: number;
  // rectangleHeight?: string;
}

@view('NavigationRigView')
export class NavigationRigViewView extends BaseExampleScreenView<NavigationRigViewState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ color: '#00ff00' })
          .size(1920, 1080),
        VGroup([
          NavController({ id: 'navController', initialView: NavigationChildView({ id: 'root' }) })
            .canReceiveFocus(true)
            .isInitialFocus()
        ])
      ])
    ];
  }

  protected override getInitialFocusId() {
    return 'navController';
  }


}
