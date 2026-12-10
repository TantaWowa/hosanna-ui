import { create } from 'zustand';

export interface EventHistoryItem {
  id: string;
  type: string;
  data: unknown;
  timestamp: Date;
}

interface EventsState {
  eventHistory: EventHistoryItem[];
  addEventToHistory: (event: Omit<EventHistoryItem, 'id' | 'timestamp'>) => void;
  clearHistory: () => void;
}

export const useEventsStore = create<EventsState>((set) => ({
  eventHistory: [],
  addEventToHistory: (event) =>
    set((state) => ({
      eventHistory: [
        {
          ...event,
          id: Date.now().toString(),
          timestamp: new Date(),
        },
        ...state.eventHistory,
      ].slice(0, 30), // Keep only last 30 events
    })),
  clearHistory: () => set({ eventHistory: [] }),
}));
