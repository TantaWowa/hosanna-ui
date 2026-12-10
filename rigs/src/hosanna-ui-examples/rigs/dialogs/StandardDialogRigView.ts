// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { StandardDialogRigViewViewStruct, StandardDialogRigView } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/StandardDialogRigView-generated-struct';

import { view } from '@hs-src/hosanna-ui/lib/decorators';

export { StandardDialogRigViewViewStruct, StandardDialogRigView };
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Dialog } from '@hs-src/hosanna-ui/views/dialogs/Dialog';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface StandardDialogRigViewState extends ViewState {
  name?: string;
}

@view('StandardDialogRigView')
export class StandardDialogRigViewView extends BaseExampleScreenView<StandardDialogRigViewState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Button({
        id: 'openStandardDialogButton',
        text: 'Open standard dialog',
      })
        .styleKey('controls.Button.primary')
        .onClick(() => {
          const dialog = Dialog({
            id: this.id + '_standardDialog',
            title: 'Standard Dialog',
            message: 'This is a standard dialog.',
            buttonTexts: ['OK', 'Cancel'],
            buttonCallbacks: [
              () => console.info('OK button clicked'),
              () => console.info('Cancel button clicked'),
            ],
            onDismissed: () => this.setFocusedSubview('openStandardDialogButton'),
          });
          this.present(dialog, { isDialog: true });
        }),
    ];
  }

  protected override getInitialFocusId(): string {
    return 'openStandardDialogButton';
  }
}
