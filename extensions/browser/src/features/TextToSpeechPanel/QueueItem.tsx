import { type FC } from 'react';
import type { TextToSpeechItem } from '../../types/store';

type QueueItemProps = {
  item: TextToSpeechItem;
  index: number;
};

export const QueueItem: FC<QueueItemProps> = ({ item, index }) => {
  return (
    <div className="flex items-start gap-3 p-3 bg-white dark:bg-gray-800 rounded-lg border border-blue-200 dark:border-blue-700 shadow-sm">
      {/* Queue Position Badge */}
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center font-bold text-sm">
        {index + 1}
      </div>
      
      {/* Item Content */}
      <div className="flex-1 min-w-0">
        <p className="font-medium break-words text-gray-900 dark:text-gray-100">
          {item.text}
        </p>
        <div className="flex flex-wrap gap-3 mt-2 text-sm">
          <span className="text-gray-500 dark:text-gray-400">
            Priority: <span className="font-semibold text-blue-600 dark:text-blue-400">{item.priority ?? 10}</span>
          </span>
          {item.dontRepeat !== undefined && (
            <span className="text-gray-500 dark:text-gray-400">
              Don't Repeat: <span className="font-semibold">{item.dontRepeat.toString()}</span>
            </span>
          )}
          {item.flushPrevious !== undefined && (
            <span className="text-gray-500 dark:text-gray-400">
              Flush Previous: <span className="font-semibold">{item.flushPrevious.toString()}</span>
            </span>
          )}
        </div>
      </div>
      
      {/* Visual Indicator */}
      <div className="flex-shrink-0">
        {index === 0 && (
          <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse" title="Next to speak" />
        )}
      </div>
    </div>
  );
};
