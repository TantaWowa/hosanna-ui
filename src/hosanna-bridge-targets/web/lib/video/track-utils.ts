/**
 * Shared utilities for HLS/DASH track selection.
 * Used by HlsManager and DashManager to resolve track IDs to indices.
 */

/**
 * Resolves a trackId to a track index: accepts numeric string (0-based index)
 * or matches by language (case-insensitive) via getLang(track).
 * @returns 0-based index, or -1 if not found.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseTrackIndex(
  trackId: string,
  tracks: any[],
  getLang: (t: any) => string
): number {
  const raw = String(trackId || '').trim();
  if (!raw) return -1;

  // Prefer numeric index
  const asNum = parseInt(raw, 10);
  if (!Number.isNaN(asNum) && String(asNum) === raw) return asNum;

  // Otherwise best-effort match on language
  const want = raw.toLowerCase();
  for (let i = 0; i < tracks.length; i++) {
    const got = String(getLang(tracks[i]) || '').toLowerCase();
    if (got && got === want) return i;
  }
  return -1;
}
