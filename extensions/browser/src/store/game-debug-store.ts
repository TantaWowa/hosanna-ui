import { create } from 'zustand';
import { WebSocketMessageEnum } from '../types';
import { isWebSocketConnected, sendMessageToServer } from '../utils/socketUtils';

export interface GameDebugState {
  runtime: 'hosanna-game';
  route: 'menu' | 'game';
  currentGameId?: string;
  currentGameLabel?: string;
  unknownGameId?: string;
  screen: {
    width: number;
    height: number;
  };
  appConfig?: {
    path?: string;
    gamePath?: string;
  };
  assetBundles?: Array<{
    bundleId: string;
    manifestUrl: string;
    state: 'not-loaded' | 'loading' | 'ready' | 'failed';
    manifest?: unknown;
    error?: string;
  }>;
  availableGames: Array<{
    id: string;
    label: string;
    description: string;
    assetBundleId?: string;
    appConfig?: string;
  }>;
  capturedAt: number;
}

interface GameDebugStore {
  state: GameDebugState | null;
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;
  setStateResponse: (state: GameDebugState) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
}

export const useGameDebugStore = create<GameDebugStore>((set) => ({
  state: null,
  isLoading: false,
  error: null,
  lastUpdatedAt: null,
  setStateResponse: (state) => set({ state, isLoading: false, error: null, lastUpdatedAt: Date.now() }),
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error, isLoading: false }),
}));

export function fetchGameDebugState(): void {
  if (!isWebSocketConnected()) {
    useGameDebugStore.getState().setError('Debugger websocket is not connected.');
    return;
  }
  useGameDebugStore.getState().setLoading(true);
  useGameDebugStore.getState().setError(null);
  sendMessageToServer(WebSocketMessageEnum.GetGameDebugState);
}
