import { describe, expect, it, vi } from 'vitest';
import { NativeBackSwipeRecognizer } from './NativeBackSwipeRecognizer';

function createRecognizer(dispatchBackTap: () => boolean = () => true): NativeBackSwipeRecognizer {
  return new NativeBackSwipeRecognizer({
    getViewportWidth: () => 720,
    dispatchBackTap,
    edgeWidthPx: 48,
    minDistancePx: 96,
    maxVerticalDriftPx: 80,
  });
}

describe('NativeBackSwipeRecognizer', () => {
  it('dispatches Back for a rightward swipe from the left edge', () => {
    const dispatchBackTap = vi.fn(() => true);
    const recognizer = createRecognizer(dispatchBackTap);

    expect(recognizer.handleTouchEvent({ phase: 'start', sceneX: 12, sceneY: 400, pointerId: 1 })).toBe(false);
    expect(recognizer.handleTouchEvent({ phase: 'move', sceneX: 80, sceneY: 406, pointerId: 1 })).toBe(false);
    expect(recognizer.handleTouchEvent({ phase: 'end', sceneX: 160, sceneY: 412, pointerId: 1 })).toBe(true);

    expect(dispatchBackTap).toHaveBeenCalledTimes(1);
  });

  it('ignores swipes that do not begin on the left edge', () => {
    const dispatchBackTap = vi.fn(() => true);
    const recognizer = createRecognizer(dispatchBackTap);

    recognizer.handleTouchEvent({ phase: 'start', sceneX: 120, sceneY: 400, pointerId: 1 });
    expect(recognizer.handleTouchEvent({ phase: 'end', sceneX: 260, sceneY: 410, pointerId: 1 })).toBe(false);

    expect(dispatchBackTap).not.toHaveBeenCalled();
  });

  it('ignores mostly vertical edge gestures', () => {
    const dispatchBackTap = vi.fn(() => true);
    const recognizer = createRecognizer(dispatchBackTap);

    recognizer.handleTouchEvent({ phase: 'start', sceneX: 12, sceneY: 400, pointerId: 1 });
    expect(recognizer.handleTouchEvent({ phase: 'end', sceneX: 130, sceneY: 560, pointerId: 1 })).toBe(false);

    expect(dispatchBackTap).not.toHaveBeenCalled();
  });
});
