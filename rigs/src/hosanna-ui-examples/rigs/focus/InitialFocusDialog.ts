// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { InitialFocusDialog, InitialFocusDialogViewStruct, type InitialFocusDialogState } from '@hs-generated/hosanna-ui-examples/rigs/focus/InitialFocusDialog-generated-struct';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { NextViewFocus } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';

export { InitialFocusDialog, InitialFocusDialogViewStruct };

@view('InitialFocusDialog')
export class InitialFocusDialogView extends BaseView<InitialFocusDialogState> {
  protected override getViews() {
    return [
      Rectangle({ color: '#20252b', width: 1920, height: 1080 }),
      VGroup([
        Label({ text: 'Initial dialog focus', color: '#ffffff', width: 700, height: 54 }),
        Label({ text: 'Cancel should already be highlighted.', color: '#ffffff', width: 700, height: 44 }),
        HGroup([
          Button({ id: 'initialFocusOk', text: 'OK', width: 330, styleKey: 'controls.Button.default' })
            .onClick(() => this.dismiss()),
          Button({ id: 'initialFocusCancel', text: 'Cancel', width: 330, styleKey: 'controls.Button.default' })
            .isInitialFocus()
            .onClick(() => this.dismiss()),
        ]).itemSpacing(20),
      ])
        .id('initialFocusDialogContent')
        .width(700)
        .translation([610, 400])
        .itemSpacing(12)
        .nextFocusMap({ default: NextViewFocus.Maintain }),
    ];
  }
}
