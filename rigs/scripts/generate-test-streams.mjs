#!/usr/bin/env node
// Generates visually-distinct, identically-encoded HLS test streams in both
// MPEG-TS and fMP4, plus 4 stitched experimental playlists (clean + with
// EXT-X-DISCONTINUITY, in each format). Output goes to www/test-streams/
// which is gitignored.
//
// Purpose: isolate Roku fast-stream-switch behavior from source encoding
// incompatibility. See plans/i-think-part-of-memoized-rain.md.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const OUT_DIR = resolve(REPO_ROOT, 'www/test-streams');
const CLIP_DURATION = 15;
// Segment length in seconds. Override with SEGMENT_DURATION env (e.g. SEGMENT_DURATION=4) to
// produce fewer/larger segments — far fewer startup HTTP round trips => faster first frame.
const SEGMENT_DURATION = Number(process.env.SEGMENT_DURATION || 1);
// Which container formats to emit. Override with FORMATS env (e.g. FORMATS=ts) to skip fmp4.
const FORMATS = (process.env.FORMATS || 'ts,fmp4').split(',').map((f) => f.trim()).filter((f) => f.length > 0);
const DEFAULT_STREAM_COUNT = 5;

const SOURCE_TEMPLATES = [
  () => `color=c=red:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=green:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=blue:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `smptehdbars=size=1280x720:rate=30:duration=${CLIP_DURATION}`,
  () => `testsrc2=size=1280x720:rate=30:duration=${CLIP_DURATION}`,
  () => `color=c=yellow:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=magenta:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=cyan:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=orange:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=purple:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=white:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=gray:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0x2a9d8f:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0xe9c46a:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0xf4a261:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0x8ab17d:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0x577590:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0xf94144:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0x264653:s=1280x720:r=30:duration=${CLIP_DURATION}`,
  () => `color=c=0xe76f51:s=1280x720:r=30:duration=${CLIP_DURATION}`,
];

let STREAMS = [];

function usage() {
  return [
    'Usage: node scripts/generate-test-streams.mjs [stream-count]',
    '       node scripts/generate-test-streams.mjs --streams 20',
    '       node scripts/generate-test-streams.mjs --streams=20',
    '',
    `stream-count must be an integer from 1 to ${SOURCE_TEMPLATES.length}.`,
    `Default: ${DEFAULT_STREAM_COUNT}. Each stream is ${CLIP_DURATION} seconds.`,
  ].join('\n');
}

function parseStreamCount(argv) {
  let rawCount = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      console.log(usage());
      process.exit(0);
    }
    if (arg === '--streams' || arg === '--stream-count') {
      rawCount = argv[++i];
      continue;
    }
    if (arg.startsWith('--streams=')) {
      rawCount = arg.substring('--streams='.length);
      continue;
    }
    if (arg.startsWith('--stream-count=')) {
      rawCount = arg.substring('--stream-count='.length);
      continue;
    }
    if (rawCount === null) {
      rawCount = arg;
      continue;
    }
    console.error(`Unexpected argument: ${arg}\n\n${usage()}`);
    process.exit(1);
  }

  if (rawCount === null) return DEFAULT_STREAM_COUNT;

  const count = Number(rawCount);
  if (!Number.isInteger(count) || count < 1 || count > SOURCE_TEMPLATES.length) {
    console.error(`Invalid stream count: ${rawCount}\n\n${usage()}`);
    process.exit(1);
  }
  return count;
}

function streamIdForIndex(index) {
  return String.fromCharCode('a'.charCodeAt(0) + index);
}

function buildStreams(count) {
  return Array.from({ length: count }, (_, index) => {
    const id = streamIdForIndex(index);
    const label = `STREAM ${id.toUpperCase()}`;
    return {
      id,
      label,
      source: SOURCE_TEMPLATES[index](),
      tone: 220 + index * 110,
    };
  });
}

const FONT_CANDIDATES = [
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  '/Library/Fonts/Arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
];

function findFont() {
  for (const candidate of FONT_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function which(bin) {
  try {
    execFileSync('which', [bin], { stdio: ['ignore', 'pipe', 'ignore'] });
    return true;
  } catch {
    return false;
  }
}

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

function buildVideoFilter(stream, fontPath) {
  if (!fontPath) return stream.source;
  const label = `drawtext=fontfile='${fontPath}':text='${stream.label}':fontsize=180:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2:box=1:boxcolor=black@0.6:boxborderw=24`;
  const counter = `drawtext=fontfile='${fontPath}':text='frame %{n}':fontsize=72:fontcolor=white:x=24:y=24:box=1:boxcolor=black@0.6:boxborderw=12`;
  return `${stream.source},${label},${counter}`;
}

function runFfmpeg(args, label) {
  console.log(`[ffmpeg] ${label}`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
}

function encodeStream(stream, format, fontPath) {
  const outDir = join(OUT_DIR, format, stream.id);
  ensureDir(outDir);
  const isFmp4 = format === 'fmp4';
  const segExt = isFmp4 ? 'm4s' : 'ts';
  const args = [
    '-f', 'lavfi', '-i', buildVideoFilter(stream, fontPath),
    '-f', 'lavfi', '-i', `sine=frequency=${stream.tone}:sample_rate=48000:duration=${CLIP_DURATION}`,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-profile:v', 'high',
    '-level', '4.0',
    '-pix_fmt', 'yuv420p',
    '-r', '30',
    '-g', '30',
    '-keyint_min', '30',
    '-sc_threshold', '0',
    '-x264-params', 'open-gop=0:min-keyint=30:keyint=30',
    '-b:v', '3000k',
    '-maxrate', '3000k',
    '-bufsize', '6000k',
    '-c:a', 'aac',
    '-ar', '48000',
    '-ac', '2',
    '-b:a', '128k',
    '-f', 'hls',
    '-hls_time', String(SEGMENT_DURATION),
    '-hls_playlist_type', 'vod',
    '-hls_flags', 'independent_segments',
    '-hls_segment_filename', join(outDir, `${stream.id}%d.${segExt}`),
  ];
  if (isFmp4) {
    args.push('-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4');
  }
  args.push(join(outDir, 'index.m3u8'));
  runFfmpeg(args, `${format}/${stream.id} (${stream.label})`);
}

function generateContractFixtures(fontPath) {
  const stream = STREAMS[0];
  const outDir = join(OUT_DIR, 'contract');
  ensureDir(outDir);
  runFfmpeg([
    '-f', 'lavfi', '-i', buildVideoFilter(stream, fontPath),
    '-f', 'lavfi', '-i', `sine=frequency=${stream.tone}:sample_rate=48000:duration=${CLIP_DURATION}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level', '4.0',
    '-pix_fmt', 'yuv420p', '-r', '30', '-g', '30', '-c:a', 'aac', '-ar', '48000',
    '-ac', '2', '-b:a', '128k', '-movflags', '+faststart', join(outDir, 'sample.mp4'),
  ], 'contract/sample.mp4');
  writeFileSync(join(outDir, 'sample.vtt'), [
    'WEBVTT',
    '',
    'intro',
    '00:00:00.500 --> 00:00:03.500 align:center',
    'Hosanna TV caption contract',
    '',
    'overlap-a',
    '00:00:03.000 --> 00:00:06.000',
    'Overlapping cue A',
    '',
    'overlap-b',
    '00:00:04.000 --> 00:00:07.000',
    'Overlapping cue B',
    'with a second line',
    '',
    'finish',
    '00:00:10.000 --> 00:00:14.500',
    'Caption timing complete',
    '',
  ].join('\n'));
}

