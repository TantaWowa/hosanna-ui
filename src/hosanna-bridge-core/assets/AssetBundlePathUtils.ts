import { DEFAULT_ASSET_BUNDLE_BASE_DIR } from './AssetBundleTypes';

export function normalizeAssetBundleBaseDir(baseDir: string | undefined): string {
  return trimTrailingSlash(baseDir && baseDir.length > 0 ? baseDir : DEFAULT_ASSET_BUNDLE_BASE_DIR);
}

export function getAssetBundleDir(bundleId: string, baseDir?: string): string {
  return normalizeAssetBundleBaseDir(baseDir) + '/' + sanitizeAssetBundlePathPart(bundleId, 'bundle');
}

export function getAssetBundlePath(bundleId: string, key: string, url: string, fileName?: string, baseDir?: string): string {
  const bundleDir = getAssetBundleDir(bundleId, baseDir);
  const safeFileName = fileName && fileName.length > 0
    ? sanitizeAssetBundleFileName(fileName)
    : makeGeneratedFileName(key, url);
  return bundleDir + '/' + safeFileName;
}

export function sanitizeAssetBundlePathPart(value: string, fallback: string): string {
  const trimmed = (value || '').trim();
  const result = collapseDashes(trimmed.replace(/[^a-zA-Z0-9._-]/g, '-'));
  if (result.length === 0 || result === '.' || result === '..') {
    return fallback;
  }
  return result;
}

export function sanitizeAssetBundleFileName(value: string): string {
  const normalized = value.replace(/\\/g, '/');
  const parts = normalized.split('/');
  const sanitizedParts: string[] = [];
  for (const part of parts) {
    const safePart = sanitizeAssetBundlePathPart(part, '');
    if (safePart.length > 0) {
      sanitizedParts.push(safePart);
    }
  }
  if (sanitizedParts.length === 0) {
    return 'asset';
  }
  return sanitizedParts.join('/');
}

export function makeGeneratedFileName(key: string, url: string): string {
  return sanitizeAssetBundlePathPart(key, 'asset') + '-' + stableAssetBundleHash(url) + getExtensionFromUrl(url);
}

export function stableAssetBundleHash(value: string): string {
  let hash = 7;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) % 2147483647;
  }
  return hash.toString(36);
}

export function getExtensionFromUrl(url: string): string {
  const queryIndex = url.indexOf('?');
  const hashIndex = url.indexOf('#');
  let endIndex = url.length;
  if (queryIndex >= 0 && queryIndex < endIndex) endIndex = queryIndex;
  if (hashIndex >= 0 && hashIndex < endIndex) endIndex = hashIndex;
  const cleanUrl = url.substring(0, endIndex);
  if (cleanUrl.toLowerCase().endsWith('.9.png')) {
    return cleanUrl.substring(cleanUrl.length - 6);
  }
  const lastSlash = cleanUrl.lastIndexOf('/');
  const lastDot = cleanUrl.lastIndexOf('.');
  if (lastDot <= lastSlash || lastDot === cleanUrl.length - 1) {
    return '';
  }
  const extension = cleanUrl.substring(lastDot);
  return extension.length <= 12 ? extension : '';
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
