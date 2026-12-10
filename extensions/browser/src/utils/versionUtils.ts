import packageJson from '../../package.json';

/**
 * Normalizes a version string by stripping tags (e.g., "1.1.0-next" -> "1.1.0")
 * @param version - Version string that may contain tags
 * @returns Normalized version string without tags
 */
export function normalizeVersion(version: string): string {
  // Remove common tag patterns: -next, -rc, -rc.1, -beta, -alpha, etc.
  // This regex matches a hyphen followed by alphanumeric characters and dots
  return version.replace(/-[a-zA-Z0-9.]+$/, '');
}

/**
 * Gets the normalized package version (cached on first call)
 */
let cachedNormalizedVersion: string | null = null;

export function getNormalizedPackageVersion(): string {
  if (cachedNormalizedVersion === null) {
    const rawVersion = packageJson.version;
    cachedNormalizedVersion = normalizeVersion(rawVersion);
    console.debug('[Hosanna Extension] Version: Cached normalized version', {
      rawVersion,
      normalizedVersion: cachedNormalizedVersion,
    });
  }
  return cachedNormalizedVersion;
}

/**
 * Compares two semantic versions
 * @param version1 - First version to compare
 * @param version2 - Second version to compare
 * @returns -1 if version1 < version2, 0 if equal, 1 if version1 > version2
 */
export function compareVersions(version1: string, version2: string): number {
  const v1Parts = version1.split('.').map(Number);
  const v2Parts = version2.split('.').map(Number);

  // Ensure both arrays have the same length by padding with zeros
  const maxLength = Math.max(v1Parts.length, v2Parts.length);
  while (v1Parts.length < maxLength) v1Parts.push(0);
  while (v2Parts.length < maxLength) v2Parts.push(0);

  for (let i = 0; i < maxLength; i++) {
    if (v1Parts[i] < v2Parts[i]) return -1;
    if (v1Parts[i] > v2Parts[i]) return 1;
  }

  return 0;
}

/**
 * Checks if the current extension version meets the minimum required version
 * @param minRequiredVersion - Minimum version required by the client
 * @returns true if current version >= minRequiredVersion, false otherwise
 */
export function isVersionCompatible(minRequiredVersion: string): boolean {
  const currentVersion = getNormalizedPackageVersion();
  const normalizedMinVersion = normalizeVersion(minRequiredVersion);
  const comparison = compareVersions(currentVersion, normalizedMinVersion);
  return comparison >= 0;
}
