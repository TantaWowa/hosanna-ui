/** Check if a URL (including wrapped/encoded/base64 forms) points to a DASH manifest */
export function isDashUrl(input?: string): boolean {
  if (!input) return false;

  return detectMediaUrl(input, /\.mpd(\?|#|$)/i);
}

/** Check if a URL (including wrapped/encoded/base64 forms) points to an HLS manifest */
export function isHlsUrl(input?: string): boolean {
  if (!input) return false;

  return detectMediaUrl(input, /\.m3u8(\?|#|$)/i);
}

/* ---------------------------------------------------------------------- */
/* Internal shared detection logic                                        */
/* ---------------------------------------------------------------------- */

function detectMediaUrl(input: string, pattern: RegExp): boolean {
  // direct match
  if (pattern.test(input)) return true;

  let u: URL | null = null;
  try { u = new URL(input); } catch { /* may be relative or garbage */ }

  const candidates: string[] = [];

  // original
  candidates.push(input);

  // percent-decoded full string
  const pct = safeDecodeURIComponent(input);
  if (pct && pct !== input) candidates.push(pct);

  // query params
  if (u) {
    for (const [, v] of u.searchParams) {
      pushCandidateVariants(candidates, v);
    }
  }

  // path segments
  const pathish = u ? u.pathname : input;
  for (const seg of pathish.split('/').filter(Boolean)) {
    pushCandidateVariants(candidates, seg);
  }

  // special-case Akamai /cue/ base64
  const cueDecoded = extractAfterCueBase64(pathish);
  if (cueDecoded) {
    candidates.push(cueDecoded);
    const cuePct = safeDecodeURIComponent(cueDecoded);
    if (cuePct && cuePct !== cueDecoded) candidates.push(cuePct);
  }

  const seen = new Set<string>();
  for (const c of candidates) {
    if (!c || seen.has(c)) continue;
    seen.add(c);

    if (pattern.test(c)) return true;

    // extract embedded URLs from strings
    const extracted = extractHttpPattern(c, pattern);
    if (extracted) return true;
  }

  return false;
}

/* ---------------------------------------------------------------------- */
/* Helpers                                                                */
/* ---------------------------------------------------------------------- */

function safeDecodeURIComponent(s: string): string | null {
  try { return decodeURIComponent(s); } catch { return null; }
}

function pushCandidateVariants(out: string[], val: string) {
  if (!val) return;
  out.push(val);

  const dec = safeDecodeURIComponent(val);
  if (dec && dec !== val) out.push(dec);

  const maybeB64 = decodeBase64Url(val);
  if (maybeB64) {
    out.push(maybeB64);
    const maybeB64Pct = safeDecodeURIComponent(maybeB64);
    if (maybeB64Pct && maybeB64Pct !== maybeB64) out.push(maybeB64Pct);
  }
}

function looksLikeBase64Url(s: string): boolean {
  return /^[A-Za-z0-9+/_=-]{16,}$/.test(s);
}

function decodeBase64Url(s: string): string | null {
  if (!looksLikeBase64Url(s)) return null;
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = t.length % 4; if (pad) t += '='.repeat(4 - pad);
  try {
    // browser path
    // '@ts-expect-error
    if (typeof atob === 'function') return atob(t);
  } catch { console.warn('Cannot return byte array from', t) }
  try {
    return Buffer.from(t, 'base64').toString('utf-8');
  } catch { console.warn('Cannot decode base64', t) }
  return null;
}

function extractAfterCueBase64(pathnameOrWhole: string): string | null {
  const parts = pathnameOrWhole.split('/').filter(Boolean);
  const idx = parts.findIndex(p => p.toLowerCase() === 'cue');
  if (idx >= 0 && parts[idx + 1]) {
    const dec = decodeBase64Url(parts[idx + 1]);
    if (dec && /^https?:\/\//i.test(dec)) return dec;
  }
  return null;
}

function extractHttpPattern(s: string, pattern: RegExp): string | null {
  const m = s.match(new RegExp(`https?:\\/\\/[^\\s"'<>]+?${pattern.source}`, pattern.flags));
  return m ? m[0] : null;
}