// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleDialogViewViewStruct, SimpleDialogView } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/SimpleDialogView-generated-struct';

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';


export { SimpleDialogViewViewStruct, SimpleDialogView }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { SGHorizontalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { DialogDismissedWithValueCallback, IDialogView } from '@hs-src/hosanna-ui/views/dialogs/DialogManager';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { BaseExampleScreenView } from '../BaseExampleScreen';

interface DialogNavigationController {
  pop(animated?: boolean): void;
}

export interface SimpleDialogViewState extends ViewState {
  title?: string;
  message?: string;
  okText?: string;
  cancelText?: string;
  selectedValue?: boolean;
  onDismissed?: DialogDismissedWithValueCallback<boolean>;
}

@view('SimpleDialogView')
export class SimpleDialogViewView extends BaseExampleScreenView<SimpleDialogViewState> implements IDialogView<boolean> {

  @state title = '';
  @state message = '';
  @state okText = '';
  @state cancelText = '';
  @state selectedValue = false;
  @state onDismissed: DialogDismissedWithValueCallback<boolean> = () => { };

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ id: 'simpleDialogBackdrop' }).color('#24364A').size(1400, 800).translation([260, 140]).canReceiveFocus(false),
        VGroup([
          Label({ text: this.title }).size(600, 40).horizontalAlignment(SGHorizontalAlignment.Center).color('#000000'),
          Label({ text: this.message }).size(600, 40).horizontalAlignment(SGHorizontalAlignment.Center).color('#000000'),
          HGroup([
            Button({
              id: 'cancelButton',
              text: this.cancelText,
            })
              .styleKey('controls.Button.primary')
              .onClick(() => {
                this.selectedValue = false;
                (this.parent as unknown as DialogNavigationController).pop(false);
                // this.onDismissed(this.selectedValue);
              }),
            Button({
              id: 'okButton',
              text: this.okText,
            })
              .styleKey('controls.Button.primary')
              .onClick(() => {
                console.info('(SimpleDialogView): okButton dismissing');
                this.selectedValue = true;
                (this.parent as unknown as DialogNavigationController).pop(false);
                // this.onDismissed(this.selectedValue);
              })
              .viewStatus(this.focusId === 'okButton' ? ViewStatus.Focused : ViewStatus.Normal),
            Button({
              id: 'moreButton',
              text: 'Show another dialog',
            })
              .styleKey('controls.Button.primary')
              .onClick(() => {
                console.info('(SimpleDialogView): showing another dialog');
                const dialog = SimpleDialogView({
                  id: this.id + '_simpleDialog',
                  title: 'Simple Dialog',
                  message: 'This is a simple dialog.',
                  okText: 'OK',
                  cancelText: 'Cancel',
                  onDismissed: (value) => {
                    console.info('(SimpleDialogView): Dialog dismissed with value:', value);
                    // this.setFocusedSubview('okButton');
                  },
                });
                AppUtils.resolve<BaseApp>('app').showDialog(dialog);
              }),
          ]),
        ]).translation([300, 150]),
      ]),
    ];
  }

  protected override getInitialFocusId() {
    return 'okButton';
  }

  onFocus(): void {
    super.onFocus();
    console.info('(SimpleDialogView): focused on nav child view');
    this.setFocusedSubview(this.focusId);
  }

  override onDidRemoveFromAggregateView(view: IAggregateView): void {
    console.info('(SimpleDialogView): SimpleDialogViewView: onDidRemoveFromAggregateView', view);
    this.onDismissed(this.selectedValue);
  }

  override onAppear(): void {
    super.onAppear();
    console.info('(SimpleDialogView): SimpleDialogViewView: onAppear');
  }

  override onDisappear(): void {
    super.onDisappear();
    console.info('(SimpleDialogView): SimpleDialogViewView: onDisappear');
  }
}
