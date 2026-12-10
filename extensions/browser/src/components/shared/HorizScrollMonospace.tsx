import { useRef, useLayoutEffect, type FC, type ReactNode } from 'react';
import Tooltip from './Tooltip';
import { cn } from '../../utils';

type HorizScrollMonospaceProps = {
  text: string;
  className?: string;
  /** Extra lines in the tooltip (e.g. type badge) */
  tooltipExtra?: ReactNode;
  tooltipDelay?: number;
  tooltipMaxCh?: number;
  /** When true, skip Tooltip wrapper (e.g. completion rows); native title on the strip only */
  noTooltip?: boolean;
  /**
   * `strip` (default): each row scrolls horizontally (own scrollbar).
   * `inline`: nowrap only; put inside a parent with `overflow-x-auto` for one shared scrollbar.
   */
  layout?: 'strip' | 'inline';
};

const HorizScrollMonospaceInline: FC<HorizScrollMonospaceProps> = ({
  text,
  className,
  tooltipExtra,
  tooltipDelay = 250,
  tooltipMaxCh = 96,
  noTooltip = false,
}) => {
  const mono = (
    <span className={cn('inline-block min-h-[1.5rem] whitespace-nowrap font-mono text-sm leading-5', className)}>
      {text}
    </span>
  );
  if (noTooltip) {
    return (
      <span className="inline-block min-w-0" title={text}>
        {mono}
      </span>
    );
  }
  return (
    <Tooltip
      delay={tooltipDelay}
      maxCh={tooltipMaxCh}
      className="block w-max min-w-0 max-w-full"
      content={
        <span className="block text-left">
          <span className="break-all font-mono text-xs">{text}</span>
          {tooltipExtra}
        </span>
      }
    >
      {mono}
    </Tooltip>
  );
};

const HorizScrollMonospaceStrip: FC<HorizScrollMonospaceProps> = ({
  text,
  className,
  tooltipExtra,
  tooltipDelay = 250,
  tooltipMaxCh = 96,
  noTooltip = false,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  const scrollToEnd = () => {
    const el = ref.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
  };

  useLayoutEffect(() => {
    scrollToEnd();
  }, [text]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => scrollToEnd());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scrollStrip = (
    <div
      ref={ref}
      role="presentation"
      title={noTooltip ? text : undefined}
      className={cn(
        'flex min-h-[1.5rem] w-full min-w-0 max-w-full items-center overflow-x-auto overflow-y-hidden [scrollbar-width:thin]',
        className
      )}
      onMouseEnter={scrollToEnd}
    >
      <span className="inline-block min-h-[1.5rem] whitespace-nowrap font-mono text-sm leading-5">{text}</span>
    </div>
  );

  if (noTooltip) {
    return scrollStrip;
  }

  return (
    <Tooltip
      delay={tooltipDelay}
      maxCh={tooltipMaxCh}
      className="block w-full min-w-0 max-w-full"
      content={
        <span className="block text-left">
          <span className="break-all font-mono text-xs">{text}</span>
          {tooltipExtra}
        </span>
      }
    >
      {scrollStrip}
    </Tooltip>
  );
};

/**
 * Single-line monospace text with optional horizontal scroll per row (`strip`) or nowrap for a shared parent scroller (`inline`).
 * Full string in a hover tooltip.
 */
export const HorizScrollMonospace: FC<HorizScrollMonospaceProps> = ({ layout = 'strip', ...rest }) =>
  layout === 'inline' ? <HorizScrollMonospaceInline {...rest} /> : <HorizScrollMonospaceStrip {...rest} />;
