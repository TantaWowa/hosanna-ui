// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DialogManagerDismissModesRigViewStruct, DialogManagerDismissModesRig } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/DialogManagerDismissModesRigView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DialogManagerDismissModesRigState } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/DialogManagerDismissModesRigView-generated-struct';
export { DialogManagerDismissModesRigViewStruct, DialogManagerDismissModesRig };
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { DialogStackDismissDemoView } from './DialogStackDismissDemoView';

/**
 * Springboard rig: open a dialog, then use the two buttons inside it to compare dismiss behaviors.
 */
@view('DialogManagerDismissModesRig')
export class DialogManagerDismissModesRigView extends BaseExampleScreenView<DialogManagerDismissModesRigState> {
  @state info = 'Open the demo dialog, then try each dismiss action and watch overlay/focus.';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'DialogManager — removeAllDialogs vs removeAllDialogsAndHide' })
          .size(1700, 56)
          .color('#FFFFFF'),
        Label({ text: this.info })
          .size(1700, 80)
          .wrap(true)
          .color('#CCCCCC'),
        Button({
          id: 'openDemoDialog',
          text: 'Show demo dialog',
        })
          .styleKey('controls.Button.primary')
          .isInitialFocus()
          .onClick(() => {
            AppUtils.resolve<BaseApp>('app').showDialog(
              DialogStackDismissDemoView({
                id: `${this.id}_stackDismissDemo`,
              }),
            );
          }),
      ]).translation([80, 80]),
    ];
  }

  protected override getInitialFocusId(): string {
    return 'openDemoDialog';
  }
}
