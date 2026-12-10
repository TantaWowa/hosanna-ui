import { useTextToSpeechStore } from '../../store/text-to-speech-store';

export const CurrentlySpeakingCard = () => {
  const { currentItem } = useTextToSpeechStore();

  return (
    <div className="bg-gradient-to-r from-green-50 to-green-100 dark:from-green-900/20 dark:to-green-800/20 rounded-lg border-2 border-green-400 dark:border-green-600 p-4">
      <div className="flex items-center gap-2 mb-2">
        <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse flex-shrink-0" />
        <h2 className="font-bold text-green-700 dark:text-green-400 !mb-0">Currently Speaking</h2>
      </div>
      {currentItem ? (
        <div className="space-y-2">
          <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">{currentItem.text}</p>
          <div className="flex flex-wrap gap-4 text-sm">
            <span className="text-gray-800 dark:text-gray-200 font-medium">
              Priority: <span className="font-bold text-green-800 dark:text-green-300">{currentItem.priority ?? 10}</span>
            </span>
            {currentItem.dontRepeat !== undefined && (
              <span className="text-gray-800 dark:text-gray-200 font-medium">
                Don't Repeat: <span className="font-bold text-gray-900 dark:text-gray-100">{currentItem.dontRepeat.toString()}</span>
              </span>
            )}
            {currentItem.flushPrevious !== undefined && (
              <span className="text-gray-800 dark:text-gray-200 font-medium">
                Flush Previous: <span className="font-bold text-gray-900 dark:text-gray-100">{currentItem.flushPrevious.toString()}</span>
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="text-gray-500 dark:text-gray-400 italic">No item currently speaking</p>
      )}
    </div>
  );
};

