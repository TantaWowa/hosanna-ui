import { create } from 'zustand';
import type { FocusedElementType } from '../types/store';

type FocusManagerState = {
  focusedView: FocusedElementType | null;
  setFocusedView: (view: FocusedElementType) => void;
  clearFocusedView: () => void;
};

export const useFocusManagerStore = create<FocusManagerState>((set) => ({
  focusedView: null,
  setFocusedView: (view) => set({ focusedView: view }),
  clearFocusedView: () => set({ focusedView: null }),
}));
