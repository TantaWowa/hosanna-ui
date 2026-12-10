// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DialogRigViewViewStruct, DialogRigView } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/DialogRigView-generated-struct';

import { view } from '@hs-src/hosanna-ui/lib/decorators';


export { DialogRigViewViewStruct, DialogRigView }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { SimpleDialogView } from './SimpleDialogView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface DialogRigViewState extends ViewState {
  name?: string;
  isActive?: boolean;
  showFirstLabel?: boolean;
  count?: number;
  // rectangleHeight?: string;
}

@view('DialogRigView')
export class DialogRigViewView extends BaseExampleScreenView<DialogRigViewState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Button({
        id: 'simpleButton',
        text: 'Open simple dialog',
      })
        .styleKey('controls.Button.primary')
        .onClick(() => {
          const dialog = SimpleDialogView({
            id: this.id + '_simpleDialog',
            title: 'Simple Dialog',
            message: 'This is a simple dialog.',
            okText: 'OK',
            cancelText: 'Cancel',
            onDismissed: (value) => {
              console.info('Dialog dismissed with value:', value);
              this.setFocusedSubview('simpleButton');
            },
          });
          AppUtils.resolve<BaseApp>('app').showDialog(dialog);
        }),
    ];
  }

  protected override getInitialFocusId() {
    return 'simpleButton';
  }

}
