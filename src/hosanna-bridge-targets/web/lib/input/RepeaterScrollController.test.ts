import { describe, expect, it, vi } from 'vitest';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import type { ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import type { RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { RepeaterScrollController } from './RepeaterScrollController';

function createScrollViewMock(
  scale = 1,
  horizontalAlignment?: ScrollHorizontalAlignment,
  verticalAlignment?: ScrollVerticalAlignment
): ScrollViewView {
  const scrollView = {
    currentScrollPosition: [0, 0] as [number, number],
    horizontalAlignment,
    verticalAlignment,
    getPointInLocalCoordinates: (point: { x: number; y: number }) => ({ x: point.x / scale, y: point.y / scale }),
    setExternalScrollOffset: vi.fn((x: number, y: number) => {
      scrollView.currentScrollPosition = [x, y];
    }),
  };
  return scrollView as unknown as ScrollViewView;
}

function createRepeaterMock(): { view: RepeaterView; updateLayout: ReturnType<typeof vi.fn> } {
  const updateLayout = vi.fn();
  const view = { updateLayout } as unknown as RepeaterView;
  return { view, updateLayout };
}

describe('RepeaterScrollController', () => {
  it('mirrors the ScrollView scroll offset into the Repeater window during drag (negated)', () => {
    const scrollView = createScrollViewMock();
    const { view: repeater, updateLayout } = createRepeaterMock();
    const controller = new RepeaterScrollController(repeater, scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: -50, deltaY: 0, totalDeltaX: -50, totalDeltaY: 0 });

    // Group translation is -offset, so updateLayout receives the positive scroll distance.
    expect(scrollView.currentScrollPosition).toEqual([-50, 0]);
    expect(updateLayout).toHaveBeenLastCalledWith([50, 0]);

    controller.updatePointerDrag({ deltaX: -30, deltaY: 0, totalDeltaX: -80, totalDeltaY: 0 });
    expect(scrollView.currentScrollPosition).toEqual([-80, 0]);
    expect(updateLayout).toHaveBeenLastCalledWith([80, 0]);
  });

  it('realizes the window for vertical repeaters too', () => {
    const scrollView = createScrollViewMock();
    const { view: repeater, updateLayout } = createRepeaterMock();
    const controller = new RepeaterScrollController(repeater, scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: 0, deltaY: -120, totalDeltaX: 0, totalDeltaY: -120 });

    expect(updateLayout).toHaveBeenLastCalledWith([0, 120]);
  });

  it('keeps a vertical Repeater fixed horizontally during a diagonal touch drag', () => {
    const scrollView = createScrollViewMock(
      1,
      ScrollHorizontalAlignment.None,
      ScrollVerticalAlignment.Floating
    );
    const { view: repeater, updateLayout } = createRepeaterMock();
    const controller = new RepeaterScrollController(repeater, scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: -80, deltaY: -20, totalDeltaX: -80, totalDeltaY: -20 });

    expect(scrollView.currentScrollPosition).toEqual([0, -20]);
    expect(updateLayout).toHaveBeenLastCalledWith([0, 20]);
  });

  it('skips redundant updateLayout calls when the offset has not changed', () => {
    const scrollView = createScrollViewMock();
    const { view: repeater, updateLayout } = createRepeaterMock();
    const controller = new RepeaterScrollController(repeater, scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: -50, deltaY: 0, totalDeltaX: -50, totalDeltaY: 0 });
    const callsAfterFirstMove = updateLayout.mock.calls.length;

    // A zero-delta update keeps the offset unchanged → no additional realize.
    controller.updatePointerDrag({ deltaX: 0, deltaY: 0, totalDeltaX: -50, totalDeltaY: 0 });
    expect(updateLayout.mock.calls.length).toBe(callsAfterFirstMove);
  });

  it('converts scene deltas into local space when rendered at a non-1 scale', () => {
    const scrollView = createScrollViewMock(0.5);
    const { view: repeater, updateLayout } = createRepeaterMock();
    const controller = new RepeaterScrollController(repeater, scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: -50, deltaY: 0, totalDeltaX: -50, totalDeltaY: 0 });

    // Scene delta -50 at 0.5 scale becomes -100 in local space.
    expect(scrollView.currentScrollPosition).toEqual([-100, 0]);
    expect(updateLayout).toHaveBeenLastCalledWith([100, 0]);
  });

  it('delegates isActive to the underlying ScrollView controller', () => {
    const scrollView = createScrollViewMock();
    const { view: repeater } = createRepeaterMock();
    const controller = new RepeaterScrollController(repeater, scrollView);

    expect(controller.isActive).toBe(false);
    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: -10, deltaY: 0, totalDeltaX: -10, totalDeltaY: 0 });
    expect(controller.isActive).toBe(true);
  });
});
