// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SliderControlViewStruct, SliderControl as GeneratedSliderControl } from '@hs-generated/hosanna-ui-examples/controls/SliderControl-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SliderControlState } from '@hs-generated/hosanna-ui-examples/controls/SliderControl-generated-struct';
export { SliderControlViewStruct };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { DragEvent } from '@hs-src/hosanna-ui/hosanna-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { layoutState, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import {
  ViewEvent,
  ViewEventHandler,
  ViewState,
  ViewStruct,
} from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';

const SLIDER_TRACK_HEIGHT = 16;
const SLIDER_THUMB_WIDTH = 24;

export type SliderValueChangeSource = 'keyboard' | 'pointer';

export interface SliderValueChangeEvent extends ViewEvent<SliderControlView> {
  value: number;
  source: SliderValueChangeSource;
}

/**
 * Focusable, controlled slider that translates pointer and normalized key input
 * into typed value-change events. The owning rig retains the actual value.
 */
@view('SliderControl')
export class SliderControlView extends BaseView<SliderControlState> {
  @state value = 0;
  @state min = 0;
  @state max = 1;
  @state stepSize = 0.05;
  @state text = '◀ / ▶ or drag';
  @state onValueChange?: ViewEventHandler<SliderValueChangeEvent>;
  @layoutState width = 640;
  @layoutState height = 64;

  canReceiveFocus = true;
  compositeView = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const fraction = this.valueFraction();
    const focused = this.activeViewStatus === ViewStatus.Focused;
    const trackY = Math.max(0, Math.round((this.height - SLIDER_TRACK_HEIGHT) / 2));
    const thumbX = Math.max(
      0,
      Math.round((this.width - SLIDER_THUMB_WIDTH) * fraction)
    );

    return [
      Rectangle({
        color: focused ? '#164e63ff' : '#082f49ff',
        width: this.width,
        height: this.height,
      }),
      Rectangle({
        color: '#365865ff',
        width: this.width,
        height: SLIDER_TRACK_HEIGHT,
        translation: [0, trackY],
      }),
      Rectangle({
        color: '#5eead4ff',
        width: Math.round(this.width * fraction),
        height: SLIDER_TRACK_HEIGHT,
        translation: [0, trackY],
      }),
      Rectangle({
        color: focused ? '#ffffffff' : '#ccfbf1ff',
        width: SLIDER_THUMB_WIDTH,
        height: this.height,
        translation: [thumbX, 0],
      }),
      Label({
        text: this.text,
        color: '#ffffffff',
        fontKey: 'MediumBold,20',
        width: this.width,
        height: this.height,
      }),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (
      event.isKeyPress &&
      (event.key === Key.Left || event.key === Key.Right)
    ) {
      const delta = event.key === Key.Left ? -this.stepSize : this.stepSize;
      this.emitValue(this.value + delta, 'keyboard');
      event.preventDefault = true;
    }
    super.onInputEvent(event);
  }

  handlePointerDragStart(event: DragEvent): boolean {
    this.emitPointerValue(event);
    return true;
  }

  handlePointerDragUpdate(event: DragEvent): void {
    this.emitPointerValue(event);
  }

  handlePointerDragEnd(event: DragEvent): void {
    if (!event.cancelled) {
      this.emitPointerValue(event);
    }
  }

  private emitPointerValue(event: DragEvent): void {
    const bounds = event.view.getBoundsInApp();
    if (bounds.width <= 0) return;
    const fraction = (event.sceneX - bounds.x) / bounds.width;
    this.emitValue(this.min + fraction * this.range(), 'pointer');
  }

  private emitValue(value: number, source: SliderValueChangeSource): void {
    if (!this.onValueChange) return;
    this.onValueChange({
      type: 'valueChange',
      view: this,
      value: this.clamp(value),
      source,
      preventDefault: false,
    });
  }

  private valueFraction(): number {
    const range = this.range();
    if (range <= 0) return 0;
    return (this.clamp(this.value) - this.min) / range;
  }

  private range(): number {
    return Math.max(0, this.max - this.min);
  }

  private clamp(value: number): number {
    return Math.max(this.min, Math.min(value, this.max));
  }
}

/** Generated factory plus the control-owned pointer lifecycle bindings. */
export function SliderControl(
  sliderState?: SliderControlState
): SliderControlViewStruct {
  return GeneratedSliderControl(sliderState)
    .onDragStart(handleSliderDragStart)
    .onDragUpdate(handleSliderDragUpdate)
    .onDragEnd(handleSliderDragEnd);
}

export function handleSliderDragStart(event: DragEvent): boolean {
  return (event.view as SliderControlView).handlePointerDragStart(event);
}

export function handleSliderDragUpdate(event: DragEvent): void {
  (event.view as SliderControlView).handlePointerDragUpdate(event);
}

export function handleSliderDragEnd(event: DragEvent): void {
  (event.view as SliderControlView).handlePointerDragEnd(event);
}
