// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { UnderlineButtonViewStruct, UnderlineButton } from '@hs-generated/hosanna-ui-examples/rigs/measurements/UnderlineButton-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { UnderlineButtonState } from '@hs-generated/hosanna-ui-examples/rigs/measurements/UnderlineButton-generated-struct';
export { UnderlineButtonViewStruct, UnderlineButton };




import { layoutState, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { MeasurementUtils } from '@hs-src/hosanna-ui/lib/MeasurementUtils';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface UnderlineButtonEvent extends ViewEvent<UnderlineButtonView> { }

@view('UnderlineButton')
export class UnderlineButtonView extends BaseView<UnderlineButtonState> {
  @state text = '';
  @state color = '#ffffff';
  @state underlineColor = '#ffffff';
  @state titleFontKey = 'theme.fonts.Label-Primary-2xl';
  @layoutState width = 0;
  @layoutState height = 50;
  @state isSelected = false;
  @state onClick?: ViewEventHandler<UnderlineButtonEvent>;

  @inject() private measurementUtils!: MeasurementUtils;
  private textSize: { width: number; height: number } = { width: 0, height: 0 };
  private visualTextWidth = 0;

  compositeView = false;
  protected defaultStyleKey? = 'controls.Button.default';
  protected override getViews(): ViewStruct<ViewState>[] {
    const h = this.calculatedHeight;
    const w = this.calculatedWidth;

    return [
      HGroup([
        VGroup([
          Label({
            fontStyleKey: this.titleFontKey,
            text: this.text,
            height: h,
            verticalAlignment: SGVerticalAlignment.Top,
            horizontalAlignment: SGHorizontalAlignment.Left,
            color: this.color,
          }),
          Rectangle({
            width: w,
            height: 4,
            visible: (this.isFocused || this.isSelected),
            viewStatus: this.isFocused ? ViewStatus.Focused : ViewStatus.Normal,
            color: this.underlineColor,
          })
        ]).itemSpacing(8)
          .horizAlignment(SGHorizontalAlignment.Left),
      ]).itemSpacing(20)

    ];
  }

  forceSelection() {
    this.forceUpdateViewStatus(ViewStatus.Selected);
  }

  forceUpdateViewStatus(status: ViewStatus) {
    this.updateViewStatus(status);
  }

  override measure() {
    const textSize = this.getTextDimensions();
    this.calculatedWidth = textSize.width;
    this.calculatedHeight = this.height;
  }

  private getTextDimensions(): { width: number; height: number } {
    let textSize = { width: 0, height: 0 };
    if (!this.text) return textSize;
    if (this.text) {
      textSize = this.measurementUtils.getTextSize({
        text: this.text,
        fontKey: this.titleFontKey,
        wrap: false,
        maxLines: 1,
        lineSpacing: 0, //TODO fixme
        size: [this.width, this.height],
        fontStyleKey: '',
        numLines: 1,
        monospacedDigits: false
      });
    }
    return textSize;
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Ok) {
      if (this.onClick) {
        const event: UnderlineButtonEvent = {
          view: this,
          type: 'click',
          preventDefault: false
        }

        this.onClick(event);
        keyEvent.preventDefault = true;
      }
      this.isSelected = true;
    }
    super.onInputEvent(keyEvent);
  }
}
