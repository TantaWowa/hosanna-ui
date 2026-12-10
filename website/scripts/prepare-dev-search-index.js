const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const basePath = normalizeBasePath(process.env.HOSANNA_DOCS_BASE_URL ?? '/');
const candidates = [
  path.join(rootDir, 'build', basePath, 'search-index.json'),
  path.join(rootDir, 'build', 'search-index.json'),
];
const destination = path.join(rootDir, 'static', 'search-index.json');
const source = candidates.find((file) => fs.existsSync(file));

if (!source) {
  console.warn('[dev-search] No built search-index.json found. Run `npm run build` once to enable local search.');
  process.exit(0);
}

fs.copyFileSync(source, destination);
console.log('[dev-search] Prepared local search index from', source);

function normalizeBasePath(value) {
  return value.trim().replace(/^\/+|\/+$/g, '');
}
