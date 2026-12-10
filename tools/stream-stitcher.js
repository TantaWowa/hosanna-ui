#!/usr/bin/env node

const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const PORT = Number(process.env.PORT || process.env.STREAM_STITCHER_PORT || 5180);
const HOST = process.env.HOST || '0.0.0.0';
const DEFAULT_WINDOW_SIZE = Number(process.env.MAX_SEGMENTS || 10);
const DEFAULT_PREBUFFER_COUNT = clampNumber(Number(process.env.PREBUFFER_COUNT || 0), 0, 3);
const CLOCK_INTERVAL_MS = Number(process.env.CLOCK_INTERVAL_MS || 1000);
const DEFAULT_CLOCK_MODE = normalizeClockMode(process.env.STREAM_STITCHER_TIME_MODE || process.env.TIME_MODE || 'driven');
const CONTROL_STEP = Number(process.env.CONTROL_STEP || 5);
const EVENT_AHEAD_COUNT = clampNumber(Number(process.env.EVENT_AHEAD_COUNT || 2), 1, 1000);

const TEST_HOST = normalizeBaseUrl(process.env.TEST_STREAM_HOST || 'http://192.0.2.30:8080');
const CLOUDFLARE_TEST_HOST = normalizeBaseUrl(
  process.env.CLOUDFLARE_TEST_STREAM_HOST || 'https://pub-72d8767efccf44e194ac5c5a5562cdb6.r2.dev',
);
const DEFAULT_USE_CLOUDFLARE_STREAMS = parseBoolean(
  process.env.USE_CLOUDFLARE_STREAMS ?? process.env.USE_CLOUDFLARE_TEST_STREAMS ?? 'true',
) ?? true;
const TEST_STREAMS_TS_DIR = process.env.TEST_STREAMS_TS_DIR || path.resolve(__dirname, '../www/test-streams/ts');
const STREAM_REPEAT_COUNT = clampNumber(Number(process.env.STREAM_REPEAT_COUNT || 1), 1, 100);

function streamUrl(host, pathName) {
  return `${normalizeBaseUrl(host)}${pathName}`;
}

let STREAM_FOLDERS = [];
let STREAM_SETS = { localStreams: [], cloudFlareStreams: [] };
let STREAMS = [];

function initializeStreamSources() {
  STREAM_FOLDERS = discoverStreamFolders(TEST_STREAMS_TS_DIR);
  STREAM_SETS = buildStreamSets({
    folders: STREAM_FOLDERS,
    localHost: TEST_HOST,
    cloudflareHost: CLOUDFLARE_TEST_HOST,
    repeatCount: STREAM_REPEAT_COUNT,
  });
  STREAMS = DEFAULT_USE_CLOUDFLARE_STREAMS ? STREAM_SETS.cloudFlareStreams : STREAM_SETS.localStreams;
}

function discoverStreamFolders(tsDir) {
  if (!fs.existsSync(tsDir)) {
    throw new Error(`test stream folder not found: ${tsDir}`);
  }

  const folders = fs.readdirSync(tsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => fs.existsSync(path.join(tsDir, name, 'index.m3u8')))
    .sort(naturalCompare);

  if (folders.length === 0) {
    throw new Error(`no index.m3u8 streams found under: ${tsDir}`);
  }

  return folders;
}

function buildStreamSet(folders, host, titlePrefix, repeatCount) {
  const discovered = folders.map((name) => ({
    title: `[${titlePrefix}] TS ${name.toUpperCase()}`,
    url: streamUrl(host, `/ts/${encodeURIComponent(name)}/index.m3u8`),
  }));

  const streams = [];
  for (let i = 0; i < repeatCount; i++) {
    streams.push(...discovered);
  }
  return streams;
}

function buildStreamSets(options) {
  return {
    localStreams: buildStreamSet(options.folders, options.localHost, 'local', options.repeatCount),
    cloudFlareStreams: buildStreamSet(options.folders, options.cloudflareHost, 'cloudflare', options.repeatCount),
  };
}

function normalizeBaseUrl(value) {
  return String(value || '').replace(/\/+$/, '');
}

function parseBoolean(value) {
  if (value === null || value === undefined) return undefined;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'cloudflare', 'cloud'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n', 'local'].includes(normalized)) return false;
  return undefined;
}

function defaultUseCloudflareStreams() {
  return DEFAULT_USE_CLOUDFLARE_STREAMS;
}

function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

const state = {
  selectedIndex: 0,
  playingIndex: 0,
  clipTime: 0,
  isFetching: false,
  status: 'starting',
  prebufferCount: DEFAULT_PREBUFFER_COUNT,
  mediaSequence: 0,
  discontinuitySequence: 0,
  playlistVersion: 0,
  windowSize: DEFAULT_WINDOW_SIZE,
  extraFullVideoCount: 0,
  manifestText: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:0\n',
  stableManifestText: '',
  stableManifestVersion: 0,
  isFetchingStable: false,
  eventManifestText: '',
  eventManifestVersion: 0,
  eventMaxIndex: 0,
  eventTimeMap: [],
  isFetchingEvent: false,
  timeMap: [],
  manifests: new Map(),
  failed: new Set(),
  lastError: '',
  manifestMode: 'live',
  viewMode: 'list',
  clockMode: DEFAULT_CLOCK_MODE,
  clockTimer: undefined,
  lastDrivenClockAt: 0,
  forceLeadingDiscontinuity: false,
  leadingDiscontinuityReloads: 0,
  useCloudflareStreams: DEFAULT_USE_CLOUDFLARE_STREAMS,
};