function parseChildPlaylist(format, streamId) {
  const path = join(OUT_DIR, format, streamId, 'index.m3u8');
  const text = readFileSync(path, 'utf8');
  const lines = text.split('\n');
  const segments = [];
  let pendingDuration = null;
  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      pendingDuration = line.substring('#EXTINF:'.length).split(',')[0];
    } else if (pendingDuration !== null && line.trim() !== '' && !line.startsWith('#')) {
      segments.push({ duration: pendingDuration, uri: line.trim() });
      pendingDuration = null;
    }
  }
  return segments;
}

function generateStitched(format, withDisco) {
  const isFmp4 = format === 'fmp4';
  const allSegments = STREAMS.map((s) => parseChildPlaylist(format, s.id));
  const maxCount = Math.max(...allSegments.map((s) => s.length));
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    `#EXT-X-TARGETDURATION:${SEGMENT_DURATION}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-INDEPENDENT-SEGMENTS',
  ];
  if (withDisco) lines.push('#EXT-X-DISCONTINUITY-SEQUENCE:0');
  if (isFmp4 && !withDisco) {
    lines.push(`#EXT-X-MAP:URI="${STREAMS[0].id}/init.mp4"`);
  }
  let lastStreamId = null;
  for (let i = 0; i < maxCount; i++) {
    for (let s = 0; s < STREAMS.length; s++) {
      const stream = STREAMS[s];
      const seg = allSegments[s][i];
      if (!seg) continue;
      const isSourceChange = lastStreamId !== null && lastStreamId !== stream.id;
      if (withDisco) {
        if (isSourceChange) {
          lines.push('#EXT-X-DISCONTINUITY');
          if (isFmp4) lines.push(`#EXT-X-MAP:URI="${stream.id}/init.mp4"`);
        } else if (lastStreamId === null && isFmp4) {
          lines.push(`#EXT-X-MAP:URI="${stream.id}/init.mp4"`);
        }
      }
      lines.push(`#EXTINF:${seg.duration},`);
      lines.push(`${stream.id}/${seg.uri}`);
      lastStreamId = stream.id;
    }
  }
  lines.push('#EXT-X-ENDLIST');
  const outName = withDisco ? 'stitched-disco.m3u8' : 'stitched-clean.m3u8';
  const outPath = join(OUT_DIR, format, outName);
  writeFileSync(outPath, lines.join('\n') + '\n');
  const segmentLineCount = lines.filter((l) => l.startsWith('#EXTINF')).length;
  console.log(`  wrote ${outPath} (${segmentLineCount} segments)`);
}

