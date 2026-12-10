import { DEBUGGER_HOST, HOSANNA_VITE_DEV_PORT } from '../utils/debuggerConfig';
import { useInspectedTabUrl } from './useInspectedTabUrl';

function isUsableHttpOrigin(origin: string | null | undefined): origin is string {
  if (!origin) return false;
  if (origin.startsWith('chrome-extension://')) return false;
  if (origin.startsWith('chrome://')) return false;
  if (origin.startsWith('devtools://')) return false;
  return origin.startsWith('http://') || origin.startsWith('https://');
}

/**
 * Base URL for resolving `pkg:/` assets to HTTP (Vite dev server).
 *
 * - Prefers the inspected tab origin when it is a normal http(s) page (matches whatever port Vite uses).
 * - Otherwise uses {@link HOSANNA_VITE_DEV_PORT} (default 5170), **not** the debugger WebSocket or
 *   management “app assign” port — those do not serve `/assets/...` like Vite.
 */
export function usePkgAssetBaseOrigin(): string {
  const inspectedOrigin = useInspectedTabUrl();

  if (isUsableHttpOrigin(inspectedOrigin)) {
    return inspectedOrigin;
  }

  return `http://${DEBUGGER_HOST}:${HOSANNA_VITE_DEV_PORT}`;
}
