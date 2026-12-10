import { useState, useEffect, useRef, type FC } from 'react';
import { useTextToSpeechStore } from '../../store/text-to-speech-store';
import { sendMessageToServer } from '../../utils/socketUtils';
import { WebSocketMessageEnum } from '../../types/index';

type StatusBarProps = {
  completedCount: number;
};

export const StatusBar: FC<StatusBarProps> = ({ completedCount }) => {
  const { isEnabled, currentItem, queueLength, isPaused, setTextToSpeechData } = useTextToSpeechStore();
  // Local optimistic state for immediate UI feedback
  const [localIsPaused, setLocalIsPaused] = useState(false);
  const isOptimisticUpdateRef = useRef(false);
  const prevCurrentItemRef = useRef(currentItem);

  // Sync local state with store state when currentItem changes (new item starts)
  useEffect(() => {
    // Don't sync if we're in the middle of an optimistic update
    if (isOptimisticUpdateRef.current) {
      return;
    }
    
    // If currentItem changed (new item started), sync with store
    const prevItem = prevCurrentItemRef.current;
    const itemChanged = prevItem !== currentItem;
    const prevItemText = prevItem?.text;
    const currentItemText = currentItem?.text;
    
    if (currentItem && (itemChanged || prevItemText !== currentItemText)) {
      setLocalIsPaused(isPaused);
    }

    if (!currentItem) {
      setLocalIsPaused(false);
    }
    prevCurrentItemRef.current = currentItem;
  }, [currentItem, isPaused]);

  const handleToggleTextToSpeech = () => {
    sendMessageToServer(WebSocketMessageEnum.ToggleTextToSpeech);
  };

  const handlePause = () => {
    // Optimistic update - immediately update UI
    isOptimisticUpdateRef.current = true;
    setLocalIsPaused(true);
    setTextToSpeechData({ isPaused: true });
    sendMessageToServer(WebSocketMessageEnum.PauseTextToSpeech);
    // Reset optimistic flag after server response comes back
    setTimeout(() => {
      isOptimisticUpdateRef.current = false;
    }, 500);
  };

  const handleResume = () => {
    // Optimistic update - immediately update UI
    isOptimisticUpdateRef.current = true;
    setLocalIsPaused(false);
    setTextToSpeechData({ isPaused: false });
    sendMessageToServer(WebSocketMessageEnum.ResumeTextToSpeech);
    // Reset optimistic flag after server response comes back
    setTimeout(() => {
      isOptimisticUpdateRef.current = false;
    }, 500);
  };

  const displayIsPaused = currentItem ? localIsPaused : false;
  const showControls = currentItem && isEnabled;

  return (
    <div className="flex items-center gap-4 p-3 bg-gray-100 dark:bg-gray-800 rounded-lg">
      <label htmlFor="textToSpeech" className="cursor-pointer flex items-center gap-2">
        <input
          key={isEnabled.toString()}
          type="checkbox"
          name="textToSpeech"
          id="textToSpeech"
          className="w-5 h-5 cursor-pointer"
          checked={isEnabled}
          onChange={handleToggleTextToSpeech}
        />
        <span className="font-semibold">TTS Enabled</span>
      </label>
      {isEnabled && (
        <>
          <div className="h-4 w-px bg-gray-300 dark:bg-gray-600" />
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-300">Current:</span>
            {currentItem && displayIsPaused && (
              <span className="text-xs px-2 py-0.5 bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 rounded-full font-medium">
                ⏸ PAUSED
              </span>
            )}
            {currentItem && !displayIsPaused && (
              <span className="text-xs px-2 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded-full font-medium">
                ▶ Speaking
              </span>
            )}
            {!currentItem && (
              <span className="text-xs px-2 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-full font-medium">
                ○ Ready
              </span>
            )}
          </div>
          {showControls && (
            <div className="flex items-center gap-2">
              {displayIsPaused ? (
                <button
                  onClick={handleResume}
                  className="px-3 py-1.5 text-sm font-medium text-white bg-green-600 hover:bg-green-700 dark:bg-green-700 dark:hover:bg-green-800 rounded-md transition-all duration-200 shadow-sm active:scale-95"
                  title="Resume speech"
                >
                  ▶ Resume
                </button>
              ) : (
                <button
                  onClick={handlePause}
                  className="px-3 py-1.5 text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 dark:bg-purple-700 dark:hover:bg-purple-800 rounded-md transition-all duration-200 shadow-sm active:scale-95"
                  title="Pause speech"
                >
                  ⏸ Pause
                </button>
              )}
            </div>
          )}
          <span className="text-sm text-gray-600 dark:text-gray-300">
            Queue: {queueLength} {queueLength === 1 ? 'item' : 'items'}
          </span>
          <span className="text-sm text-gray-600 dark:text-gray-300">
            Completed: {completedCount}
          </span>
        </>
      )}
    </div>
  );
};

