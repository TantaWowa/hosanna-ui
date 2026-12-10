import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewScrollController } from './CollectionViewScrollController';

function createCollectionViewMock(): CollectionViewView {
  return {
    handlePointerNavigationIntent: vi.fn(() => true),
    resolvePointerTarget: vi.fn(() => ({ rowIndex: 0, itemIndex: 0, canHandleHorizontalWheel: true })),
    focusItemAtPoint: vi.fn(() => true),
    suppressPointerFocusIndicator: vi.fn(),
    beginPointerScrollSession: vi.fn(),
    updatePointerScrollSession: vi.fn(() => true),
    endPointerScrollSession: vi.fn(() => true),
    cancelPointerScrollSession: vi.fn(),
  } as unknown as CollectionViewView;
}

function createWheelScrollEvent(options: {
  x: number;
  y: number;
  deltaX: number;
  deltaY: number;
  direction: 'horizontal' | 'vertical' | 'unknown';
}) {
  return {
    ...options,
    phase: 'start' as const,
    source: 'wheel' as const,
    scrollType: 'pixel-perfect' as const,
  };
}

describe('CollectionViewScrollController', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('applies vertical wheel movement as pixel scroll', () => {
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginScroll(createWheelScrollEvent({ x: 10, y: 20, deltaX: 0, deltaY: 60, direction: 'vertical' }));

    expect(collectionView.focusItemAtPoint).not.toHaveBeenCalled();
    expect(collectionView.handlePointerNavigationIntent).not.toHaveBeenCalled();
    expect(collectionView.beginPointerScrollSession).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: 0,
      deltaY: -60,
      totalDeltaX: 0,
      totalDeltaY: -60,
      axis: 'vertical',
      extentStrategy: 'hard-stop',
    });
  });

  it('applies vertical wheel movement even when the pointer is not over a cell target', () => {
    const collectionView = createCollectionViewMock();
    vi.mocked(collectionView.resolvePointerTarget).mockReturnValue(undefined);
    const controller = new CollectionViewScrollController(collectionView);

    const handled = controller.beginScroll(createWheelScrollEvent({ x: 10, y: 20, deltaX: 0, deltaY: 60, direction: 'vertical' }));

    expect(handled).toBe(true);
    expect(collectionView.beginPointerScrollSession).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: 0,
      deltaY: -60,
      totalDeltaX: 0,
      totalDeltaY: -60,
      axis: 'vertical',
      extentStrategy: 'hard-stop',
    });
  });

  it('reports unhandled vertical wheel movement so parent scroll views can consume it', () => {
    const collectionView = createCollectionViewMock();
    vi.mocked(collectionView.updatePointerScrollSession).mockReturnValue(false);
    const controller = new CollectionViewScrollController(collectionView);

    const handled = controller.beginScroll(createWheelScrollEvent({ x: 10, y: 20, deltaX: 0, deltaY: 60, direction: 'vertical' }));

    expect(handled).toBe(false);
    expect(collectionView.cancelPointerScrollSession).toHaveBeenCalledTimes(1);
  });

  it('applies horizontal wheel movement as pixel scroll inside horizontal rows', () => {
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginScroll(createWheelScrollEvent({ x: 10, y: 20, deltaX: -60, deltaY: 0, direction: 'horizontal' }));

    expect(collectionView.handlePointerNavigationIntent).not.toHaveBeenCalled();
    expect(collectionView.beginPointerScrollSession).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: 60,
      deltaY: 0,
      totalDeltaX: 60,
      totalDeltaY: 0,
      axis: 'horizontal',
      extentStrategy: 'hard-stop',
    });
  });

  it('does not convert horizontal wheel movement for grid-like rows', () => {
    const collectionView = createCollectionViewMock();
    vi.mocked(collectionView.updatePointerScrollSession).mockReturnValue(false);
    const controller = new CollectionViewScrollController(collectionView);

    const handled = controller.beginScroll(createWheelScrollEvent({ x: 10, y: 20, deltaX: 60, deltaY: 0, direction: 'horizontal' }));

    expect(handled).toBe(false);
    expect(collectionView.handlePointerNavigationIntent).not.toHaveBeenCalled();
    expect(collectionView.beginPointerScrollSession).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: -60,
      deltaY: 0,
      totalDeltaX: -60,
      totalDeltaY: 0,
      axis: 'horizontal',
      extentStrategy: 'hard-stop',
    });
    expect(collectionView.cancelPointerScrollSession).toHaveBeenCalledTimes(1);
  });

  it('axis-locks touch drag and reconciles once on release', () => {
    vi.useFakeTimers();
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginPointerDrag({ x: 100, y: 100 });
    vi.advanceTimersByTime(1000);
    controller.updatePointerDrag({ deltaX: 0.2, deltaY: 0, totalDeltaX: 12, totalDeltaY: 1, timestamp: performance.now() });
    controller.endPointerDrag({ x: 112, y: 101 });

    expect(collectionView.beginPointerScrollSession).toHaveBeenCalledWith({ x: 100, y: 100 });
    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: 0.2,
      deltaY: 0,
      totalDeltaX: 12,
      totalDeltaY: 1,
      timestamp: performance.now(),
      axis: 'horizontal',
      extentStrategy: 'hard-stop',
    });
    expect(collectionView.endPointerScrollSession).toHaveBeenCalledTimes(1);
    expect(collectionView.endPointerScrollSession).toHaveBeenCalledWith({ x: 112, y: 101 });
  });

  it('supports the generic begin, update, and end scroll lifecycle for pointer drag', () => {
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginScroll({
      x: 100,
      y: 100,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
      timestamp: 1000,
    });
    controller.updateScroll({
      x: 100,
      y: 140,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      deltaX: 0,
      deltaY: 40,
      totalDeltaX: 0,
      totalDeltaY: 40,
      timestamp: 4000,
    });
    controller.endScroll({
      x: 100,
      y: 140,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      timestamp: 4016,
    });

    expect(collectionView.beginPointerScrollSession).toHaveBeenCalledWith({ x: 100, y: 100 });
    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: 0,
      deltaY: 40,
      totalDeltaX: 0,
      totalDeltaY: 40,
      timestamp: 4000,
      axis: 'vertical',
      extentStrategy: 'hard-stop',
    });
    expect(collectionView.endPointerScrollSession).toHaveBeenCalledWith({ x: 100, y: 140 });
  });

  it('keeps a horizontal row drag locked when it turns vertical', () => {
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginPointerDrag({ x: 100, y: 100 });
    controller.updatePointerDrag({ deltaX: 30, deltaY: 4, totalDeltaX: 30, totalDeltaY: 4, timestamp: 1000 });
    controller.updatePointerDrag({ deltaX: 0, deltaY: 80, totalDeltaX: 30, totalDeltaY: 84, timestamp: 1016 });

    expect(collectionView.updatePointerScrollSession).toHaveBeenLastCalledWith(expect.objectContaining({
      axis: 'horizontal',
      totalDeltaX: 30,
      totalDeltaY: 84,
    }));
    expect(collectionView.cancelPointerScrollSession).not.toHaveBeenCalled();
  });

  it('supports the generic cancel scroll lifecycle', () => {
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginScroll({
      x: 100,
      y: 100,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'unknown',
    });
    controller.cancelScroll({
      x: 100,
      y: 120,
      phase: 'cancel',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    });

    expect(collectionView.cancelPointerScrollSession).toHaveBeenCalledTimes(1);
    expect(controller.isActive).toBe(false);
  });

  it('ignores horizontal touch drag when the touched row cannot scroll horizontally', () => {
    const collectionView = createCollectionViewMock();
    vi.mocked(collectionView.updatePointerScrollSession).mockReturnValue(false);
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginPointerDrag({ x: 100, y: 100 });
    controller.updatePointerDrag({ deltaX: 20, deltaY: 0, totalDeltaX: 20, totalDeltaY: 0, timestamp: performance.now() });

    expect(collectionView.updatePointerScrollSession).toHaveBeenCalledWith({
      deltaX: 0,
      deltaY: 0,
      totalDeltaX: 0,
      totalDeltaY: 0,
      axis: 'horizontal',
      extentStrategy: 'hard-stop',
    });
    expect(collectionView.cancelPointerScrollSession).toHaveBeenCalledTimes(1);
  });

  it('uses drag velocity for momentum distance after release', () => {
    vi.useFakeTimers();
    const collectionView = createCollectionViewMock();
    const controller = new CollectionViewScrollController(collectionView);

    controller.beginPointerDrag({ x: 100, y: 100 });
    vi.advanceTimersByTime(16);
    controller.updatePointerDrag({ deltaX: 0, deltaY: 160, totalDeltaX: 0, totalDeltaY: 160, timestamp: performance.now() });
    controller.endPointerDrag({ x: 100, y: 260 });
    controller.tick(16);

    expect(collectionView.updatePointerScrollSession).toHaveBeenLastCalledWith({
      deltaX: 0,
      deltaY: expect.any(Number),
      totalDeltaX: 0,
      totalDeltaY: expect.any(Number),
      axis: 'vertical',
      extentStrategy: 'hard-stop',
    });
    const updateCalls = vi.mocked(collectionView.updatePointerScrollSession).mock.calls;
    const momentumDelta = updateCalls[updateCalls.length - 1]?.[0].deltaY ?? 0;
    expect(momentumDelta).toBeGreaterThan(40);
    expect(momentumDelta).toBeLessThan(120);
  });
});
