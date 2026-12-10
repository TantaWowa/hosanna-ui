import { useState, type FC } from 'react';
import type { TextToSpeechItem } from '../../types/store';
import { CompletedItem } from './CompletedItem';
import { ConfirmActionModal } from './ConfirmActionModal';

type CompletedSectionProps = {
  completedItems: Array<TextToSpeechItem & { completedAt: number }>;
  onClearHistory: () => void;
};

export const CompletedSection: FC<CompletedSectionProps> = ({ completedItems, onClearHistory }) => {
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  const handleClearHistory = () => {
    setIsClearModalOpen(true);
  };

  const handleConfirmClear = () => {
    onClearHistory();
    setIsClearModalOpen(false);
  };

  return (
    <>
      <div className="flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-purple-500 dark:bg-purple-400 rounded-full flex-shrink-0" />
            <h2 className="font-bold text-gray-700 dark:text-gray-300 !mb-0">
              Completed ({completedItems.length})
            </h2>
          </div>
          {completedItems.length > 0 && (
            <button
              className="px-3 py-1.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-800 rounded-md transition-colors duration-200 shadow-sm"
              onClick={handleClearHistory}
              title="Clear completed items history"
            >
              Clear History
            </button>
          )}
        </div>
      
        <div className="space-y-2 overflow-y-auto max-h-[calc(100svh-300px)] pr-2">
          {completedItems.length === 0 ? (
            <div className="text-center py-8 text-gray-400 dark:text-gray-500">
              <p className="text-sm">No completed items yet</p>
            </div>
          ) : (
            completedItems.map((item, index) => (
              <CompletedItem key={`completed-${index}-${item.text}`} item={item} index={index} />
            ))
          )}
        </div>
      </div>
      
      <ConfirmActionModal
        isOpen={isClearModalOpen}
        onClose={() => setIsClearModalOpen(false)}
        onConfirm={handleConfirmClear}
        title="Clear Completed History"
        message="Are you sure you want to clear the completed items history? This will remove all {count} {label} from the history. This action cannot be undone."
        confirmButtonText="Clear History"
        itemCount={completedItems.length}
        itemLabel="item"
      />
    </>
  );
};

