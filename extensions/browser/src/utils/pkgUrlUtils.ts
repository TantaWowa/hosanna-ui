/**
 * Utilities for resolving pkg:/ asset paths to URLs for preview.
 *
 * Roku uses pkg:/ as a virtual path prefix for package resources.
 * Filenames use `basename@res.ext`; at runtime the loader picks resolution-specific
 * files (e.g. `-fhd`, `-hd`, `-sd`). We mirror that by trying those suffixes in order.
 *
 * Example (matches repo files under assets/images/controls/settings-checkbox/):
 *   pkg:/assets/.../checked@res.png
 *   → http://localhost:PORT/assets/.../checked-fhd.png
 *   → http://localhost:PORT/assets/.../checked-hd.png
 *   → http://localhost:PORT/assets/.../checked-sd.png
 *
 * If preview still fails, the dev server on `baseOrigin` may not expose `/assets/...`
 * the same way Vite does (e.g. use the inspected app tab origin), or the asset may be missing.
 */

/** Resolution suffixes to try when converting @res paths (order: preferred first) */
const RES_SUFFIXES = ['-fhd', '-hd', '-sd'] as const;

const AT_RES = '@res';

const logPkgDebug =
  typeof import.meta !== 'undefined' &&
  Boolean(import.meta.env?.DEV) &&
  !(typeof process !== 'undefined' && process.env.VITEST);

/**
 * Converts a pkg:/ path to candidate HTTP URLs under `baseOrigin` (no trailing slash).
 * Returns [] when baseOrigin is missing (e.g. SG view without inspected web tab).
 */
export function pkgToAssetUrl(pkgPath: string, baseOrigin: string | null | undefined): string[] {
  if (!baseOrigin || typeof baseOrigin !== 'string') return [];
  if (!pkgPath?.startsWith('pkg:/')) return [];
  const pathPart = pkgPath.replace(/^pkg:\//, '');
  const normalizedBase = baseOrigin.replace(/\/$/, '');
  const urls: string[] = [];

  const atResIdx = pathPart.indexOf(AT_RES);
  if (atResIdx >= 0) {
    const before = pathPart.slice(0, atResIdx);
    const after = pathPart.slice(atResIdx + AT_RES.length);
    for (const suffix of RES_SUFFIXES) {
      urls.push(`${normalizedBase}/${before}${suffix}${after}`);
    }
    if (logPkgDebug) {
      console.debug('[pkgToAssetUrl]', {
        pkgPath,
        baseOrigin: normalizedBase,
        pathPart,
        atRes: { before, after, suffixesTried: [...RES_SUFFIXES] },
        urls,
      });
    }
  } else {
    urls.push(`${normalizedBase}/${pathPart}`);
    if (logPkgDebug) {
      console.debug('[pkgToAssetUrl]', { pkgPath, baseOrigin: normalizedBase, pathPart, urls });
    }
  }

  return urls;
}

/** Check if a string is a pkg:/ asset path (likely image/media). */
export function isPkgAssetPath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('pkg:/');
}
