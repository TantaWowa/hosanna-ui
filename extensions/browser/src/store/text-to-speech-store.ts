import { create } from 'zustand';
import type { TextToSpeechItem } from '../types/store';

interface TextToSpeechState {
  isEnabled: boolean;
  queue: TextToSpeechItem[];
  currentItem?: TextToSpeechItem;
  queueLength: number;
  hasCurrentItem: boolean;
  isPaused: boolean;
  timestamp?: number;
  lastSpokenText: string;
}

interface TextToSpeechActions {
  setTextToSpeechData: (data: Partial<TextToSpeechState>) => void;
  clearTextToSpeechData: () => void;
}

const initialState: TextToSpeechState = {
  isEnabled: false,
  queue: [],
  currentItem: undefined,
  queueLength: 0,
  hasCurrentItem: false,
  isPaused: false,
  lastSpokenText: '',
};

export const useTextToSpeechStore = create<TextToSpeechState & TextToSpeechActions>((set) => ({
  ...initialState,
  setTextToSpeechData: (data) => set((state) => ({ ...state, ...data })),
  clearTextToSpeechData: () => set(initialState),
}));
