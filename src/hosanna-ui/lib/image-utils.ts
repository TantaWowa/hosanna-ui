/**
 * Resolves Web package and virtual filesystem URIs without introducing a root-absolute path.
 * @param uri - The URI to normalize.
 * @returns The normalized URI as a string.
 */
export function normalizePkgUri(uri?: string): string {
  const path = uri || "";
  const webFileSystemResolver = typeof globalThis !== 'undefined'
    ? (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri
    : undefined;
  if (webFileSystemResolver && (/^(pkg|tmp|cachefs|common):\//.test(path) || path.startsWith('/tmp/'))) {
    return webFileSystemResolver(path);
  }
  return path.replace('pkg:/', '/');
}

/**
 * Checks if the given URI points to a nine-patch PNG image.
 * @param uri - The URI to check.
 * @returns True if the URI ends with '.9.png', otherwise false.
 */
export function isNinePatch(uri: string): boolean {
  return uri?.endsWith('.9.png');
}

/**
 * Resolves an image URI by normalizing it and replacing '@res' with '-fhd'.
 * @param uri - The image URI to resolve.
 * @returns The resolved image URI as a string.
 */
export function resolveImageUri(uri: string): string {
  if (!uri) return '';
  const normalizedUri = normalizePkgUri(uri);
  return normalizedUri.replace('@res', '-fhd');
}

/**
 * Determines if a URI is local to the current origin or localhost.
 * @param uri - The URI to check.
 * @returns True if the URI is local or relative, otherwise false.
 */
export function isLocalUri(uri: string): boolean {
  try {
    const url = new URL(uri, window.location.href); // Create a URL object with a base URL
    if (url.origin === 'http://localhost' || url.origin === 'https://localhost') return true;
    return url.origin === window.location.origin; // Compare the origin with the current document's origin
  } catch {
    // If the URL constructor throws an error, it means the URI is likely a relative path
    return true;
  }
}
