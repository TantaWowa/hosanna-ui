// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ShapeFocusTransitionRigViewStruct, ShapeFocusTransitionRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/ShapeFocusTransitionRig-generated-struct';
export { ShapeFocusTransitionRigViewStruct, ShapeFocusTransitionRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('ShapeFocusTransitionRig')
export class ShapeFocusTransitionRigView extends BaseExampleScreenView<ViewState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ width: 1920, height: 1080, color: '#EEF2FC' }),
      Label({ text: 'Shape focus transitions', width: 1500, height: 70, color: '#172039', fontKey: 'LargeBold,44' }).translation([210, 150]),
      Label({ text: 'Press Up and Down repeatedly. Only the border should change; the blue fill must never disappear.', width: 1500, height: 90, wrap: true, maxLines: 2, color: '#172039', fontKey: 'Medium,28' }).translation([210, 260]),
      Button({ id: 'shapeFocusProvider', text: 'Sign in', width: 580, height: 120, styleKey: 'controls.Button.shapeFocusProvider' })
        .isInitialFocus()
        .nextFocusMap({ down: 'shapeFocusGuest' })
        .translation([670, 606]),
      Button({ id: 'shapeFocusGuest', text: 'Continue as Guest', width: 580, height: 120, styleKey: 'controls.Button.shapeFocusGuest' })
        .nextFocusMap({ up: 'shapeFocusProvider' })
        .translation([670, 766]),
    ];
  }
}