function absoluteUrl(uri, baseUrl) {
  if (!uri || uri.startsWith('#')) return uri;
  if (/^https?:\/\//i.test(uri)) return uri;
  return new URL(uri, baseUrl).toString();
}

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function normalizeClockMode(value) {
  const mode = String(value || '').toLowerCase();
  return mode === 'auto' ? 'auto' : 'driven';
}

function shouldApplyDrivenTime(currentMode, requestedMode) {
  const nextMode = requestedMode ? normalizeClockMode(requestedMode) : normalizeClockMode(currentMode);
  return nextMode === 'driven';
}

function eventMaxIndexForTarget(targetIndex, aheadCount, streamCount) {
  return clampNumber(Number(targetIndex) + Number(aheadCount || 0), 0, Math.max(0, streamCount - 1));
}

function activeManifestText() {
  if (state.manifestMode === 'event') {
    return state.eventManifestText || state.manifestText;
  }
  return state.manifestText;
}

function parseAttributes(value) {
  const attributes = {};
  for (const part of value.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    let attrValue = part.slice(eq + 1).trim();
    if (attrValue.startsWith('"') && attrValue.endsWith('"')) {
      attrValue = attrValue.slice(1, -1);
    }
    attributes[key] = attrValue;
  }
  return attributes;
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      'user-agent': 'hosanna-stream-stitcher/1.0',
      accept: 'application/vnd.apple.mpegurl, application/x-mpegurl, */*',
    },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.text();
}

async function fetchMediaManifest(url) {
  let text = await fetchText(url);
  if (text.includes('#EXT-X-STREAM-INF')) {
    const lines = text.split(/\r?\n/);
    let bestVariant = '';
    let bestBandwidth = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      const attrs = parseAttributes(line.slice(line.indexOf(':') + 1));
      const bandwidth = Number(attrs.BANDWIDTH || attrs['AVERAGE-BANDWIDTH'] || bestBandwidth);
      const uri = (lines[i + 1] || '').trim();
      if (uri && !uri.startsWith('#') && bandwidth <= bestBandwidth) {
        bestBandwidth = bandwidth;
        bestVariant = absoluteUrl(uri, url);
      }
    }
    if (!bestVariant) {
      throw new Error('master playlist had no variant uri');
    }
    text = await fetchText(bestVariant);
    url = bestVariant;
  }
  return parseMediaManifest(text, url);
}

function parseMediaManifest(text, sourceUrl) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const segments = [];
  let targetDuration = 1;
  let mediaSequence = 0;
  let pendingDuration = 0;
  let pendingTitle = '';
  let pendingDiscontinuity = false;
  let pendingByteRange = '';
  let pendingMap = '';
  let pendingKey = '';
  let clipTime = 0;
  let lastByteRangeEnd = 0;

  for (const line of lines) {
    if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      targetDuration = Math.max(1, Number(line.split(':')[1]) || 1);
    } else if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      mediaSequence = Number(line.split(':')[1]) || 0;
    } else if (line.startsWith('#EXT-X-DISCONTINUITY')) {
      pendingDiscontinuity = true;
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      pendingByteRange = line;
    } else if (line.startsWith('#EXT-X-MAP:')) {
      pendingMap = absolutizeTagUri(line, sourceUrl);
    } else if (line.startsWith('#EXT-X-KEY:')) {
      pendingKey = absolutizeTagUri(line, sourceUrl);
    } else if (line.startsWith('#EXTINF:')) {
      const value = line.slice('#EXTINF:'.length);
      const comma = value.indexOf(',');
      pendingDuration = Number(comma >= 0 ? value.slice(0, comma) : value) || 0;
      pendingTitle = comma >= 0 ? value.slice(comma + 1) : '';
    } else if (!line.startsWith('#')) {
      const uri = absoluteUrl(line, sourceUrl);
      const duration = pendingDuration || targetDuration;
      const byteRange = normalizeByteRange(pendingByteRange, lastByteRangeEnd);
      if (byteRange.end > 0) {
        lastByteRangeEnd = byteRange.end;
      }
      segments.push({
        uri,
        duration,
        title: pendingTitle,
        discontinuityBefore: pendingDiscontinuity,
        byteRangeLine: byteRange.line,
        mapLine: pendingMap,
        keyLine: pendingKey,
        clipStart: clipTime,
        clipEnd: clipTime + duration,
      });
      clipTime += duration;
      pendingDuration = 0;
      pendingTitle = '';
      pendingDiscontinuity = false;
      pendingByteRange = '';
    }
  }

  return {
    sourceUrl,
    targetDuration,
    mediaSequence,
    segments,
  };
}

function normalizeByteRange(line, previousEnd) {
  if (!line) return { line: '', end: 0 };
  const value = line.slice('#EXT-X-BYTERANGE:'.length);
  const [lengthText, offsetText] = value.split('@');
  const length = Number(lengthText) || 0;
  const offset = offsetText === undefined ? previousEnd : Number(offsetText) || 0;
  return {
    line: `#EXT-X-BYTERANGE:${length}@${offset}`,
    end: offset + length,
  };
}

function absolutizeTagUri(line, baseUrl) {
  return line.replace(/URI="([^"]+)"/, (_match, uri) => `URI="${absoluteUrl(uri, baseUrl)}"`);
}

async function ensureWindow() {
  if (state.isFetching) return;
  state.isFetching = true;
  try {
    const indexes = neededIndexes();
    await Promise.all(indexes.map(async (index) => {
      const item = STREAMS[index];
      if (!item || state.manifests.has(index) || state.failed.has(index)) return;
      try {
        state.manifests.set(index, await fetchMediaManifest(item.url));
      } catch (error) {
        state.failed.add(index);
        state.lastError = `${item.title}: ${String(error.message || error)}`;
      }
    }));
    rewrite();
    state.status = 'ready';
  } finally {
    state.isFetching = false;
  }
}

async function ensureAllManifests() {
  if (state.stableManifestText) return;
  if (state.isFetchingStable) return;
  state.isFetchingStable = true;
  try {
    await Promise.all(STREAMS.map(async (item, index) => {
      if (state.manifests.has(index) || state.failed.has(index)) return;
      try {
        state.manifests.set(index, await fetchMediaManifest(item.url));
      } catch (error) {
        state.failed.add(index);
        state.lastError = `${item.title}: ${String(error.message || error)}`;
      }
    }));
    rewriteStable();
  } finally {
    state.isFetchingStable = false;
  }
}

