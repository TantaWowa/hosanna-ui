import { type FC, type ReactNode } from 'react';
import { cn } from '../../utils';

interface TreeViewToolbarProps {
  children: ReactNode;
  className?: string;
}

/** Groups tree view action buttons in a visually distinct bar above the search input */
const TreeViewToolbar: FC<TreeViewToolbarProps> = ({ children, className }) => (
  <div
    className={cn(
      'flex items-center gap-1.5 p-1.5 rounded-lg bg-gray-800/60 border border-gray-600 mb-3',
      className
    )}
  >
    {children}
  </div>
);

export default TreeViewToolbar;
