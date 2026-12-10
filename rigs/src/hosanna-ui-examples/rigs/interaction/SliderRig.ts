// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SliderRigViewStruct, SliderRig } from '@hs-generated/hosanna-ui-examples/rigs/interaction/SliderRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SliderRigState } from '@hs-generated/hosanna-ui-examples/rigs/interaction/SliderRig-generated-struct';
export { SliderRigViewStruct, SliderRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import {
  SliderControl,
  SliderValueChangeEvent,
} from '../../controls/SliderControl';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const SLIDER_WIDTH = 1120;

@view('SliderRig')
export class SliderRigView extends BaseExampleScreenView<SliderRigState> {
  @state value = 0.35;

  protected override getViews(): ViewStruct<ViewState>[] {
    const percent = Math.round(this.value * 100);
    return [
      Rectangle({ color: '#061923ff', width: 1920, height: 1080 }),
      VGroup([
        Label({
          text: 'Interaction · Slider',
          color: '#ffffffff',
          fontKey: 'LargeBold,44',
          width: 1400,
          height: 60,
        }),
        Label({
          text: 'Drag with mouse or touch. Use Left and Right with a keyboard or Roku remote.',
          color: '#a5f3fcff',
          fontKey: 'Medium,24',
          width: 1400,
          height: 42,
        }),
        Label({
          id: 'sliderProgress',
          text: `Value: ${percent}% · clamped 0–100`,
          color: '#5eead4ff',
          fontKey: 'MediumBold,30',
          width: SLIDER_WIDTH,
          height: 48,
        }),
        SliderControl({
          id: 'interactionSlider',
          value: this.value,
          min: 0,
          max: 1,
          stepSize: 0.05,
          width: SLIDER_WIDTH,
          height: 72,
          text: '◀ / ▶ OR DRAG TO ADJUST',
        })
          .onValueChange((event) => this.handleValueChange(event))
          .isInitialFocus(),
      ]).translation([180, 250]).itemSpacing(24),
    ];
  }

  private handleValueChange(event: SliderValueChangeEvent): void {
    this.value = Math.max(0, Math.min(event.value, 1));
  }
}
