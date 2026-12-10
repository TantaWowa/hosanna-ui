import { type ButtonHTMLAttributes, type FC } from 'react';
import { cn } from '../../utils';
import Tooltip from './Tooltip';

interface UpdatePanelButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  onClick: () => void;
  className?: string;
  text?: string;
  isLoading?: boolean;
}

const UpdatePanelButton: FC<UpdatePanelButtonProps> = ({ onClick, className, text = 'Update Panel', isLoading = false, ...props }) => {
  return (
    <Tooltip content={text} className="w-fit" delay={400}>
      <button
        {...props}
        onClick={onClick}
        disabled={isLoading}
        className={cn(
          'flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition-all duration-150 bg-gray-800/80 text-cyan-200 border border-gray-600 hover:bg-gray-700 hover:border-cyan-400/50 hover:text-cyan-100 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-800/80 disabled:hover:border-gray-600',
          className
        )}
      >
        {isLoading ? (
          <span
            className="w-3 h-3 border border-gray-400 text-gray-400 border-t-transparent rounded-full animate-spin"
            aria-label="Loading"
          />
        ) : (
          <span className="text-lg">↻</span>
        )}
      </button>
    </Tooltip>
  );
};

export default UpdatePanelButton;
