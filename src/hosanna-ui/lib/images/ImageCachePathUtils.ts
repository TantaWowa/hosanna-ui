import { DEFAULT_IMAGE_CACHE_BASE_DIR } from './ImageCacherTypes';
import type { ImageCachePathArgs } from './ImageCacherTypes';
import { getPath } from '@hs-src/hosanna-ui/lib/FragmentUtils';

export function normalizeImageCacheBaseDir(baseDir: string | undefined): string {
  return trimTrailingSlash(baseDir && baseDir.length > 0 ? baseDir : DEFAULT_IMAGE_CACHE_BASE_DIR);
}

export function getImageCacheScopeDir(scope: string, baseDir?: string): string {
  return normalizeImageCacheBaseDir(baseDir) + '/' + sanitizeImageCachePathPart(scope, 'default');
}

/** Builds tmp/cache path `{scopeDir}/{sanitizedId}-{urlHash}{extension}` (e.g. `forest-a1b2c3.jpg`). */
export function getImageCachePath(scope: string, id: string, url: string, baseDir?: string): string {
  const urlKey = getImageCacheSourceUrlKey(url);
  const suffix = urlKey.length > 0 ? '-' + urlKey : '';
  return getImageCacheScopeDir(scope, baseDir) + '/' + sanitizeImageCachePathPart(id, 'image') + suffix + getImageExtensionFromUrl(url);
}

export function getImageCachePathForItem<TItem = unknown>(args: ImageCachePathArgs<TItem>): string {
  const id = getImageCacheItemId(args.item, args.idPath);
  const url = getImageCacheItemUrl(args.item, args.urlPath);
  return getImageCachePath(args.scope, id, url, args.baseDir);
}

export function getImageCacheItemId<TItem = unknown>(item: TItem, idPath = 'id'): string {
  const value = getPath<unknown>(item, idPath, '');
  return value === undefined || value === null ? '' : String(value);
}

export function getImageCacheItemUrl<TItem = unknown>(item: TItem, urlPath: string): string {
  const value = getPath<unknown>(item, urlPath, '');
  return value === undefined || value === null ? '' : String(value);
}

export function sanitizeImageCachePathPart(value: string, fallback: string): string {
  const trimmed = (value || '').trim();
  let result = '';
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed.charAt(i);
    result += /^[a-zA-Z0-9._-]$/.test(char) ? char : '-';
  }
  result = collapseDashes(result);
  if (result.length === 0 || result === '.' || result === '..') {
    return fallback;
  }
  return result;
}

export function getImageExtensionFromUrl(url: string): string {
  const queryIndex = url.indexOf('?');
  const hashIndex = url.indexOf('#');
  let endIndex = url.length;
  if (queryIndex >= 0 && queryIndex < endIndex) endIndex = queryIndex;
  if (hashIndex >= 0 && hashIndex < endIndex) endIndex = hashIndex;
  const cleanUrl = url.substring(0, endIndex);
  const lastSlash = cleanUrl.lastIndexOf('/');
  const lastDot = cleanUrl.lastIndexOf('.');
  if (lastDot <= lastSlash || lastDot === cleanUrl.length - 1) {
    return '.img';
  }
  const extension = cleanUrl.substring(lastDot).toLowerCase();
  return extension.length <= 12 ? extension : '.img';
}

export function getImageCacheSourceUrlKey(url: string): string {
  if (!url) return '';
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash * 31 + url.charCodeAt(i)) % 1000000007;
  }
  return hash.toString(36);
}

function trimTrailingSlash(value: string): string {
  let result = value;
  while (result.length > 0 && result.charAt(result.length - 1) === '/') {
    result = result.substring(0, result.length - 1);
  }
  return result;
}

function collapseDashes(value: string): string {
  let result = value;
  while (result.indexOf('--') >= 0) {
    result = result.replace('--', '-');
  }
  while (result.charAt(0) === '-' || result.charAt(0) === '.') {
    result = result.substring(1);
  }
  while (result.charAt(result.length - 1) === '-' || result.charAt(result.length - 1) === '.') {
    result = result.substring(0, result.length - 1);
  }
  return result;
}
