import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOSANNA_NON_ZOOMABLE_VIEWPORT, applyNonZoomableViewport, initWebViewportGestureGuard } from './WebViewportGestureGuard';

describe('WebViewportGestureGuard', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = '<head><meta name="viewport" content="width=device-width"></head><body></body>';
    delete (globalThis as typeof globalThis & { __HS_VIEWPORT_GESTURE_GUARD_INSTALLED?: boolean }).__HS_VIEWPORT_GESTURE_GUARD_INSTALLED;
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
  });

  afterEach(() => {
    document.documentElement.innerHTML = '<head></head><body></body>';
    vi.useRealTimers();
  });

  it('sets a non-zoomable viewport', () => {
    applyNonZoomableViewport();

    expect(document.querySelector('meta[name="viewport"]')?.getAttribute('content')).toBe(HOSANNA_NON_ZOOMABLE_VIEWPORT);
  });

  it('prevents iOS gesture zoom events', () => {
    initWebViewportGestureGuard();
    const event = new Event('gesturestart', { bubbles: true, cancelable: true });

    document.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('prevents multi-touch pinch moves without blocking one-finger moves', () => {
    initWebViewportGestureGuard();
    const oneFingerMove = makeTouchEvent('touchmove', [{ clientX: 10, clientY: 10 }]);
    const twoFingerMove = makeTouchEvent('touchmove', [{ clientX: 10, clientY: 10 }, { clientX: 20, clientY: 20 }]);

    document.dispatchEvent(oneFingerMove);
    document.dispatchEvent(twoFingerMove);

    expect(oneFingerMove.defaultPrevented).toBe(false);
    expect(twoFingerMove.defaultPrevented).toBe(true);
  });

  it('prevents the second nearby tap that would trigger iOS double-tap zoom', () => {
    initWebViewportGestureGuard();
    const firstTap = makeTouchEvent('touchend', [{ clientX: 10, clientY: 10 }]);
    const secondTap = makeTouchEvent('touchend', [{ clientX: 12, clientY: 12 }]);

    document.dispatchEvent(firstTap);
    vi.setSystemTime(1_200);
    document.dispatchEvent(secondTap);

    expect(firstTap.defaultPrevented).toBe(false);
    expect(secondTap.defaultPrevented).toBe(true);
  });
});

function makeTouchEvent(type: string, touches: Array<{ clientX: number; clientY: number }>): TouchEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
  Object.defineProperty(event, 'touches', { value: touches });
  Object.defineProperty(event, 'changedTouches', { value: touches });
  return event;
}
