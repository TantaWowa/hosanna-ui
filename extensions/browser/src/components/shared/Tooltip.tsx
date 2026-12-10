import { useState, useRef, useEffect, type FC, type ReactNode } from 'react';
import { cn } from '../../utils';

type TooltipProps = {
  content: ReactNode;
  children: ReactNode;
  className?: string; // extra tailwind classes for tooltip box
  delay?: number; // ms before show
  gap?: number; // px distance from trigger
  maxCh?: number; // max width in ch units
};

const Tooltip: FC<TooltipProps> = ({ content, children, className, delay = 400, gap = 8, maxCh = 48 }) => {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [placement, setPlacement] = useState<'top' | 'bottom'>('top');

  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  const show = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setVisible(true), delay);
  };
  const hide = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setVisible(false);
  };

  useEffect(() => {
    if (!visible || !triggerRef.current || !tooltipRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const vw = window.innerWidth;

    // Try top placement first
    let top = triggerRect.top - tooltipRect.height - gap;
    let placementChoice: 'top' | 'bottom' = 'top';

    if (top < 0) {
      // Not enough space above, go bottom
      placementChoice = 'bottom';
      top = triggerRect.bottom + gap;
    }

    // Center horizontally, then clamp to viewport
    let left = triggerRect.left + triggerRect.width / 2 - tooltipRect.width / 2;
    left = Math.min(Math.max(8, left), vw - tooltipRect.width - 8);

    setCoords({ top, left });
    setPlacement(placementChoice);
  }, [visible, gap]);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <span
      ref={triggerRef}
      className={cn('relative block min-w-0', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}

      {visible && (
        <div
          ref={tooltipRef}
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            maxWidth: `min(90vw, ${maxCh}ch)`,
          }}
          className={[
            'z-[9999] px-2 py-1 text-sm text-white bg-gray-800 border border-gray-700 rounded-md shadow-2xl',
            'whitespace-normal break-words pointer-events-none',
          ].join(' ')}
        >
          {content}
          {/* Arrow */}
          <span
            aria-hidden
            className={[
              'absolute w-2 h-2 rotate-45 bg-gray-800 border-gray-700',
              placement === 'top'
                ? '-bottom-1 border-l border-b left-1/2 -translate-x-1/2'
                : '-top-1 border-t border-r left-1/2 -translate-x-1/2',
            ].join(' ')}
          />
        </div>
      )}
    </span>
  );
};

export default Tooltip;
