// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DialogStackDismissDemoViewViewStruct, DialogStackDismissDemoView } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/DialogStackDismissDemoView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DialogStackDismissDemoViewState } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/DialogStackDismissDemoView-generated-struct';
export { DialogStackDismissDemoViewViewStruct, DialogStackDismissDemoView };
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { DialogManagerView } from '@hs-src/hosanna-ui/views/dialogs/DialogManager';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGHorizontalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

function getDialogManager(): DialogManagerView | undefined {
  const app = AppUtils.resolve<BaseApp>('app');
  return app.getSubView<DialogManagerView>('dialogManager');
}

/**
 * Demo content on the dialog stack: {@link DialogManagerView.removeAllDialogs} vs
 * {@link DialogManagerView.removeAllDialogsAndHide}.
 */
@view('DialogStackDismissDemoView')
export class DialogStackDismissDemoViewView extends BaseExampleScreenView<DialogStackDismissDemoViewState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle().color('#E8E8E8').size(1100, 420).translation([410, 240]).canReceiveFocus(false),
        VGroup([
          Label({ text: 'Dialog stack demo' })
            .size(1000, 48)
            .horizontalAlignment(SGHorizontalAlignment.Center)
            .color('#111111'),
          Label({
            text:
              'removeAllDialogs(): clears the NavController stack only. The dialog overlay/dimmer can stay visible (onLastDialogDismissed does not run).',
          })
            .size(1000, 0)
            .wrap(true)
            .color('#333333'),
          Label({
            text:
              'removeAllDialogsAndHide(): clears the stack, hides the DialogManager, unlocks focus, and focuses rootView.',
          })
            .size(1000, 0)
            .wrap(true)
            .color('#333333'),
          HGroup([
            Button({
              id: 'btnRemoveStackOnly',
              text: 'removeAllDialogs',
            })
              .styleKey('controls.Button.primary')
              .onClick(() => {
                getDialogManager()?.removeAllDialogs();
              }),
            Button({
              id: 'btnRemoveStackAndHide',
              text: 'removeAllDialogsAndHide',
            })
              .styleKey('controls.Button.primary')
              .onClick(() => {
                getDialogManager()?.removeAllDialogsAndHide();
              }),
          ]),
        ]).translation([440, 268]),
      ]),
    ];
  }

  protected override getInitialFocusId(): string {
    return 'btnRemoveStackOnly';
  }
}
