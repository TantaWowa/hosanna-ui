// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { CheckBoxViewStruct, CheckBox } from '@hs-generated/hosanna-ui/views/controls/CheckBox-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { CheckBoxState } from '@hs-generated/hosanna-ui/views/controls/CheckBox-generated-struct';
export { CheckBoxViewStruct, CheckBox };


import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../lib/view-api';
import { BaseView } from '../lib/BaseView';
import { state, view } from '../../lib/decorators';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { Label } from '../primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { IAudioGuideItem, ViewStatus } from '../../hosanna-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface CheckBoxEvent extends ViewEvent<CheckBoxView> {
  isChecked: boolean;
}

@view('CheckBox')
export class CheckBoxView<T extends CheckBoxState = CheckBoxState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  @state isChecked = false;
  @state text = 'Check me';
  @state onCheckChange?: ViewEventHandler<CheckBoxEvent>;
  @state focusColor = 'blue';
  @state isFocused = false;
  @state labelStyleKey?: string | 'controls.Label.checkbox';

  canReceiveFocus = true;
  compositeView = false


  protected defaultStyleKey? = 'controls.CheckBox.default';


  protected override getViews(): ViewStruct<ViewState>[] {
    const viewStatus = this.isChecked
      ? this.activeViewStatus === ViewStatus.Focused
        ? ViewStatus.FocusSelected
        : ViewStatus.Selected
      : this.activeViewStatus === ViewStatus.Focused
        ? ViewStatus.Focused
        : ViewStatus.Normal;
    console.info(`[CheckBoxView] ${this.id} viewStatus =`, viewStatus);
    return [
      Button({
        id: "button",
        text: '',
        styleKey: this.activeStyleKey ?? '',
        width: 48,
        height: 48,
        viewStatus: viewStatus,
      }),

      Label({
        id: 'title',
        text: this.text,
        styleKey: this.labelStyleKey ?? '',
        viewStatus: viewStatus,
      })
    ];
  }


  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Ok && keyEvent.isKeyPress) {
      if (this.onCheckChange) {
        this.onCheckChange({
          isChecked: !this.isChecked,
          view: this,
          type: 'checkChange',
          preventDefault: false
        });
      }
      keyEvent.preventDefault = true;
    }
  }

  override updateViewStatus(viewStatus: ViewStatus) {
    super.updateViewStatus(viewStatus);
    console.info(`[CheckBoxView] ${this.id} received viewStatus =`, viewStatus);
  }

  override getAudioGuideItem(): IAudioGuideItem {
    return this.configureAudioGuideItem(this.audioGuideItem || `Checkbox: ${this.text}, checked: ${this.isChecked ? 'yes' : 'no'},  ${this.audioGuideHint}`);
  }

  //FIXME
  // this is a very rough implementation of measure.
  override measure(): void {
    if (this.height !== 0 && this.width !== 0) {
      this.calculatedWidth = this.width;
      this.calculatedHeight = this.height;
      return;
    }

    let w = this.width;
    let h = this.height;

    for (const child of this.children) {
      const translation = child.translation ?? [0, 0];

      if (child.calculatedWidth + translation[0] > w) {
        w = child.calculatedWidth + translation[0];
      }
      if (child.calculatedHeight + translation[1] > h) {
        h = child.calculatedHeight + translation[1];
      }
    }
    if (this.width !== 0) {
      this.calculatedWidth = this.width;
    } else {
      this.calculatedWidth = w;
    }
    if (this.height !== 0) {
      this.calculatedHeight = this.height;
    } else {
      this.calculatedHeight = h;
    }
  }
}