function probeFirstStreams(path) {
  const json = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', path], { encoding: 'utf8' });
  const parsed = JSON.parse(json);
  const video = (parsed.streams || []).find((s) => s.codec_type === 'video');
  const audio = (parsed.streams || []).find((s) => s.codec_type === 'audio');
  return {
    video: video
      ? {
        codec_name: video.codec_name,
        profile: video.profile,
        level: video.level,
        width: video.width,
        height: video.height,
        r_frame_rate: video.r_frame_rate,
        pix_fmt: video.pix_fmt,
      }
      : null,
    audio: audio
      ? {
        codec_name: audio.codec_name,
        sample_rate: audio.sample_rate,
        channels: audio.channels,
      }
      : null,
  };
}

function verifyEncodeParity() {
  console.log('\nVerifying encode parity via ffprobe...');
  let ok = true;
  for (const format of FORMATS) {
    let reference = null;
    let refId = '';
    for (const stream of STREAMS) {
      const probePath = join(OUT_DIR, format, stream.id, 'index.m3u8');
      const probe = probeFirstStreams(probePath);
      const key = JSON.stringify(probe);
      if (reference === null) {
        reference = key;
        refId = stream.id;
        console.log(`  [${format}] ${stream.id}: reference`);
        console.log(`    ${key}`);
      } else if (key !== reference) {
        console.error(`  [${format}] PARITY FAILURE: ${stream.id} differs from ${refId}`);
        console.error(`    reference: ${reference}`);
        console.error(`    this:      ${key}`);
        ok = false;
      } else {
        console.log(`  [${format}] ${stream.id}: ok`);
      }
    }
  }

  if (!ok) {
    console.error('\nEncode parity check failed.');
    process.exit(1);
  }
}

