/**
 * Process-local replay cache for {@link applyFragmentConstraintsWithLayoutCache} (see `FragmentConstraints.ts`).
 * Lives here so `AppConfig.resetCache()` and memory-pressure responders can trim or clear it
 * without importing the full constraint evaluator.
 */

export interface ICachedConstraintNodeLayout {
  viewId: string;
  translation?: [number, number];
  width?: number;
  height?: number;
}

export interface ICachedConstraintLayout {
  nodes: ICachedConstraintNodeLayout[];
}

export interface IConstraintLayoutCacheBounds {
  maxEntries?: number;
}

export const DEFAULT_CONSTRAINT_LAYOUT_CACHE_MAX_ENTRIES = 256;

const constraintLayoutCache: Record<string, ICachedConstraintLayout> = {};
let constraintLayoutCacheKeys: string[] = [];
let maxConstraintLayoutCacheEntries = DEFAULT_CONSTRAINT_LAYOUT_CACHE_MAX_ENTRIES;

function normalizeMaxEntries(value: number | undefined, fallback: number): number {
  if (value === undefined || typeof value !== 'number' || value !== value) {
    return fallback;
  }
  const floored = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

function touchConstraintLayoutKey(key: string): void {
  const existingIndex = constraintLayoutCacheKeys.indexOf(key);
  if (existingIndex !== -1) {
    constraintLayoutCacheKeys.splice(existingIndex, 1);
  }
  constraintLayoutCacheKeys.push(key);
}

/** Configures the maximum number of cached constraint layouts and trims any excess immediately. */
export function setFragmentConstraintLayoutCacheBounds(bounds: IConstraintLayoutCacheBounds): void {
  if (bounds.maxEntries !== undefined) {
    maxConstraintLayoutCacheEntries = normalizeMaxEntries(
      bounds.maxEntries,
      DEFAULT_CONSTRAINT_LAYOUT_CACHE_MAX_ENTRIES,
    );
  }
  if (constraintLayoutCacheKeys.length > maxConstraintLayoutCacheEntries) {
    trimFragmentConstraintLayoutCache(maxConstraintLayoutCacheEntries);
  }
}

export function getFragmentConstraintLayoutCacheBounds(): { maxEntries: number } {
  return { maxEntries: maxConstraintLayoutCacheEntries };
}

export function getFragmentConstraintLayoutCacheSize(): number {
  return constraintLayoutCacheKeys.length;
}

/** Trims oldest constraint layout cache entries down to `maxEntries` (default: half current size). */
export function trimFragmentConstraintLayoutCache(maxEntries?: number): number {
  const currentCount = constraintLayoutCacheKeys.length;
  if (currentCount === 0) {
    return 0;
  }
  const target =
    maxEntries === undefined
      ? Math.floor(currentCount / 2)
      : normalizeMaxEntries(maxEntries, 0);
  if (currentCount <= target) {
    return 0;
  }
  const evictCount = currentCount - target;
  for (let i = 0; i < evictCount; i++) {
    const evictedKey = constraintLayoutCacheKeys[i];
    delete constraintLayoutCache[evictedKey];
  }
  constraintLayoutCacheKeys.splice(0, evictCount);
  return evictCount;
}

/** Clears cross-instance fragment constraint layout cache (tests, `AppConfig.resetCache()`, hot reload, pressure). */
export function clearFragmentConstraintLayoutCache(): number {
  const evictedCount = constraintLayoutCacheKeys.length;
  for (const key in constraintLayoutCache) {
    delete constraintLayoutCache[key];
  }
  constraintLayoutCacheKeys = [];
  return evictedCount;
}

export function getCachedConstraintLayout(key: string): ICachedConstraintLayout | undefined {
  const layout = constraintLayoutCache[key];
  if (layout !== undefined) {
    touchConstraintLayoutKey(key);
  }
  return layout;
}

export function setCachedConstraintLayout(key: string, layout: ICachedConstraintLayout): void {
  if (maxConstraintLayoutCacheEntries <= 0) {
    return;
  }
  constraintLayoutCache[key] = layout;
  touchConstraintLayoutKey(key);
  if (constraintLayoutCacheKeys.length > maxConstraintLayoutCacheEntries) {
    trimFragmentConstraintLayoutCache(maxConstraintLayoutCacheEntries);
  }
}

export const fragmentConstraintLayoutCache = {
  get: getCachedConstraintLayout,
  set: setCachedConstraintLayout,
  size: getFragmentConstraintLayoutCacheSize,
  setBounds: setFragmentConstraintLayoutCacheBounds,
  getBounds: getFragmentConstraintLayoutCacheBounds,
  trim: trimFragmentConstraintLayoutCache,
  clear: clearFragmentConstraintLayoutCache,
};
