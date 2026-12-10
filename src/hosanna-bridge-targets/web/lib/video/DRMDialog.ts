 
import { DRMDialogViewStruct, DRMDialog } from '@hs-generated/hosanna-bridge-targets/web/lib/video/DRMDialog-generated-struct';
 
import type { DRMDialogState } from '@hs-generated/hosanna-bridge-targets/web/lib/video/DRMDialog-generated-struct';
export { DRMDialogViewStruct, DRMDialog };


import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { DialogDismissedWithValueCallback, IDialogView } from '@hs-src/hosanna-ui/views/dialogs/DialogManager';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGHorizontalAlignment, SGVerticalAlignment } from '../../../common/sg-api';


export interface DRMDialogViewViewState extends ViewState {
  title?: string;
  message?: string;
  okText?: string;
  cancelText?: string;
  selectedValue?: boolean;
  onDismissed?: DialogDismissedWithValueCallback<boolean>;
}

@view('DRMDialog')
export class DRMDialogView extends BaseView<DRMDialogState> implements IDialogView<boolean> {

  @state title = '';
  @state message = '';
  @state okText = '';
  @state cancelText = '';
  @state selectedValue = false;
  @state onDismissed: DialogDismissedWithValueCallback<boolean> = () => { };

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle().color('#000000').size(1400, 800).translation([260, 140]).canReceiveFocus(false),
        VGroup([
          Label({
            text: this.title,
            width: 1000,
            height: 40,
            color: "#FFFFFF",
            horizontalAlignment: SGHorizontalAlignment.Center,
            wrap: true
          }),
          Label({
            text: this.message,
            width: 1000,
            height: 100,
            color: "#FFFFFF",
            horizontalAlignment: SGHorizontalAlignment.Center,
            wrap: true
          }),
          HGroup([
            Button({
              id: 'okButton',
              text: this.okText,
            })
              .styleKey('controls.Button.primary')
              .onClick(() => {
                console.info('(SimpleDialogView): okButton dismissing');
                this.selectedValue = true;
                (this.parent as NavControllerView).pop(false);
                this.onDismissed(this.selectedValue);
              })
              .viewStatus(this.focusId === 'okButton' ? ViewStatus.Focused : ViewStatus.Normal),
          ])
        ]).translation([500, 300])
          .itemSpacing(30)
          .vertAlignment(SGVerticalAlignment.Center)
          .horizAlignment(SGHorizontalAlignment.Center)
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

  private getRandomColor(): string {
    const letters = '0123456789ABCDEF';
    let color = '#';
    for (let i = 0; i < 6; i++) {
      color += letters[Math.floor(Math.random() * 16)];
    }
    return color;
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
