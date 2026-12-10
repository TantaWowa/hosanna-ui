// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { InitialDialogFocusRig, InitialDialogFocusRigViewStruct, type InitialDialogFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/InitialDialogFocusRig-generated-struct';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { InitialFocusDialog } from './InitialFocusDialog';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export { InitialDialogFocusRig, InitialDialogFocusRigViewStruct };

@view('InitialDialogFocusRig')
export class InitialDialogFocusRigView extends BaseExampleScreenView<InitialDialogFocusRigState> {
  protected override getViews() {
    return [
      Button({
        id: 'openInitialFocusDialog',
        text: 'Open focus dialog',
        styleKey: 'controls.Button.primary',
      }).onClick(() => {
        // Match the synchronous transition used by Criterion's dialog.
        this.present(InitialFocusDialog({ id: 'initialFocusDialog' }), { isDialog: true, animated: false });
      }),
    ];
  }

  protected override getInitialFocusId(): string {
    return 'openInitialFocusDialog';
  }
}