async function ensureEventManifests(targetIndex = state.selectedIndex) {
  if (state.isFetchingEvent) return;
  state.isFetchingEvent = true;
  try {
    state.eventMaxIndex = Math.max(
      state.eventMaxIndex,
      eventMaxIndexForTarget(targetIndex, EVENT_AHEAD_COUNT, STREAMS.length),
    );
    const indexes = [];
    for (let index = 0; index <= state.eventMaxIndex; index++) {
      indexes.push(index);
    }
    await Promise.all(indexes.map(async (index) => {
      const item = STREAMS[index];
      if (!item || state.manifests.has(index) || state.failed.has(index)) return;
      try {
        state.manifests.set(index, await fetchMediaManifest(item.url));
      } catch (error) {
        state.failed.add(index);
        state.lastError = `${item.title}: ${String(error.message || error)}`;
      }
    }));
    rewriteEvent();
  } finally {
    state.isFetchingEvent = false;
  }
}

function neededIndexes() {
  const indexes = [];
  const lookAheadCount = Math.max(1, state.prebufferCount, state.windowSize - 1) + state.extraFullVideoCount;
  for (let i = 0; i <= lookAheadCount; i++) {
    const index = state.selectedIndex + i;
    if (index >= 0 && index < STREAMS.length) indexes.push(index);
  }
  return indexes;
}

function buildEventManifest(options) {
  const selected = [];
  const maxIndex = Math.min(options.streamCount - 1, Math.max(0, Number(options.maxIndex) || 0));
  for (let playlistIndex = 0; playlistIndex <= maxIndex; playlistIndex++) {
    const manifest = options.manifests.get(playlistIndex);
    if (!manifest || manifest.segments.length === 0) continue;
    for (const segment of manifest.segments) {
      selected.push({ playlistIndex, manifest, segment });
    }
  }

  const maxTarget = selected.reduce((max, entry) => Math.max(max, entry.segment.duration), 1);
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-TARGETDURATION:${Math.ceil(maxTarget)}`,
    '#EXT-X-PLAYLIST-TYPE:EVENT',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-DISCONTINUITY-SEQUENCE:0',
    '#EXT-X-HS-EVENT:1',
    `#EXT-X-HS-EVENT-MAX-INDEX:${maxIndex}`,
    `#EXT-X-HS-PLAYLIST-VERSION:${options.version}`,
  ];

  const videoOffsets = new Map();
  let virtualTime = 0;
  let lastSource = '';
  let lastMap = '';
  let lastKey = '';
  for (const entry of selected) {
    if (!videoOffsets.has(entry.playlistIndex)) {
      videoOffsets.set(entry.playlistIndex, {
        playlistIndex: entry.playlistIndex,
        videoStart: virtualTime,
        videoEnd: virtualTime,
      });
    }

    const source = entry.manifest.sourceUrl;
    const segment = entry.segment;
    const boundary = lastSource && lastSource !== source;
    if (boundary || segment.discontinuityBefore) {
      lines.push('#EXT-X-DISCONTINUITY');
      lastMap = '';
      lastKey = '';
    }
    if (segment.mapLine && segment.mapLine !== lastMap) {
      lines.push(segment.mapLine);
      lastMap = segment.mapLine;
    }
    if (segment.keyLine && segment.keyLine !== lastKey) {
      lines.push(segment.keyLine);
      lastKey = segment.keyLine;
    }
    if (segment.byteRangeLine) {
      lines.push(segment.byteRangeLine);
    }
    lines.push(`#EXTINF:${formatDuration(segment.duration)},`);
    lines.push(segment.uri);

    virtualTime += segment.duration;
    videoOffsets.get(entry.playlistIndex).videoEnd = virtualTime;
    lastSource = source;
  }

  return {
    manifestText: lines.join('\n') + '\n',
    entries: selected,
    timeMap: Array.from(videoOffsets.values()),
  };
}

function rewrite() {
  const selected = selectSegments();
  const maxTarget = selected.reduce((max, entry) => Math.max(max, entry.segment.duration), 1);
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-TARGETDURATION:${Math.ceil(maxTarget)}`,
    `#EXT-X-MEDIA-SEQUENCE:${state.mediaSequence}`,
    `#EXT-X-DISCONTINUITY-SEQUENCE:${state.discontinuitySequence}`,
    `#EXT-X-HS-SELECTED-INDEX:${state.selectedIndex}`,
    `#EXT-X-HS-PLAYLIST-VERSION:${++state.playlistVersion}`,
  ];
  if ((state.forceLeadingDiscontinuity || state.leadingDiscontinuityReloads > 0) && selected.length > 0) {
    lines.push('#EXT-X-DISCONTINUITY');
    state.forceLeadingDiscontinuity = false;
    state.leadingDiscontinuityReloads = Math.max(0, state.leadingDiscontinuityReloads - 1);
  }
  const timeMap = [];
  let virtualTime = 0;
  let lastSource = '';
  let lastMap = '';
  let lastKey = '';

  for (const entry of selected) {
    const source = entry.manifest.sourceUrl;
    const segment = entry.segment;
    const boundary = lastSource && lastSource !== source;
    if (boundary || segment.discontinuityBefore) {
      lines.push('#EXT-X-DISCONTINUITY');
      lastMap = '';
      lastKey = '';
    }
    if (segment.mapLine && segment.mapLine !== lastMap) {
      lines.push(segment.mapLine);
      lastMap = segment.mapLine;
    }
    if (segment.keyLine && segment.keyLine !== lastKey) {
      lines.push(segment.keyLine);
      lastKey = segment.keyLine;
    }
    if (segment.byteRangeLine) {
      lines.push(segment.byteRangeLine);
    }
    lines.push(`#EXTINF:${formatDuration(segment.duration)},`);
    lines.push(segment.uri);
    timeMap.push({
      virtualStart: virtualTime,
      virtualEnd: virtualTime + segment.duration,
      playlistIndex: entry.playlistIndex,
      clipStart: segment.clipStart,
      clipEnd: segment.clipEnd,
      segmentUri: segment.uri,
    });
    virtualTime += segment.duration;
    lastSource = source;
  }

  state.timeMap = timeMap;
  state.manifestText = lines.join('\n') + '\n';
}

