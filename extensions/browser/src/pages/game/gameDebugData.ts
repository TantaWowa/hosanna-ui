import { WebSocketMessageEnum } from '../../types';
import { useDiagnosticsStore } from '../../store/diagnostics-store';

export type GameLayerSummary = {
  id?: string;
  type?: string;
  order?: number;
  width?: number;
  height?: number;
  visible?: boolean;
  stats?: Record<string, unknown>;
};

export type GameSpriteSummary = {
  id?: string;
  layerId?: string;
  type?: string;
  poolSize?: number;
  activeSprites?: number;
  visibleSprites?: number;
  stats?: Record<string, unknown>;
};

export type GameDebugState = {
  runtime?: string;
  route?: string;
  currentGameId?: string | null;
  currentGameLabel?: string | null;
  screen?: { width?: number; height?: number };
  assetBundles?: unknown[];
  performance?: Record<string, unknown>;
  hosanna2d?: {
    layers?: GameLayerSummary[];
    sprites?: GameSpriteSummary[];
    world?: Record<string, unknown>;
    [key: string]: unknown;
  };
  controllerPairing?: unknown;
  focusedNode?: Record<string, unknown>;
  availableGames?: Array<{ id?: string; label?: string }>;
  capturedAt?: number | string;
  [key: string]: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function asGameDebugState(value: unknown): GameDebugState | null {
  if (!isRecord(value)) return null;
  if (isRecord(value.data)) return value.data as GameDebugState;
  return value as GameDebugState;
}

export function useLatestGameDebugState(): GameDebugState | null {
  const entry = useDiagnosticsStore((state) => state.responses[WebSocketMessageEnum.GetGameDebugState]);
  return asGameDebugState(entry?.data);
}

export function formatDimension(width: unknown, height: unknown): string {
  if (typeof width !== 'number' || typeof height !== 'number') return '-';
  return `${width} x ${height}`;
}

export function formatScalar(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
