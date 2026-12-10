#!/usr/bin/env node
/*
 * Generate first-frame poster JPGs for the shorts playlist test streams.
 *
 * Usage:
 *   node tools/generate-posters.js              # all folders a..t (local first, Cloudflare fallback)
 *   node tools/generate-posters.js a c f        # only specific folders
 *   FORCE=1 node tools/generate-posters.js      # re-generate even if poster.jpg already exists
 *   SOURCE=cloudflare node tools/generate-posters.js   # always fetch from Cloudflare, skip local
 *   SOURCE=local node tools/generate-posters.js        # local only, fail if folder missing
 *   UPLOAD=1 node tools/generate-posters.js     # upload generated JPGs to Cloudflare R2
 *
 * Outputs to: www/test-streams/playlist-posters/<folder>.jpg
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DEFAULT_FOLDERS = 'abcdefghijklmnopqrst'.split('');
const TS_ROOT = path.resolve(__dirname, '..', 'www', 'test-streams', 'ts');
const POSTER_ROOT = path.resolve(__dirname, '..', 'www', 'test-streams', 'playlist-posters');
const CLOUDFLARE_BASE = 'https://pub-72d8767efccf44e194ac5c5a5562cdb6.r2.dev';
const CLOUDFLARE_POSTER_FOLDER = process.env.CLOUDFLARE_POSTER_FOLDER || 'playlist-posters';
const CLOUDFLARE_R2_BUCKET = process.env.CLOUDFLARE_R2_BUCKET || 'hosanna';

const folders = process.argv.slice(2);
const targets = folders.length > 0 ? folders : DEFAULT_FOLDERS;
const force = process.env.FORCE === '1';
const sourceMode = (process.env.SOURCE || 'auto').toLowerCase();
const upload = process.env.UPLOAD === '1';

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function localManifestPath(folder) {
  return path.join(TS_ROOT, folder, 'index.m3u8');
}

function cloudflareManifestUrl(folder) {
  return `${CLOUDFLARE_BASE}/ts/${folder}/index.m3u8`;
}

function cloudflarePosterUrl(folder) {
  return `${CLOUDFLARE_BASE}/${CLOUDFLARE_POSTER_FOLDER}/${folder}.jpg`;
}

function pickSource(folder) {
  if (sourceMode === 'cloudflare') return { kind: 'cloudflare', input: cloudflareManifestUrl(folder) };
  if (sourceMode === 'local') {
    if (!fs.existsSync(localManifestPath(folder))) throw new Error(`local manifest missing: ts/${folder}/index.m3u8`);
    return { kind: 'local', input: localManifestPath(folder) };
  }
  if (fs.existsSync(localManifestPath(folder))) return { kind: 'local', input: localManifestPath(folder) };
  return { kind: 'cloudflare', input: cloudflareManifestUrl(folder) };
}

function generate(folder) {
  const output = path.join(POSTER_ROOT, `${folder}.jpg`);

  if (!force && fs.existsSync(output)) {
    console.log(`skip ${folder} (exists, use FORCE=1 to overwrite)`);
    if (upload) uploadPoster(folder, output);
    return;
  }

  fs.mkdirSync(POSTER_ROOT, { recursive: true });
  const { kind, input } = pickSource(folder);

  try {
    execFileSync(
      'ffmpeg',
      ['-y', '-hide_banner', '-loglevel', 'error', '-i', input, '-frames:v', '1', '-q:v', '2', output],
      { stdio: 'inherit' }
    );
    const size = fs.statSync(output).size;
    console.log(`ok   ${folder} (${kind}, ${size}b) -> ${cloudflarePosterUrl(folder)}`);
    if (upload) uploadPoster(folder, output);
  } catch (err) {
    console.error(`FAIL ${folder} (${kind}): ${err.message}`);
    process.exitCode = 1;
  }
}

function uploadPoster(folder, filePath) {
  try {
    execFileSync(
      'npx',
      [
        'wrangler',
        'r2',
        'object',
        'put',
        `${CLOUDFLARE_R2_BUCKET}/${CLOUDFLARE_POSTER_FOLDER}/${folder}.jpg`,
        '--file',
        filePath,
        '--content-type',
        'image/jpeg',
        '--remote',
      ],
      { stdio: 'inherit' }
    );
    console.log(`put  ${cloudflarePosterUrl(folder)}`);
  } catch (err) {
    console.error(`FAIL upload ${folder}: ${err.message}`);
    process.exitCode = 1;
  }
}

if (!hasFfmpeg()) {
  console.error('ffmpeg not found in PATH. Install it (brew install ffmpeg).');
  process.exit(2);
}

console.log(`Generating posters for ${targets.length} folder(s) -> ${POSTER_ROOT}`);
if (upload) console.log(`Uploading posters to R2 bucket ${CLOUDFLARE_R2_BUCKET}/${CLOUDFLARE_POSTER_FOLDER}/`);
for (const folder of targets) generate(folder);
