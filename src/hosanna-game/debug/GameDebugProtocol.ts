export interface GameDebugDefinition {
  id: string;
  label: string;
  description: string;
  assetBundleId?: string;
  appConfig?: string;
}

export interface GameDebugState {
  runtime: 'hosanna-game';
  route: 'menu' | 'game' | 'settings';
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
  assetBundles: Array<{
    bundleId: string;
    manifestUrl: string;
    state: 'not-loaded' | 'loading' | 'ready' | 'failed';
    manifest?: unknown;
    error?: string;
  }>;
  performance?: {
    fps: number;
    frameCount: number;
    lastFrameMs: number;
    lastUpdateMs: number;
    lastRenderMs: number;
    lastPresentMs: number;
  };
  hosanna2d?: unknown;
  controllerPairing?: unknown;
  focusedNode?: {
    id?: string;
    text?: string;
    bounds?: { x: number; y: number; width: number; height: number };
  };
  availableGames: GameDebugDefinition[];
  capturedAt: number;
}

export type GameDebugStateProvider = () => GameDebugState;

export interface GameDebugWireCommand {
  id?: string;
  command: string;
  message?: string | object;
}

export interface GameDebugWireResponse {
  id?: string;
  command: string;
  message: string;
  minExtensionVersion?: string;
}

export const HOSANNA_GAME_DEBUG_APP_ID = 'hosanna-game';
export const HOSANNA_GAME_DEBUG_APP_NAME = 'Hosanna Game';
