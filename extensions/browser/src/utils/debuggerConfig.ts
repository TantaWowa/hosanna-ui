/**
 * Shared configuration constants for the debugger connection
 */
export const DEBUGGER_HOST = import.meta.env.VITE_WS_HOST || 'localhost';
export const DEBUGGER_MANAGEMENT_PORT = 59150;
export const DEBUGGER_EXTENSION_PORT = import.meta.env.VITE_WS_PORT || 59153;

/**
 * Hosanna web app Vite dev server (HTTP). Serves `pkg:/assets/...` as `/assets/...`.
 * This is not the WebSocket/debug proxy port (e.g. 59153) or per-app assign-port (e.g. 59155).
 * Override when your Vite `server.port` differs from the default in hosanna-ui `vite.config.ts`.
 */
export const HOSANNA_VITE_DEV_PORT = (() => {
  const raw = import.meta.env.VITE_HOSANNA_VITE_PORT;
  if (raw !== undefined && raw !== '' && !Number.isNaN(Number(raw))) {
    return Number(raw);
  }
  return 5170;
})();
