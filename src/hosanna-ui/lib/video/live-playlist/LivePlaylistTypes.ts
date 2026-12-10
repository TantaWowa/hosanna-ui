import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

export interface LivePlaylistSegment {
  uri: string;
  duration: number;
  title: string;
  discontinuityBefore: boolean;
  mapUri: string;
  keyLine: string;
  rawTags: string[];
  startTime: number;
}

export interface LivePlaylistManifest {
  sourceUrl: string;
  targetDuration: number;
  mediaSequence: number;
  segments: LivePlaylistSegment[];
}

export interface LivePlaylistTimeMapEntry {
  virtualStart: number;
  virtualEnd: number;
  playlistIndex: number;
  clipStart: number;
  clipEnd: number;
  segmentUri: string;
}

export interface LivePlaylistStitchRequest {
  manifests: LivePlaylistManifest[];
  currentIndex: number;
  currentTime: number;
  mediaSequence: number;
  playlistVersion?: number;
  maxSourceDurationSeconds?: number;
  playlistMode?: 'event' | 'vod';
  includeStartTag?: boolean;
  currentStreamingSegmentUri?: string;
}

export interface LivePlaylistStitchResult {
  playlistText: string;
  targetDuration: number;
  mediaSequence: number;
  timeMap: LivePlaylistTimeMapEntry[];
  segmentCount: number;
  effectiveCurrentIndex: number;
  anchorMatch?: LivePlaylistAnchorMatch;
}

export interface LivePlaylistAnchorMatch {
  uri: string;
  playlistIndex: number;
  segmentIndex: number;
  matchStrategy: 'exact' | 'filename';
}

export interface LivePlaylistSessionResult {
  playlistUrl: string;
  playlistPath: string;
  playlistText: string;
  selectedIndex: number;
  mediaSequence: number;
  segmentCount: number;
  timeMap: LivePlaylistTimeMapEntry[];
  writeInfo?: LivePlaylistWriteInfo;
  executionInfo?: LivePlaylistExecutionInfo;
}

export interface LivePlaylistSetUrlsArgs {
  urls: string[];
  selectedIndex?: number;
  sessionId?: string;
  useVersionedPlaybackUrl?: boolean;
}

export interface LivePlaylistMoveIndexArgs {
  index: number;
  time?: number;
  minMediaSequence?: number;
  useVersionedPlaybackUrl?: boolean;
  currentStreamingSegmentUri?: string;
}

export interface LivePlaylistSetPlayerTimeArgs {
  time: number;
  currentStreamingSegmentUri?: string;
}

export interface LivePlaylistEndSessionArgs {
  sessionId?: string;
}

export interface LivePlaylistFetchText {
  (url: string): HsPromise<string>;
}

export interface LivePlaylistWriteInfo {
  sinkName: string;
  path: string;
  url: string;
  didWrite: boolean;
  usedWriteAsciiFile: boolean;
  wroteAtMs: number;
  byteLength: number;
  error?: string;
}

export interface LivePlaylistExecutionInfo {
  taskId: string;
  isAsyncManagerTask: boolean;
  platform: string;
}

export interface LivePlaylistSink {
  write(path: string, url: string, playlistText: string): boolean;
  clear(path: string, url: string): void;
  getPlaybackUrl?(path: string, url: string): string;
  getLastWriteInfo?(): LivePlaylistWriteInfo | undefined;
  setUseVersionedPlaybackUrlForNextWrite?(isEnabled: boolean): void;
}
