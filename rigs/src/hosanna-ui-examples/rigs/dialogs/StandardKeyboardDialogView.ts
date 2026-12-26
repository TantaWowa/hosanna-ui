// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { StandardKeyboardDialogViewViewStruct, StandardKeyboardDialogView } from '@hs-generated/hosanna-ui-examples/rigs/dialogs/StandardKeyboardDialogView-generated-struct';

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';


export { StandardKeyboardDialogViewViewStruct, StandardKeyboardDialogView }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { KeyboardDialogButtonRole, KeyboardDialogEvent, KeyboardDialogUtil } from '@hs-src/hosanna-ui/lib/keyboard-utils';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ISGNScene, ISGNStandardDialog, SGHorizontalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface StandardKeyboardDialogViewState extends ViewState {
  isDialog: boolean;
}

@view('StandardKeyboardDialogView')
export class StandardKeyboardDialogViewView extends BaseExampleScreenView<StandardKeyboardDialogViewState> {
  @state isDialog = false;


  keyboardDialogUtil = new KeyboardDialogUtil();

  private scene: ISGNScene = GetGlobalAA().scene;
  private dialog: ISGNStandardDialog | null = null;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        VGroup([
          Label({ text: `Scene has dialog - ${this.isDialog}` })
            .size(600, 40)
            .horizontalAlignment(SGHorizontalAlignment.Center)
            .color('#000000'),
          Button({
            id: 'simpleButton1',
            text: 'Regular dialog',
            styleKey: 'controls.Button.sideMenu',
          })
            .onClick(() => {
              this.dialog = this.keyboardDialogUtil.showKeyboardDialog('Simple Keyboard Dialog 1', ['First message', 'Second essage'], '', this.onDialogDismiss);
              this.isDialog = this.scene.dialog !== null;
              if (this.dialog) {
                this.dialog.observeFieldScoped('wasClosed', this.onDialogWasClosed.bind(this));
              }
            })
            .styleKey('controls.Button.sideMenu'),
          Button({
            id: 'simpleButton2',
            text: 'Continue only',
            styleKey: 'controls.Button.sideMenu',
          })
            .onClick(() => {
              this.dialog = this.keyboardDialogUtil.showKeyboardDialog('Simple Keyboard Dialog 2', ['First ', 'Second '], '', this.onDialogDismiss, false, ['Ok'], { 'Ok': KeyboardDialogButtonRole.Continue });
              this.isDialog = this.scene.dialog !== null;
              if (this.dialog) {
                this.dialog.observeFieldScoped('wasClosed', this.onDialogWasClosed.bind(this));
              }
            })
            .styleKey('controls.Button.sideMenu'),
          Button({
            id: 'simpleButton3',
            text: 'Secure',
            styleKey: 'controls.Button.sideMenu',
          })
            .onClick(() => {
              this.dialog = this.keyboardDialogUtil.showKeyboardDialog('Simple Keyboard Dialog 2', ['First ', 'Second '], '', this.onDialogDismiss, true);
              this.isDialog = this.scene.dialog !== null;
              if (this.dialog) {
                this.dialog.observeFieldScoped('wasClosed', this.onDialogWasClosed.bind(this));
              }
            })
            .styleKey('controls.Button.sideMenu'),
        ]),
      ]),
    ];
  }
  onDialogDismiss(event: KeyboardDialogEvent): void {
    console.info('dismissed dialog with text: ', event.text);
  }

  protected override getInitialFocusId() {
    return 'simpleButton1';
  }

  private onDialogWasClosed() {
    if (this.dialog) {
      this.dialog.unobserveFieldScoped('wasClosed');
    }
    this.isDialog = this.scene.dialog !== undefined;
    this.dialog = null;
  }

  onFocus(): void {
    console.info('focused on nav child view');
    this.setFocusedSubview('simpleButton1');
  }
}
