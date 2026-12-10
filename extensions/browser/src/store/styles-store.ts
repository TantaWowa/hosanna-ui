import { create } from 'zustand';
import { WebSocketMessageEnum } from '../types';
import { sendMessageToServer, isWebSocketConnected } from '../utils/socketUtils';

export interface StyleKey {
  path: string;
  type: string;
}

interface StylesState {
  styleKeys: StyleKey[] | null;
  /** Resolved styles JSON (same shape as app config `styles`), for tree view */
  stylesTree: Record<string, unknown> | null;
  isLoading: boolean;
  setStyleKeys: (keys: StyleKey[], stylesTree?: Record<string, unknown> | null) => void;
  clearCache: () => void;
  setLoading: (loading: boolean) => void;
}

export const useStylesStore = create<StylesState>((set) => ({
  styleKeys: null,
  stylesTree: null,
  isLoading: false,
  setStyleKeys: (keys, stylesTree) =>
    set({
      styleKeys: keys,
      stylesTree: stylesTree !== undefined ? stylesTree : null,
      isLoading: false,
    }),
  clearCache: () => set({ styleKeys: null, stylesTree: null, isLoading: false }),
  setLoading: (loading) => set({ isLoading: loading }),
}));

/**
 * Fetches style keys from the app if not already cached.
 * Returns immediately if data is already in the store.
 */
export function fetchStylesIfNeeded(): void {
  const { styleKeys, isLoading } = useStylesStore.getState();
  if (styleKeys !== null || isLoading) return;
  if (!isWebSocketConnected()) return;

  useStylesStore.getState().setLoading(true);
  sendMessageToServer(WebSocketMessageEnum.GetStyles);
}