function rewriteEvent() {
  const result = buildEventManifest({
    manifests: state.manifests,
    streamCount: STREAMS.length,
    maxIndex: state.eventMaxIndex,
    version: ++state.eventManifestVersion,
  });
  state.eventManifestText = result.manifestText;
  state.eventTimeMap = result.timeMap;
}

function toggleManifestMode() {
  state.manifestMode = state.manifestMode === 'event' ? 'live' : 'event';
  if (state.manifestMode === 'event') {
    state.viewMode = 'event-manifest';
    state.status = `EVENT mode: appending through video ${eventMaxIndexForTarget(state.selectedIndex, EVENT_AHEAD_COUNT, STREAMS.length) + 1}`;
    ensureEventManifests(state.selectedIndex).catch((error) => {
      state.lastError = String(error.message || error);
    }).finally(render);
  } else {
    state.viewMode = 'list';
    state.status = 'LIVE mode: sliding dynamic manifest';
    render();
  }
}

function setUseCloudflareStreams(useCloudflareStreams) {
  const next = Boolean(useCloudflareStreams);
  if (state.useCloudflareStreams === next) return;

  state.useCloudflareStreams = next;
  STREAMS = next ? STREAM_SETS.cloudFlareStreams : STREAM_SETS.localStreams;
  state.selectedIndex = clampNumber(state.selectedIndex, 0, STREAMS.length - 1);
  state.playingIndex = clampNumber(state.playingIndex, 0, STREAMS.length - 1);
  state.manifests = new Map();
  state.failed = new Set();
  state.stableManifestText = '';
  state.stableManifestVersion = 0;
  state.eventManifestText = '';
  state.eventManifestVersion = 0;
  state.eventMaxIndex = state.selectedIndex;
  state.eventTimeMap = [];
  state.timeMap = [];
  state.mediaSequence += 1;
  state.discontinuitySequence += 1;
  state.forceLeadingDiscontinuity = true;
  state.leadingDiscontinuityReloads = 8;
  state.status = `stream source ${next ? 'Cloudflare' : 'local'}`;
}

function rewriteStable() {
  const selected = [];
  for (let playlistIndex = 0; playlistIndex < STREAMS.length; playlistIndex++) {
    const manifest = state.manifests.get(playlistIndex);
    if (!manifest || manifest.segments.length === 0) continue;
    for (const segment of manifest.segments) {
      selected.push({ playlistIndex, manifest, segment });
    }
  }

  const maxTarget = selected.reduce((max, entry) => Math.max(max, entry.segment.duration), 1);
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-TARGETDURATION:${Math.ceil(maxTarget)}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-DISCONTINUITY-SEQUENCE:0',
    `#EXT-X-HS-STABLE:1`,
    `#EXT-X-HS-PLAYLIST-VERSION:${++state.stableManifestVersion}`,
  ];

  let lastSource = '';
  let lastMap = '';
  let lastKey = '';
  for (const entry of selected) {
    const source = entry.manifest.sourceUrl;
    const segment = entry.segment;
    const boundary = lastSource && lastSource !== source;
    if (boundary || segment.discontinuityBefore) {
      lines.push('#EXT-X-DISCONTINUITY');
      lastMap = '';
      lastKey = '';
    }
    if (segment.mapLine && segment.mapLine !== lastMap) {
      lines.push(segment.mapLine);
      lastMap = segment.mapLine;
    }
    if (segment.keyLine && segment.keyLine !== lastKey) {
      lines.push(segment.keyLine);
      lastKey = segment.keyLine;
    }
    if (segment.byteRangeLine) {
      lines.push(segment.byteRangeLine);
    }
    lines.push(`#EXTINF:${formatDuration(segment.duration)},`);
    lines.push(segment.uri);
    lastSource = source;
  }

  state.stableManifestText = lines.join('\n') + '\n';
}

function selectSegments() {
  const selected = selectSegmentEntries({
    manifests: state.manifests,
    selectedIndex: state.selectedIndex,
    clipTime: state.clipTime,
    windowSize: state.windowSize,
    streamCount: STREAMS.length,
  });
  const firstFullVideoOffset = Math.max(1, state.prebufferCount + 1);
  for (let offset = firstFullVideoOffset; offset < firstFullVideoOffset + state.extraFullVideoCount; offset++) {
    const playlistIndex = state.selectedIndex + offset;
    const manifest = state.manifests.get(playlistIndex);
    if (!manifest || manifest.segments.length === 0) continue;
    for (const segment of manifest.segments) {
      selected.push({ playlistIndex, manifest, segment });
    }
  }
  return selected;
}

function selectSegmentEntries(options) {
  const selected = [];
  const manifests = options.manifests;
  const selectedIndex = options.selectedIndex;
  const clipTime = options.clipTime;
  const windowSize = options.windowSize;
  const streamCount = options.streamCount;

  for (let offset = 0; selected.length < windowSize && selectedIndex + offset < streamCount; offset++) {
    const playlistIndex = selectedIndex + offset;
    const manifest = manifests.get(playlistIndex);
    if (!manifest || manifest.segments.length === 0) continue;
    const start = offset === 0 ? segmentIndexForTime(manifest, clipTime) : 0;
    for (let i = start; i < manifest.segments.length && selected.length < windowSize; i++) {
      selected.push({ playlistIndex, manifest, segment: manifest.segments[i] });
    }
  }

  return selected;
}

function segmentEntryKey(entry) {
  return `${entry.playlistIndex}:${entry.segment.uri}`;
}

function mediaSequenceIncrementForWindowChange(previousEntries, nextEntries) {
  if (!previousEntries.length || !nextEntries.length) return 1;
  const nextFirstKey = segmentEntryKey(nextEntries[0]);
  const index = previousEntries.findIndex((entry) => segmentEntryKey(entry) === nextFirstKey);
  if (index >= 0) return Math.max(1, index);
  return Math.max(1, previousEntries.length);
}

