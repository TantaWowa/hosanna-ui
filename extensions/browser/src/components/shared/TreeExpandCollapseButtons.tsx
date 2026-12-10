import type { FC } from 'react';
import { cn } from '../../utils';

/** Text-link appearance; use `<button type="button">` for focus and keyboard a11y */
const LINK =
  'text-sm text-sky-400 hover:text-sky-300 underline underline-offset-2 decoration-sky-500/80 hover:decoration-sky-300 bg-transparent p-0 border-0 cursor-pointer font-normal focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded-sm';

type TreeExpandCollapseButtonsProps = {
  onExpandAll: () => void;
  onCollapseAll: () => void;
  /** When false, controls are not rendered (e.g. no tree data). */
  visible?: boolean;
  /** Optional titles for tooltips */
  expandTitle?: string;
  collapseTitle?: string;
  /** Extra class on the flex row (e.g. spacing). */
  className?: string;
};

/** Expand / collapse all for HS, SG, and CV debugger tree panels — text links, not toolbar buttons. */
const TreeExpandCollapseButtons: FC<TreeExpandCollapseButtonsProps> = ({
  onExpandAll,
  onCollapseAll,
  visible = true,
  expandTitle = 'Expand all nodes',
  collapseTitle = 'Collapse all nodes',
  className,
}) => {
  if (!visible) return null;
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-x-3 gap-y-1', className)}>
      <button type="button" onClick={onExpandAll} className={LINK} title={expandTitle}>
        Expand all
      </button>
      <button type="button" onClick={onCollapseAll} className={LINK} title={collapseTitle}>
        Collapse all
      </button>
    </div>
  );
};

export default TreeExpandCollapseButtons;
