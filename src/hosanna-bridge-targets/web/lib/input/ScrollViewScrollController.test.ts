import { describe, expect, it, vi } from 'vitest';
import { ScrollHorizontalAlignment, ScrollVerticalAlignment } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import type { ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollViewScrollController } from './ScrollViewScrollController';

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

describe('ScrollViewScrollController', () => {
  it('pixel-scrolls both axes for wheel input', () => {
    const scrollView = createScrollViewMock();
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginScroll({
      x: 10,
      y: 20,
      deltaX: 15,
      deltaY: 25,
      phase: 'start',
      source: 'wheel',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    });

    expect(scrollView.setExternalScrollOffset).toHaveBeenCalledWith(-15, -25, 'hard-stop');
  });

  it('pixel-scrolls drag movement without snapping focus on release', () => {
    const scrollView = createScrollViewMock();
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: 4, deltaY: 8, totalDeltaX: 4, totalDeltaY: 8 });
    controller.endPointerDrag({ x: 4, y: 8 });

    expect(scrollView.setExternalScrollOffset).toHaveBeenCalledWith(4, 8, 'hard-stop');
    expect(controller.isActive).toBe(true);
  });

  it('locks pointer movement to the axes enabled by ScrollView alignment', () => {
    const verticalScrollView = createScrollViewMock(
      1,
      ScrollHorizontalAlignment.None,
      ScrollVerticalAlignment.Floating
    );
    const verticalController = new ScrollViewScrollController(verticalScrollView);

    verticalController.beginPointerDrag({ x: 0, y: 0 });
    verticalController.updatePointerDrag({ deltaX: -80, deltaY: -20, totalDeltaX: -80, totalDeltaY: -20 });

    expect(verticalScrollView.currentScrollPosition).toEqual([0, -20]);

    const horizontalScrollView = createScrollViewMock(
      1,
      ScrollHorizontalAlignment.Floating,
      ScrollVerticalAlignment.None
    );
    const horizontalController = new ScrollViewScrollController(horizontalScrollView);

    horizontalController.beginPointerDrag({ x: 0, y: 0 });
    horizontalController.updatePointerDrag({ deltaX: -80, deltaY: -20, totalDeltaX: -80, totalDeltaY: -20 });

    expect(horizontalScrollView.currentScrollPosition).toEqual([-80, 0]);
  });

  it('does not start momentum for movement on a disabled axis', () => {
    const scrollView = createScrollViewMock(
      1,
      ScrollHorizontalAlignment.None,
      ScrollVerticalAlignment.Floating
    );
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginScroll({
      x: 0,
      y: 0,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      timestamp: 0,
    });
    controller.updateScroll({
      x: -80,
      y: 0,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      deltaX: -80,
      deltaY: 0,
      totalDeltaX: -80,
      totalDeltaY: 0,
      timestamp: 1,
    });
    controller.endScroll({
      x: -80,
      y: 0,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      timestamp: 1,
    });

    expect(scrollView.currentScrollPosition).toEqual([0, 0]);
    expect(controller.isActive).toBe(false);
  });

  it('supports the generic scroll lifecycle and cancellation', () => {
    const scrollView = createScrollViewMock();
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginScroll({
      x: 0,
      y: 0,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
    });
    controller.updateScroll({
      x: 4,
      y: 8,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      deltaX: 4,
      deltaY: 8,
      totalDeltaX: 4,
      totalDeltaY: 8,
    });
    controller.cancelScroll({
      x: 4,
      y: 8,
      phase: 'cancel',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    });

    expect(scrollView.setExternalScrollOffset).toHaveBeenCalledWith(4, 8, 'hard-stop');
    expect(controller.isActive).toBe(false);
  });

  it('converts wheel deltas into local space when rendered at a non-1 scale', () => {
    const scrollView = createScrollViewMock(0.5);
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginScroll({
      x: 10,
      y: 20,
      deltaX: 15,
      deltaY: 25,
      phase: 'start',
      source: 'wheel',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    });

    // At 0.5 scale, a 15x25 scene wheel delta maps to a 30x50 local move (applied negated).
    expect(scrollView.setExternalScrollOffset).toHaveBeenCalledWith(-30, -50, 'hard-stop');
  });

  it('converts drag deltas into local space when rendered at a non-1 scale', () => {
    const scrollView = createScrollViewMock(0.5);
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginPointerDrag({ x: 0, y: 0 });
    controller.updatePointerDrag({ deltaX: 4, deltaY: 8, totalDeltaX: 4, totalDeltaY: 8 });

    // At 0.5 scale, a 4x8 scene-space drag maps to an 8x16 local-space content move.
    expect(scrollView.setExternalScrollOffset).toHaveBeenCalledWith(8, 16, 'hard-stop');
  });

  it('normalizes momentum decay by elapsed frame time', () => {
    const scrollView = createScrollViewMock();
    const controller = new ScrollViewScrollController(scrollView);

    controller.beginScroll({
      x: 0,
      y: 0,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
      timestamp: 0,
    });
    controller.updateScroll({
      x: 0,
      y: 0,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      deltaX: 10,
      deltaY: 0,
      totalDeltaX: 10,
      totalDeltaY: 0,
      timestamp: 1,
    });
    controller.endScroll({
      x: 10,
      y: 0,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
      timestamp: 1,
    });
    controller.tick(33.34);

    expect(scrollView.setExternalScrollOffset).toHaveBeenLastCalledWith(94.65692800000001, 0, 'hard-stop');
  });
});