function segmentIndexForTime(manifest, time) {
  for (let i = 0; i < manifest.segments.length; i++) {
    if (time < manifest.segments[i].clipEnd) return i;
  }
  return Math.max(0, manifest.segments.length - 1);
}

function autoMediaSequenceIncrement(manifest, previousTime, nextTime) {
  if (!manifest || manifest.segments.length === 0) return 1;
  const previousSegmentIndex = segmentIndexForTime(manifest, previousTime);
  const end = manifest.segments[manifest.segments.length - 1].clipEnd;
  if (nextTime >= end) {
    return Math.max(1, manifest.segments.length - previousSegmentIndex);
  }
  return Math.max(1, segmentIndexForTime(manifest, nextTime) - previousSegmentIndex);
}

function formatDuration(value) {
  return String(Number(value.toFixed(3))).replace(/\.0$/, '');
}

function move(delta) {
  const next = Math.max(0, Math.min(STREAMS.length - 1, state.selectedIndex + delta));
  if (next === state.selectedIndex) return;
  state.selectedIndex = next;
  state.playingIndex = next;
  state.clipTime = 0;
  state.mediaSequence += Math.max(1, state.timeMap.length || 1);
  state.discontinuitySequence += 1;
  state.forceLeadingDiscontinuity = true;
  state.leadingDiscontinuityReloads = 8;
  state.status = `switched to ${STREAMS[next].title}`;
  ensureWindow().catch((error) => {
    state.lastError = String(error.message || error);
  });
  ensureEventManifests(next).catch((error) => {
    state.lastError = String(error.message || error);
  });
  if (state.manifestMode === 'event') {
    state.status = `EVENT mode: switched to ${STREAMS[next].title}, appending next ${EVENT_AHEAD_COUNT}`;
  }
  rewrite();
  render();
}

function resetTime() {
  state.clipTime = 0;
  state.windowSize = DEFAULT_WINDOW_SIZE;
  state.extraFullVideoCount = 0;
  state.status = state.manifestMode === 'event'
    ? `EVENT mode: reset ${STREAMS[state.selectedIndex].title}`
    : `reset ${STREAMS[state.selectedIndex].title}`;
  state.mediaSequence += Math.max(1, state.timeMap.length || 1);
  state.discontinuitySequence += 1;
  state.forceLeadingDiscontinuity = true;
  state.leadingDiscontinuityReloads = 8;
  rewrite();
  rewriteEvent();
  render();
}

function seekSeconds(deltaSeconds) {
  const manifest = state.manifests.get(state.selectedIndex);
  if (!manifest || manifest.segments.length === 0) {
    ensureWindow().catch((error) => {
      state.lastError = String(error.message || error);
    });
    return;
  }
  const end = manifest.segments[manifest.segments.length - 1].clipEnd;
  const previous = state.clipTime;
  state.clipTime = Math.max(0, Math.min(Math.max(0, end - 0.001), state.clipTime + deltaSeconds));
  state.mediaSequence += Math.max(1, Math.abs(segmentIndexForTime(manifest, state.clipTime) - segmentIndexForTime(manifest, previous)));
  state.status = `seek ${deltaSeconds >= 0 ? '+' : ''}${deltaSeconds}s to ${state.clipTime.toFixed(1)}s`;
  rewrite();
  render();
}

async function setClockVideoTime(index, seconds) {
  const previousEntries = selectSegments();
  const nextIndex = clampNumber(Number(index), 0, STREAMS.length - 1);
  const previousIndex = state.selectedIndex;
  state.selectedIndex = nextIndex;
  state.playingIndex = nextIndex;
  state.lastDrivenClockAt = Date.now();
  if (previousIndex !== nextIndex) {
    state.discontinuitySequence += 1;
    if (Math.abs(previousIndex - nextIndex) > 1) {
      state.forceLeadingDiscontinuity = true;
      state.leadingDiscontinuityReloads = 8;
    }
  }
  const manifest = state.manifests.get(state.selectedIndex);
  if (!manifest || manifest.segments.length === 0) {
    state.clipTime = Math.max(0, Number(seconds) || 0);
    await ensureWindow();
    state.mediaSequence += mediaSequenceIncrementForWindowChange(previousEntries, selectSegments());
    rewrite();
    render();
    return;
  }

  const end = manifest.segments[manifest.segments.length - 1].clipEnd;
  state.clipTime = Math.max(0, Math.min(Math.max(0, end - 0.001), Number(seconds) || 0));
  state.status = `clock driven to video ${state.selectedIndex}: ${state.clipTime.toFixed(1)}s`;
  await ensureWindow();
  await ensureEventManifests(state.selectedIndex);
  state.mediaSequence += mediaSequenceIncrementForWindowChange(previousEntries, selectSegments());
  rewrite();
  render();
}

function setClockMode(mode) {
  const next = normalizeClockMode(mode);
  if (state.clockMode === next) return;
  state.clockMode = next;
  state.status = `time mode ${next}`;
  updateClockTimer();
  render();
}

function toggleClockMode() {
  setClockMode(state.clockMode === 'auto' ? 'driven' : 'auto');
}

function jumpVideo(delta) {
  goToVideo(state.selectedIndex + delta);
}

function goToVideo(index) {
  const next = Math.max(0, Math.min(STREAMS.length - 1, index));
  state.selectedIndex = next;
  state.playingIndex = next;
  state.clipTime = 0;
  state.mediaSequence += Math.max(1, state.timeMap.length || 1);
  state.discontinuitySequence += 1;
  state.forceLeadingDiscontinuity = true;
  state.leadingDiscontinuityReloads = 8;
  state.status = state.manifestMode === 'event'
    ? `EVENT mode: jumped to video ${next}, appending next ${EVENT_AHEAD_COUNT}: ${STREAMS[next].title}`
    : `jumped to video ${next}: ${STREAMS[next].title}`;
  ensureWindow().catch((error) => {
    state.lastError = String(error.message || error);
  });
  ensureEventManifests(next).catch((error) => {
    state.lastError = String(error.message || error);
  });
  rewrite();
  render();
}

