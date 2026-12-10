/**
 * Hosanna runtime may attach multiple logical property names in one string, e.g.
 * `{ Hosanna: 'styleKey,fontStyleKey' }`. Property sheet rows use single keys, so we split.
 */
export function splitErrorFieldRef(ref: string | undefined): string[] {
  if (ref == null || typeof ref !== 'string') return [];
  return ref
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
