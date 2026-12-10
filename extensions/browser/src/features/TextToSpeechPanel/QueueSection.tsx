import { useState } from 'react';
import { useTextToSpeechStore } from '../../store/text-to-speech-store';
import { QueueItem } from './QueueItem';
import { sendMessageToServer } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types/index';
import { ClearQueueModal } from './ClearQueueModal';

export const QueueSection = () => {
  const { queue, queueLength } = useTextToSpeechStore();
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  // The debugger protocol defines `queue` as items waiting to be spoken;
  // `currentItem` is rendered separately in the Currently Speaking card.
  const displayQueue = queue;
  const displayQueueLength = queueLength;

  const handleClearQueue = () => {
    setIsClearModalOpen(true);
  };

  const handleConfirmClear = () => {
    sendMessageToServer(WebSocketMessageEnum.ClearTextToSpeechQueue);
    setIsClearModalOpen(false);
  };

  return (
    <>
      <div className="bg-blue-50 dark:bg-blue-900/10 rounded-lg border border-blue-200 dark:border-blue-800 p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-blue-500 rounded-full flex-shrink-0" />
            <h2 className="font-bold text-blue-700 dark:text-blue-400 !mb-0">
              Queue ({displayQueueLength})
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {displayQueueLength > 0 && (
              <button
                onClick={handleClearQueue}
                className="px-3 py-1.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-800 rounded-md transition-colors duration-200 shadow-sm"
                title="Clear queue and stop current speech"
              >
                Clear Queue
              </button>
            )}
            <span className="text-sm text-gray-500 dark:text-gray-400">
              Items waiting to be spoken
            </span>
          </div>
        </div>
        
        {displayQueueLength === 0 ? (
          <div className="text-center py-8 text-gray-400 dark:text-gray-400">
            <p className="text-sm">Queue is empty</p>
            <p className="text-xs mt-1">No items waiting</p>
          </div>
        ) : (
          <div className="space-y-2">
            {displayQueue.map((item, index) => (
              <QueueItem 
                key={`queue-${index}-${item.text}`} 
                item={item} 
                index={index}
              />
            ))}
          </div>
        )}
      </div>
      
      <ClearQueueModal
        isOpen={isClearModalOpen}
        onClose={() => setIsClearModalOpen(false)}
        onConfirm={handleConfirmClear}
        queueLength={displayQueueLength}
      />
    </>
  );
};
