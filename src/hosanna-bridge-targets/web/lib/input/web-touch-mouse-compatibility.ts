const COMPATIBILITY_MOUSE_SUPPRESSION_MS = 750;
const COMPATIBILITY_MOUSE_SUPPRESSION_DISTANCE_PX = 32;

interface LastNativeTouchEnd {
  clientX: number;
  clientY: number;
  timestamp: number;
}

let lastNativeTouchEnd: LastNativeTouchEnd | undefined;

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function recordNativeTouchEndForCompatibilityMouseSuppression(
  clientX: number,
  clientY: number,
  timestamp = nowMs(),
): void {
  lastNativeTouchEnd = {
    clientX,
    clientY,
    timestamp,
  };
}

export function shouldSuppressCompatibilityMouseEvent(
  clientX: number,
  clientY: number,
  timestamp = nowMs(),
): boolean {
  if (!lastNativeTouchEnd) return false;

  const elapsed = timestamp - lastNativeTouchEnd.timestamp;
  if (elapsed < 0 || elapsed > COMPATIBILITY_MOUSE_SUPPRESSION_MS) {
    return false;
  }

  const deltaX = Math.abs(clientX - lastNativeTouchEnd.clientX);
  const deltaY = Math.abs(clientY - lastNativeTouchEnd.clientY);
  return Math.max(deltaX, deltaY) <= COMPATIBILITY_MOUSE_SUPPRESSION_DISTANCE_PX;
}

export function clearNativeTouchCompatibilityMouseSuppression(): void {
  lastNativeTouchEnd = undefined;
}