function verifyFmp4InitParity() {
  const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  const refPath = join(OUT_DIR, 'fmp4', STREAMS[0].id, 'init.mp4');
  const refHash = sha(refPath);
  console.log(`\nfMP4 init.mp4 sha256 (${STREAMS[0].id}): ${refHash}`);
  let allMatch = true;
  for (const stream of STREAMS.slice(1)) {
    const path = join(OUT_DIR, 'fmp4', stream.id, 'init.mp4');
    const h = sha(path);
    if (h !== refHash) {
      console.warn(`  WARN: fmp4/${stream.id}/init.mp4 sha256 differs (${h}). stitched-clean.m3u8 (fmp4) uses ${STREAMS[0].id}/init.mp4 and may not play across source boundaries; stitched-disco.m3u8 emits per-source EXT-X-MAP so it remains valid.`);
      allMatch = false;
    } else {
      console.log(`  ${stream.id}: matches`);
    }
  }
  if (allMatch) {
    console.log('  All fMP4 init files are byte-identical. stitched-clean.m3u8 (fmp4) is safe to use a single EXT-X-MAP.');
  }
}

function getLanIp() {
  const interfaces = networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name];
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return null;
}

function printSummary() {
  const lanIp = getLanIp();
  console.log('\n=== Done ===');
  console.log(`Output: ${OUT_DIR}`);
  console.log(`Generated ${STREAMS.length} streams, ${CLIP_DURATION} seconds each.`);
  console.log('\nServe with: npm run serve:test-streams   (http-server on port 5180 with correct HLS Content-Types)');
  console.log('Vite on 5170 mislabels .ts segments as text/javascript — Roku and VLC reject those, so use 5180.');
  console.log('\nWeb base:    http://localhost:5180');
  if (lanIp) console.log(`Roku base:   http://${lanIp}:5180   (set this as TEST_HOST in FastStreamRig.ts)`);
  console.log('\nStream paths (append to base):');
  for (const format of FORMATS) {
    console.log(`  ${format}:`);
    for (const stream of STREAMS) {
      console.log(`    /${format}/${stream.id}/index.m3u8`);
    }
    console.log(`    /${format}/stitched-clean.m3u8`);
    console.log(`    /${format}/stitched-disco.m3u8`);
  }
}

function main() {
  STREAMS = buildStreams(parseStreamCount(process.argv.slice(2)));

  if (!which('ffmpeg')) {
    console.error('ffmpeg not found. Install with: brew install ffmpeg');
    process.exit(1);
  }
  if (!which('ffprobe')) {
    console.error('ffprobe not found. Install with: brew install ffmpeg');
    process.exit(1);
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  ensureDir(OUT_DIR);

  const fontPath = findFont();
  if (fontPath) {
    console.log(`Using font: ${fontPath}`);
  } else {
    console.warn('No system font found from candidate list; labels will be omitted (sources remain visually distinct via color/pattern).');
  }

  for (const format of FORMATS) {
    console.log(`\n=== Encoding ${format} ===`);
    for (const stream of STREAMS) {
      encodeStream(stream, format, fontPath);
    }
  }

  console.log('\n=== Building MP4 and WebVTT contract fixtures ===');
  generateContractFixtures(fontPath);

  console.log('\n=== Building stitched playlists ===');
  for (const format of FORMATS) {
    generateStitched(format, false);
    generateStitched(format, true);
  }

  verifyEncodeParity();
  if (FORMATS.includes('fmp4')) {
    verifyFmp4InitParity();
  }
  printSummary();
}

main();
