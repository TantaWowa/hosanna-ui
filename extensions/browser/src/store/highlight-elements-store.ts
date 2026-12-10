import { create } from 'zustand';

interface HighlightElementsState {
  coordinates: { x: number; y: number } | null;
  selectedElement: { x: number; y: number } | null;
  setCoordinates: (coordinates: { x: number; y: number } | null) => void;
  clearCoordinates: () => void;
  setSelectedElement: (selectedElement: { x: number; y: number } | null) => void;
  clearSelectedElement: () => void;
}

export const useHighlightElementsStore = create<HighlightElementsState>((set) => ({
  coordinates: null,
  selectedElement: null,
  setCoordinates: (coordinates) => set({ coordinates }),
  clearCoordinates: () => set({ coordinates: null }),
  setSelectedElement: (selectedElement) => set({ selectedElement }),
  clearSelectedElement: () => set({ selectedElement: null }),
}));
