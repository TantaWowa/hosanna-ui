import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import type { DragEvent } from '@hs-src/hosanna-ui/hosanna-api';
import {
  handleSliderDragEnd,
  handleSliderDragStart,
  handleSliderDragUpdate,
  SliderControlView,
} from './SliderControl';

describe('SliderControlView', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          registerControlWithError: vi.fn(),
        },
      },
    });
  });

  it('clamps pointer values using the rendered control bounds', () => {
    const onValueChange = vi.fn();
    const slider = new SliderControlView();
    slider.setState({ min: 0, max: 1, value: 0, onValueChange });

    expect(handleSliderDragStart(dragEvent(slider, 'start', 200))).toBe(true);
    handleSliderDragUpdate(dragEvent(slider, 'update', 500));
    handleSliderDragEnd(dragEvent(slider, 'end', 300));

    expect(onValueChange.mock.calls.map(([event]) => event.value)).toEqual([
      0.25,
      1,
      0.5,
    ]);
    expect(onValueChange.mock.calls.every(([event]) => event.source === 'pointer'))
      .toBe(true);
  });

  it('does not emit a final value for a cancelled drag', () => {
    const onValueChange = vi.fn();
    const slider = new SliderControlView();
    slider.setState({ value: 0.4, onValueChange });

    handleSliderDragEnd(dragEvent(slider, 'cancel', 460, true));

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('uses the configured step for normalized Left and Right input', () => {
    const onValueChange = vi.fn();
    const slider = new SliderControlView();
    slider.setState({ min: 0, max: 1, value: 0.5, stepSize: 0.1, onValueChange });
    const left = { key: Key.Left, isKeyPress: true, preventDefault: false };
    const right = { key: Key.Right, isKeyPress: true, preventDefault: false };

    slider.onInputEvent(left as never);
    slider.onInputEvent(right as never);

    expect(onValueChange.mock.calls.map(([event]) => event.value)).toEqual([
      0.4,
      0.6,
    ]);
    expect(onValueChange.mock.calls.every(([event]) => event.source === 'keyboard'))
      .toBe(true);
    expect(left.preventDefault).toBe(true);
    expect(right.preventDefault).toBe(true);
  });
});

function dragEvent(
  slider: SliderControlView,
  phase: DragEvent['phase'],
  sceneX: number,
  cancelled = false
): DragEvent {
  slider.getBoundsInApp = () => ({ x: 100, y: 50, width: 400, height: 64 });
  return {
    type: 'drag',
    phase,
    view: slider,
    sceneX,
    sceneY: 70,
    startSceneX: 200,
    startSceneY: 70,
    frameDeltaX: 0,
    frameDeltaY: 0,
    totalDeltaX: sceneX - 200,
    totalDeltaY: 0,
    velocityX: 0,
    velocityY: 0,
    timestamp: 1000,
    sourceAdapter: 'test',
    cancelled,
  };
}
