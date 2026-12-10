import { useTextToSpeechStore } from '../../store/text-to-speech-store';

export const LastSpokenText = () => {
  const { lastSpokenText } = useTextToSpeechStore();

  if (!lastSpokenText) return null;

  return (
    <div className="bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Last Spoken Text</p>
      <p className="text-sm text-gray-900 dark:text-gray-100">{lastSpokenText}</p>
    </div>
  );
};
