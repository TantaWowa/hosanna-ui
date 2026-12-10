import { type FC } from 'react';
import { cn } from '../../utils';

type LoaderProps = {
  className?: string;
};

const Loader: FC<LoaderProps> = ({ className }) => {
  return (
    <div className="flex flex-col items-center justify-center">
      <span
        className={cn(
          'w-8 h-8 border-3 border-cyan-400 text-gray-400 inline-block ml-2  border-t-transparent rounded-full animate-spin',
          className
        )}
        aria-label="Loading node details"
      ></span>
    </div>
  );
};

export default Loader;