function slideSegments(count = CONTROL_STEP) {
  const manifest = state.manifests.get(state.selectedIndex);
  if (!manifest || manifest.segments.length === 0) {
    ensureWindow().catch((error) => {
      state.lastError = String(error.message || error);
    });
    return;
  }
  const current = segmentIndexForTime(manifest, state.clipTime);
  const next = Math.min(manifest.segments.length - 1, current + Math.max(1, count));
  state.clipTime = manifest.segments[next].clipStart;
  state.mediaSequence += Math.max(1, next - current);
  state.status = `slid dynamic window +${next - current} segments`;
  rewrite();
  render();
}

function addSegments(count = CONTROL_STEP) {
  const amount = Math.max(1, count);
  state.windowSize += amount;
  state.status = `expanded dynamic window +${amount} to ${state.windowSize}`;
  rewrite();
  render();
}

function addVideo() {
  if (state.selectedIndex + state.extraFullVideoCount + 1 >= STREAMS.length) {
    state.status = 'no more videos to add';
    render();
    return;
  }
  state.extraFullVideoCount += 1;
  state.status = state.manifestMode === 'event'
    ? `EVENT mode: appended through next ${EVENT_AHEAD_COUNT} videos`
    : `added ${state.extraFullVideoCount} full video${state.extraFullVideoCount === 1 ? '' : 's'} after window`;
  ensureWindow().catch((error) => {
    state.lastError = String(error.message || error);
  });
  ensureEventManifests(state.selectedIndex + state.extraFullVideoCount + 1).catch((error) => {
    state.lastError = String(error.message || error);
  });
  rewrite();
  render();
}

function cyclePrebufferCount() {
  state.prebufferCount = state.prebufferCount >= 3 ? 0 : state.prebufferCount + 1;
  state.status = `prebuffer ahead ${state.prebufferCount}`;
  ensureWindow().catch((error) => {
    state.lastError = String(error.message || error);
  });
  rewrite();
  render();
}

function tick() {
  const manifest = state.manifests.get(state.selectedIndex);
  if (!manifest) {
    ensureWindow().catch((error) => {
      state.lastError = String(error.message || error);
    });
    render();
    return;
  }
  const previousTime = state.clipTime;
  state.clipTime += CLOCK_INTERVAL_MS / 1000;
  const end = manifest.segments.length > 0 ? manifest.segments[manifest.segments.length - 1].clipEnd : 0;
  const mediaSequenceIncrement = autoMediaSequenceIncrement(manifest, previousTime, state.clipTime);
  if (end > 0 && state.clipTime >= end) {
    const next = Math.min(STREAMS.length - 1, state.selectedIndex + 1);
    if (next !== state.selectedIndex) {
      state.selectedIndex = next;
      state.playingIndex = next;
      state.clipTime = 0;
      state.discontinuitySequence += 1;
    } else {
      state.clipTime = Math.max(0, end - 1);
    }
  }
  state.mediaSequence += mediaSequenceIncrement;
  ensureWindow().catch((error) => {
    state.lastError = String(error.message || error);
  });
  rewrite();
  render();
}

function updateClockTimer() {
  if (state.clockTimer) {
    clearInterval(state.clockTimer);
    state.clockTimer = undefined;
  }
  if (state.clockMode === 'auto') {
    state.clockTimer = setInterval(tick, CLOCK_INTERVAL_MS);
  }
}

function render() {
  readline.cursorTo(process.stdout, 0, 0);
  readline.clearScreenDown(process.stdout);
  const url = `http://${localAddress()}:${PORT}/session.m3u8`;
  const eventUrl = `http://${localAddress()}:${PORT}/event-live.m3u8`;
  const stableUrl = `http://${localAddress()}:${PORT}/stable-live.m3u8`;
  const dynamicUrl = `http://${localAddress()}:${PORT}/dynamic-live.m3u8`;
  const bodyHeight = Math.max(8, (process.stdout.rows || 40) - 9);
  console.log('stream-stitcher');
  console.log(`Streams: ${STREAMS.length} from ${TEST_STREAMS_TS_DIR}`);
  console.log(`Stream source: ${state.useCloudflareStreams ? 'Cloudflare' : 'local'} (${state.useCloudflareStreams ? CLOUDFLARE_TEST_HOST : TEST_HOST})`);
  console.log(`Session URL: ${url}`);
  console.log(`Event URL:   ${eventUrl}`);
  console.log(`Stable URL:  ${stableUrl}`);
  console.log(`Dynamic URL: ${dynamicUrl}`);
  console.log(`Mode: ${state.manifestMode.toUpperCase()} | active session feed: ${state.manifestMode === 'event' ? eventUrl : dynamicUrl}`);
  console.log(`Index: ${state.selectedIndex + 1}/${STREAMS.length} | Selected: ${STREAMS[state.selectedIndex].title}`);
  console.log(`Time: ${state.clipTime.toFixed(1)}s (${state.clockMode}) | window=${state.windowSize} addV=${state.extraFullVideoCount} prebuffer=${state.prebufferCount} eventMax=${state.eventMaxIndex + 1} | seq=${state.mediaSequence} dis=${state.discontinuitySequence} version=${state.playlistVersion} | status=${state.status}`);
  if (state.lastError) {
    console.log(`Last error: ${state.lastError}`);
  }
  console.log('');

  const lines = state.viewMode === 'manifest' || state.viewMode === 'event-manifest' ? manifestLines() : listLines();
  for (const line of lines.slice(0, bodyHeight)) {
    console.log(truncate(line));
  }
  for (let i = lines.length; i < bodyHeight; i++) {
    console.log('');
  }

  console.log(separator());
  console.log(`Commands: e ${state.manifestMode === 'event' ? 'LIVE' : 'EVENT'} mode | t time ${state.clockMode === 'auto' ? 'driven' : 'auto'} | s slide +${CONTROL_STEP} | a add +${CONTROL_STEP} | ]/[ +/-5s | v/V +/-video | A addV | 0-5 goto | r reset | q quit`);
}

