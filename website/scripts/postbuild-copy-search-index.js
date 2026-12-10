// Ensure search index is available under the baseUrl path as well
// Docusaurus generates search-index.json at build root. When hosted under
// a non-root baseUrl, some static servers may not
// serve it correctly unless it also exists under that subfolder.
// This script duplicates the file after build.

const fs = require('fs');
const path = require('path');

const buildDir = path.resolve(__dirname, '..', 'build');
const srcFile = path.join(buildDir, 'search-index.json');
const basePath = normalizeBasePath(process.env.HOSANNA_DOCS_BASE_URL ?? '/');
const destDir = path.join(buildDir, basePath);
const destFile = path.join(destDir, 'search-index.json');

try {
  if (!fs.existsSync(srcFile)) {
    console.warn('[postbuild] search-index.json not found; skipping copy');
    process.exit(0);
  }

  if (srcFile === destFile) {
    console.log('[postbuild] Search index already uses the configured base path');
    process.exit(0);
  }

  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcFile, destFile);
  console.log('[postbuild] Copied search-index.json to', destFile);
} catch (err) {
  console.error('[postbuild] Failed copying search-index.json:', err);
  process.exit(1);
}

function normalizeBasePath(value) {
  return value.trim().replace(/^\/+|\/+$/g, '');
}
