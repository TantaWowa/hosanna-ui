import { useEffect, useState, useRef } from 'react';
import { useTextToSpeechStore } from '../../../store/text-to-speech-store';
import type { TextToSpeechItem } from '../../../types/store';

export const useCompletedItems = () => {
  const { currentItem } = useTextToSpeechStore();
  const [completedItems, setCompletedItems] = useState<Array<TextToSpeechItem & { completedAt: number }>>([]);
  const prevCurrentItemRef = useRef<TextToSpeechItem | undefined>(undefined);

  // Update completed items when current item changes (means previous item finished)
  useEffect(() => {
    const prevItem = prevCurrentItemRef.current;
    
    if (prevItem) {
      const prevText = prevItem.text;
      const currentText = currentItem?.text;
      
      if (prevText !== currentText) {
        setCompletedItems((prev) => {
          const alreadyExists = prev.some(item => item.text === prevText);
          if (!alreadyExists) {
            const newItem = { ...prevItem, completedAt: Date.now() };
            return [newItem, ...prev].slice(0, 30); 
          }
          return prev;
        });
      }
    }
    
    prevCurrentItemRef.current = currentItem;
  }, [currentItem]);

  const clearHistory = () => {
    setCompletedItems([]);
  };

  return { completedItems, clearHistory };
};