function listLines() {
  const lines = ['Videos'];
  STREAMS.forEach((item, index) => {
    const selected = index === state.selectedIndex ? '>' : ' ';
    const playing = index === state.playingIndex ? '*' : ' ';
    lines.push(`${selected}${playing} ${String(index + 1).padStart(2, '0')}/${STREAMS.length} ${item.title}`);
  });
  lines.push('');
  lines.push('Segment Window');
  state.timeMap.forEach((entry, index) => {
    lines.push(`${String(index + 1).padStart(2, '0')}. V ${entry.virtualStart.toFixed(1)}-${entry.virtualEnd.toFixed(1)}s | item ${entry.playlistIndex + 1}/${STREAMS.length} | clip ${entry.clipStart.toFixed(1)}-${entry.clipEnd.toFixed(1)}s | ${shortName(entry.segmentUri)}`);
  });
  return lines;
}

function manifestLines() {
  if (state.viewMode === 'event-manifest') {
    return [
      'Event M3U8',
      ...(state.eventManifestText || state.manifestText).split('\n').filter((line) => line.length > 0),
    ];
  }
  return [
    'Raw M3U8',
    ...activeManifestText().split('\n').filter((line) => line.length > 0),
  ];
}

function separator() {
  return ''.padEnd(process.stdout.columns || 80, '-');
}

function truncate(value) {
  const width = process.stdout.columns || 120;
  if (value.length <= width) return value;
  return value.slice(0, Math.max(0, width - 1));
}

function shortName(uri) {
  const clean = uri.split('?')[0];
  return clean.slice(clean.lastIndexOf('/') + 1);
}

function localAddress() {
  if (HOST !== '0.0.0.0') return HOST;
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address;
      }
    }
  }
  return '127.0.0.1';
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  if (request.method === 'OPTIONS') {
    response.writeHead(204, createCorsHeaders());
    response.end();
    return;
  }

  if (requestUrl.pathname === '/session.m3u8') {
    if (state.manifestMode === 'event') {
      await ensureEventManifests();
    }
    writeManifest(response, activeManifestText());
    return;
  }

  if (requestUrl.pathname === '/dynamic-live.m3u8') {
    writeManifest(response, state.manifestText);
    return;
  }

  if (requestUrl.pathname === '/stable-live.m3u8') {
    await ensureAllManifests();
    writeManifest(response, state.stableManifestText || state.manifestText);
    return;
  }

  if (requestUrl.pathname === '/event-live.m3u8') {
    await ensureEventManifests();
    writeManifest(response, state.eventManifestText || state.manifestText);
    return;
  }

  if (requestUrl.pathname.startsWith('/control/')) {
    await handleControl(requestUrl, response);
    return;
  }

  if (requestUrl.pathname === '/state') {
    writeJson(response, publicState());
    return;
  }

    response.writeHead(404, createCorsHeaders({
      'content-type': 'text/plain',
    }));
    response.end('not found');
    return;
});

function createCorsHeaders(headers = {}) {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'Origin, X-Requested-With, Content-Type, Accept, Range',
    ...headers,
  };
}

function writeManifest(response, text) {
  response.writeHead(200, createCorsHeaders({
    'content-type': 'application/vnd.apple.mpegurl',
    'cache-control': 'no-cache, no-store, must-revalidate',
    pragma: 'no-cache',
    expires: '0',
  }));
  response.end(text);
}

async function handleControl(requestUrl, response) {
  const requestedStreamSource = parseBoolean(requestUrl.searchParams.get('useCloudflareStreams'));
  if (requestedStreamSource !== undefined) {
    setUseCloudflareStreams(requestedStreamSource);
  }

  const parts = requestUrl.pathname.slice('/control/'.length).split('/').filter(Boolean);
  const command = parts[0] || '';
  const count = clampNumber(Number(requestUrl.searchParams.get('count') || CONTROL_STEP), 1, 1000);
  if (command === 'slide') {
    slideSegments(count);
  } else if (command === 'add') {
    addSegments(count);
  } else if (command === 'seek') {
    seekSeconds(Number(parts[1] || requestUrl.searchParams.get('seconds') || 0) || 0);
  } else if (command === 'video') {
    jumpVideo(Number(parts[1] || requestUrl.searchParams.get('delta') || 0) || 0);
  } else if (command === 'goto-video') {
    goToVideo(clampNumber(Number(parts[1] || requestUrl.searchParams.get('index') || 0), 0, STREAMS.length - 1));
  } else if (command === 'add-video') {
    addVideo();
  } else if (command === 'event') {
    await ensureEventManifests(Number(parts[1] || requestUrl.searchParams.get('index') || state.selectedIndex));
    state.manifestMode = 'event';
    state.status = `EVENT mode: appending through video ${state.eventMaxIndex + 1}`;
  } else if (command === 'mode') {
    const mode = String(parts[1] || requestUrl.searchParams.get('value') || '').toLowerCase();
    if (mode === 'event') {
      state.manifestMode = 'event';
      state.status = `EVENT mode: appending through video ${eventMaxIndexForTarget(state.selectedIndex, EVENT_AHEAD_COUNT, STREAMS.length) + 1}`;
      await ensureEventManifests(state.selectedIndex);
    } else if (mode === 'live') {
      state.manifestMode = 'live';
      state.status = 'LIVE mode: sliding dynamic manifest';
    } else {
      state.manifestMode = state.manifestMode === 'event' ? 'live' : 'event';
      state.status = state.manifestMode === 'event'
        ? `EVENT mode: appending through video ${eventMaxIndexForTarget(state.selectedIndex, EVENT_AHEAD_COUNT, STREAMS.length) + 1}`
        : 'LIVE mode: sliding dynamic manifest';
      if (state.manifestMode === 'event') {
        await ensureEventManifests(state.selectedIndex);
      }
    }
  } else if (command === 'time') {
    const mode = requestUrl.searchParams.get('mode') || (/^(auto|driven)$/i.test(parts[1] || '') ? parts[1] : '');
    const secondsText = requestUrl.searchParams.get('seconds') || requestUrl.searchParams.get('position') || (/^(auto|driven)$/i.test(parts[1] || '') ? parts[2] : parts[1]);
    const indexText = requestUrl.searchParams.get('index') || requestUrl.searchParams.get('videoIndex');
    if (mode) setClockMode(mode);
    if (indexText !== null && indexText !== undefined && secondsText !== null && secondsText !== undefined) {
      if (shouldApplyDrivenTime(state.clockMode, mode)) {
        await setClockVideoTime(Number(indexText), Number(secondsText) || 0);
      }
    } else if (secondsText !== null && secondsText !== undefined) {
      response.writeHead(400, createCorsHeaders({
        'content-type': 'text/plain',
      }));
      response.end('time control requires index and seconds');
      return;
    }
  } else if (command === 'reset') {
    resetTime();
  } else if (command === 'stable-reset') {
    state.stableManifestText = '';
    state.stableManifestVersion = 0;
    await ensureAllManifests();
  } else {
    response.writeHead(404, createCorsHeaders({
      'content-type': 'text/plain',
    }));
    response.end('unknown control command');
    return;
  }
  writeJson(response, publicState());
}

