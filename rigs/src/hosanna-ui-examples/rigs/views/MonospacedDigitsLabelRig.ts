// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MonospacedDigitsLabelRigViewStruct, MonospacedDigitsLabelRig } from '@hs-generated/hosanna-ui-examples/rigs/views/MonospacedDigitsLabelRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { MonospacedDigitsLabelRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/MonospacedDigitsLabelRig-generated-struct';
export { MonospacedDigitsLabelRigViewStruct, MonospacedDigitsLabelRig };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '@hs-src/hosanna-ui-examples/rigs/BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

@view('MonospacedDigitsLabelRig')
export class MonospacedDigitsLabelRigView extends BaseExampleScreenView<MonospacedDigitsLabelRigState> {
  @state counter = 0;

  private timer: ReturnType<typeof setInterval> | undefined = undefined;
  private fontKeyHeading36: string = this.getStyle('theme.fonts.heading-36') as string || '';

  protected override getViews(): ViewStruct<ViewState>[] {
    const contentWidth = 1200;

    return [
      VGroup([
        Label({
          id: 'title',
          text: 'Run this example on device to see the difference between monospacedDigits = false and monospacedDigits = true',
          fontKey: this.fontKeyHeading36,
          wrap: true,
          width: contentWidth,
          color: '#FF0000',
        }),

        Label({
          id: 'counterLabel',
          text: `Count: ${this.counter} : ${this.counter} : monospacedDigits = false, custom font`,
          fontKey: this.fontKeyHeading36,
          monospacedDigits: false,
          width: contentWidth,
          wrap: false,
        }),

        Label({
          id: 'monospacedCounterLabel',
          text: `Count: ${this.counter} : ${this.counter} : monospacedDigits = true, custom font`,
          fontKey: this.fontKeyHeading36,
          monospacedDigits: true,
          width: contentWidth,
          wrap: false,
        }),

        Label({
          id: 'monospacedCounterLabel2',
          text: `Count: ${this.counter} : ${this.counter} : monospacedDigits = false, system font`,
          monospacedDigits: false,
          width: contentWidth,
          wrap: false,
        }),

        Label({
          id: 'monospacedCounterLabel3',
          text: `Count: ${this.counter} : ${this.counter} : monospacedDigits = true, system font`,
          monospacedDigits: true,
          width: contentWidth,
          wrap: false,
        })
      ])
        .itemSpacing(30)
        .translation([300, 90])
    ];
  }

  override onAppear(): void {
    if (!this.timer) {
      this.timer = setInterval(() => {
        this.counter++;
      }, 1000);
    }
  }

  override onDisappear(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}
