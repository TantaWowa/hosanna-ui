#!/usr/bin/env node
// Syncs manifest.json with package.json version.
// Chrome `version` must be 1–4 dot-separated integers (no prerelease suffixes).
// Full semver is stored in `version_name` when it differs.
// Called by the monorepo release runner before building and packaging.

import { readFileSync, writeFileSync } from 'fs';

/**
 * @param {string} pkgVersion
 * @returns {string}
 */
function chromeExtensionVersion(pkgVersion) {
  const base = pkgVersion.split('-')[0].split('+')[0].trim();
  const parts = base.split('.').filter((p) => p !== '');
  if (parts.length === 0 || parts.length > 4) {
    throw new Error(`Cannot derive Chrome extension version from: ${pkgVersion}`);
  }
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 65535) {
      throw new Error(`Invalid version segment in "${pkgVersion}": ${p}`);
    }
  }
  return parts.join('.');
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const manifestPath = 'manifest.json';
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const full = pkg.version;
manifest.version = chromeExtensionVersion(full);
if (full !== manifest.version) {
  manifest.version_name = full;
} else {
  delete manifest.version_name;
}

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

console.log(`manifest.json: version=${manifest.version}${manifest.version_name ? `, version_name=${manifest.version_name}` : ''}`);
