/** Default CDP order: Edge launch in hosanna-ui `.vscode/launch.json` uses 9223; Chrome often uses 9222. */
export const DEFAULT_CDP_ENDPOINTS = ['http://127.0.0.1:9223', 'http://127.0.0.1:9222'] as const;

/**
 * CDP endpoints to try when the tool does not pass `cdpUrl`:
 * `HOSANNA_PLAYWRIGHT_CDP` first (if set), then defaults — so a global env of :9222
 * does not block falling through to Edge on :9223.
 * When `explicitToolUrl` is set, only that URL is used (no fallback).
 */
export function buildCdpEndpointCandidates(explicitToolUrl?: string): string[] {
  if (explicitToolUrl?.trim()) {
    return [explicitToolUrl.trim()];
  }
  const candidates: string[] = [];
  const add = (s?: string) => {
    const t = s?.trim();
    if (t && !candidates.includes(t)) {
      candidates.push(t);
    }
  };
  add(process.env.HOSANNA_PLAYWRIGHT_CDP?.trim());
  for (const e of DEFAULT_CDP_ENDPOINTS) {
    add(e);
  }
  return candidates;
}
