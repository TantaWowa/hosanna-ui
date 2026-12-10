/**
 * Unique filenames for Playwright web screenshots (timestamp + optional debug context).
 */

/** ISO-like string safe for filenames (no : or . from ms). */
export function formatTimestampForFilename(d = new Date()): string {
  return d.toISOString().replace(/[:.]/g, '-').slice(0, -5);
}

/** Keep path components filesystem-safe and short. */
export function sanitizeFilePart(s: string, maxLen: number): string {
  const t = s
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const cut = t.slice(0, maxLen);
  return cut.length > 0 ? cut : 'x';
}

export interface WebScreenshotNameHints {
  /** From GetDebugContext navigation.activeTabNavCurrentScreenId */
  screenId?: string;
  /** From GetFocusedView id */
  viewId?: string;
  /** From GetFocusedView name (shortened) */
  viewName?: string;
}

const MAX_BASENAME = 180;

/**
 * Build a unique PNG basename: hosanna-web__{timestamp}__[screen]__[viewId]__[shortName].png
 */
export function buildUniqueWebScreenshotFilename(hints: WebScreenshotNameHints): string {
  const ts = formatTimestampForFilename();
  const segments: string[] = [];
  if (hints.screenId) {
    segments.push(sanitizeFilePart(hints.screenId, 40));
  }
  if (hints.viewId) {
    segments.push(sanitizeFilePart(hints.viewId, 40));
  }
  if (hints.viewName) {
    const short = hints.viewName.replace(/View$/g, '');
    segments.push(sanitizeFilePart(short, 48));
  }
  let base = ['hosanna-web', ts, ...segments].join('__');
  if (base.length > MAX_BASENAME) {
    base = base.slice(0, MAX_BASENAME);
  }
  return `${base}.png`;
}
