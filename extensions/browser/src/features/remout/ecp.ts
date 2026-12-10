import type { RemoteTarget } from '../../store/settings-store';
import { WebSocketMessageEnum } from '../../types';
import { sendMessageToServer } from '../../utils/socketUtils';
import { DEBUGGER_HOST, DEBUGGER_MANAGEMENT_PORT } from '../../utils/debuggerConfig';

export type RokuKey = 'Home' | 'Back' | 'Info' | 'Up' | 'Down' | 'Left' | 'Right' | 'Select' | 'Play' | 'Rev' | 'Fwd';

type HttpMethod = 'GET' | 'POST';

export type EcpFetchInput = {
  deviceIp: string;
  /** Exact ECP path, e.g. "keypress/Up" or "query/apps" */
  path: string;
  method?: HttpMethod; // default GET
  /** Optional query params appended as ?k=v (used for /launch, not keypress) */
  params?: Record<string, string | number | boolean | null | undefined>;
  /** Optional raw body (usually unused for ECP keypress) */
  body?: string;
  timeoutMs?: number; // default 5000
};

export function ecpFetch({
  deviceIp,
  path,
  method = 'GET',
  params,
  body,
  timeoutMs = 5000,
}: EcpFetchInput): Promise<{ ok: boolean; status?: number; body?: string }> {
  const payload = {
    type: 'http.fetch',
    deviceIp,
    // server builds: http://<ip>:8060/<path>?params
    query: path,
    params,
    method,
    body,
    timeoutMs,
  };

  return new Promise((resolve) => {
    try {
      sendMessageToServer(WebSocketMessageEnum.PostToDevice, payload);
      resolve({ ok: true, status: 202 }); // accepted; server will reply later via your Status channel
    } catch {
      resolve({ ok: false });
    }
  });
}

/** POST /keypress/<Key> */
export async function ecpKeypress(ip: string, key: RokuKey | string) {
  // Important: path segment + POST, no params
  return ecpFetch({
    deviceIp: ip,
    path: `keypress/${encodeURIComponent(key)}`,
    method: 'POST',
  });
}

/** Send text as Lit_ keypresses */
export async function ecpSendText(ip: string, text: string, perCharDelayMs = 20) {
  for (const ch of text) {
    const lit = `Lit_${encodeURIComponent(ch)}`;
    await ecpFetch({
      deviceIp: ip,
      path: `keypress/${lit}`,
      method: 'POST',
    });
    if (perCharDelayMs > 0) {
      await new Promise((r) => setTimeout(r, perCharDelayMs));
    }
  }
  return { ok: true, status: 202 };
}

export async function ecpClearText(ip: string) {
  return ecpFetch({
    deviceIp: ip,
    path: `keypress/Backspace`,
    method: 'POST',
  });
}

// =============================================================================
// Web app keypress (management server faux ECP)
// =============================================================================

function webEcFetch(path: string, key: string, appId: string, method: 'POST' = 'POST'): Promise<{ ok: boolean; status?: number }> {
  const url = `http://${DEBUGGER_HOST}:${DEBUGGER_MANAGEMENT_PORT}/${path}/${encodeURIComponent(key)}?appId=${encodeURIComponent(appId)}`;
  return fetch(url, { method, body: '' })
    .then((res) => ({ ok: res.ok, status: res.status }))
    .catch(() => ({ ok: false }));
}

/** POST /keypress/<Key>?appId=<id> – short press (down + delayed up) via management server */
export async function webEcKeypress(appId: string, key: RokuKey | string) {
  return webEcFetch('keypress', key, appId);
}

/** POST /keydown/<Key>?appId=<id> — hold start (pressed: true) */
export async function webEcKeydown(appId: string, key: RokuKey | string) {
  return webEcFetch('keydown', key, appId);
}

/** POST /keyup/<Key>?appId=<id> — hold end (pressed: false) */
export async function webEcKeyup(appId: string, key: RokuKey | string) {
  return webEcFetch('keyup', key, appId);
}

/** True when remote can use management-server keydown/keyup (web or debugger-connected Roku app). */
export function isDebuggerRemoteTarget(
  target: RemoteTarget | null
): target is { type: 'web'; appId: string } | { type: 'debugApp'; appId: string } {
  return target?.type === 'web' || target?.type === 'debugApp';
}

/** Send text as Lit_ keypresses to web app */
export async function webEcSendText(appId: string, text: string, perCharDelayMs = 20) {
  for (const ch of text) {
    const lit = `Lit_${encodeURIComponent(ch)}`;
    const res = await webEcFetch('keypress', lit, appId);
    if (!res.ok) return res;
    if (perCharDelayMs > 0) {
      await new Promise((r) => setTimeout(r, perCharDelayMs));
    }
  }
  return { ok: true, status: 200 };
}

/** Send Back key to clear text on web app */
export async function webEcClearText(appId: string) {
  return webEcFetch('keypress', 'Back', appId);
}