function writeJson(response, body) {
  response.writeHead(200, createCorsHeaders({
    'content-type': 'application/json',
    'cache-control': 'no-cache, no-store, must-revalidate',
  }));
  response.end(JSON.stringify(body, null, 2));
}

function publicState() {
  return {
    selectedIndex: state.selectedIndex,
    selectedTitle: STREAMS[state.selectedIndex]?.title || '',
    clipTime: state.clipTime,
    windowSize: state.windowSize,
    extraFullVideoCount: state.extraFullVideoCount,
    clockMode: state.clockMode,
    lastDrivenClockAt: state.lastDrivenClockAt,
    mediaSequence: state.mediaSequence,
    discontinuitySequence: state.discontinuitySequence,
    playlistVersion: state.playlistVersion,
    stableManifestVersion: state.stableManifestVersion,
    eventManifestVersion: state.eventManifestVersion,
    eventMaxIndex: state.eventMaxIndex,
    eventAheadCount: EVENT_AHEAD_COUNT,
    eventTimeMap: state.eventTimeMap,
    manifestMode: state.manifestMode,
    prebufferCount: state.prebufferCount,
    status: state.status,
    lastError: state.lastError,
    urls: {
      session: `http://${localAddress()}:${PORT}/session.m3u8`,
      eventLive: `http://${localAddress()}:${PORT}/event-live.m3u8`,
      stableLive: `http://${localAddress()}:${PORT}/stable-live.m3u8`,
      dynamicLive: `http://${localAddress()}:${PORT}/dynamic-live.m3u8`,
      liveMode: `http://${localAddress()}:${PORT}/control/mode/live`,
      eventMode: `http://${localAddress()}:${PORT}/control/mode/event`,
      slide5: `http://${localAddress()}:${PORT}/control/slide?count=${CONTROL_STEP}`,
      add5: `http://${localAddress()}:${PORT}/control/add?count=${CONTROL_STEP}`,
      plus5s: `http://${localAddress()}:${PORT}/control/seek?seconds=5`,
      minus5s: `http://${localAddress()}:${PORT}/control/seek?seconds=-5`,
      plusVideo: `http://${localAddress()}:${PORT}/control/video?delta=1`,
      minusVideo: `http://${localAddress()}:${PORT}/control/video?delta=-1`,
      addVideo: `http://${localAddress()}:${PORT}/control/add-video`,
      eventAppend: `http://${localAddress()}:${PORT}/control/event?index=${state.selectedIndex}`,
      setTime: `http://${localAddress()}:${PORT}/control/time?index=0&seconds=0`,
      autoTime: `http://${localAddress()}:${PORT}/control/time?mode=auto`,
      drivenTime: `http://${localAddress()}:${PORT}/control/time?mode=driven`,
      reset: `http://${localAddress()}:${PORT}/control/reset`,
    },
    streamSource: {
      folder: TEST_STREAMS_TS_DIR,
      host: state.useCloudflareStreams ? CLOUDFLARE_TEST_HOST : TEST_HOST,
      localHost: TEST_HOST,
      cloudflareHost: CLOUDFLARE_TEST_HOST,
      useCloudflareStreams: state.useCloudflareStreams,
      count: STREAMS.length,
      repeatCount: STREAM_REPEAT_COUNT,
    },
  };
}

function startServer() {
  initializeStreamSources();
  server.listen(PORT, HOST, () => {
  process.stdin.setRawMode?.(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (key) => {
    if (key === '\u0003' || key === 'q') shutdown();
    if (key === 's') slideSegments(CONTROL_STEP);
    if (key === 'a') addSegments(CONTROL_STEP);
    if (key === ']') seekSeconds(5);
    if (key === '[') seekSeconds(-5);
    if (key === 'v') jumpVideo(1);
    if (key === 'V') jumpVideo(-1);
    if (key === 'A') addVideo();
    if (/^[0-5]$/.test(key)) goToVideo(Number(key));
    if (key === 'u') move(-1);
    if (key === 'd') move(1);
    if (key === 'b') cyclePrebufferCount();
    if (key === 't') toggleClockMode();
    if (key === 'r') resetTime();
    if (key === 'l') {
      state.viewMode = 'list';
      render();
    }
    if (key === 'm') {
      state.viewMode = 'manifest';
      render();
    }
    if (key === 'e') {
      toggleManifestMode();
    }
  });
  Promise.all([
    ensureWindow(),
    ensureEventManifests(),
  ]).finally(render);
  updateClockTimer();
  });
}

function shutdown() {
  readline.cursorTo(process.stdout, 0, 0);
  readline.clearScreenDown(process.stdout);
  server.close(() => process.exit(0));
}

if (require.main === module) {
  startServer();
}

module.exports = {
  _test: {
    parseMediaManifest,
    autoMediaSequenceIncrement,
    mediaSequenceIncrementForWindowChange,
    buildEventManifest,
    buildStreamSets,
    defaultUseCloudflareStreams,
    eventMaxIndexForTarget,
    selectSegmentEntries,
    segmentIndexForTime,
    shouldApplyDrivenTime,
    createCorsHeaders,
  },
};
