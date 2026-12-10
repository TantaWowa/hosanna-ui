import { useEffect } from 'react';
import { sendMessageToServer, isWebSocketConnected } from '../utils/socketUtils';
import { WebSocketMessageEnum } from '../types/index';
import { useTextToSpeechStore } from '../store/text-to-speech-store';
import { StatusBar } from '../features/TextToSpeechPanel/StatusBar';
import { CurrentlySpeakingCard } from '../features/TextToSpeechPanel/CurrentlySpeakingCard';
import { QueueSection } from '../features/TextToSpeechPanel/QueueSection';
import { CompletedSection } from '../features/TextToSpeechPanel/CompletedSection';
import { LastSpokenText } from '../features/TextToSpeechPanel/LastSpokenText';
import { useCompletedItems } from '../features/TextToSpeechPanel/hooks/useCompletedItems';

const TextToSpeechPage = () => {
  const { isEnabled } = useTextToSpeechStore();
  const { completedItems, clearHistory } = useCompletedItems();

  useEffect(() => {
    if (isWebSocketConnected()) {
      sendMessageToServer(WebSocketMessageEnum.GetTextToSpeech);
    }
  }, []);

  return (
    <div className="flex flex-col gap-4 p-4">
      <StatusBar completedCount={completedItems.length} />
      {isEnabled && (
        <div className="grid grid-cols-3 gap-4">
          {/* Left Column: Current & Queue */}
          <div className="col-span-2 flex flex-col gap-4">
            <CurrentlySpeakingCard />
            <QueueSection />
          </div>

          {/* Right Column: Completed Items History */}
          <CompletedSection completedItems={completedItems} onClearHistory={clearHistory} />
        </div>
      )}

      <LastSpokenText />
    </div>
  );
};

export default TextToSpeechPage;
