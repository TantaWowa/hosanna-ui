import { type FC } from 'react';
import type { TextToSpeechItem } from '../../types/store';
import { formatTime } from './utils';

type CompletedItemProps = {
  item: TextToSpeechItem & { completedAt: number };
  index: number;
};

export const CompletedItem: FC<CompletedItemProps> = ({ item, index }) => {
  return (
    <div
      key={`completed-${index}-${item.text}`}
      className="p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 opacity-75 hover:opacity-100 transition-opacity"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <p className="text-base text-gray-900 dark:text-gray-100 font-medium break-words flex-1">
          {item.text}
        </p>
        <span className="text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">
          {formatTime(item.completedAt)}
        </span>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <span className="text-gray-600 dark:text-gray-300">
          Priority: <span className="font-semibold text-purple-600 dark:text-purple-400">{item.priority ?? 10}</span>
        </span>
        {item.dontRepeat !== undefined && (
          <span className="text-gray-600 dark:text-gray-300">
            Don't Repeat: <span className="font-semibold text-gray-700 dark:text-gray-200">{item.dontRepeat.toString()}</span>
          </span>
        )}
        {item.flushPrevious !== undefined && (
          <span className="text-gray-600 dark:text-gray-300">
            Flush Previous: <span className="font-semibold text-gray-700 dark:text-gray-200">{item.flushPrevious.toString()}</span>
          </span>
        )}
      </div>
    </div>
  );
};

