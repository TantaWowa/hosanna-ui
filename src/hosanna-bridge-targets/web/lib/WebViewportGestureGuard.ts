export const HOSANNA_NON_ZOOMABLE_VIEWPORT = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';

type ViewportGestureGuardGlobal = typeof globalThis & {
  __HS_VIEWPORT_GESTURE_GUARD_INSTALLED?: boolean;
};

const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_DISTANCE_PX = 24;

let lastTouchEndTime = 0;
let lastTouchEndX = Number.NaN;
let lastTouchEndY = Number.NaN;

export function initWebViewportGestureGuard(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  applyNonZoomableViewport();
  applyTouchCssGuards();

  const guardGlobal = globalThis as ViewportGestureGuardGlobal;
  if (guardGlobal.__HS_VIEWPORT_GESTURE_GUARD_INSTALLED) return;
  guardGlobal.__HS_VIEWPORT_GESTURE_GUARD_INSTALLED = true;

  for (const eventName of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(eventName, preventDefault, { capture: true, passive: false });
  }

  document.addEventListener('touchmove', preventMultiTouchDefault, { capture: true, passive: false });
  document.addEventListener('touchend', preventDoubleTapZoom, { capture: true, passive: false });
}

export function applyNonZoomableViewport(): void {
  let viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!viewport) {
    viewport = document.createElement('meta');
    viewport.name = 'viewport';
    document.head.appendChild(viewport);
  }
  viewport.setAttribute('content', HOSANNA_NON_ZOOMABLE_VIEWPORT);
}

function applyTouchCssGuards(): void {
  const styleId = 'hosanna-viewport-gesture-guard';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      html, body {
        touch-action: manipulation;
        overscroll-behavior: none;
        -webkit-text-size-adjust: 100%;
        -webkit-tap-highlight-color: transparent;
      }
    `;
    document.head.appendChild(style);
  }
}

function preventDefault(event: Event): void {
  event.preventDefault();
}

function preventMultiTouchDefault(event: TouchEvent): void {
  if (event.touches.length > 1) {
    event.preventDefault();
  }
}

function preventDoubleTapZoom(event: TouchEvent): void {
  const touch = event.changedTouches[0];
  if (!touch) return;

  const now = Date.now();
  const timeSinceLastTap = now - lastTouchEndTime;
  const distance = Math.max(
    Math.abs(touch.clientX - lastTouchEndX),
    Math.abs(touch.clientY - lastTouchEndY),
  );

  if (timeSinceLastTap > 0 && timeSinceLastTap < DOUBLE_TAP_MS && distance < DOUBLE_TAP_DISTANCE_PX) {
    event.preventDefault();
  }

  lastTouchEndTime = now;
  lastTouchEndX = touch.clientX;
  lastTouchEndY = touch.clientY;
}
