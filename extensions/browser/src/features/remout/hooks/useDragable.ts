import { useRef, useEffect, type RefObject } from 'react';

type DraggableOpts = {
  initialLeft?: number; // px
  initialTop?: number; // px
  deadZonePx?: number; // drag threshold
  deps?: unknown[];
  centerOnInit?: boolean; // place element at screen center on first mount
  /** Position below this element on first mount when no savedPosition */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Use this position when available (e.g. from persisted store) */
  savedPosition?: { left: number; top: number } | null;
  /** Called when user finishes dragging */
  onPositionChange?: (left: number, top: number) => void;
};

const GAP_BELOW_ANCHOR = 4;

export function useDraggable<T extends HTMLElement = HTMLDivElement>(opts: DraggableOpts = {}) {
  const {
    initialLeft = 0,
    initialTop = 0,
    deadZonePx = 4,
    deps = [],
    centerOnInit = false,
    anchorRef,
    savedPosition,
    onPositionChange,
  } = opts;

  const ref = useRef<T | null>(null);
  const handleRef = useRef<HTMLElement | null>(null);
  const hasInitialized = useRef(false);

  useEffect(() => {
    const el = ref.current;
    const handle = (handleRef.current ?? ref.current) as HTMLElement | null;
    if (!el || !handle) {
      hasInitialized.current = false; // reset when panel unmounts so we re-init on next open
      return;
    }

    // seed initial position once per open; inline style beats Tailwind classes
    el.style.position = 'fixed';

    if (!hasInitialized.current) {
      hasInitialized.current = true;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const maxLeft = Math.max(0, window.innerWidth - w);
      const maxTop = Math.max(0, window.innerHeight - h);

      // Use saved position only if it's within viewport; otherwise use default (anchor)
      const inViewport =
        savedPosition &&
        w > 0 &&
        h > 0 &&
        savedPosition.left >= 0 &&
        savedPosition.left <= maxLeft &&
        savedPosition.top >= 0 &&
        savedPosition.top <= maxTop;
      if (inViewport) {
        const clampedLeft = Math.min(Math.max(0, savedPosition.left), maxLeft);
        const clampedTop = Math.min(Math.max(0, savedPosition.top), maxTop);
        el.style.left = `${clampedLeft}px`;
        el.style.top = `${clampedTop}px`;
      } else if (anchorRef?.current) {
        const rect = anchorRef.current.getBoundingClientRect();
        const left = Math.min(Math.max(0, rect.left), maxLeft);
        const top = Math.min(Math.max(0, rect.bottom + GAP_BELOW_ANCHOR), maxTop);
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
      } else if (centerOnInit) {
        const left = Math.min(Math.max(0, Math.round((window.innerWidth - w) / 2)), maxLeft);
        const top = Math.min(Math.max(0, Math.round((window.innerHeight - h) / 2)), maxTop);
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
      } else {
        if (!el.style.left) el.style.left = `${initialLeft}px`;
        if (!el.style.top) el.style.top = `${initialTop}px`;
      }
    }

    // prevent scroll hijacking on touch/trackpad
    handle.style.touchAction = 'none';

    let startX = 0,
      startY = 0,
      originLeft = 0,
      originTop = 0;
    let dragging = false;
    let exceededDeadZone = false;

    const isInteractive = (t: EventTarget | null) =>
      t instanceof Element && !!t.closest('button, input, textarea, select, a, [role="button"], [role="menuitem"]');

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return; // left button only
      if (isInteractive(e.target)) return; // don't start drags on controls

      const rect = el.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      originLeft = rect.left;
      originTop = rect.top;
      dragging = true;
      exceededDeadZone = false;

      document.body.style.userSelect = 'none';
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', onUp, { passive: true, once: true });
      e.preventDefault();
    };

    const onMove = (e: PointerEvent) => {
      if (!dragging) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!exceededDeadZone && Math.hypot(dx, dy) < deadZonePx) return;
      exceededDeadZone = true;

      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const maxLeft = Math.max(0, window.innerWidth - w);
      const maxTop = Math.max(0, window.innerHeight - h);

      const nextLeft = Math.min(Math.max(0, originLeft + dx), maxLeft);
      const nextTop = Math.min(Math.max(0, originTop + dy), maxTop);

      el.style.left = `${nextLeft}px`;
      el.style.top = `${nextTop}px`;
      e.preventDefault();
    };

    const onUp = () => {
      if (dragging && exceededDeadZone && onPositionChange) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const maxLeft = Math.max(0, window.innerWidth - w);
        const maxTop = Math.max(0, window.innerHeight - h);
        const rect = el.getBoundingClientRect();
        const clampedLeft = Math.min(Math.max(0, rect.left), maxLeft);
        const clampedTop = Math.min(Math.max(0, rect.top), maxTop);
        onPositionChange(Math.round(clampedLeft), Math.round(clampedTop));
      }
      dragging = false;
      exceededDeadZone = false;
      document.body.style.userSelect = '';
      document.removeEventListener('pointermove', onMove);
    };

    handle.addEventListener('pointerdown', onDown);
    return () => {
      handle.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { ref, handleRef };
}
